// ---------------------------------------------------------------------------
// POST /api/groups-send — send a message to a group (members only); every
// other member gets a bell notification. Body: { thread_id, body }.
// Dedicated function file: Vercel routes a static path ahead of the dynamic
// catch-all (same pattern as /api/brainstorm-chat.ts).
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

async function groupsSendHandler(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to send messages" }, { status: 401 });
    const body = await req.json().catch(() => null);
    const threadId = typeof body?.thread_id === "string" ? body.thread_id : "";
    const text = typeof body?.body === "string" ? body.body.trim() : "";
    if (!threadId) return Response.json({ error: "Missing thread id" }, { status: 400 });
    if (text.length < 1 || text.length > 2000) {
      return Response.json({ error: "Message must be 1-2000 characters" }, { status: 400 });
    }

    const member = await db.execute({
      sql: "SELECT 1 AS ok FROM group_members WHERE thread_id = ? AND user_id = ? LIMIT 1",
      args: [threadId, user.id],
    });
    if (member.rows.length === 0) return Response.json({ error: "This group is private" }, { status: 403 });

    const inserted = await db.execute({
      sql: "INSERT INTO group_messages (thread_id, sender_id, body) VALUES (?, ?, ?) RETURNING id, created_at",
      args: [threadId, user.id, text],
    });
    const msg = inserted.rows[0] as { id: string; created_at: string };
    await db.execute({
      sql: "UPDATE group_threads SET last_message_at = ? WHERE id = ?",
      args: [msg.created_at, threadId],
    });

    const others = await db.execute({
      sql: "SELECT user_id FROM group_members WHERE thread_id = ? AND user_id != ?",
      args: [threadId, user.id],
    });
    for (const r of others.rows) {
      const memberId = String((r as { user_id: string }).user_id);
      void notify(db, memberId, user.id, "group_message", threadId, text.slice(0, 140));
    }

    return Response.json({ id: msg.id, created_at: msg.created_at }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: groupsSendHandler };
