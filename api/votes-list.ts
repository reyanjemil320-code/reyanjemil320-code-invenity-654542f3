// ---------------------------------------------------------------------------
// POST /api/votes-list — the Invention Arena tally plus the VIEWER'S OWN
// vote pairs ("mine"). Dedicated function file for the same reason
// /api/brainstorm-chat.ts exists: Vercel routes a static path ahead of the
// dynamic catch-all. Auth is OPTIONAL: signed-in callers also get `mine`
// (used by the arena to rotate to matchups they have not decided yet),
// anonymous callers get the public tally only.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";

async function votesListHandler(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const result = await db.execute("SELECT invention_id, opponent_id, COUNT(*) AS votes FROM votes GROUP BY invention_id, opponent_id");
    const tally: Record<string, number> = {};
    for (const row of result.rows) {
      tally[String(row.invention_id)] = (tally[String(row.invention_id)] ?? 0) + Number(row.votes ?? 0);
    }
    // The pairs the VIEWER already voted on — the arena uses this to rotate
    // matchups instead of replaying the ones the viewer decided weeks ago.
    // Anonymous visitors just get the tally (backwards compatible).
    const mine: Array<[string, string]> = [];
    const user = await getSessionUser(db, req);
    if (user) {
      const myVotes = await db.execute({
        sql: "SELECT invention_id, opponent_id FROM votes WHERE user_id = ? LIMIT 1000",
        args: [user.id],
      });
      for (const row of myVotes.rows) {
        mine.push([String((row as { invention_id: string }).invention_id), String((row as { opponent_id: string }).opponent_id)]);
      }
    }
    return Response.json({ tally, mine });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: votesListHandler };
