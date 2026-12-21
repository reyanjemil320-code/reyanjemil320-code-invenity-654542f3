// ---------------------------------------------------------------------------
// GET /api/ai-status — whether a real model is wired into the brainstorm.
// CONTROLLER (ADMIN) ONLY.
//
// Dedicated function file for the same reason /api/health.ts and
// /api/brainstorm.ts exist: Vercel routes a static path (api/ai-status.ts)
// ahead of the dynamic catch-all, where the old handler answered to every
// caller — including anonymous ones. Which model powers the site and whether
// a key is wired in is part of the controller's honest report about the
// model, so this endpoint now demands a session: 401 anonymous, 403 signed-in
// non-admin. The brainstorm page only asks for it when an admin is signed in,
// and hides the model chip for everyone else.
//
// The provider/model report now comes from the shared api/_lib/ai.ts, so a
// Gemini key (AIza…) wired into the env reports "google-gemini" honestly
// instead of claiming the Hugging Face router.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";
import { aiStatusPayload } from "./_lib/ai.js";

async function aiStatusHandler(req: Request): Promise<Response> {
  if (req.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    if (!user.isAdmin) {
      return Response.json(
        { error: "Admins only — model wiring is part of the controller's honest report." },
        { status: 403 },
      );
    }
    return Response.json(aiStatusPayload());
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: aiStatusHandler };
