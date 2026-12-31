import { randomUUID } from "crypto";
import type { Client } from "@libsql/client/web";
import { hashPassword } from "./auth.js";

/**
 * Idempotent schema bootstrap.
 * Safe to call on every request; the work is cached per function instance.
 *
 * SPEED: the old version ran ~35 sequential DDL round-trips to Turso on
 * every cold start of every serverless instance — multi-second stalls on
 * the first request after each deploy/instance spin-up. Now the whole
 * bootstrap is stamped into site_settings as schema_version; a warm schema
 * costs ONE SELECT, and the ~35 statements only run when the version
 * actually changed (fresh DB or a real migration).
 */
let ensured: Promise<void> | null = null;

// Bump when the DDL inside run() changes — that is what triggers the
// migrations to run again on the next cold start.
//
// 2026-12-24.1 — the FK-fix release. The first Turso database was bootstrapped
// from the v1 schema, which declared PRAGMA foreign_keys = ON and foreign keys
// on post_likes/post_comments/follows/profiles/sessions/inventions → users(id)
// and → posts(id). The app has since moved feed posts to network_posts (the
// old posts table is dead), so every like insert died with
// "SQLITE_CONSTRAINT: SQLite error: FOREIGN KEY constraint failed" — and no
// API-key swap can fix that. The FK sanitizer below rebuilds those child
// tables without their foreign-key clauses, keeping the data. Also adds the
// group-chat tables (groups in the inbox).
const SCHEMA_VERSION = "2026-12-24.1";

// The admin controller account. It is a REAL users row (email `admin`)
// with the admin role. The seed password comes from the ADMIN_DEFAULT_PASSWORD
// env var when set (recommended: a strong value in the Vercel env). The
// built-in fallback exists only for first bootstrap; the API flags the
// account `must_change_password` until the admin replaces it, and the UI
// blocks sign-in use until they do.
const ADMIN_EMAIL = "admin";
export function adminDefaultPassword(): string {
  return process.env.ADMIN_DEFAULT_PASSWORD || "12345678";
}

// ---------------------------------------------------------------------------
// The FK sanitizer. The live database carries foreign keys from the v1 schema
// (PRAGMA foreign_keys = ON, child tables → users(id) / posts(id)). The app no
// longer writes the old posts table, so any child row pointing at network_posts
// ids violates the stale posts FK — the exact "FOREIGN KEY constraint failed"
// the like button kept reporting. The sanitizer rebuilds affected child tables
// without FK clauses, keeping every row. Tables that OTHER tables reference
// (users, posts, reels, inventions) are never rebuilt — dropping a parent
// would cascade. Runs once per schema-version bump, before the CREATE/ALTER
// steps below, so indexes and columns are applied to the rebuilt tables.
// ---------------------------------------------------------------------------
const FK_SANITIZER_TABLES = [
  "post_likes", "post_comments", "follows", "profiles", "sessions",
  "email_tokens", "votes", "notifications", "dm_threads", "chat_threads",
  "chat_messages", "spark_likes", "spark_comments", "tech_requests",
  "group_threads", "group_members", "group_messages",
] as const;

