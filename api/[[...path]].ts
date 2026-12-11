// ---------------------------------------------------------------------------
// Single catch-all serverless function serving EVERY /api/* route.
//
// Why one file? The Vercel Hobby plan caps a deployment at 12 serverless
// functions, and the Turso backend was ported as 16 separate api/*.ts
// files (deployment failed with "up to 12 Serverless Functions").
// Consolidating all endpoints into this one catch-all keeps the whole
// backend deployable on the free plan, and gives every endpoint a shared
// warm instance.
//
// Public routes are identical to the previous per-file layout and to the
// Netlify redirects in netlify.toml, so the frontend needs no changes.
// Handler bodies below are the ported code, unchanged.
//
//   /api/auth/signup | /api/auth/login | /api/auth/logout | /api/auth/me
//   /api/stats | /api/health
//   /api/inventions-list | inventions-get | inventions-create | inventions-delete
//   /api/votes-list | /api/votes-create
//   /api/profiles-get | /api/profiles-update
//   /api/admin-overview | /api/admin-role
// ---------------------------------------------------------------------------

import { randomUUID } from "crypto";
import { getDb } from "./_lib/db.js";
import { ensureTables } from "./_lib/tables.js";
import {
  hashPassword,
  verifyPassword,
  hashToken,
  bearerToken,
  createSession,
  getSessionUser,
} from "./_lib/auth.js";

/* ------------------------------ shared helpers --------------------------- */

const MAX_DATA_URL = 200_000; // ~200KB compressed avatar / image data URL
const MAX_LIST_LIMIT = 100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CATEGORIES = new Set([
  "clean_energy", "biotech", "infrastructure", "consumer_goods",
  "agriculture", "health_tech", "ai_software", "transportation", "other",
]);
const STATUSES = new Set(["patent_pending", "available", "prototype_ready", "licensed", "concept"]);

function parseGallery(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// invention row -> API object (list variant; includes joined author fields)
function rowToInventionWithAuthor(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    category: String(row.category ?? "other"),
    status: String(row.status ?? "concept"),
    location: row.location ? String(row.location) : null,
    technical_details: row.technical_details ? String(row.technical_details) : null,
    use_case: row.use_case ? String(row.use_case) : null,
    industrial_application: row.industrial_application ? String(row.industrial_application) : null,
    patent_status: row.patent_status ? String(row.patent_status) : null,
    current_milestone: row.current_milestone ? String(row.current_milestone) : null,
    cover_image_url: row.cover_image_url ? String(row.cover_image_url) : null,
    video_url: row.video_url ? String(row.video_url) : null,
    gallery_urls: parseGallery(row.gallery_urls),
    views: Number(row.views ?? 0),
    created_at: String(row.created_at ?? ""),
    author: {
      display_name: row.author_name ? String(row.author_name) : null,
      username: row.author_username ? String(row.author_username) : null,
    },
  };
}

