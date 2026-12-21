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
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db";
import { getSessionUser } from "./_lib/auth";
import { ensureTables } from "./_lib/tables";

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function aiConfigured(): { token: string | null; model: string } {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || process.env.AI_API_KEY || null;
  const model = strTrim(process.env.AI_MODEL ?? "") || "meta-llama/Llama-3.3-70B-Instruct";
  return { token, model };
}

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
    const { token, model } = aiConfigured();
    return Response.json({
      configured: !!token,
      provider: "huggingface-router",
      model,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: aiStatusHandler };
