import { createClient } from "@libsql/client/web";
import { ensureTables } from "./_lib/tables.js";

const client = createClient({
  url: process.env.TURSO_DATABASE_URL ?? "",
  authToken: process.env.TURSO_AUTH_TOKEN ?? "",
});

// Top-level await: module evaluation waits for schema bootstrap
await ensureTables(client).catch(() => {});

export default {
  async fetch(): Promise<Response> {
    try {
      const rs = await client.execute("SELECT COUNT(*) AS c FROM users");
      return Response.json({ ok: true, tla: "worked", users: rs.rows[0] });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return Response.json({ ok: false, error: message }, { status: 500 });
    }
  },
};
