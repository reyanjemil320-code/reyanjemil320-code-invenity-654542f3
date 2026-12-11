import { createClient } from "@libsql/client/web";

export default {
  async fetch(): Promise<Response> {
    const url = process.env.TURSO_DATABASE_URL ?? "(missing)";
    const token = process.env.TURSO_AUTH_TOKEN ?? "";
    const masked = url.replace(/^[a-z]+:\/\//, (m) => m) + (token ? " (token set)" : " (token MISSING)");
    const results: Record<string, string> = {};

    // Attempt 1: URL as provided (libsql:// -> WebSocket transport)
    try {
      const c = createClient({ url, authToken: token });
      await c.execute("SELECT 1");
      results.asProvided = "ok";
    } catch (e) {
      results.asProvided = (e instanceof Error ? e.message : String(e)).slice(0, 200);
    }

    // Attempt 2: https:// variant (hrana over pure HTTP, no WebSocket needed)
    try {
      const httpsUrl = url.replace(/^libsql:\/\//, "https://");
      const c2 = createClient({ url: httpsUrl, authToken: token });
      await c2.execute("SELECT 1");
      results.httpsVariant = "ok";
    } catch (e) {
      results.httpsVariant = (e instanceof Error ? e.message : String(e)).slice(0, 200);
    }

    const ok = results.asProvided === "ok" || results.httpsVariant === "ok";
    return Response.json({ ok, envUrl: masked, results }, { status: ok ? 200 : 500 });
  },
};
