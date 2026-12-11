import type { Client } from "@libsql/client/web";

/**
 * Idempotent schema bootstrap.
 * Safe to call on every request; the work is cached per function instance.
 */
let ensured: Promise<void> | null = null;

async function run(db: Client): Promise<void> {
  // users (auth) — referenced by signup/login/session lookups
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  // profiles (public member info) — base columns; extras added below via ALTER
  await db.execute(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT UNIQUE,
      display_name TEXT,
      company TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  // sessions (bearer auth)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  // roles (admin flag)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      UNIQUE(user_id, role)
    )
  `);

  // follow graph (counted on the stats endpoint)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS follows (
      id TEXT PRIMARY KEY,
      follower_id TEXT NOT NULL,
      following_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(follower_id, following_id)
    )
  `);

  // inventions (created early with a basic shape; make sure all columns exist)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS inventions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'other',
      status TEXT NOT NULL DEFAULT 'concept',
      location TEXT,
      technical_details TEXT,
      use_case TEXT,
      industrial_application TEXT,
      patent_status TEXT,
      current_milestone TEXT,
      cover_image_url TEXT,
      video_url TEXT,
      gallery_urls TEXT,
      views INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  const inventionCols = [
    ["location", "TEXT"],
    ["technical_details", "TEXT"],
    ["use_case", "TEXT"],
    ["industrial_application", "TEXT"],
    ["patent_status", "TEXT"],
    ["current_milestone", "TEXT"],
    ["cover_image_url", "TEXT"],
    ["video_url", "TEXT"],
    ["gallery_urls", "TEXT"],
    ["views", "INTEGER NOT NULL DEFAULT 0"],
  ] as const;
  for (const [col, type] of inventionCols) {
    try {
      await db.execute(`ALTER TABLE inventions ADD COLUMN ${col} ${type}`);
    } catch {
      /* column already exists */
    }
  }

  // votes for Spark Arena
  await db.execute(`
    CREATE TABLE IF NOT EXISTS votes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      invention_id TEXT NOT NULL,
      opponent_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(user_id, invention_id, opponent_id)
    )
  `);

  // extra profile columns used by the profile editor
  const profileCols = [
    ["bio", "TEXT"],
    ["location", "TEXT"],
    ["website", "TEXT"],
    ["twitter", "TEXT"],
    ["whatsapp", "TEXT"],
    ["avatar_url", "TEXT"],
  ] as const;
  for (const [col, type] of profileCols) {
    try {
      await db.execute(`ALTER TABLE profiles ADD COLUMN ${col} ${type}`);
    } catch {
      /* column already exists */
    }
  }
}

export function ensureTables(db: Client): Promise<void> {
  if (!ensured) {
    ensured = run(db).catch((err) => {
      ensured = null; // retry on next request
      throw err;
    });
  }
  return ensured;
}
