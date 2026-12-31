// ---------------------------------------------------------------------------
// GET/HEAD /api/media/:id — the assembled chunked upload, with Range support.
//
// WHY THIS FILE EXISTS: Vercel routes a dynamic segment (api/media/[id].ts)
// ahead of the optional catch-all, and the response body of a serverless
// function is capped at a few MB. Serving a whole clip in one response gets
// truncated mid-flight — the player receives corrupt bytes and refuses to
// play, which is exactly the "can't play vids on showcase" report. This
// handler bounds EVERY response slice to 1.6MB; browsers handle a 206 with a
// shorter Content-Range fine and simply ask for the next range, so streaming
// still works — it just travels in pieces.
// ---------------------------------------------------------------------------

import { getDb } from "../_lib/db.js";
import { ensureTables } from "../_lib/tables.js";

const MEDIA_ID_RE = /^[0-9a-f-]{16,64}$/i;
const MAX_SLICE = 1_600_000; // bytes per response — under the serverless body cap

type MediaRow = {
  id: string; user_id: string; mime: string;
  bytes: number; chunks: number; chunk_bytes: number; status: string;
};

async function mediaRow(db: Awaited<ReturnType<typeof getDb>>, id: string): Promise<MediaRow | null> {
  const found = await db.execute({
    sql: "SELECT id, user_id, mime, bytes, chunks, chunk_bytes, status FROM media_objects WHERE id = ? LIMIT 1",
    args: [id],
  });
  return (found.rows[0] as MediaRow | undefined) ?? null;
}

async function mediaGetHandler(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);
    const { pathname } = new URL(req.url);
    const id = pathname.replace(/^\/api\/media\//, "").replace(/\/+$/, "");
    if (!MEDIA_ID_RE.test(id)) {
      return Response.json({ error: "Unknown media" }, { status: 404 });
    }
    const row = await mediaRow(db, id);
    if (!row || row.status !== "ready") {
      return Response.json({ error: "Unknown media" }, { status: 404 });
    }

    const total = row.bytes;
    const cb = row.chunk_bytes;
    const baseHeaders: Record<string, string> = {
      "Content-Type": row.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: `"media-${row.id}"`,
    };

    // parse Range: bytes=start-end | bytes=start- | bytes=-suffix
    const range = req.headers.get("range");
    let start = 0;
    let end = total - 1;
    let partial = false;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] !== "" || m[2] !== "")) {
        if (m[1] === "") {
          const suffix = Math.min(Number(m[2]), total);
          if (suffix <= 0) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
          start = total - suffix;
          end = total - 1;
        } else {
          start = Number(m[1]);
          end = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
        }
        if (start >= total || (m[2] !== "" && end < start)) {
          return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
        }
        partial = true;
      }
    }

    // Bound every response slice — the whole-clip response is what got
    // truncated by the serverless body cap and broke playback.
    if (end - start + 1 > MAX_SLICE) {
      end = start + MAX_SLICE - 1;
      partial = true;
    }

    const first = Math.floor(start / cb);
    const last = Math.floor(end / cb);
    const rows = await db.execute({
      sql: "SELECT idx, data FROM media_chunks WHERE media_id = ? AND idx BETWEEN ? AND ? ORDER BY idx",
      args: [row.id, first, last],
    });
    const buf = Buffer.concat(
      rows.rows
        .map((r) => ({ idx: Number((r as { idx: number }).idx), data: String((r as { data: string }).data) }))
        .sort((a, b) => a.idx - b.idx)
        .map((r) => Buffer.from(r.data, "base64")),
    );
    const slice = buf.subarray(start - first * cb, end - first * cb + 1);
    const body: Uint8Array = new Uint8Array(slice);
    const headers: Record<string, string> = {
      ...baseHeaders,
      "Content-Length": String(body.byteLength),
    };
    if (partial) headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
    if (req.method === "HEAD") return new Response(null, { status: partial ? 206 : 200, headers });
    return new Response(body as unknown as ConstructorParameters<typeof Response>[0], { status: partial ? 206 : 200, headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: mediaGetHandler };
