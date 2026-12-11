import { getDb } from "./_lib/db";

export default {
  async fetch(): Promise<Response> {
    try {
      getDb();
      return Response.json({ ok: true, style: "lib-probe", note: "_lib/db module loaded and client created" });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return Response.json({ ok: false, style: "lib-probe", error: message }, { status: 500 });
    }
  },
};
