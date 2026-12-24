// ---------------------------------------------------------------------------
// POST /api/groups-messages — messages of one group, members only, with the
// sender's name/avatar on every bubble. Query: ?thread_id=<id>. Dedicated
// function file: Vercel routes a static path ahead of the dynamic catch-all.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";

async function groupsMessagesHandler(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    const url = new URL(req.url);
    const threadId = url.searchParams.get("thread_id");
    if (!threadId) return Response.json({ error: "Missing thread id" }, { status: 400 });

    const member = await db.execute({
      sql: "SELECT 1 AS ok FROM group_members WHERE thread_id = ? AND user_id = ? LIMIT 1",
      args: [threadId, user.id],
    });
    if (member.rows.length === 0) return Response.json({ error: "This group is private" }, { status: 403 });

    const profRes = await db.execute({
      sql: `SELECT gm.user_id, p.display_name, p.username, p.avatar_url
            FROM group_members gm
            LEFT JOIN profiles p ON p.user_id = gm.user_id
            WHERE gm.thread_id = ?`,
      args: [threadId],
    });
    const profById = new Map<string, { name: string; avatar: string | null }>();
    for (const r of profRes.rows) {
      const row = r as Record<string, unknown>;
      const id = String(row.user_id);
      profById.set(id, {
        name: row.display_name ? String(row.display_name) : row.username ? String(row.username) : "Member",
        avatar: row.avatar_url ? String(row.avatar_url) : null,
      });
    }

    const res = await db.execute({
      sql: "SELECT id, sender_id, body, created_at FROM group_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 500",
      args: [threadId],
    });
    const messages = res.rows.map((r) => {
      const row = r as Record<string, unknown>;
      const senderId = String(row.sender_id);
      const sender = profById.get(senderId);
      return {
        id: String(row.id),
        mine: senderId === user.id,
        body: String(row.body ?? ""),
        created_at: String(row.created_at ?? ""),
        sender_id: senderId,
        sender_name: sender?.name ?? "Member",
        sender_avatar: sender?.avatar ?? null,
      };
    });
    return Response.json({ messages });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: groupsMessagesHandler };
