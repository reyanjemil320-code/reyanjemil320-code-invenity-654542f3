// ---------------------------------------------------------------------------
// POST /api/brainstorm-chat — the conversation mode under the brainstorm
// report. OPEN TO EVERY SIGNED-IN INVENTOR (same stance as /api/brainstorm):
// the structured report is one shot, this keeps the conversation going in
// plain talk about that report.
//
// Dedicated function file for the same reason /api/brainstorm.ts exists:
// Vercel routes a static path (api/brainstorm-chat.ts) ahead of the dynamic
// catch-all, and the role split is enforced here in its own deployable unit.
// The honest model report (engine / the real failure reason) stays
// controller-only — regular inventors get a generic reason instead, exactly
// like the structured report endpoint.
//
// STATELESS BY DESIGN: the client sends the whole local chat history on
// every turn, so nothing about the conversation is stored on the server and
// no new tables are needed. The concept report rides along as grounding
// context; the model answers in free-form prose (see api/_lib/ai.ts).
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";
import { aiChatTurn } from "./_lib/ai.js";
import { getAiUsage, recordAiUsage } from "./_lib/usage.js";

// The chat engine may legitimately need up to ~60s (two model attempts of up
// to 30s each plus a retry pause). Vercel's default 10s kill would eat the
// honest error message and return a bare 502 to the inventor, so claim the
// room explicitly instead.
export const maxDuration = 60;

async function brainstormChatHandler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    const isAdmin = !!user.isAdmin;

    const body = (await req.json().catch(() => null)) as
      | { concept?: Record<string, unknown>; messages?: unknown }
      | null;

    // The concept the chat is about. Optional: a caller can also just talk.
    // The shared engine re-sanitizes every field, so whatever arrives here
    // is bounded before it reaches the model prompt.
    const concept =
      body?.concept && typeof body.concept === "object" && !Array.isArray(body.concept)
        ? (body.concept as Record<string, unknown>)
        : null;

    // Usage meter: a member who burned through the enormous monthly limit
    // gets one calm message (the controller is exempt). Then the turn runs.
    if (!isAdmin) {
      const usage = await getAiUsage(db, user.id);
      if (usage.limitReached) {
        return Response.json(
          { error: "AI limit reached — try again later. Your usage resets monthly." },
          { status: 429 },
        );
      }
    }

    // USER RECOGNITION: the assistant is told who it is talking to, from the
    // authenticated session only — the client body cannot claim a name. The
    // display name wins, then the @handle, then the email local-part.
    const local = user.email.includes("@") ? user.email.split("@")[0] : user.email;
    const identity = {
      name: user.displayName?.trim() || user.username?.trim() || local,
      handle: user.username?.trim() || "",
    };

    // The full local conversation so far, oldest first. The last turn MUST
    // be the user's new message — aiChatTurn validates that.
    const messages = Array.isArray(body?.messages) ? (body?.messages as never) : [];
    const result = await aiChatTurn(messages, concept, identity);

    if (result.ok) {
      // Meter the real model usage (best-effort; never fails the answer).
      await recordAiUsage(db, user.id, result.tokens).catch(() => {});
      // Which engine answered is part of the honest report about the model
      // — admin-only, same disclosure rule as the structured report.
      if (isAdmin) return Response.json({ reply: result.reply, engine: "ai" });
      return Response.json({ reply: result.reply });
    }

    // No real model wired in, or the model call failed. There is no canned
    // fallback for an open conversation, so the answer is an honest error —
    // with the specific reason reserved for the controller, and a calm,
    // generic one for everyone else (no provider/wiring details leave the
    // server).
    if (result.error === "no-key") {
      return Response.json(
        {
          error: isAdmin
            ? "Conversation mode needs a real model — no AI key is wired into the server yet (ZAI_API_KEY, GEMINI_API_KEY or HF_TOKEN in Vercel → Settings → Environment Variables)."
            : "The conversation mode needs an AI model connection that isn't wired up yet.",
        },
        { status: 503 },
      );
    }
    if (result.error === "empty-message") {
      return Response.json({ error: "Type a message first" }, { status: 400 });
    }
    // The key itself was rejected by the provider (the "Invalid username or
    // password" case). Name the fix for the controller; every other inventor
    // gets a calm note — nothing they said is lost, the retry is one tap.
    if (result.kind === "auth") {
      return Response.json(
        {
          error: isAdmin
            ? `The AI key on the server was rejected — ${result.error}. Renew ZAI_API_KEY, GEMINI_API_KEY or HF_TOKEN in Vercel → Settings → Environment Variables, then redeploy.`
            : "The AI brain is offline right now — its connection was refused. Nothing you said was lost; try again soon.",
          code: "key-rejected",
        },
        { status: 502 },
      );
    }
    return Response.json(
      {
        error: isAdmin
          ? `The model call failed just now — ${result.error}`
          : "The assistant could not answer just now — try again in a moment.",
      },
      { status: 502 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: brainstormChatHandler };
