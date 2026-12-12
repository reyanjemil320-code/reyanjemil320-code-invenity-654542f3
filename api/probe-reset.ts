import { getDb } from "./_lib/db.js";
import { ensureTables } from "./_lib/tables.js";

// TEMPORARY one-shot migration probe:
// The first users table build allowed NULL ids (SQLite TEXT PK quirk), which
// made signup return user.id "null". This probe drops the fresh/empty tables
// and recreates them with proper id defaults. Safe while DB holds no real data.
export default {
  async fetch(): Promise<Response> {
    try {
      const db = getDb();
      for (const t of ["votes", "inventions", "follows", "sessions", "user_roles", "profiles", "users"]) {
        await db.execute(`DROP TABLE IF EXISTS ${t}`);
      }
      await ensureTables(db);
      const counts: Record<string, number> = {};
      for (const t of ["users", "profiles", "inventions", "votes", "sessions", "user_roles", "follows"]) {
        const rs = await db.execute(`SELECT COUNT(*) AS c FROM ${t}`);
        counts[t] = Number((rs.rows[0] as { c: number }).c);
      }
      return Response.json({ ok: true, reset: "done", counts });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return Response.json({ ok: false, error: message }, { status: 500 });
    }
  },
};
