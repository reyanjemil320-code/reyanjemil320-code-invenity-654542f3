// ---------------------------------------------------------------------------
// GET /api/admin-ai-usage — CONTROLLER ONLY. The aggregates behind the
// admin dashboard's "AI usage" panel: this month's totals, the last 14 days
// as a graph series, and the top inventors by calls. Dedicated function file
// for the same reason /api/ai-status.ts exists — Vercel routes a static path
// ahead of the dynamic catch-all, and the admin gate is enforced here in its
// own deployable unit (401 anonymous, 403 every non-admin member).
// No conversation content ever leaves the database — counts, tokens and
// days only.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";
import { aiUsageOverview } from "./_lib/usage.js";

async function adminAiUsageHandler(req: Request): Promise<Response> {
  if (req.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    if (!user.isAdmin) return Response.json({ error: "Controller only" }, { status: 403 });
    const overview = await aiUsageOverview(db);
    return Response.json(overview);
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: adminAiUsageHandler };
