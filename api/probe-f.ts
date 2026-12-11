import { getDb } from "./_lib/db";

export default {
  async fetch(): Promise<Response> {
    try {
      const db = getDb();
      const rs = await db.execute("SELECT 1 AS one");
      return Response.json({ ok: true, style: "relative-import-full-query", rows: rs.rows.length });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return Response.json({ ok: false, style: "relative-import-full-query", error: message }, { status: 500 });
    }
  },
};
