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
//   /api/inventions-list | inventions-get | inventions-create | inventions-update | inventions-delete
//   /api/votes-list | /api/votes-create
//   /api/profiles-get | /api/profiles-update
//   /api/admin-overview | /api/admin-role
//   /api/network-list | network-create | network-delete
//   /api/tech-request-create | tech-requests-list | tech-request-decide
//   /api/chats-list | chats-messages | chats-send
//   /api/brainstorm
//   /api/member-get | /api/ai-status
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
    ai_brainstormed: Number(row.ai_brainstormed ?? 0) === 1,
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
    ai_brainstormed: Number(row.ai_brainstormed ?? 0) === 1,
    created_at: String(row.created_at ?? ""),
  };
}

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

// The technical explanation is private: only the inventor, an admin, or a
// member the inventor approved may see how it works. These fields are
// removed from every public response.
const TECH_FIELDS = ["technical_details", "use_case", "industrial_application", "current_milestone"] as const;

function stripTechFields<T extends object>(inv: T): T {
  const copy = { ...inv } as Record<string, unknown>;
  for (const f of TECH_FIELDS) delete copy[f];
  return copy as T;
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
    return Response.json({ error: message }, { status: 500 });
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
    // Lists are public — the technical explanation never ships in list responses
    const inventions = result.rows.map((r) => stripTechFields(rowToInventionWithAuthor(r)));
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

    // Fire-and-forget view counter (best effort) + a "view" notification for
    // the inventor — views are part of the bell feed now.
    void db.execute({ sql: "UPDATE inventions SET views = views + 1 WHERE id = ?", args: [id] });
    try {
      const viewer = await getSessionUser(db, req);
      const authorId = String(row.user_id);
      if (viewer && viewer.id !== authorId) {
        void notify(db, authorId, viewer.id, "view", id, null);
      }
    } catch {
      /* views stay silent when they cannot be attributed */
    }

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

    const related = relatedRes.rows.map((r) => stripTechFields(rowToInventionBase(r)));

    // Who is looking? Owner and admin see everything; an approved requester
    // sees the technical explanation; everyone else gets the public story only.
    const viewer = await getSessionUser(db, req).catch(() => null);
    const isOwner = !!viewer && String(row.user_id) === viewer.id;
    const base = rowToInventionBase(row);
    const techAccess = {
      allowed: isOwner || !!viewer?.isAdmin,
      request_status: null as string | null,
      thread_id: null as string | null,
    };
    if (viewer && !isOwner && !viewer.isAdmin) {
      const [reqRes, thRes] = await Promise.all([
        db.execute({
          sql: "SELECT status FROM tech_requests WHERE invention_id = ? AND requester_id = ? LIMIT 1",
          args: [id, viewer.id],
        }),
        db.execute({
          sql: "SELECT id FROM chat_threads WHERE invention_id = ? AND requester_id = ? LIMIT 1",
          args: [id, viewer.id],
        }),
      ]);
      const st = (reqRes.rows[0] as { status?: string } | undefined)?.status ?? null;
      techAccess.request_status = st;
      techAccess.allowed = st === "approved";
      techAccess.thread_id = thRes.rows[0] ? String((thRes.rows[0] as { id: string }).id) : null;
    }

    return Response.json({
      invention: { ...stripTechFields(base), views: Number(row.views ?? 0) + 1, ...(techAccess.allowed ? { technical_details: base.technical_details, use_case: base.use_case, industrial_application: base.industrial_application, current_milestone: base.current_milestone } : {}) },
      author,
      related,
      tech_access: techAccess,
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
    const aiBrainstormed = body.ai_brainstormed === true;

    const id = randomUUID();
    await db.execute({
      sql: `INSERT INTO inventions
        (id, user_id, title, description, category, status, location, technical_details, use_case,
         industrial_application, patent_status, current_milestone, cover_image_url, video_url, gallery_urls, ai_brainstormed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        aiBrainstormed ? 1 : 0,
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

async function handleInventionsUpdate(req: Request): Promise<Response> {
  if (req.method !== "PUT" && req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to edit an invention" }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return Response.json({ error: "Missing invention id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_id FROM inventions WHERE id = ? LIMIT 1",
      args: [id],
    });
    const row = found.rows[0] as { user_id: string } | undefined;
    if (!row) return Response.json({ error: "Invention not found" }, { status: 404 });
    if (row.user_id !== user.id && !user.isAdmin) {
      return Response.json({ error: "Only the inventor or an admin can edit this" }, { status: 403 });
    }

    // Partial update: only the provided fields change. An explicit "" clears
    // an optional field; leaving it out keeps the stored value.
    const sets: string[] = [];
    const args: (string | number | null)[] = [];

    if ("title" in body) {
      const title = strTrim(body.title);
      if (title.length < 5 || title.length > 120) {
        return Response.json({ error: "Title must be 5-120 characters" }, { status: 400 });
      }
      sets.push("title = ?"); args.push(title);
    }
    if ("description" in body) {
      const description = strTrim(body.description);
      if (description.length < 30 || description.length > 3000) {
        return Response.json({ error: "Description must be 30-3000 characters" }, { status: 400 });
      }
      sets.push("description = ?"); args.push(description);
    }
    if ("category" in body) {
      const category = strTrim(body.category);
      if (!CATEGORIES.has(category)) return Response.json({ error: "Invalid category" }, { status: 400 });
      sets.push("category = ?"); args.push(category);
    }
    if ("status" in body) {
      const status = strTrim(body.status);
      if (!STATUSES.has(status)) return Response.json({ error: "Invalid status" }, { status: 400 });
      sets.push("status = ?"); args.push(status);
    }
    if ("location" in body) { sets.push("location = ?"); args.push(strOrNull(body.location, 120)); }
    if ("technical_details" in body) { sets.push("technical_details = ?"); args.push(strOrNull(body.technical_details, 3000)); }
    if ("use_case" in body) { sets.push("use_case = ?"); args.push(strOrNull(body.use_case, 200)); }
    if ("industrial_application" in body) { sets.push("industrial_application = ?"); args.push(strOrNull(body.industrial_application, 200)); }
    if ("patent_status" in body) { sets.push("patent_status = ?"); args.push(strOrNull(body.patent_status, 120)); }
    if ("current_milestone" in body) { sets.push("current_milestone = ?"); args.push(strOrNull(body.current_milestone, 200)); }

    // Media — images arrive as compressed data URLs, video as an https URL.
    if ("cover_image_url" in body) {
      const v = body.cover_image_url;
      const cover = typeof v === "string" && v !== "" && dataUrlOk(v, MAX_DATA_URL)
        ? v
        : (typeof v === "string" && v.startsWith("data:image/") && v.length > MAX_DATA_URL
          ? null /* too big -> handled below */
          : null);
      if (typeof v === "string" && v.startsWith("data:image/") && v.length > MAX_DATA_URL) {
        return Response.json({ error: "Cover image is too large — try a smaller photo" }, { status: 400 });
      }
      sets.push("cover_image_url = ?"); args.push(cover);
    }
    if ("video_url" in body) {
      const v = body.video_url;
      if (typeof v === "string" && v !== "" && !/^https:\/\//.test(v)) {
        return Response.json({ error: "Video link must start with https://" }, { status: 400 });
      }
      sets.push("video_url = ?"); args.push(typeof v === "string" && v !== "" ? v.trim() : null);
    }
    if ("gallery_urls" in body) {
      const list = Array.isArray(body.gallery_urls)
        ? (body.gallery_urls as unknown[]).filter((u) => dataUrlOk(u, MAX_DATA_URL)).map(String).slice(0, 6)
        : [];
      sets.push("gallery_urls = ?"); args.push(list.length ? JSON.stringify(list) : null);
    }

    if (sets.length === 0) {
      return Response.json({ error: "Nothing to update" }, { status: 400 });
    }

    args.push(id);
    await db.execute({
      sql: `UPDATE inventions SET ${sets.join(", ")} WHERE id = ?`,
      args,
    });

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

/* ------------------------------- the network ------------------------------ */
/* Posts published to The Network. Inventions never appear here on their own —
   they only show up when a member explicitly attaches one to their post. */

function rowToNetworkPost(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    body: String(row.body ?? ""),
    image_url: row.image_url ? String(row.image_url) : null,
    video_url: row.video_url ? String(row.video_url) : null,
    invention_id: row.invention_id ? String(row.invention_id) : null,
    created_at: String(row.created_at ?? ""),
    author: {
      display_name: row.author_name ? String(row.author_name) : null,
      username: row.author_username ? String(row.author_username) : null,
      avatar_url: row.author_avatar ? String(row.author_avatar) : null,
    },
    invention: row.invention_title
      ? {
          id: String(row.invention_id),
          title: String(row.invention_title),
          cover_image_url: row.invention_cover ? String(row.invention_cover) : null,
          category: String(row.invention_category ?? "other"),
        }
      : null,
  };
}

async function handleNetworkList(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const url = new URL(req.url);
    const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") ?? "50", 10) || 50, 1), 100);
    const author = url.searchParams.get("author");

    const result = await db.execute({
      sql: `SELECT n.*, p.display_name AS author_name, p.username AS author_username,
                   p.avatar_url AS author_avatar,
                   i.title AS invention_title, i.cover_image_url AS invention_cover,
                   i.category AS invention_category
            FROM network_posts n
            LEFT JOIN profiles p ON p.user_id = n.user_id
            LEFT JOIN inventions i ON i.id = n.invention_id
            ${author ? "WHERE n.user_id = ?" : ""}
            ORDER BY n.created_at DESC LIMIT ?`,
      args: author ? [author, limit] : [limit],
    });

    return Response.json({ posts: result.rows.map((r) => rowToNetworkPost(r as Record<string, unknown>)) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleNetworkCreate(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to post to The Network" }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    const text = strTrim(body.body);
    if (text.length < 2 || text.length > 1500) {
      return Response.json({ error: "Post must be 2-1500 characters" }, { status: 400 });
    }

    const image = dataUrlOk(body.image_url, MAX_DATA_URL) ? String(body.image_url) : null;
    if (typeof body.image_url === "string" && body.image_url.startsWith("data:image/") && body.image_url.length > MAX_DATA_URL) {
      return Response.json({ error: "Photo is too large — try a smaller image" }, { status: 400 });
    }

    // optional video: a chunked device upload (/api/media/<id>), a small
    // data URL (<=4MB) or an https link
    const videoRaw = typeof body.video_url === "string" ? body.video_url.trim() : "";
    let video: string | null = null;
    if (/^data:video\//i.test(videoRaw)) {
      if (videoRaw.length > 4_000_000) {
        return Response.json({ error: "Keep data-URL clips under 3MB — bigger clips use the device upload" }, { status: 400 });
      }
      video = videoRaw;
    } else if (MEDIA_PATH_RE.test(videoRaw)) {
      if (!(await ownedMediaOk(db, videoRaw, user.id, "video"))) {
        return Response.json({ error: "That uploaded clip is not ready or not yours — upload it again" }, { status: 400 });
      }
      video = videoRaw;
    } else if (/^https?:\/\/.+/i.test(videoRaw) && videoRaw.length <= 600) {
      video = videoRaw;
    } else if (videoRaw.length > 0) {
      return Response.json({ error: "Video must be an uploaded clip or an https:// link" }, { status: 400 });
    }

    let inventionId: string | null = null;
    if (typeof body.invention_id === "string" && body.invention_id) {
      const found = await db.execute({
        sql: "SELECT id FROM inventions WHERE id = ? LIMIT 1",
        args: [body.invention_id],
      });
      if (found.rows.length === 0) return Response.json({ error: "Attached invention not found" }, { status: 404 });
      inventionId = body.invention_id;
    }

    const inserted = await db.execute({
      sql: "INSERT INTO network_posts (user_id, body, image_url, invention_id, video_url) VALUES (?, ?, ?, ?, ?) RETURNING id",
      args: [user.id, text, image, inventionId, video],
    });
    const id = String((inserted.rows[0] as { id: string }).id);
    return Response.json({ id }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleNetworkDelete(req: Request): Promise<Response> {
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
    if (!id) return Response.json({ error: "Missing post id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_id FROM network_posts WHERE id = ? LIMIT 1",
      args: [id],
    });
    const row = found.rows[0] as { user_id: string } | undefined;
    if (!row) return Response.json({ error: "Post not found" }, { status: 404 });
    if (row.user_id !== user.id && !user.isAdmin) {
      return Response.json({ error: "Only the author or an admin can delete this post" }, { status: 403 });
    }

    await db.execute({ sql: "DELETE FROM network_posts WHERE id = ?", args: [id] });
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* --------------------- technical explanation permissions ------------------ */
/* The technical explanation is private. A signed-in member asks the inventor
   for permission; the request also opens a private two-person chat on
   The Network so they can talk about how it works. */

async function handleTechRequestCreate(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to ask the inventor for permission" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const inventionId = typeof body?.invention_id === "string" ? body.invention_id : "";
    if (!inventionId) return Response.json({ error: "Missing invention id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_id FROM inventions WHERE id = ? LIMIT 1",
      args: [inventionId],
    });
    const row = found.rows[0] as { user_id: string } | undefined;
    if (!row) return Response.json({ error: "Invention not found" }, { status: 404 });
    if (row.user_id === user.id) {
      return Response.json({ error: "This is your own invention — you already see everything" }, { status: 400 });
    }

    // (Re)open the request — a denied request can be asked again later.
    await db.execute({
      sql: `INSERT INTO tech_requests (invention_id, requester_id, inventor_id, status)
            VALUES (?, ?, ?, 'pending')
            ON CONFLICT(invention_id, requester_id)
            DO UPDATE SET status = 'pending', decided_at = NULL, inventor_id = excluded.inventor_id`,
      args: [inventionId, user.id, row.user_id],
    });

    // The private chat between the requester and the inventor for this invention.
    await db.execute({
      sql: `INSERT INTO chat_threads (invention_id, inventor_id, requester_id)
            VALUES (?, ?, ?)
            ON CONFLICT(invention_id, requester_id) DO NOTHING`,
      args: [inventionId, row.user_id, user.id],
    });

    void notify(db, row.user_id, user.id, "tech_request", inventionId, null);

    const thread = await db.execute({
      sql: "SELECT id FROM chat_threads WHERE invention_id = ? AND requester_id = ? LIMIT 1",
      args: [inventionId, user.id],
    });
    const threadId = thread.rows[0] ? String((thread.rows[0] as { id: string }).id) : null;

    return Response.json({ ok: true, status: "pending", thread_id: threadId }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleTechRequestsList(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const incoming = await db.execute({
      sql: `SELECT r.*, p.display_name AS requester_name, p.username AS requester_username,
                   p.avatar_url AS requester_avatar,
                   i.title AS invention_title, i.cover_image_url AS invention_cover
            FROM tech_requests r
            LEFT JOIN profiles p ON p.user_id = r.requester_id
            LEFT JOIN inventions i ON i.id = r.invention_id
            WHERE r.inventor_id = ?
            ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC
            LIMIT 100`,
      args: [user.id],
    });

    const outgoing = await db.execute({
      sql: `SELECT r.*, i.title AS invention_title, i.cover_image_url AS invention_cover,
                   p.display_name AS inventor_name, p.username AS inventor_username
            FROM tech_requests r
            LEFT JOIN inventions i ON i.id = r.invention_id
            LEFT JOIN profiles p ON p.user_id = r.inventor_id
            WHERE r.requester_id = ?
            ORDER BY r.created_at DESC
            LIMIT 100`,
      args: [user.id],
    });

    const mapIncoming = (row: Record<string, unknown>) => ({
      id: String(row.id),
      invention_id: String(row.invention_id),
      invention_title: row.invention_title ? String(row.invention_title) : "Invention",
      invention_cover: row.invention_cover ? String(row.invention_cover) : null,
      requester_id: String(row.requester_id),
      requester_name: row.requester_name ? String(row.requester_name) : "Member",
      requester_username: row.requester_username ? String(row.requester_username) : null,
      requester_avatar: row.requester_avatar ? String(row.requester_avatar) : null,
      status: String(row.status ?? "pending"),
      created_at: String(row.created_at ?? ""),
    });
    const mapOutgoing = (row: Record<string, unknown>) => ({
      id: String(row.id),
      invention_id: String(row.invention_id),
      invention_title: row.invention_title ? String(row.invention_title) : "Invention",
      invention_cover: row.invention_cover ? String(row.invention_cover) : null,
      inventor_name: row.inventor_name ? String(row.inventor_name) : "Inventor",
      inventor_username: row.inventor_username ? String(row.inventor_username) : null,
      status: String(row.status ?? "pending"),
      created_at: String(row.created_at ?? ""),
    });

    return Response.json({
      incoming: incoming.rows.map((r) => mapIncoming(r as Record<string, unknown>)),
      outgoing: outgoing.rows.map((r) => mapOutgoing(r as Record<string, unknown>)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleTechRequestDecide(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const requestId = typeof body?.request_id === "string" ? body.request_id : "";
    const approve = body?.approve === true;
    if (!requestId) return Response.json({ error: "Missing request id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT inventor_id, status FROM tech_requests WHERE id = ? LIMIT 1",
      args: [requestId],
    });
    const row = found.rows[0] as { inventor_id: string; status: string } | undefined;
    if (!row) return Response.json({ error: "Request not found" }, { status: 404 });
    if (row.inventor_id !== user.id && !user.isAdmin) {
      return Response.json({ error: "Only the inventor can decide on this request" }, { status: 403 });
    }

    await db.execute({
      sql: "UPDATE tech_requests SET status = ?, decided_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
      args: [approve ? "approved" : "denied", requestId],
    });

    return Response.json({ ok: true, status: approve ? "approved" : "denied" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------------------ notifications ----------------------------- */

/** Fire-and-forget notification insert — never blocks or fails the caller. */
async function notify(
  db: ReturnType<typeof getDb>,
  userId: string,
  actorId: string,
  type: string,
  refId: string | null,
  body: string | null,
): Promise<void> {
  if (userId === actorId) return; // never notify yourself about your own action
  try {
    await db.execute({
      sql: "INSERT INTO notifications (user_id, actor_id, type, ref_id, body) VALUES (?, ?, ?, ?, ?)",
      args: [userId, actorId, type, refId, body],
    });
  } catch {
    /* notifications are best-effort */
  }
}

async function handleNotificationsList(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to see notifications" }, { status: 401 });

    const rows = await db.execute({
      sql: `SELECT n.id, n.type, n.ref_id, n.body, n.read, n.created_at,
                   n.actor_id, p.display_name AS actor_name, p.username AS actor_username,
                   p.avatar_url AS actor_avatar
            FROM notifications n
            LEFT JOIN profiles p ON p.user_id = n.actor_id
            WHERE n.user_id = ?
            ORDER BY n.created_at DESC LIMIT 40`,
      args: [user.id],
    });
    const unread = await db.execute({
      sql: "SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0",
      args: [user.id],
    });
    const items = rows.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        type: String(row.type),
        ref_id: row.ref_id ? String(row.ref_id) : null,
        body: row.body ? String(row.body) : null,
        read: Number(row.read) === 1,
        created_at: String(row.created_at ?? ""),
        actor: {
          id: String(row.actor_id ?? ""),
          name: row.actor_name ? String(row.actor_name) : row.actor_username ? String(row.actor_username) : "Member",
          username: row.actor_username ? String(row.actor_username) : null,
          avatar: row.actor_avatar ? String(row.actor_avatar) : null,
        },
      };
    });
    return Response.json({
      items,
      unread: Number((unread.rows[0] as { c: number }).c),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleNotificationsRead(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    const body = await req.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id : null;
    if (id) {
      await db.execute({ sql: "UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?", args: [id, user.id] });
    } else {
      await db.execute({ sql: "UPDATE notifications SET read = 1 WHERE user_id = ?", args: [user.id] });
    }
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------- friends + direct messages (inbox) -------------------- */

/** Everyone connected to you: your followers AND who you follow. Someone
 *  following you lands here automatically — that is the inbox rule. */
async function handleFriendsList(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to see your connections" }, { status: 401 });

    const res = await db.execute({
      sql: `SELECT u.id, p.display_name, p.username, p.avatar_url,
                   EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.following_id = ?) AS follows_me,
                   EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) AS i_follow
            FROM follows f2
            JOIN users u ON (u.id = f2.follower_id AND f2.following_id = ?) OR (u.id = f2.following_id AND f2.follower_id = ?)
            LEFT JOIN profiles p ON p.user_id = u.id
            GROUP BY u.id
            ORDER BY MAX(f2.rowid) DESC
            LIMIT 200`,
      args: [user.id, user.id, user.id, user.id],
    });
    const friends = res.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        name: row.display_name ? String(row.display_name) : row.username ? String(row.username) : "Member",
        username: row.username ? String(row.username) : null,
        avatar: row.avatar_url ? String(row.avatar_url) : null,
        follows_me: Number(row.follows_me) === 1,
        i_follow: Number(row.i_follow) === 1,
      };
    });
    return Response.json({ friends });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** Find-or-create the direct thread with another member. */
async function handleDmsOpen(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to open a chat" }, { status: 401 });
    const body = await req.json().catch(() => null);
    const otherId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!otherId) return Response.json({ error: "Missing user id" }, { status: 400 });
    if (otherId === user.id) return Response.json({ error: "You cannot message yourself" }, { status: 400 });

    const exists = await db.execute({ sql: "SELECT id FROM users WHERE id = ? LIMIT 1", args: [otherId] });
    if (exists.rows.length === 0) return Response.json({ error: "Member not found" }, { status: 404 });

    const [a, b] = [user.id, otherId].sort();
    await db.execute({
      sql: `INSERT INTO dm_threads (user_a_id, user_b_id) VALUES (?, ?)
            ON CONFLICT(user_a_id, user_b_id) DO NOTHING`,
      args: [a, b],
    });
    const found = await db.execute({
      sql: "SELECT id FROM dm_threads WHERE user_a_id = ? AND user_b_id = ? LIMIT 1",
      args: [a, b],
    });
    const threadId = String((found.rows[0] as { id: string }).id);
    const prof = await db.execute({
      sql: "SELECT display_name, username, avatar_url FROM profiles WHERE user_id = ? LIMIT 1",
      args: [otherId],
    });
    const p = (prof.rows[0] ?? {}) as Record<string, unknown>;
    return Response.json({
      thread_id: threadId,
      other: {
        id: otherId,
        name: p.display_name ? String(p.display_name) : p.username ? String(p.username) : "Member",
        avatar: p.avatar_url ? String(p.avatar_url) : null,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** Messages of one direct thread — participants only. */
async function handleDmsMessages(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    const url = new URL(req.url);
    const threadId = url.searchParams.get("thread_id");
    if (!threadId) return Response.json({ error: "Missing thread id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_a_id, user_b_id FROM dm_threads WHERE id = ? LIMIT 1",
      args: [threadId],
    });
    const thread = found.rows[0] as { user_a_id: string; user_b_id: string } | undefined;
    if (!thread) return Response.json({ error: "Conversation not found" }, { status: 404 });
    if (thread.user_a_id !== user.id && thread.user_b_id !== user.id) {
      return Response.json({ error: "This conversation is private" }, { status: 403 });
    }

    const res = await db.execute({
      sql: "SELECT id, sender_id, body, created_at FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 500",
      args: [threadId],
    });
    const messages = res.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        mine: String(row.sender_id) === user.id,
        body: String(row.body ?? ""),
        created_at: String(row.created_at ?? ""),
      };
    });
    return Response.json({ messages });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** Send a direct message inside a dm thread (also used by share-to-member). */
async function handleDmsSend(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to send messages" }, { status: 401 });
    const body = await req.json().catch(() => null);
    const threadId = typeof body?.thread_id === "string" ? body.thread_id : "";
    const text = typeof body?.body === "string" ? body.body.trim() : "";
    if (!threadId) return Response.json({ error: "Missing thread id" }, { status: 400 });
    if (text.length < 1 || text.length > 2000) {
      return Response.json({ error: "Message must be 1-2000 characters" }, { status: 400 });
    }

    const found = await db.execute({
      sql: "SELECT user_a_id, user_b_id FROM dm_threads WHERE id = ? LIMIT 1",
      args: [threadId],
    });
    const thread = found.rows[0] as { user_a_id: string; user_b_id: string } | undefined;
    if (!thread) return Response.json({ error: "Conversation not found" }, { status: 404 });
    if (thread.user_a_id !== user.id && thread.user_b_id !== user.id) {
      return Response.json({ error: "This conversation is private" }, { status: 403 });
    }
    const recipient = thread.user_a_id === user.id ? thread.user_b_id : thread.user_a_id;

    const inserted = await db.execute({
      sql: "INSERT INTO chat_messages (thread_id, sender_id, body) VALUES (?, ?, ?) RETURNING id, created_at",
      args: [threadId, user.id, text],
    });
    const msg = inserted.rows[0] as { id: string; created_at: string };
    await db.execute({
      sql: "UPDATE dm_threads SET last_message_at = ? WHERE id = ?",
      args: [msg.created_at, threadId],
    });
    void notify(db, recipient, user.id, "message", threadId, text.slice(0, 140));

    return Response.json({ id: msg.id, created_at: msg.created_at }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* --------------------------- private chat (2 people) ---------------------- */

async function handleChatsList(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const result = await db.execute({
      sql: `SELECT t.*,
                   i.title AS invention_title, i.cover_image_url AS invention_cover,
                   ip.display_name AS inventor_name, ip.username AS inventor_username, ip.avatar_url AS inventor_avatar,
                   rp.display_name AS requester_name, rp.username AS requester_username, rp.avatar_url AS requester_avatar,
                   (SELECT body FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
                   (SELECT sender_id FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_sender,
                   (SELECT COUNT(*) FROM chat_messages m WHERE m.thread_id = t.id) AS message_count
            FROM chat_threads t
            LEFT JOIN inventions i ON i.id = t.invention_id
            LEFT JOIN profiles ip ON ip.user_id = t.inventor_id
            LEFT JOIN profiles rp ON rp.user_id = t.requester_id
            WHERE t.inventor_id = ? OR t.requester_id = ?
            ORDER BY COALESCE(t.last_message_at, t.created_at) DESC
            LIMIT 100`,
      args: [user.id, user.id],
    });

    const threads = result.rows.map((r) => {
      const row = r as Record<string, unknown>;
      const amInventor = String(row.inventor_id) === user.id;
      const otherName = amInventor
        ? (row.requester_name ? String(row.requester_name) : "Member")
        : (row.inventor_name ? String(row.inventor_name) : "Inventor");
      const otherUsername = amInventor
        ? (row.requester_username ? String(row.requester_username) : null)
        : (row.inventor_username ? String(row.inventor_username) : null);
      const otherAvatar = amInventor
        ? (row.requester_avatar ? String(row.requester_avatar) : null)
        : (row.inventor_avatar ? String(row.inventor_avatar) : null);
      return {
        id: String(row.id),
        invention_id: String(row.invention_id),
        invention_title: row.invention_title ? String(row.invention_title) : "Invention",
        invention_cover: row.invention_cover ? String(row.invention_cover) : null,
        other_name: otherName,
        other_username: otherUsername,
        other_avatar: otherAvatar,
        am_inventor: amInventor,
        last_body: row.last_body ? String(row.last_body) : null,
        last_sender_id: row.last_sender ? String(row.last_sender) : null,
        message_count: Number(row.message_count ?? 0),
        last_message_at: row.last_message_at ? String(row.last_message_at) : null,
        created_at: String(row.created_at ?? ""),
      };
    });

    return Response.json({ threads });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleChatsMessages(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const url = new URL(req.url);
    const threadId = url.searchParams.get("thread_id");
    if (!threadId) return Response.json({ error: "Missing thread id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT inventor_id, requester_id FROM chat_threads WHERE id = ? LIMIT 1",
      args: [threadId],
    });
    const thread = found.rows[0] as { inventor_id: string; requester_id: string } | undefined;
    if (!thread) return Response.json({ error: "Conversation not found" }, { status: 404 });
    if (thread.inventor_id !== user.id && thread.requester_id !== user.id) {
      return Response.json({ error: "This conversation is private" }, { status: 403 });
    }

    const result = await db.execute({
      sql: `SELECT m.*, p.display_name AS sender_name
            FROM chat_messages m
            LEFT JOIN profiles p ON p.user_id = m.sender_id
            WHERE m.thread_id = ?
            ORDER BY m.created_at ASC
            LIMIT 300`,
      args: [threadId],
    });

    const messages = result.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        sender_id: String(row.sender_id),
        sender_name: row.sender_name ? String(row.sender_name) : null,
        body: String(row.body ?? ""),
        created_at: String(row.created_at ?? ""),
        mine: String(row.sender_id) === user.id,
      };
    });

    return Response.json({ messages });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleChatsSend(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const threadId = typeof body?.thread_id === "string" ? body.thread_id : "";
    const text = strTrim(body?.body);
    if (!threadId) return Response.json({ error: "Missing thread id" }, { status: 400 });
    if (text.length < 1 || text.length > 2000) {
      return Response.json({ error: "Message must be 1-2000 characters" }, { status: 400 });
    }

    const found = await db.execute({
      sql: "SELECT inventor_id, requester_id FROM chat_threads WHERE id = ? LIMIT 1",
      args: [threadId],
    });
    const thread = found.rows[0] as { inventor_id: string; requester_id: string } | undefined;
    if (!thread) return Response.json({ error: "Conversation not found" }, { status: 404 });
    if (thread.inventor_id !== user.id && thread.requester_id !== user.id) {
      return Response.json({ error: "This conversation is private" }, { status: 403 });
    }

    const inserted = await db.execute({
      sql: "INSERT INTO chat_messages (thread_id, sender_id, body) VALUES (?, ?, ?) RETURNING id, created_at",
      args: [threadId, user.id, text],
    });
    const msgRow = inserted.rows[0] as { id: string; created_at: string };

    await db.execute({
      sql: "UPDATE chat_threads SET last_message_at = ? WHERE id = ?",
      args: [msgRow.created_at, threadId],
    });

    void notify(db, thread.inventor_id === user.id ? thread.requester_id : thread.inventor_id, user.id, "message", threadId, text.slice(0, 140));

    return Response.json({ id: msgRow.id, created_at: msgRow.created_at }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------------------- AI brainstorm ---------------------------- */

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "for", "with", "that", "this", "these", "those",
  "i", "want", "to", "in", "on", "of", "is", "are", "was", "were", "be", "been", "it",
  "my", "me", "we", "our", "you", "your", "have", "has", "had", "can", "could", "should",
  "would", "will", "idea", "device", "tool", "thing", "something", "invent", "invention",
  "make", "build", "create", "help", "helps", "like", "about", "thinking", "into", "from",
]);

const CATEGORY_HINTS: [string, string[]][] = [
  ["clean_energy", ["solar", "energy", "battery", "power", "wind", "electric", "charging", "grid", "fuel"]],
  ["biotech", ["bio", "dna", "gene", "medical", "plant", "soil", "lab", "enzyme", "cell"]],
  ["health_tech", ["health", "patient", "medicine", "medication", "elderly", "doctor", "therapy", "fitness", "sleep", "care"]],
  ["ai_software", ["ai", "app", "software", "algorithm", "machine", "learning", "data", "robot", "automation", "code"]],
  ["agriculture", ["farm", "crop", "agriculture", "harvest", "irrigation", "livestock", "greenhouse", "seed"]],
  ["transportation", ["car", "vehicle", "drone", "traffic", "transport", "delivery", "logistics", "bike"]],
  ["infrastructure", ["bridge", "building", "construction", "city", "water", "road", "sensor", "network", "housing"]],
  ["consumer_goods", ["kitchen", "home", "packaging", "clothing", "wearable", "toy", "furniture", "gadget", "kids"]],
];

function pickCategory(text: string): string {
  const lower = text.toLowerCase();
  let best = "other";
  let bestScore = 0;
  for (const [cat, words] of CATEGORY_HINTS) {
    let score = 0;
    for (const w of words) if (lower.includes(w)) score++;
    if (score > bestScore) { bestScore = score; best = cat; }
  }
  return best;
}

function keywordsOf(text: string, max = 8): string[] {
  const words = text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/);
  const seen: string[] = [];
  for (const w of words) {
    if (w.length < 3 || STOPWORDS.has(w) || seen.includes(w)) continue;
    seen.push(w);
    if (seen.length >= max) break;
  }
  return seen;
}

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/* -------- member card: the public account page data ----------------------- */
/* GET /api/member-get?id=<user id> — everything the /inventor/:userId page
 * shows: profile fields plus invention / post / spark counts and the
 * follower graph, in one call. Public: no session needed. */
async function handleMemberGet(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const url = new URL(req.url);
    const id = (url.searchParams.get("id") ?? "").trim();
    if (!id) return Response.json({ error: "Missing member id" }, { status: 400 });

    const profile = await db.execute({
      sql: `SELECT user_id, username, display_name, company, bio, location,
                   website, twitter, whatsapp, avatar_url, created_at
            FROM profiles WHERE user_id = ? LIMIT 1`,
      args: [id],
    });
    if (profile.rows.length === 0) return Response.json({ error: "Member not found" }, { status: 404 });
    const p = profile.rows[0] as Record<string, unknown>;

    const [inventions, posts, sparks, followers, following] = await Promise.all([
      db.execute({ sql: "SELECT COUNT(*) AS c FROM inventions WHERE user_id = ? AND hidden = 0", args: [id] }),
      db.execute({ sql: "SELECT COUNT(*) AS c FROM network_posts WHERE user_id = ? AND hidden = 0", args: [id] }),
      db.execute({ sql: "SELECT COUNT(*) AS c FROM spark_posts WHERE user_id = ?", args: [id] }),
      db.execute({ sql: "SELECT COUNT(*) AS c FROM follows WHERE following_id = ?", args: [id] }),
      db.execute({ sql: "SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?", args: [id] }),
    ]);
    const countOf = (r: unknown[]) => Number((r[0] as { c: number }).c);

    const member = {
      user_id: String(p.user_id),
      username: p.username ? String(p.username) : null,
      display_name: p.display_name ? String(p.display_name) : null,
      company: p.company ? String(p.company) : null,
      bio: p.bio ? String(p.bio) : null,
      location: p.location ? String(p.location) : null,
      website: p.website ? String(p.website) : null,
      twitter: p.twitter ? String(p.twitter) : null,
      whatsapp: p.whatsapp ? String(p.whatsapp) : null,
      avatar_url: p.avatar_url ? String(p.avatar_url) : null,
      member_since: String(p.created_at ?? ""),
      counts: {
        inventions: countOf(inventions.rows),
        posts: countOf(posts.rows),
        sparks: countOf(sparks.rows),
        followers: countOf(followers.rows),
        following: countOf(following.rows),
      },
    };

    return Response.json({ member });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------- AI: status + the real-model hookup ------------------------------ */
/* One key wired in Vercel (HF_TOKEN / HUGGINGFACE_API_KEY / AI_API_KEY)
 * switches the whole site's brainstorm to a real model. Never exposed to the
 * browser — only this fact is public: GET /api/ai-status. */
function aiConfigured(): { token: string | null; model: string } {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || process.env.AI_API_KEY || null;
  // A 70B-class model produces genuinely useful engineering concepts; the
  // old 8B default answered in vague generalities ("it's stupid").
  const model = strTrim(process.env.AI_MODEL ?? "") || "meta-llama/Llama-3.3-70B-Instruct";
  return { token, model };
}

async function handleAiStatus(): Promise<Response> {
  const { token, model } = aiConfigured();
  return Response.json({
    configured: !!token,
    provider: "huggingface-router",
    model,
  });
}

/* Ask the model for a strict JSON concept. Returns a result object that says
 * WHY it failed when it fails — the page must be able to tell the inventor
 * the model call went wrong instead of silently serving the template. */
async function aiConcept(idea: string): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const { token, model } = aiConfigured();
  if (!token) return { ok: false, error: "no-key" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const system = [
      "You are a product-engineering brainstorm assistant for an inventor community.",
      "Answer with ONE JSON object, no prose, no code fences, with exactly these keys:",
      "headline (short title), category (one of: clean_energy, biotech, infrastructure, consumer_goods, agriculture, health_tech, ai_software, transportation, other),",
      "pitch (2 sentences), problem (2 sentences), solution (2 sentences),",
      "how_it_works (array of 4 strings, each one step), key_features (array of 5 short strings),",
      "components (array of 5 hardware/software parts), challenges (array of 3 strings),",
      "next_steps (array of 4 strings), questions (array of 3 strings for the inventor).",
      "Base every answer on the inventor's idea text.",
    ].join(" ");

    const res = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          {
            role: "user",
            // the variation stamp forces genuinely different output every tap
            // instead of the same concept with a new title
            content: `[variation ${Date.now()}-${Math.floor(Math.random() * 1e6)}] ${idea.slice(0, 600)}`,
          },
        ],
        max_tokens: 1400,
        temperature: 0.9,
        top_p: 0.95,
      }),
    });
    if (!res.ok) {
      let detail = `model HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } | string };
        const m = typeof errJson.error === "string" ? errJson.error : errJson.error?.message;
        if (m) detail = m.slice(0, 160);
      } catch {
        /* keep the HTTP-code reason */
      }
      return { ok: false, error: detail };
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content ?? "";
    const cleaned = text.replace(/```[a-z]*\n?/gi, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) return { ok: false, error: "model answer had no JSON object" };
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    const empty = (what: string) => ({ ok: false as const, error: `model left ${what} empty or malformed` });

    // accept only well-formed fields; anything else falls back to template
    const stringOk = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
    const listOk = (v: unknown, min: number, max: number) =>
      Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => typeof x === "string" && x.trim());

    const checked: Record<string, unknown> = {};
    if (stringOk(parsed.headline, 120)) checked.headline = parsed.headline;
    if (stringOk(parsed.pitch, 600)) checked.pitch = parsed.pitch;
    if (stringOk(parsed.problem, 800)) checked.problem = parsed.problem;
    if (stringOk(parsed.solution, 800)) checked.solution = parsed.solution;
    if (typeof parsed.category === "string" && CATEGORIES.has(parsed.category)) checked.category = parsed.category;
    if (listOk(parsed.how_it_works, 2, 8)) checked.how_it_works = parsed.how_it_works;
    if (listOk(parsed.key_features, 2, 10)) checked.key_features = parsed.key_features;
    if (listOk(parsed.components, 2, 10)) checked.components = parsed.components;
    if (listOk(parsed.challenges, 1, 8)) checked.challenges = parsed.challenges;
    if (listOk(parsed.next_steps, 2, 8)) checked.next_steps = parsed.next_steps;
    if (listOk(parsed.questions, 1, 8)) checked.questions = parsed.questions;

    // only trust the model when it produced the essentials
    if (!("headline" in checked) || !("pitch" in checked) || !("problem" in checked)) return empty("the essentials");
    return { ok: true, data: checked };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown error";
    return { ok: false, error: /aborted|abort/i.test(msg) ? "model timed out after 20s" : msg.slice(0, 160) };
  } finally {
    clearTimeout(timer);
  }
}

async function handleBrainstorm(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const body = await req.json().catch(() => null);
    const idea = strTrim(body?.idea);
    if (idea.length < 4 || idea.length > 600) {
      return Response.json({ error: "Describe your idea in 4-600 characters" }, { status: 400 });
    }

    const kws = keywordsOf(idea);
    const subject = kws.slice(0, 3).join(" ") || "your idea";
    const focus = kws[0] ? cap(kws[0]) : "the idea";
    const second = kws[1] ? cap(kws[1]) : null;
    const category = pickCategory(idea);

    const concept = {
      headline: `Smart ${focus}${second ? ` + ${second}` : ""} system`,
      category,
      pitch: `A ${category === "other" ? "practical" : category.replace(/_/g, " ")} invention that uses ${kws.slice(0, 2).join(" and ") || "smart sensing"} to make ${subject} simpler, safer and cheaper for everyday people.`,
      problem: `Today, ${subject} still depends on manual attention and guesswork. People lose time, money or safety because existing solutions are either too expensive, too complex, or built for institutions instead of real users.`,
      solution: `A focused device-plus-service built around ${subject}: sense the situation, decide with simple on-board intelligence, and act automatically — while keeping every step visible to the owner in one clear app view.`,
      how_it_works: [
        `Sense: compact sensors watch the ${kws[0] ?? "key"} condition continuously (${kws.slice(0, 3).join(", ") || "environment, usage, context"}).`,
        `Decide: a small rules engine + pattern memory compares the readings with healthy baselines and spots the moment attention is needed.`,
        `Act: the device responds on its own — adjust, alert, or lock — and logs what it did, so the user always stays in control.`,
        `Learn: every interaction feeds back into the baseline, so the system gets more personal and more accurate each week.`,
      ],
      key_features: [
        `Automatic ${kws[0] ?? "condition"} monitoring with zero setup`,
        `Instant alerts before small problems become expensive ones`,
        `Simple companion view — one screen, plain language, no training`,
        `Works offline; syncs when a connection is available`,
        `Open accessory mount so the community can extend it`,
      ],
      components: [
        "Microcontroller (ESP32-class) with low-power sleep",
        `Sensor set matched to ${kws[0] ?? "the target"} condition`,
        "Small actuator or relay for automatic response",
        "BLE / Wi-Fi module for the companion view",
        "Rechargeable cell with months of runtime",
      ],
      challenges: [
        `Keeping sensor accuracy honest across real-world ${kws[0] ?? "conditions"} — calibrate against a trusted reference.`,
        "Power budget: aggressive sleep scheduling beats a bigger battery.",
        "Trust: users must be able to see why the device acted, not just that it acted.",
      ],
      next_steps: [
        "Write the one-sentence promise of the product and test it on five people.",
        "Prototype the sensing loop alone — prove the detection before adding features.",
        "Log a week of real readings; use the log to tune the alert thresholds.",
        "Post the prototype on Invenity and invite feedback from the network.",
      ],
      questions: [
        `Who exactly hits this problem weekly — and what do they do today instead?`,
        `What moment of failure is most painful: missing the event, acting too late, or the cost of attention?`,
        `Would users pay for the hardware once, a subscription, or both — and why?`,
      ],
    };

    // If a real model is wired in (server-side key), let it refine the
    // concept; the template above stays as the fallback for every field.
    // When the model call fails, the response says WHY (ai_error) so the
    // page can be honest instead of showing "connected" over a template.
    const ai = await aiConcept(idea);
    let engine: "ai" | "template" = "template";
    let aiError: string | null = null;
    if (ai.ok) {
      for (const [k, v] of Object.entries(ai.data)) {
        (concept as Record<string, unknown>)[k] = v;
      }
      engine = "ai";
    } else {
      const { token } = aiConfigured();
      if (token) aiError = ai.error; // only report failures when a key is wired in
    }

    return Response.json({ concept, engine, ai_error: aiError });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------- chunked media uploads (device clips) ----------------- */
/* Device videos are bigger than one request body is allowed to be, so the
   client slices the file into ~2.4MB base64 chunks:
     POST /api/media-begin  { mime, size, chunks }  -> { id }
     POST /api/media-chunk  { id, index, data }     -> { ok, received }
     POST /api/media-finish { id }                  -> { url: /api/media/:id }
     GET  /api/media/:id                            -> bytes (Range supported)
   The GET serves slices straight out of media_chunks, so seeking a 60MB
   clip never loads more than a couple of chunks into memory. */

const MAX_MEDIA_BYTES = 200_000_000; // 200MB per upload (feed posts cap at 100MB)
const MAX_MEDIA_CHUNKS = 110;
const MEDIA_CHUNK_BASE64_CAP = 4_400_000; // base64 text length per chunk
const MEDIA_PATH_RE = /^\/api\/media\/[0-9a-f-]{16,64}$/i;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

type MediaRow = {
  id: string; user_id: string; mime: string;
  bytes: number; chunks: number; chunk_bytes: number; status: string;
};

async function mediaRow(db: Awaited<ReturnType<typeof getDb>>, id: string): Promise<MediaRow | null> {
  const found = await db.execute({
    sql: "SELECT id, user_id, mime, bytes, chunks, chunk_bytes, status FROM media_objects WHERE id = ? LIMIT 1",
    args: [id],
  });
  return (found.rows[0] as MediaRow | undefined) ?? null;
}

/** A same-origin /api/media/<id> clip that is ready and owned by this user. */
async function ownedMediaOk(
  db: Awaited<ReturnType<typeof getDb>>,
  url: string,
  userId: string,
  want: "video" | "image",
): Promise<boolean> {
  if (!MEDIA_PATH_RE.test(url)) return false;
  const row = await mediaRow(db, url.slice("/api/media/".length));
  if (!row || row.status !== "ready") return false;
  if (row.user_id !== userId) return false;
  return row.mime.toLowerCase().startsWith(`${want}/`);
}

async function handleMediaBegin(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const mime = strTrim(body?.mime).toLowerCase();
    const size = Number(body?.size);
    const chunks = Number(body?.chunks);
    if (!/^(video|image)\//.test(mime) || mime.length > 60) {
      return Response.json({ error: "Only video or image uploads are supported" }, { status: 400 });
    }
    if (!Number.isFinite(size) || size < 1 || size > MAX_MEDIA_BYTES) {
      return Response.json({ error: "Clips can be up to 60MB" }, { status: 400 });
    }
    if (!Number.isInteger(chunks) || chunks < 1 || chunks > MAX_MEDIA_CHUNKS) {
      return Response.json({ error: "Upload plan is invalid — retry" }, { status: 400 });
    }
    const chunkBytes = Math.ceil(size / chunks);
    if (chunkBytes * 1.4 + 200 > MEDIA_CHUNK_BASE64_CAP) {
      return Response.json({ error: "Upload plan is invalid — retry" }, { status: 400 });
    }

    const inserted = await db.execute({
      sql: "INSERT INTO media_objects (user_id, mime, bytes, chunks, chunk_bytes) VALUES (?, ?, ?, ?, ?) RETURNING id",
      args: [user.id, mime, Math.round(size), chunks, chunkBytes],
    });
    const id = String((inserted.rows[0] as { id: string }).id);
    return Response.json({ id }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleMediaChunk(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const id = strTrim(body?.id);
    const index = Number(body?.index);
    const data = typeof body?.data === "string" ? body.data : "";
    const row = id ? await mediaRow(db, id) : null;
    if (!row) return Response.json({ error: "Unknown upload — start again" }, { status: 404 });
    if (row.user_id !== user.id) return Response.json({ error: "This upload belongs to another member" }, { status: 403 });
    if (row.status !== "uploading") return Response.json({ error: "This upload is already finished" }, { status: 409 });
    if (!Number.isInteger(index) || index < 0 || index >= row.chunks) {
      return Response.json({ error: "Chunk index out of range" }, { status: 400 });
    }
    if (!data || data.length > MEDIA_CHUNK_BASE64_CAP || !BASE64_RE.test(data)) {
      return Response.json({ error: "Chunk payload is not a valid base64 slice" }, { status: 400 });
    }
    await db.execute({
      sql: "INSERT INTO media_chunks (media_id, idx, data) VALUES (?, ?, ?) ON CONFLICT(media_id, idx) DO UPDATE SET data = excluded.data",
      args: [row.id, index, data],
    });
    const counted = await db.execute({
      sql: "SELECT COUNT(*) AS n FROM media_chunks WHERE media_id = ?",
      args: [row.id],
    });
    const received = Number((counted.rows[0] as { n: number }).n);
    return Response.json({ ok: true, received });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleMediaFinish(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const id = strTrim(body?.id);
    const row = id ? await mediaRow(db, id) : null;
    if (!row) return Response.json({ error: "Unknown upload — start again" }, { status: 404 });
    if (row.user_id !== user.id) return Response.json({ error: "This upload belongs to another member" }, { status: 403 });
    if (row.status === "ready") return Response.json({ url: `/api/media/${row.id}` });

    const counted = await db.execute({
      sql: "SELECT COUNT(*) AS n FROM media_chunks WHERE media_id = ?",
      args: [row.id],
    });
    const received = Number((counted.rows[0] as { n: number }).n);
    if (received !== row.chunks) {
      return Response.json({ error: `Upload incomplete — ${received}/${row.chunks} parts received` }, { status: 409 });
    }
    await db.execute({ sql: "UPDATE media_objects SET status = 'ready' WHERE id = ?", args: [row.id] });
    return Response.json({ url: `/api/media/${row.id}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleMediaGet(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    const { pathname } = new URL(req.url);
    const id = pathname.replace(/^\/api\/media\//, "").replace(/\/+$/, "");
    if (!/^[0-9a-f-]{16,64}$/i.test(id)) {
      return Response.json({ error: "Unknown media" }, { status: 404 });
    }
    const row = await mediaRow(db, id);
    if (!row || row.status !== "ready") {
      return Response.json({ error: "Unknown media" }, { status: 404 });
    }

    const total = row.bytes;
    const cb = row.chunk_bytes;
    const baseHeaders: Record<string, string> = {
      "Content-Type": row.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: `"media-${row.id}"`,
    };

    // parse Range: bytes=start-end | bytes=start- | bytes=-suffix
    const range = req.headers.get("range");
    let start = 0;
    let end = total - 1;
    let partial = false;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] !== "" || m[2] !== "")) {
        if (m[1] === "") {
          const suffix = Math.min(Number(m[2]), total);
          if (suffix <= 0) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
          start = total - suffix;
          end = total - 1;
        } else {
          start = Number(m[1]);
          end = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
        }
        if (start >= total || (m[2] !== "" && end < start)) {
          return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
        }
        partial = true;
      }
    }

    const first = Math.floor(start / cb);
    const last = Math.floor(end / cb);
    const rows = await db.execute({
      sql: "SELECT idx, data FROM media_chunks WHERE media_id = ? AND idx BETWEEN ? AND ? ORDER BY idx",
      args: [row.id, first, last],
    });
    const buf = Buffer.concat(
      rows.rows
        .map((r) => ({ idx: Number((r as { idx: number }).idx), data: String((r as { data: string }).data) }))
        .sort((a, b) => a.idx - b.idx)
        .map((r) => Buffer.from(r.data, "base64")),
    );
    const slice = buf.subarray(start - first * cb, end - first * cb + 1);
    const body: Uint8Array = new Uint8Array(slice);
    const headers: Record<string, string> = {
      ...baseHeaders,
      "Content-Length": String(body.byteLength),
    };
    if (partial) headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
    if (req.method === "HEAD") return new Response(null, { status: partial ? 206 : 200, headers });
    return new Response(body, { status: partial ? 206 : 200, headers });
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
  "inventions-update": handleInventionsUpdate,
  "inventions-delete": handleInventionsDelete,
  "votes-list": handleVotesList,
  "votes-create": handleVotesCreate,
  "profiles-get": handleProfilesGet,
  "profiles-update": handleProfilesUpdate,
  "admin-overview": handleAdminOverview,
  "admin-role": handleAdminRole,
  "network-list": handleNetworkList,
  "network-create": handleNetworkCreate,
  "network-delete": handleNetworkDelete,
  "tech-request-create": handleTechRequestCreate,
  "tech-requests-list": handleTechRequestsList,
  "tech-request-decide": handleTechRequestDecide,
  "chats-list": handleChatsList,
  "chats-messages": handleChatsMessages,
  "chats-send": handleChatsSend,
  "notifications-list": handleNotificationsList,
  "notifications-read": handleNotificationsRead,
  "friends-list": handleFriendsList,
  "dms-open": handleDmsOpen,
  "dms-messages": handleDmsMessages,
  "dms-send": handleDmsSend,
  brainstorm: handleBrainstorm,
  "member-get": handleMemberGet,
  "ai-status": handleAiStatus,
  "media-begin": handleMediaBegin,
  "media-chunk": handleMediaChunk,
  "media-finish": handleMediaFinish,
};

async function handler(req: Request): Promise<Response> {
  try {
    const { pathname } = new URL(req.url);
    const path = pathname.replace(/^\/api\//, "").replace(/\/+$/, "");
    const route = routes[path];
    if (route) return await route(req);
    // dynamic route: /api/media/:id — the assembled chunked upload
    if (/^media\/[0-9a-f-]{16,64}$/i.test(path)) return await handleMediaGet(req);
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
