// Dedicated /api/health serverless function.
//
// Vercel's filesystem routing serves this static file in preference to the
// optional catch-all (api/[[...path]].ts), so /api/health is answered here.
// It reports the database scope so a post-migration check can confirm the
// app no longer runs on a per-deployment database (see DB-FIX.md). The raw
// database host is intentionally omitted from the public body.
import { getDb, dbScopeInfo } from "./_lib/db.js";

async function handler(): Promise<Response> {
  const { scope, rescue_configured } = dbScopeInfo();
  try {
    const db = getDb();
    await db.execute("SELECT 1");
    return Response.json({ ok: true, db: "connected", scope, rescue_configured });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json(
      { ok: false, db: "unreachable", error: message, scope, rescue_configured },
      { status: 500 }
    );
  }
}

// Same Web Standard object form as the catch-all:
export default { fetch: handler };
