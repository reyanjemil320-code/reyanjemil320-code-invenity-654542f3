// ---------------------------------------------------------------------------
// POST /api/groups-create — create a named group from your connections.
// Body: { name, member_ids: [...] }. The creator is a member too; every
// invited member gets a bell notification. Dedicated function file: Vercel
// routes a static path ahead of the dynamic catch-all.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";

async function notify(db: ReturnType<typeof getDb>, userId: string, actorId: string, type: string, refId: string | null, body: string | null): Promise<void> {
  if (userId === actorId) return; // never notify yourself about your own action
  try {
    await db.execute({
      sql: "INSERT INTO notifications (user_id, actor_id, type, ref_id, body) VALUES (?, ?, ?, ?, ?)",
      args: [userId, actorId, type, refId, body],
    });
  } catch {
    /* notifications are best-effort */
  }
}

async function groupsCreateHandler(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to create a group" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 80) {
      return Response.json({ error: "Group name must be 1-80 characters" }, { status: 400 });
    }
    const rawIds = Array.isArray(body?.member_ids) ? body.member_ids : [];
    const memberIds = [...new Set(
      rawIds.filter((x: unknown) => typeof x === "string" && x && x !== user.id).map((x: unknown) => String(x).slice(0, 64)),
    )];
    if (memberIds.length === 0) {
      return Response.json({ error: "Pick at least one member to add" }, { status: 400 });
    }
    if (memberIds.length > 20) {
      return Response.json({ error: "Groups hold up to 20 members for now" }, { status: 400 });
    }

    // Every invited id must be a real member.
    const found = await db.execute({
      sql: `SELECT id FROM users WHERE id IN (${memberIds.map(() => "?").join(",")})`,
      args: memberIds,
    });
    const validIds = found.rows.map((r) => String((r as { id: string }).id));
    if (validIds.length !== memberIds.length) {
      return Response.json({ error: "One of the picked members no longer exists" }, { status: 404 });
    }

    const inserted = await db.execute({
      sql: "INSERT INTO group_threads (name, creator_id) VALUES (?, ?) RETURNING id",
      args: [name, user.id],
    });
    const threadId = String((inserted.rows[0] as { id: string }).id);

    const all = [user.id, ...validIds];
    for (const memberId of all) {
      await db.execute({
        sql: "INSERT INTO group_members (thread_id, user_id) VALUES (?, ?) ON CONFLICT(thread_id, user_id) DO NOTHING",
        args: [threadId, memberId],
      });
    }
    for (const memberId of validIds) {
      void notify(db, memberId, user.id, "group_invite", threadId, `You were added to "${name}"`);
    }

    return Response.json({ thread_id: threadId, name }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: groupsCreateHandler };
