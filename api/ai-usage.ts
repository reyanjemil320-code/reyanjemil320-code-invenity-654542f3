// ---------------------------------------------------------------------------
// GET /api/ai-usage — the signed-in inventor's OWN AI token usage for the
// current month. Powers the "AI usage" card on the profile page: tokens used,
// the enormous monthly limit, what's left, and whether the limit has been
// reached. Dedicated function file for the same reason /api/ai-status.ts
// exists: Vercel routes a static path ahead of the dynamic catch-all, and
// "your own usage" is exactly the data the signed-in member may see — no
// admin gate here, just the session.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";
import { getAiUsage } from "./_lib/usage.js";

async function aiUsageHandler(req: Request): Promise<Response> {
  if (req.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    const usage = await getAiUsage(db, user.id);
    return Response.json({ usage });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: aiUsageHandler };
