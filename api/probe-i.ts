export default {
  async fetch(): Promise<Response> {
    const results: Record<string, string> = {};
    try {
      const mod = await import("./_lib/auth");
      results.noExt = "ok: hashLen=" + mod.hashToken("x").length;
    } catch (e) {
      results.noExt = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    }
    try {
      const mod2 = await import("./_lib/auth.js");
      results.withJsExt = "ok: hashLen=" + mod2.hashToken("x").length;
    } catch (e) {
      results.withJsExt = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    }
    return Response.json({ ok: true, results });
  },
};
