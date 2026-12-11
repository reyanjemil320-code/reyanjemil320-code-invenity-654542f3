import { hashToken } from "./_lib/auth";

export default {
  async fetch(): Promise<Response> {
    try {
      const h = hashToken("probe");
      return Response.json({ ok: true, style: "auth-import-probe", hashLen: h.length });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return Response.json({ ok: false, style: "auth-import-probe", error: message }, { status: 500 });
    }
  },
};
