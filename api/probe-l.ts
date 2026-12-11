export default {
  async fetch(): Promise<Response> {
    const out: Record<string, string> = {};
    try {
      const { getDb } = await import("./_lib/db");
      const db = getDb();
      const rs = await db.execute("SELECT 1 AS one");
      out.dynamicDbQuery = "ok rows=" + rs.rows.length;
    } catch (e) {
      out.dynamicDbQuery = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    }
    try {
      const { ensureTables } = await import("./_lib/tables.js");
      out.tablesWithJsExt = "ok: module loaded";
    } catch (e) {
      out.tablesWithJsExt = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    }
    return Response.json({ ok: String(out.dynamicDbQuery).startsWith("ok"), out });
  },
};
