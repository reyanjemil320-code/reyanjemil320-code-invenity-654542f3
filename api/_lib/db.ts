import { createClient, type Client } from "@libsql/client/web";

let client: Client | null = null;

export function getDb(): Client {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    const token = process.env.TURSO_AUTH_TOKEN;
    if (!url || !token) {
      throw new Error("Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN env vars");
    }
    client = createClient({ url, authToken: token });
  }
  return client;
}

export function dbScopeInfo(): {
  scope: "deployment" | "permanent" | "unknown";
  host: string;
  rescue_configured: boolean;
} {
  const info = dbUrlInfo();
  const deployment = info.host.startsWith("dpl-");
  return {
    scope: info.kind === "remote" ? (deployment ? "deployment" : "permanent") : "unknown",
    host: info.host,
    rescue_configured: !!process.env.DATA_SOURCE_DB_URL,
  };
}

export function dbUrlInfo(): { kind: string; host: string } {
  const url = process.env.TURSO_DATABASE_URL ?? "";
  if (url.startsWith("file:")) return { kind: "file", host: "local-file" };
  try {
    return { kind: "remote", host: new URL(url).host };
  } catch {
    return { kind: "unknown", host: url.slice(0, 24) };
  }
}
