#!/usr/bin/env node
/**
 * One-shot Turso migration: copy every table from a SOURCE database to a
 * TARGET database. Use this to move the community data out of an old
 * per-deployment database (host starts with `dpl-`) into your permanent
 * database before pointing Vercel at it (see DB-FIX.md).
 *
 * Usage:
 *   SOURCE_DB_URL=libsql://old-dpl-....turso.io \
 *   SOURCE_DB_TOKEN=eyJ... \
 *   TARGET_DB_URL=libsql://your-permanent-db-org.turso.io \
 *   TARGET_DB_TOKEN=eyJ... \
 *   node scripts/migrate-turso.mjs
 *
 * - TARGET_DB_URL / TARGET_DB_TOKEN fall back to TURSO_DATABASE_URL /
 *   TURSO_AUTH_TOKEN (the same names Vercel uses).
 * - Works with both remote (libsql://) and local (file:) databases.
 * - Schema (tables + indexes) is created on the target with IF NOT EXISTS,
 *   so it is safe whether the target is brand-new or already bootstrapped.
 * - Rows are copied with INSERT OR REPLACE: re-runnable, and it overwrites
 *   the auto-seeded admin/settings rows with the real ones from the source.
 * - Refuses to write into a target whose host starts with `dpl-` unless you
 *   pass FORCE_DPL_TARGET=1 (those databases are deployment-scoped and will
 *   be abandoned on the next deploy).
 */
import { createClient } from "@libsql/client";

const chunkSize = 200;

function requireEnv(name, fallbacks = []) {
  const value = process.env[name] ?? fallbacks.find((v) => process.env[v]);
  if (!value) {
    console.error(`Missing env var ${name}${fallbacks.length ? ` (or ${fallbacks.join(" / ")})` : ""}`);
    process.exit(1);
  }
  return value;
}

function clientFor(url, token) {
  if (!url) {
    console.error("Missing a database URL (SOURCE_DB_URL / TARGET_DB_URL)");
    process.exit(1);
  }
  if (url.startsWith("libsql://") && !token) {
    console.error(`Remote database ${url} needs an auth token.`);
    process.exit(1);
  }
  return createClient(token ? { url, authToken: token } : { url });
}

function warnDpl(kind, url) {
  const host = url.startsWith("libsql://") ? new URL(url).host : "";
  if (host.startsWith("dpl-")) {
    if (kind === "target" && process.env.FORCE_DPL_TARGET !== "1") {
      console.error(
        `\nREFUSING: TARGET_DB_URL host starts with "dpl-" (${host}).\n` +
        `That is a deployment-scoped database — it is abandoned on the next deploy.\n` +
        `Point TARGET_DB_URL at your permanent database, or set FORCE_DPL_TARGET=1 to override.\n`
      );
      process.exit(1);
    }
    console.warn(`WARNING: ${kind} database is deployment-scoped (dpl-*): ${host}`);
  }
}

const sourceUrl = requireEnv("SOURCE_DB_URL");
const sourceToken = process.env.SOURCE_DB_TOKEN ?? "";
const targetUrl = requireEnv("TARGET_DB_URL", ["TURSO_DATABASE_URL"]);
const targetToken = process.env.TARGET_DB_TOKEN ?? process.env.TURSO_AUTH_TOKEN ?? "";

warnDpl("source", sourceUrl);
warnDpl("target", targetUrl);

const source = clientFor(sourceUrl, sourceToken);
const target = clientFor(targetUrl, targetToken);

async function countRows(db, table) {
  const res = await db.execute(`SELECT COUNT(*) AS n FROM "${table}"`);
  return Number(res.rows[0].n);
}

async function main() {
  console.log(`Source: ${sourceUrl}`);
  console.log(`Target: ${targetUrl}\n`);

  // 1. Copy table definitions.
  const tablesRes = await source.execute(
    `SELECT name, sql FROM sqlite_schema
     WHERE type = 'table' AND sql IS NOT NULL
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\'
     ORDER BY rowid`
  );
  const tables = tablesRes.rows.map((r) => String(r.name));
  if (tables.length === 0) {
    console.error("Source database has no tables — nothing to migrate.");
    process.exit(1);
  }

  for (const row of tablesRes.rows) {
    let sql = String(row.sql);
    sql = sql.replace(/^CREATE TABLE (IF NOT EXISTS )?/i, "CREATE TABLE IF NOT EXISTS ");
    await target.execute(sql);
  }
  console.log(`Schema: ensured ${tables.length} tables on target.\n`);

  // 2. Copy indexes (normalized to IF NOT EXISTS so re-runs are safe).
  const idxRes = await source.execute(
    `SELECT sql FROM sqlite_schema
     WHERE type = 'index' AND sql IS NOT NULL
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\'`
  );
  for (const row of idxRes.rows) {
    let sql = String(row.sql);
    sql = sql.replace(/^CREATE UNIQUE INDEX (IF NOT EXISTS )?/i, "CREATE UNIQUE INDEX IF NOT EXISTS ");
    sql = sql.replace(/^CREATE INDEX (IF NOT EXISTS )?/i, "CREATE INDEX IF NOT EXISTS ");
    await target.execute(sql);
  }
  if (idxRes.rows.length) console.log(`Indexes: ensured ${idxRes.rows.length}.\n`);

  // 3. Copy rows table by table, in schema creation order (users first etc.).
  let grandSource = 0;
  let grandTarget = 0;
  const failures = [];

  for (const table of tables) {
    const total = await countRows(source, table);
    grandSource += total;
    let copied = 0;

    if (total > 0) {
      for (let offset = 0; offset < total; offset += chunkSize) {
        const res = await source.execute({
          sql: `SELECT * FROM "${table}" LIMIT ? OFFSET ?`,
          args: [chunkSize, offset],
        });
        if (res.rows.length === 0) break;
        const columns = res.columns;
        const colList = columns.map((c) => `"${c}"`).join(", ");
        const placeholders = columns.map(() => "?").join(", ");
        const statements = res.rows.map((row) => ({
          sql: `INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${placeholders})`,
          args: columns.map((c) => row[c] ?? null),
        }));
        await target.batch(statements, "write");
        copied += res.rows.length;
      }
    }

    const targetCount = await countRows(target, table);
    grandTarget += targetCount;
    const status = total === 0 ? "empty" : `${copied}/${total} copied, target now ${targetCount}`;
    console.log(`  ${table.padEnd(20)} ${status}`);
    if (total > 0 && targetCount < copied) failures.push(table);
  }

  console.log(`\nDone. Source rows: ${grandSource}, target rows now: ${grandTarget}.`);

  if (failures.length) {
    console.error(`\nFAILED verification on: ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log(
    `\nNext steps (see DB-FIX.md):\n` +
    `  1. Vercel → Settings → Environment Variables: set\n` +
    `     TURSO_DATABASE_URL=${targetUrl}\n` +
    `     TURSO_AUTH_TOKEN=<target token>\n` +
    `  2. Disconnect the Vercel-Turso integration (database-violet-door).\n` +
    `  3. Redeploy, then check /api/health -> "scope": "permanent".`
  );
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