async function rebuildWithoutForeignKeys(db: Client, table: string): Promise<void> {
  const ddlRes = await db.execute({
    sql: "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
    args: [table],
  });
  const ddl = String((ddlRes.rows[0] as { sql?: string } | undefined)?.sql ?? "");
  if (!ddl) return;

  // Strip every foreign-key clause from the DDL. Table-level clauses first
  // (they CONTAIN the word REFERENCES, so inline stripping must come second),
  // then the inline "REFERENCES x(id) ON DELETE CASCADE" after a column, then
  // clean up any comma left dangling before the closing paren.
  const refTail =
    "(\\s*\\([^)]*\\))?" +
    "((\\s+ON\\s+(DELETE|UPDATE)\\s+(CASCADE|RESTRICT|SET\\s+NULL|SET\\s+DEFAULT|NO\\s+ACTION))|\\s+MATCH\\s+\\w+)*";
  const stripped = ddl
    .replace(
      new RegExp(
        ",?\\s*(CONSTRAINT\\s+[\"'`]?[\\w]+[\"'`]?\\s+)?FOREIGN\\s+KEY\\s*\\([^)]*\\)\\s*REFERENCES\\s+[\"'`]?[\\w]+[\"'`]?" + refTail,
        "gi",
      ),
      " ",
    )
    .replace(new RegExp("\\s*REFERENCES\\s+[\"'`]?[\\w]+[\"'`]?" + refTail, "gi"), " ")
    .replace(/,\s*\)/g, ")");
  if (/REFERENCES|FOREIGN\s+KEY/i.test(stripped)) {
    // unrecognized DDL shape — leave the table alone rather than corrupt it
    console.error(`fk-sanitizer: "${table}" has an unrecognized DDL shape; skipping rebuild`);
    return;
  }

  const work = `${table}__fkfix`;
  const createSql = stripped.replace(
    /CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?(["'`]?)(\w+)\2/i,
    `CREATE TABLE ${work}`,
  );

  const info = await db.execute({ sql: `PRAGMA table_info(${table})` });
  const cols = info.rows.map((r) => String((r as unknown as { name: string }).name));
  if (cols.length === 0) return;

  await db.execute({ sql: `DROP TABLE IF EXISTS ${work}` });
  await db.execute(createSql);
  // Copy the rows column-by-column (intersection of both shapes).
  const list = cols.join(", ");
  await db.execute({ sql: `INSERT INTO ${work} (${list}) SELECT ${list} FROM ${table}` });
  await db.execute({ sql: `DROP TABLE ${table}` });
  await db.execute({ sql: `ALTER TABLE ${work} RENAME TO ${table}` });
}

async function sanitizeForeignKeys(db: Client): Promise<void> {
  // Which tables do OTHER tables reference? Rebuilding a parent would
  // cascade-drop child rows, so parents are always skipped.
  const parents = new Set<string>();
  for (const t of FK_SANITIZER_TABLES) {
    try {
      const res = await db.execute({
        sql: "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
        args: [t],
      });
      const sqlText = String((res.rows[0] as { sql?: string } | undefined)?.sql ?? "");
      for (const m of sqlText.matchAll(/REFERENCES\s+["'`]?(\w+)/gi)) {
        if (m[1]) parents.add(m[1].toLowerCase());
      }
    } catch {
      /* introspection failure — leave that table alone */
    }
  }
  for (const t of FK_SANITIZER_TABLES) {
    if (parents.has(t.toLowerCase())) continue;
    try {
      const res = await db.execute({
        sql: "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
        args: [t],
      });
      const sqlText = String((res.rows[0] as { sql?: string } | undefined)?.sql ?? "");
      if (!sqlText || !/REFERENCES|FOREIGN\s+KEY/i.test(sqlText)) continue; // missing or already clean
      await rebuildWithoutForeignKeys(db, t);
    } catch {
      /* best-effort: a table that resists the rebuild keeps its old shape */
    }
  }
}

async function run(db: Client): Promise<void> {
  // FK SANITIZER FIRST — strip the stale foreign keys BEFORE the CREATE/ALTER
  // steps, so the indexes and columns below land on the rebuilt tables.
  await sanitizeForeignKeys(db);

  // FAST PATH — one round-trip when this deployment already bootstrapped
  // the schema at the current version. Everything below (CREATE TABLE,
  // ALTER, admin seed) can be skipped entirely.
  try {
    const versionRes = await db.execute({
      sql: "SELECT value FROM site_settings WHERE key = 'schema_version' LIMIT 1",
    });
    const v = versionRes.rows[0] as { value?: string } | undefined;
    if (v && v.value === SCHEMA_VERSION) return;
  } catch {
    /* site_settings does not exist yet — fall through to the slow path */
  }

  // users (auth) — id is generated by the DB so signup INSERT (which omits id) works
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  // profiles (public member info) — base columns; extras added below via ALTER
  await db.execute(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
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

  // moderation: a banned member cannot sign in and their sessions die
  try {
    await db.execute("ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0");
  } catch {
    /* column already exists */
  }

  // admin moderation state: hidden content is removed from public view
  try {
    await db.execute("ALTER TABLE inventions ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
  } catch {
    /* column already exists */
  }
  try {
    await db.execute("ALTER TABLE network_posts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
  } catch {
    /* column already exists */
  }

  // optional clip on a network post: device video (data URL) or https link
  try {
    await db.execute("ALTER TABLE network_posts ADD COLUMN video_url TEXT");
  } catch {
    /* column already exists */
  }

  // follow graph (counted on the stats endpoint)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS follows (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      follower_id TEXT NOT NULL,
      following_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(follower_id, following_id)
    )
  `);

  // inventions (created early with a basic shape; make sure all columns exist)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS inventions (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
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

  // AI badge: the invention was drafted by the AI Brainstorm engine and
  // posted by the member from that draft ("AI brainstormed" badge).
  try {
    await db.execute("ALTER TABLE inventions ADD COLUMN ai_brainstormed INTEGER NOT NULL DEFAULT 0");
  } catch {
    /* column already exists */
  }

  // votes for Spark Arena
  await db.execute(`
    CREATE TABLE IF NOT EXISTS votes (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      invention_id TEXT NOT NULL,
      opponent_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(user_id, invention_id, opponent_id)
    )
  `);

  // Group chats: the inbox lets members create named groups from their
  // connections; any member can talk, everyone sees the same stream.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS group_threads (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      name TEXT NOT NULL,
      creator_id TEXT NOT NULL,
      last_message_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS group_members (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      thread_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(thread_id, user_id)
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS group_messages (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      thread_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_group_messages_thread ON group_messages (thread_id, created_at)");
    await db.execute("CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members (user_id)");
  } catch {
    /* index already exists */
  }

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

  // ---------------------------------------------------------------------------
  // The Network — posts published to the feed. Independent of inventions:
  // an invention only shows up here when the author explicitly attaches one.
  // ---------------------------------------------------------------------------
  await db.execute(`
    CREATE TABLE IF NOT EXISTS network_posts (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      invention_id TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  // Spark reel: demo video clips members post straight to the reel —
  // no invention row needed. The clip is a link (YouTube or direct file).
  await db.execute(`
    CREATE TABLE IF NOT EXISTS spark_posts (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      video_url TEXT NOT NULL,
      title TEXT NOT NULL,
      caption TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  // Technical-explanation access: a signed-in member asks the inventor for
  // permission to see how the invention works. pending | approved | denied.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS tech_requests (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      invention_id TEXT NOT NULL,
      requester_id TEXT NOT NULL,
      inventor_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      decided_at TEXT,
      UNIQUE(invention_id, requester_id)
    )
  `);

  // Private chat threads: exactly two participants — the inventor and the
  // member who requested the technical explanation for that invention.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS chat_threads (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      invention_id TEXT NOT NULL,
      inventor_id TEXT NOT NULL,
      requester_id TEXT NOT NULL,
      last_message_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(invention_id, requester_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      thread_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages (thread_id, created_at)");
  } catch {
    /* index already exists */
  }

  // social layer: likes on network posts + the follow graph (follows exists above)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS post_likes (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      post_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(user_id, post_id)
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_post_likes_post ON post_likes (post_id)");
  } catch {
    /* index already exists */
  }

  // Spark reel likes: same shape as post_likes, pointing at spark_posts.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS spark_likes (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      spark_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(user_id, spark_id)
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_spark_likes_spark ON spark_likes (spark_id)");
  } catch {
    /* index already exists */
  }

  // Comments on reel clips (spark_posts). One row per comment; the panel
  // lists them newest-first with the author joined from profiles.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS spark_comments (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      spark_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_spark_comments_spark ON spark_comments (spark_id, created_at)");
  } catch {
    /* index already exists */
  }

  // site settings (key/value) - currently holds the live-preview slides that
  // the admin controls from the dashboard
  await db.execute(`
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  // Notifications: follows, inbox messages, likes and views — one row per
  // event, read flag for the bell badge. Actor = who caused the event.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      type TEXT NOT NULL,
      ref_id TEXT,
      body TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at)");
  } catch {
    /* index already exists */
  }

  // Direct-message threads between any two members (no invention attached).
  // Created the moment someone follows you — followers land in your inbox
  // automatically; if you follow back you land in theirs. Pair ids are kept
  // sorted so the same two people always share one thread.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS dm_threads (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_a_id TEXT NOT NULL,
      user_b_id TEXT NOT NULL,
      last_message_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(user_a_id, user_b_id)
    )
  `);
  try {
    await db.execute("CREATE INDEX IF NOT EXISTS idx_dm_threads_a ON dm_threads (user_a_id, last_message_at)");
  } catch {
    /* index already exists */
  }

  // Chunked device uploads: big clips (up to 200MB; feed posts cap at 100MB)
  // travel in ~2.4MB base64
  // pieces, are assembled in Turso, and are served back with Range support
  // from GET /api/media/:id (Range requests). Created HERE so every deployment converges on
  // the same schema — without these tables every media-begin call dies with
  // "no such table: media_objects".
  await db.execute(`
    CREATE TABLE IF NOT EXISTS media_objects (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL,
      mime TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      chunks INTEGER NOT NULL,
      chunk_bytes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'uploading',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS media_chunks (
      media_id TEXT NOT NULL,
      idx INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (media_id, idx)
    )
  `);

  // wipe forensics: one mark row per function-instance bootstrap. If marks
  // accumulate across deployments the storage is remote and persistent; if
  // the count stays at ~1 the storage is wiped (or ephemeral) per deployment.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS deploy_marks (
      id TEXT PRIMARY KEY,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);
  await db.execute({
    sql: "INSERT INTO deploy_marks (id, note) VALUES (?, ?)",
    args: [randomUUID(), "bootstrap"],
  });

  // --------------------------- the admin controller ------------------------
  // Seeded once, idempotent: a real member row with email `admin`, the admin
  // role, and a profile. The password is the default until the admin changes
  // it from the dashboard (password-change endpoint works for this account).
  const existingAdmin = await db.execute({
    sql: "SELECT id FROM users WHERE email = ? LIMIT 1",
    args: [ADMIN_EMAIL],
  });
  if (existingAdmin.rows.length === 0) {
    const inserted = await db.execute({
      sql: "INSERT INTO users (email, password_hash, email_verified) VALUES (?, ?, 1) RETURNING id",
      args: [ADMIN_EMAIL, hashPassword(adminDefaultPassword())],
    });
    const adminId = String((inserted.rows[0] as unknown as { id: string }).id);
    await db.execute({
      sql: "INSERT INTO user_roles (user_id, role) VALUES (?, 'admin')",
      args: [adminId],
    });
    const profileTaken = await db.execute({
      sql: "SELECT id FROM profiles WHERE username = 'admin' LIMIT 1",
    });
    if (profileTaken.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO profiles (id, user_id, username, display_name, company) VALUES (?, ?, 'admin', 'Administrator', 'Invenity')",
        args: [adminId, adminId],
      });
    }
  } else {
    // backfill the role/profile for deployments where the row predates the
    // controller feature
    const adminId = String((existingAdmin.rows[0] as unknown as { id: string }).id);
    await db.execute({
      sql: "INSERT INTO user_roles (user_id, role) VALUES (?, 'admin') ON CONFLICT(user_id, role) DO NOTHING",
      args: [adminId],
    });
    const prof = await db.execute({
      sql: "SELECT id FROM profiles WHERE user_id = ? LIMIT 1",
      args: [adminId],
    });
    if (prof.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO profiles (id, user_id, username, display_name, company) VALUES (?, ?, 'admin', 'Administrator', 'Invenity')",
        args: [adminId, adminId],
      });
    }
  }

  // Stamp the version LAST — the fast path above trusts it, so it must only
  // exist once every statement in this function has succeeded.
  await db.execute({
    sql: "INSERT INTO site_settings (key, value) VALUES ('schema_version', ?)\n      ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    args: [SCHEMA_VERSION],
  });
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