// invention row -> API object (detail variant; no author join)
function rowToInventionBase(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    category: String(row.category ?? "other"),
    status: String(row.status ?? "concept"),
    location: row.location ? String(row.location) : null,
    technical_details: row.technical_details ? String(row.technical_details) : null,
    use_case: row.use_case ? String(row.use_case) : null,
    industrial_application: row.industrial_application ? String(row.industrial_application) : null,
    patent_status: row.patent_status ? String(row.patent_status) : null,
    current_milestone: row.current_milestone ? String(row.current_milestone) : null,
    cover_image_url: row.cover_image_url ? String(row.cover_image_url) : null,
    video_url: row.video_url ? String(row.video_url) : null,
    gallery_urls: parseGallery(row.gallery_urls),
    views: Number(row.views ?? 0),
    created_at: String(row.created_at ?? ""),
  };
}

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function strOrNull(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

function dataUrlOk(v: unknown, maxBytes: number): boolean {
  return typeof v === "string" && v.startsWith("data:image/") && v.length <= maxBytes;
}

async function countRows(db: ReturnType<typeof getDb>, table: string): Promise<number> {
  const result = await db.execute(`SELECT COUNT(*) AS c FROM ${table}`);
  const row = result.rows[0] as { c: number | string } | undefined;
  return Number(row?.c ?? 0);
}

/* --------------------------------- stats --------------------------------- */

async function handleStats(): Promise<Response> {
  try {
    const db = getDb();
    const [inventors, ideas, collabs] = await Promise.all([
      countRows(db, "profiles"),
      countRows(db, "inventions"),
      countRows(db, "follows"),
    ]);
    return Response.json({ inventors, ideas, collabs });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* --------------------------------- health -------------------------------- */

async function handleHealth(): Promise<Response> {
  try {
    const db = getDb();
    await db.execute("SELECT 1");
    return Response.json({ ok: true, db: "connected" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

/* --------------------------------- auth ---------------------------------- */

async function handleAuthSignup(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const displayName = String(body.displayName ?? "").trim();
    const companyName = String(body.companyName ?? "").trim();

    if (!EMAIL_RE.test(email) || email.length > 255) {
      return Response.json({ error: "Please enter a valid email address" }, { status: 400 });
    }
    if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return Response.json({ error: "Password must be at least 8 characters with letters and numbers" }, { status: 400 });
    }
    if (displayName.length < 2 || displayName.length > 60) {
      return Response.json({ error: "Name must be at least 2 characters" }, { status: 400 });
    }

    const db = getDb();

    const existing = await db.execute({
      sql: "SELECT id FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });
    if (existing.rows.length > 0) {
      return Response.json({ error: "This email is already registered. Try signing in instead." }, { status: 409 });
    }

    const inserted = await db.execute({
      sql: "INSERT INTO users (email, password_hash, email_verified) VALUES (?, ?, 1) RETURNING id",
      args: [email, hashPassword(password)],
    });
    const userId = String((inserted.rows[0] as { id: string }).id);

    const base = displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "inventor";
    let username = base;
    for (let i = 0; i < 5; i++) {
      const taken = await db.execute({
        sql: "SELECT id FROM profiles WHERE username = ? LIMIT 1",
        args: [username],
      });
      if (taken.rows.length === 0) break;
      username = `${base}${Math.floor(Math.random() * 9000 + 1000)}`;
    }

    await db.execute({
      sql: "INSERT INTO profiles (id, user_id, username, display_name, company) VALUES (?, ?, ?, ?, ?)",
      args: [userId, userId, username, displayName, companyName || null],
    });

    const { token } = await createSession(db, userId);

    return Response.json({
      token,
      user: { id: userId, email, displayName, isAdmin: false },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleAuthLogin(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    const db = getDb();
    const found = await db.execute({
      sql: "SELECT id, email, password_hash FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });
    const row = found.rows[0] as { id: string; email: string; password_hash: string } | undefined;
    if (!row || !verifyPassword(password, row.password_hash)) {
      return Response.json({ error: "Incorrect email or password. Please try again." }, { status: 401 });
    }

    const roles = await db.execute({
      sql: "SELECT role FROM user_roles WHERE user_id = ? AND role = 'admin' LIMIT 1",
      args: [row.id],
    });
    const profile = await db.execute({
      sql: "SELECT display_name FROM profiles WHERE user_id = ? LIMIT 1",
      args: [row.id],
    });
    const displayName = (profile.rows[0] as { display_name: string | null } | undefined)?.display_name ?? null;

    const { token } = await createSession(db, row.id);
    return Response.json({
      token,
      user: { id: row.id, email: row.email, displayName, isAdmin: roles.rows.length > 0 },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleAuthLogout(req: Request): Promise<Response> {
  try {
    const token = bearerToken(req);
    if (token) {
      const db = getDb();
      await db.execute({ sql: "DELETE FROM sessions WHERE token_hash = ?", args: [hashToken(token)] });
    }
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleAuthMe(req: Request): Promise<Response> {
  try {
    const db = getDb();
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
    return Response.json({ user });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------------------ inventions ------------------------------- */

async function handleInventionsList(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const author = url.searchParams.get("author"); // user_id
    const sort = url.searchParams.get("sort") === "views" ? "views" : "created_at";
    const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") ?? "24", 10) || 24, 1), MAX_LIST_LIMIT);

    const where: string[] = [];
    const args: (string | number)[] = [];
    if (category && category !== "all") {
      where.push("i.category = ?");
      args.push(category);
    }
    if (author) {
      where.push("i.user_id = ?");
      args.push(author);
    }

    const sql = `
      SELECT i.*, p.display_name AS author_name, p.username AS author_username
      FROM inventions i
      LEFT JOIN profiles p ON p.user_id = i.user_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY i.${sort} DESC
      LIMIT ?
    `;
    args.push(limit);

    const result = await db.execute({ sql, args });
    const inventions = result.rows.map(rowToInventionWithAuthor);
    return Response.json({ inventions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleInventionsGet(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) return Response.json({ error: "Missing invention id" }, { status: 400 });

    const result = await db.execute({
      sql: "SELECT * FROM inventions WHERE id = ? LIMIT 1",
      args: [id],
    });
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return Response.json({ error: "Invention not found" }, { status: 404 });

    // Fire-and-forget view counter (best effort)
    void db.execute({ sql: "UPDATE inventions SET views = views + 1 WHERE id = ?", args: [id] });

    const [authorRes, relatedRes] = await Promise.all([
      db.execute({
        sql: `SELECT display_name, username, bio, location, avatar_url, whatsapp
              FROM profiles WHERE user_id = ? LIMIT 1`,
        args: [String(row.user_id)],
      }),
      db.execute({
        sql: `SELECT * FROM inventions WHERE category = ? AND id != ?
              ORDER BY created_at DESC LIMIT 3`,
        args: [String(row.category ?? "other"), id],
      }),
    ]);

    const authorRow = authorRes.rows[0] as Record<string, unknown> | undefined;
    const author = authorRow
      ? {
          display_name: authorRow.display_name ? String(authorRow.display_name) : null,
          username: authorRow.username ? String(authorRow.username) : null,
          bio: authorRow.bio ? String(authorRow.bio) : null,
          location: authorRow.location ? String(authorRow.location) : null,
          avatar_url: authorRow.avatar_url ? String(authorRow.avatar_url) : null,
          whatsapp: authorRow.whatsapp ? String(authorRow.whatsapp) : null,
        }
      : null;

    const related = relatedRes.rows.map(rowToInventionBase);

    return Response.json({
      invention: { ...rowToInventionBase(row), views: Number(row.views ?? 0) + 1 },
      author,
      related,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleInventionsCreate(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to post an invention" }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    const title = strTrim(body.title);
    const description = strTrim(body.description);
    const category = strTrim(body.category);
    const status = strTrim(body.status);

    if (title.length < 5 || title.length > 120) {
      return Response.json({ error: "Title must be 5-120 characters" }, { status: 400 });
    }
    if (description.length < 30 || description.length > 3000) {
      return Response.json({ error: "Description must be 30-3000 characters" }, { status: 400 });
    }
    if (!CATEGORIES.has(category)) {
      return Response.json({ error: "Invalid category" }, { status: 400 });
    }
    if (!STATUSES.has(status)) {
      return Response.json({ error: "Invalid status" }, { status: 400 });
    }

    // Images arrive as compressed data URLs (client-side compression in media.ts)
    const cover = dataUrlOk(body.cover_image_url, MAX_DATA_URL) ? String(body.cover_image_url) : null;
    const gallery = Array.isArray(body.gallery_urls)
      ? (body.gallery_urls as unknown[]).filter((u) => dataUrlOk(u, MAX_DATA_URL)).map(String).slice(0, 6)
      : [];
    const videoUrl = typeof body.video_url === "string" && /^https:\/\//.test(body.video_url) ? body.video_url : null;

    const id = randomUUID();
    await db.execute({
      sql: `INSERT INTO inventions
        (id, user_id, title, description, category, status, location, technical_details, use_case,
         industrial_application, patent_status, current_milestone, cover_image_url, video_url, gallery_urls)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        user.id,
        title,
        description,
        category,
        status,
        strTrim(body.location).slice(0, 120) || null,
        strTrim(body.technical_details).slice(0, 3000) || null,
        strTrim(body.use_case).slice(0, 200) || null,
        strTrim(body.industrial_application).slice(0, 200) || null,
        strTrim(body.patent_status).slice(0, 120) || null,
        strTrim(body.current_milestone).slice(0, 200) || null,
        cover,
        videoUrl,
        gallery.length ? JSON.stringify(gallery) : null,
      ],
    });

    return Response.json({ id }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleInventionsDelete(req: Request): Promise<Response> {
  if (req.method !== "DELETE") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) return Response.json({ error: "Missing invention id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_id FROM inventions WHERE id = ? LIMIT 1",
      args: [id],
    });
    const row = found.rows[0] as { user_id: string } | undefined;
    if (!row) return Response.json({ error: "Invention not found" }, { status: 404 });

    if (row.user_id !== user.id && !user.isAdmin) {
      return Response.json({ error: "Only the inventor or an admin can delete this" }, { status: 403 });
    }

    await db.execute({ sql: "DELETE FROM inventions WHERE id = ?", args: [id] });
    await db.execute({ sql: "DELETE FROM votes WHERE invention_id = ? OR opponent_id = ?", args: [id, id] });

    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* --------------------------------- votes --------------------------------- */

async function handleVotesList(): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const result = await db.execute("SELECT invention_id, opponent_id, COUNT(*) AS votes FROM votes GROUP BY invention_id, opponent_id");
    const tally: Record<string, number> = {};
    for (const row of result.rows) {
      tally[String(row.invention_id)] = (tally[String(row.invention_id)] ?? 0) + Number(row.votes ?? 0);
    }
    return Response.json({ tally });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleVotesCreate(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to vote" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const winner = typeof body?.invention_id === "string" ? body.invention_id : "";
    const loser = typeof body?.opponent_id === "string" ? body.opponent_id : "";
    if (!winner || !loser || winner === loser) {
      return Response.json({ error: "Invalid matchup" }, { status: 400 });
    }

    const both = await Promise.all([
      db.execute({ sql: "SELECT id FROM inventions WHERE id = ? LIMIT 1", args: [winner] }),
      db.execute({ sql: "SELECT id FROM inventions WHERE id = ? LIMIT 1", args: [loser] }),
    ]);
    if (both.some((r) => r.rows.length === 0)) {
      return Response.json({ error: "Invention not found" }, { status: 404 });
    }

    const duplicate = await db.execute({
      sql: `SELECT id FROM votes WHERE user_id = ?
            AND ((invention_id = ? AND opponent_id = ?) OR (invention_id = ? AND opponent_id = ?))
            LIMIT 1`,
      args: [user.id, winner, loser, loser, winner],
    });
    if (duplicate.rows.length > 0) {
      return Response.json({ error: "You already voted on this matchup" }, { status: 409 });
    }

    await db.execute({
      sql: "INSERT INTO votes (id, user_id, invention_id, opponent_id) VALUES (?, ?, ?, ?)",
      args: [randomUUID(), user.id, winner, loser],
    });

    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------------------------------- profiles -------------------------------- */

async function handleProfilesGet(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const [profileRes, invCount, postTotal] = await Promise.all([
      db.execute({
        sql: `SELECT user_id, username, display_name, company, bio, location, website,
              twitter, whatsapp, avatar_url, created_at
              FROM profiles WHERE user_id = ? LIMIT 1`,
        args: [user.id],
      }),
      db.execute({ sql: "SELECT COUNT(*) AS c FROM inventions WHERE user_id = ?", args: [user.id] }),
      db.execute({ sql: "SELECT COUNT(*) AS c FROM votes WHERE user_id = ?", args: [user.id] }),
    ]);

    const row = profileRes.rows[0] as Record<string, unknown> | undefined;
    const profile = row
      ? {
          user_id: String(row.user_id),
          username: row.username ? String(row.username) : null,
          display_name: row.display_name ? String(row.display_name) : null,
          company: row.company ? String(row.company) : null,
          bio: row.bio ? String(row.bio) : null,
          location: row.location ? String(row.location) : null,
          website: row.website ? String(row.website) : null,
          twitter: row.twitter ? String(row.twitter) : null,
          whatsapp: row.whatsapp ? String(row.whatsapp) : null,
          avatar_url: row.avatar_url ? String(row.avatar_url) : null,
          created_at: String(row.created_at ?? ""),
        }
      : null;

    const counts = {
      inventions: Number((invCount.rows[0] as { c: number | string } | undefined)?.c ?? 0),
      votesCast: Number((postTotal.rows[0] as { c: number | string } | undefined)?.c ?? 0),
    };

    return Response.json({ profile, counts, email: user.email });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleProfilesUpdate(req: Request): Promise<Response> {
  if (req.method !== "PUT" && req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    const displayName = strOrNull(body.display_name, 60);
    if (displayName !== null && displayName.length < 2) {
      return Response.json({ error: "Display name must be at least 2 characters" }, { status: 400 });
    }

    const avatar =
      typeof body.avatar_url === "string" &&
      body.avatar_url.startsWith("data:image/") &&
      body.avatar_url.length <= MAX_DATA_URL
        ? body.avatar_url
        : null;

    const existing = await db.execute({
      sql: "SELECT user_id FROM profiles WHERE user_id = ? LIMIT 1",
      args: [user.id],
    });
    if (existing.rows.length === 0) {
      return Response.json({ error: "Profile not found" }, { status: 404 });
    }

    await db.execute({
      sql: `UPDATE profiles SET
        display_name = COALESCE(?, display_name),
        bio = ?, location = ?, website = ?, twitter = ?, whatsapp = ?,
        avatar_url = COALESCE(?, avatar_url)
        WHERE user_id = ?`,
      args: [
        displayName,
        strOrNull(body.bio, 500),
        strOrNull(body.location, 120),
        strOrNull(body.website, 200),
        strOrNull(body.twitter, 100),
        strOrNull(body.whatsapp, 40),
        avatar,
        user.id,
      ],
    });

    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* --------------------------------- admin --------------------------------- */

async function handleAdminOverview(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    if (!user.isAdmin) return Response.json({ error: "Admins only" }, { status: 403 });

    const [profilesRes, rolesRes, inventionsRes] = await Promise.all([
      db.execute(`
        SELECT p.user_id, p.username, p.display_name, p.avatar_url,
               u.email, u.created_at,
               (SELECT COUNT(*) FROM inventions i WHERE i.user_id = p.user_id) AS invention_count
        FROM profiles p
        LEFT JOIN users u ON u.id = p.user_id
        ORDER BY u.created_at DESC
        LIMIT 500
      `),
      db.execute("SELECT user_id FROM user_roles WHERE role = 'admin'"),
      db.execute(`
        SELECT id, user_id, title, category, created_at
        FROM inventions ORDER BY created_at DESC LIMIT 200
      `),
    ]);

    const adminIds = new Set(rolesRes.rows.map((r) => String(r.user_id)));
    const members = profilesRes.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        user_id: String(row.user_id),
        username: row.username ? String(row.username) : null,
        display_name: row.display_name ? String(row.display_name) : null,
        avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        email: row.email ? String(row.email) : null,
        created_at: String(row.created_at ?? ""),
        invention_count: Number(row.invention_count ?? 0),
        isAdmin: adminIds.has(String(row.user_id)),
      };
    });

    const inventions = inventionsRes.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        title: String(row.title ?? ""),
        category: String(row.category ?? "other"),
        created_at: String(row.created_at ?? ""),
      };
    });

    return Response.json({
      members,
      inventions,
      totals: {
        members: members.length,
        inventions: inventions.length,
        admins: adminIds.size,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleAdminRole(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    if (!user.isAdmin) return Response.json({ error: "Admins only" }, { status: 403 });

    const body = await req.json().catch(() => null);
    const targetId = typeof body?.user_id === "string" ? body.user_id : "";
    const makeAdmin = body?.make_admin !== false; // default: promote
    if (!targetId) return Response.json({ error: "Missing user_id" }, { status: 400 });

    if (makeAdmin) {
      const existing = await db.execute({
        sql: "SELECT 1 FROM user_roles WHERE user_id = ? AND role = 'admin' LIMIT 1",
        args: [targetId],
      });
      if (existing.rows.length === 0) {
        await db.execute({
          sql: "INSERT INTO user_roles (user_id, role) VALUES (?, 'admin')",
          args: [targetId],
        });
      }
    } else {
      if (targetId === user.id) {
        return Response.json({ error: "You cannot remove your own admin access" }, { status: 400 });
      }
      await db.execute({
        sql: "DELETE FROM user_roles WHERE user_id = ? AND role = 'admin'",
        args: [targetId],
      });
    }

    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------------------------------- routing -------------------------------- */

const routes: Record<string, (req: Request) => Promise<Response>> = {
  "auth/signup": handleAuthSignup,
  "auth/login": handleAuthLogin,
  "auth/logout": handleAuthLogout,
  "auth/me": handleAuthMe,
  stats: handleStats,
  health: handleHealth,
  "inventions-list": handleInventionsList,
  "inventions-get": handleInventionsGet,
  "inventions-create": handleInventionsCreate,
  "inventions-delete": handleInventionsDelete,
  "votes-list": handleVotesList,
  "votes-create": handleVotesCreate,
  "profiles-get": handleProfilesGet,
  "profiles-update": handleProfilesUpdate,
  "admin-overview": handleAdminOverview,
  "admin-role": handleAdminRole,
};

async function handler(req: Request): Promise<Response> {
  try {
    const { pathname } = new URL(req.url);
    const path = pathname.replace(/^\/api\//, "").replace(/\/+$/, "");
    const route = routes[path];
    if (route) return await route(req);
    const available = Object.keys(routes).map((k) => `/api/${k}`).join(", ");
    return Response.json(
      { error: `Unknown endpoint: /api/${path}. Available: ${available}` },
      { status: 404 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: handler };
