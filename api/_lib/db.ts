/**
 * Compat layer for @libsql/client 0.18 row/arg typing.
 *
 * libsql/client 0.18 (via @libsql/core) defines `Row` as an Array-like
 * object whose index signatures return the narrowed `Value` union. The
 * many `rows[0] as { ... }` assertions across the API stopped compiling
 * (TS2352), and `unknown[]` args no longer fit `InArgs` — which broke the
 * Vercel build and took the attachment/media endpoints offline.
 *
 * This module keeps runtime behaviour identical (same web client, same
 * client caching, same env vars, same exports) while presenting execute()
 * results as rows that still satisfy the real `Client` contract but also
 * read like plain records. Purely a type-level shim: it only widens what
 * TypeScript sees — no runtime code path changes.
 */
import { createClient, type Client, type ResultSet } from "@libsql/client/web";

/** Rows read as `any` under this shim, so legacy `rows[0] as { id: string }`
 * casts compile again. */
export type CompatRow = any;

/** The real ResultSet shape, with only `rows` widened. `Omit` (not an
 * intersection) is deliberate: intersecting would make `.map()` resolve
 * from the strict Array<Row> side and re-introduce Row-typed callbacks. */
export type CompatResultSet = Omit<ResultSet, "rows"> & { rows: CompatRow[] };

/** Same surface as `Client` (so it stays assignable to `Client` everywhere
 * helpers take a Client), with execute() returning CompatResultSet and
 * accepting loosely-typed args. */
export type CompatClient = Omit<Client, "execute"> & {
  execute(stmt: string | { sql: string; args?: any }): Promise<CompatResultSet>;
  execute(sql: string, args?: any): Promise<CompatResultSet>;
};

let client: Client | null = null;

export function getDb(): CompatClient {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    const token = process.env.TURSO_AUTH_TOKEN;
    if (!url || !token) {
      throw new Error("Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN env vars");
    }
    client = createClient({ url, authToken: token });
  }
  return client as unknown as CompatClient;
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
