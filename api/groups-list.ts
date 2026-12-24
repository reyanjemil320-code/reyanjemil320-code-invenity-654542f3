// ---------------------------------------------------------------------------
// POST /api/groups-list — the signed-in member's groups, newest activity
// first. Dedicated function file: Vercel routes a static path ahead of the
// dynamic catch-all (same pattern as /api/brainstorm-chat.ts).
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";

async function groupsListHandler(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to see your groups" }, { status: 401 });

    const res = await db.execute({
      sql: `SELECT g.id, g.name, g.creator_id, g.created_at, g.last_message_at,
                   (SELECT COUNT(*) FROM group_members m WHERE m.thread_id = g.id) AS members,
                   (SELECT body FROM group_messages gm WHERE gm.thread_id = g.id
                     ORDER BY gm.created_at DESC LIMIT 1) AS last_body
            FROM group_threads g
            JOIN group_members me ON me.thread_id = g.id AND me.user_id = ?
            ORDER BY COALESCE(g.last_message_at, g.created_at) DESC
            LIMIT 100`,
      args: [user.id],
    });
    const groups = res.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        name: String(row.name ?? "Group"),
        is_creator: String(row.creator_id) === user.id,
        members: Number(row.members ?? 0),
        last_body: row.last_body ? String(row.last_body) : null,
        last_message_at: row.last_message_at ? String(row.last_message_at) : null,
        created_at: String(row.created_at ?? ""),
      };
    });
    return Response.json({ groups });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: groupsListHandler };
