// ---------------------------------------------------------------------------
// Auth + control sub-router: /api/auth/<name>
//
// Why this file? Vercel built the root optional catch-all
// (api/[[...path]].ts) as a SINGLE-segment dynamic route, so multi-segment
// paths like /api/auth/login never reached it (platform-level 404).
// This file gives /api/auth/* its own dynamic segment, which Vercel
// matches reliably.
//
// It now carries the whole account + admin-control surface, so the big
// catch-all stays untouched:
//   /api/auth/signup | login | logout | me
//   /api/auth/password-change
//   /api/auth/likes-toggle | /api/auth/likes-summary | /api/auth/follow-toggle
//   /api/auth/slides-get | /api/auth/slides-set
//   /api/auth/admin-ban | /api/auth/admin-moderate | /api/auth/admin-extra
//   /api/auth/spark-list | /api/auth/spark-create | /api/auth/spark-delete
//   /api/auth/spark-comments | /api/auth/spark-comment | /api/auth/spark-comment-delete
//   /api/auth/spark-recipients | /api/auth/spark-share
//
// The admin controller account is seeded by ensureTables(): a REAL member
// with email `admin`, the admin role, and the password from
// ADMIN_DEFAULT_PASSWORD (env). It signs in on the normal sign-in page.
// ---------------------------------------------------------------------------

import { getDb } from "../_lib/db.js";
import { ensureTables, adminDefaultPassword } from "../_lib/tables.js";
import {
  hashPassword,
  verifyPassword,
  hashToken,
  bearerToken,
  createSession,
  getSessionUser,
} from "../_lib/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_DATA_URL = 200_000; // ~200KB compressed image data URL
const SLIDE_IMAGE_MAX = 300_000; // ~300KB data URL per live-preview slide
const SLIDE_COUNT_MAX = 6;

/* ------------------------------ shared helpers --------------------------- */

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function strOrNull(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

function dataUrlOk(v: unknown, maxBytes: number): boolean {
  return typeof v === "string" && v.startsWith("data:image/") && v.length <= maxBytes;
}

/* -------------------------------- auth ------------------------------------ */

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
    // Bootstrap the schema (and the seeded admin controller account)
    await ensureTables(db);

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
    // Bootstrap the schema (and the seeded admin controller account) so the
    // email `admin` exists before the first login attempt.
    await ensureTables(db);

    const found = await db.execute({
      sql: "SELECT id, email, password_hash, banned FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });
    const row = found.rows[0] as { id: string; email: string; password_hash: string; banned: number | null } | undefined;
    if (!row || !verifyPassword(password, row.password_hash)) {
      return Response.json({ error: "Incorrect email or password. Please try again." }, { status: 401 });
    }
    if (Number(row.banned ?? 0) === 1) {
      return Response.json({ error: "This account has been banned by an administrator." }, { status: 403 });
    }

    const roles = await db.execute({
      sql: "SELECT role FROM user_roles WHERE user_id = ? AND role = 'admin' LIMIT 1",
      args: [row.id],
    });
    const profile = await db.execute({
      sql: "SELECT display_name, username, avatar_url FROM profiles WHERE user_id = ? LIMIT 1",
      args: [row.id],
    });
    const p = (profile.rows[0] ?? {}) as { display_name: string | null; username: string | null; avatar_url: string | null };
    const displayName = p.display_name ?? null;

    const { token } = await createSession(db, row.id);
    const isAdmin = roles.rows.length > 0;
    // The admin is told (and the UI enforces) a password change while the
    // seeded default is still active. Regular members set their own password
    // at signup, so the flag is admin-only.
    let mustChangePassword = false;
    if (isAdmin) {
      try {
        mustChangePassword = verifyPassword(adminDefaultPassword(), row.password_hash);
      } catch {
        mustChangePassword = false;
      }
    }
    return Response.json({
      token,
      must_change_password: mustChangePassword,
      user: {
        id: row.id,
        email: row.email,
        displayName,
        username: p.username ?? null,
        avatar_url: p.avatar_url ?? null,
        isAdmin,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleAuthLogout(req: Request): Promise<Response> {
  try {
    const token = req.headers.get("authorization") ?? "";
    const m = token.match(/^Bearer\s+(.+)$/i);
    if (m) {
      const db = getDb();
      await db.execute({ sql: "DELETE FROM sessions WHERE token_hash = ?", args: [hashToken(m[1].trim())] });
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
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
    // hydrate the profile photo + handle so the avatar shows everywhere
    let username: string | null = null;
    let avatar_url: string | null = null;
    try {
      const prof = await db.execute({
        sql: "SELECT username, avatar_url FROM profiles WHERE user_id = ? LIMIT 1",
        args: [user.id],
      });
      const p = (prof.rows[0] ?? {}) as { username: string | null; avatar_url: string | null };
      username = p.username ?? null;
      avatar_url = p.avatar_url ?? null;
    } catch {
      /* avatar stays empty */
    }
    let mustChangePassword = false;
    if (user.isAdmin) {
      try {
        const pw = await db.execute({
          sql: "SELECT password_hash FROM users WHERE id = ? LIMIT 1",
          args: [user.id],
        });
        const pwRow = pw.rows[0] as { password_hash: string } | undefined;
        if (pwRow) mustChangePassword = verifyPassword(adminDefaultPassword(), pwRow.password_hash);
      } catch {
        mustChangePassword = false;
      }
    }
    return Response.json({ user: { ...user, username, avatar_url }, must_change_password: mustChangePassword });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ----------------------------- password change ---------------------------- */
/* Works for every signed-in member - including the admin controller account
   (the admin changes the `admin` password right here). The current session
   survives; every other device is signed out. */

async function handlePasswordChange(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const currentPassword = String(body?.current_password ?? "");
    const newPassword = String(body?.new_password ?? "");

    if (newPassword.length < 8 || newPassword.length > 72 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return Response.json({ error: "New password must be at least 8 characters with letters and numbers" }, { status: 400 });
    }

    const found = await db.execute({
      sql: "SELECT password_hash FROM users WHERE id = ? LIMIT 1",
      args: [user.id],
    });
    const row = found.rows[0] as { password_hash: string } | undefined;
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return Response.json({ error: "Current password is incorrect" }, { status: 401 });
    }

    await db.execute({
      sql: "UPDATE users SET password_hash = ? WHERE id = ?",
      args: [hashPassword(newPassword), user.id],
    });

    // Keep THIS session, sign out every other device
    const token = bearerToken(req);
    if (token) {
      await db.execute({
        sql: "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
        args: [user.id, hashToken(token)],
      });
    }

    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ---------------------------------- social -------------------------------- */

async function handleLikesToggle(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to like posts" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const postId = typeof body?.post_id === "string" ? body.post_id : "";
    if (!postId) return Response.json({ error: "Missing post id" }, { status: 400 });

    // The id can point at a network post or a Spark reel clip — the same
    // heart button serves both feeds.
    const found = await db.execute({
      sql: "SELECT id FROM network_posts WHERE id = ? LIMIT 1",
      args: [postId],
    });
    let kind: "post" | "spark" | null = found.rows.length > 0 ? "post" : null;
    if (!kind) {
      const spark = await db.execute({
        sql: "SELECT id FROM spark_posts WHERE id = ? LIMIT 1",
        args: [postId],
      });
      if (spark.rows.length > 0) kind = "spark";
    }
    if (!kind) return Response.json({ error: "Post not found" }, { status: 404 });
    const likeTable = kind === "spark" ? "spark_likes" : "post_likes";
    const likeColumn = kind === "spark" ? "spark_id" : "post_id";

    const liked = await db.execute({
      sql: `SELECT id FROM ${likeTable} WHERE user_id = ? AND ${likeColumn} = ? LIMIT 1`,
      args: [user.id, postId],
    });
    if (liked.rows.length > 0) {
      await db.execute({
        sql: `DELETE FROM ${likeTable} WHERE user_id = ? AND ${likeColumn} = ?`,
        args: [user.id, postId],
      });
    } else {
      await db.execute({
        sql: `INSERT INTO ${likeTable} (user_id, ${likeColumn}) VALUES (?, ?)`,
        args: [user.id, postId],
      });
      // tell the author their post got love (best-effort, never self)
      const authorRes = await db.execute({
        sql: kind === "spark"
          ? "SELECT user_id FROM spark_posts WHERE id = ? LIMIT 1"
          : "SELECT user_id FROM network_posts WHERE id = ? LIMIT 1",
        args: [postId],
      });
      const authorId = authorRes.rows[0] ? String((authorRes.rows[0] as { user_id: string }).user_id) : null;
      if (authorId && authorId !== user.id) {
        try {
          await db.execute({
            sql: "INSERT INTO notifications (user_id, actor_id, type, ref_id) VALUES (?, ?, ?, ?)",
            args: [authorId, user.id, kind === "spark" ? "spark_like" : "post_like", postId],
          });
        } catch {
          /* best-effort */
        }
      }
    }

    const count = await db.execute({
      sql: `SELECT COUNT(*) AS c FROM ${likeTable} WHERE ${likeColumn} = ?`,
      args: [postId],
    });
    return Response.json({ liked: liked.rows.length === 0, count: Number((count.rows[0] as { c: number }).c) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** One call hydrates the feed: like counts for the posts, which of them the
 *  viewer already liked, and which post authors the viewer already follows. */
async function handleLikesSummary(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const url = new URL(req.url);
    const postIds = (url.searchParams.get("posts") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 120);
    const authorIds = (url.searchParams.get("authors") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 120);

    const likes: Record<string, number> = {};
    let liked: string[] = [];
    let following: string[] = [];

    if (postIds.length > 0) {
      const placeholders = postIds.map(() => "?").join(",");
      const counts = await db.execute({
        sql: `SELECT post_id, COUNT(*) AS c FROM post_likes WHERE post_id IN (${placeholders}) GROUP BY post_id`,
        args: postIds,
      });
      for (const r of counts.rows) {
        const row = r as { post_id: string; c: number };
        likes[String(row.post_id)] = Number(row.c);
      }
      const sparkCounts = await db.execute({
        sql: `SELECT spark_id AS post_id, COUNT(*) AS c FROM spark_likes WHERE spark_id IN (${placeholders}) GROUP BY spark_id`,
        args: postIds,
      });
      for (const r of sparkCounts.rows) {
        const row = r as { post_id: string; c: number };
        likes[String(row.post_id)] = Number(row.c);
      }
    }

    const viewer = await getSessionUser(db, req).catch(() => null);
    if (viewer) {
      if (postIds.length > 0) {
        const placeholders = postIds.map(() => "?").join(",");
        const mine = await db.execute({
          sql: `SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (${placeholders})`,
          args: [viewer.id, ...postIds],
        });
        liked = mine.rows.map((r) => String((r as { post_id: string }).post_id));
        const mineSparks = await db.execute({
          sql: `SELECT spark_id FROM spark_likes WHERE user_id = ? AND spark_id IN (${placeholders})`,
          args: [viewer.id, ...postIds],
        });
        liked = [...liked, ...mineSparks.rows.map((r) => String((r as { spark_id: string }).spark_id))];
      }
      if (authorIds.length > 0) {
        const placeholders = authorIds.map(() => "?").join(",");
        const myFollows = await db.execute({
          sql: `SELECT following_id FROM follows WHERE follower_id = ? AND following_id IN (${placeholders})`,
          args: [viewer.id, ...authorIds],
        });
        following = myFollows.rows.map((r) => String((r as { following_id: string }).following_id));
      }
    }

    return Response.json({ likes, liked, following });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleFollowToggle(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to follow inventors" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const targetId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!targetId) return Response.json({ error: "Missing user id" }, { status: 400 });
    if (targetId === user.id) {
      return Response.json({ error: "You cannot follow yourself" }, { status: 400 });
    }

    const found = await db.execute({
      sql: "SELECT id FROM users WHERE id = ? LIMIT 1",
      args: [targetId],
    });
    if (found.rows.length === 0) return Response.json({ error: "Member not found" }, { status: 404 });

    const existing = await db.execute({
      sql: "SELECT id FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1",
      args: [user.id, targetId],
    });
    if (existing.rows.length > 0) {
      await db.execute({
        sql: "DELETE FROM follows WHERE follower_id = ? AND following_id = ?",
        args: [user.id, targetId],
      });
    } else {
      await db.execute({
        sql: "INSERT INTO follows (follower_id, following_id) VALUES (?, ?)",
        args: [user.id, targetId],
      });
      // the follow IS the inbox handshake: the new connection sees the
      // notification and both members find each other in their inbox now
      try {
        await db.execute({
          sql: "INSERT INTO notifications (user_id, actor_id, type, ref_id) VALUES (?, ?, 'follow', ?)",
          args: [targetId, user.id, user.id],
        });
      } catch {
        /* best-effort */
      }
    }

    const count = await db.execute({
      sql: "SELECT COUNT(*) AS c FROM follows WHERE following_id = ?",
      args: [targetId],
    });
    return Response.json({ following: existing.rows.length === 0, followers: Number((count.rows[0] as { c: number }).c) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------------- live-preview slides (admin) -------------------- */
/* The home-page live preview runs on slides the admin controls: each slide is
   a real image (data URL) with its sentence printed inside the animation.
   Stored in site_settings under `deck_slides`; empty array = built-in default. */

async function readSlides(db: ReturnType<typeof getDb>): Promise<unknown[] | null> {
  const row = await db.execute({
    sql: "SELECT value FROM site_settings WHERE key = 'deck_slides' LIMIT 1",
  });
  const value = (row.rows[0] as { value?: string } | undefined)?.value;
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function handleSlidesGet(): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);
    const raw = await readSlides(db);
    if (!raw) return Response.json({ slides: null });
    const slides = raw
      .map((s) => {
        const o = (s ?? {}) as Record<string, unknown>;
        return {
          image: typeof o.image === "string" ? o.image : "",
          title: typeof o.title === "string" ? o.title.slice(0, 80) : "",
          desc: typeof o.desc === "string" ? o.desc.slice(0, 160) : "",
          tag: typeof o.tag === "string" ? o.tag.slice(0, 24) : "",
          to: typeof o.to === "string" && o.to.startsWith("/") ? o.to.slice(0, 120) : "/browse",
        };
      })
      .filter((s) => s.image);
    return Response.json({ slides: slides.length > 0 ? slides : null });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleSlidesSet(req: Request): Promise<Response> {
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
    const input = Array.isArray(body?.slides) ? (body.slides as unknown[]) : null;
    if (!input) return Response.json({ error: "Invalid slides payload" }, { status: 400 });
    if (input.length > SLIDE_COUNT_MAX) {
      return Response.json({ error: `At most ${SLIDE_COUNT_MAX} slides` }, { status: 400 });
    }

    const slides = input.map((s) => {
      const o = (s ?? {}) as Record<string, unknown>;
      return {
        image: typeof o.image === "string" ? o.image : "",
        title: strTrim(o.title).slice(0, 80),
        desc: strTrim(o.desc).slice(0, 160),
        tag: strTrim(o.tag).slice(0, 24),
        to: typeof o.to === "string" && o.to.startsWith("/") ? o.to.slice(0, 120) : "/browse",
      };
    });
    for (const s of slides) {
      if (!dataUrlOk(s.image, SLIDE_IMAGE_MAX)) {
        return Response.json({ error: "Every slide needs an image under ~300KB (use the compressed picker)" }, { status: 400 });
      }
    }

    if (slides.length === 0) {
      await db.execute({ sql: "DELETE FROM site_settings WHERE key = 'deck_slides'" });
      return Response.json({ ok: true, slides: null });
    }

    await db.execute({
      sql: "INSERT INTO site_settings (key, value) VALUES ('deck_slides', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: [JSON.stringify(slides)],
    });
    return Response.json({ ok: true, slides });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------------- admin control: ban + moderate ------------------ */

async function handleAdminBan(req: Request): Promise<Response> {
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
    const ban = body?.ban !== false; // default: ban
    if (!targetId) return Response.json({ error: "Missing user_id" }, { status: 400 });
    if (targetId === user.id) {
      return Response.json({ error: "You cannot ban yourself" }, { status: 400 });
    }

    const found = await db.execute({
      sql: "SELECT email FROM users WHERE id = ? LIMIT 1",
      args: [targetId],
    });
    const target = found.rows[0] as { email: string } | undefined;
    if (!target) return Response.json({ error: "Member not found" }, { status: 404 });
    if (target.email === "admin") {
      return Response.json({ error: "The controller account cannot be banned" }, { status: 400 });
    }

    if (ban) {
      await db.execute({ sql: "UPDATE users SET banned = 1 WHERE id = ?", args: [targetId] });
      // Kill every session - the member is signed out everywhere immediately
      await db.execute({ sql: "DELETE FROM sessions WHERE user_id = ?", args: [targetId] });
    } else {
      await db.execute({ sql: "UPDATE users SET banned = 0 WHERE id = ?", args: [targetId] });
    }

    return Response.json({ ok: true, banned: ban });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* One endpoint for every admin moderation move:
   - delete an invention or a network post outright
   - clear the video off an invention, or the photo off a post */
async function handleAdminModerate(req: Request): Promise<Response> {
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
    const type = body?.type === "invention" || body?.type === "post" || body?.type === "spark" ? body.type : "";
    const id = typeof body?.id === "string" ? body.id : "";
    const action = ["delete", "clear_video"].includes(String(body?.action)) ? String(body.action) : "";
    if (!type || !id || !action) {
      return Response.json({ error: "Invalid moderation request" }, { status: 400 });
    }

    if (type === "invention") {
      const found = await db.execute({ sql: "SELECT id FROM inventions WHERE id = ? LIMIT 1", args: [id] });
      if (found.rows.length === 0) return Response.json({ error: "Invention not found" }, { status: 404 });
      if (action === "delete") {
        await db.execute({ sql: "DELETE FROM inventions WHERE id = ?", args: [id] });
        await db.execute({ sql: "DELETE FROM votes WHERE invention_id = ? OR opponent_id = ?", args: [id, id] });
      } else {
        // clear_video - remove the video from the invention
        await db.execute({ sql: "UPDATE inventions SET video_url = NULL WHERE id = ?", args: [id] });
      }
    } else if (type === "spark") {
      // A spark IS a video, so both actions end the row: "delete" removes the
      // clip from the reel outright; "clear_video" means the same thing here.
      const found = await db.execute({ sql: "SELECT id FROM spark_posts WHERE id = ? LIMIT 1", args: [id] });
      if (found.rows.length === 0) return Response.json({ error: "Spark not found" }, { status: 404 });
      await db.execute({ sql: "DELETE FROM spark_posts WHERE id = ?", args: [id] });
    } else {
      const found = await db.execute({ sql: "SELECT id FROM network_posts WHERE id = ? LIMIT 1", args: [id] });
      if (found.rows.length === 0) return Response.json({ error: "Post not found" }, { status: 404 });
      if (action === "delete") {
        await db.execute({ sql: "DELETE FROM network_posts WHERE id = ?", args: [id] });
        await db.execute({ sql: "DELETE FROM post_likes WHERE post_id = ?", args: [id] });
      } else {
        // clear_video - for posts this means removing the attached photo
        await db.execute({ sql: "UPDATE network_posts SET image_url = NULL WHERE id = ?", args: [id] });
      }
    }

    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** The full controller view of the site: members (with ban state), inventions
 *  (with media flags), network posts (with like counts) - one call. */
async function handleAdminExtra(req: Request): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    if (!user.isAdmin) return Response.json({ error: "Admins only" }, { status: 403 });

    const [profilesRes, rolesRes, inventionsRes, postsRes, sparksRes] = await Promise.all([
      db.execute(`
        SELECT p.user_id, p.username, p.display_name, p.avatar_url,
               u.email, u.created_at, u.banned,
               (SELECT COUNT(*) FROM inventions i WHERE i.user_id = p.user_id) AS invention_count
        FROM profiles p
        LEFT JOIN users u ON u.id = p.user_id
        ORDER BY u.created_at DESC
        LIMIT 500
      `),
      db.execute("SELECT user_id FROM user_roles WHERE role = 'admin'"),
      db.execute(`
        SELECT id, user_id, title, category, created_at, video_url, cover_image_url
        FROM inventions ORDER BY created_at DESC LIMIT 200
      `),
      db.execute(`
        SELECT n.id, n.user_id, n.body, n.image_url, n.created_at,
               p.display_name AS author_name, p.username AS author_username,
               (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = n.id) AS like_count
        FROM network_posts n
        LEFT JOIN profiles p ON p.user_id = n.user_id
        ORDER BY n.created_at DESC LIMIT 200
      `),
      db.execute(`
        SELECT s.id, s.user_id, s.title, s.video_url, s.created_at,
               p.display_name AS author_name, p.username AS author_username
        FROM spark_posts s
        LEFT JOIN profiles p ON p.user_id = s.user_id
        ORDER BY s.created_at DESC LIMIT 200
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
        banned: Number(row.banned ?? 0) === 1,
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
        has_video: !!row.video_url,
        has_image: !!row.cover_image_url,
      };
    });

    const posts = postsRes.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        body: String(row.body ?? "").slice(0, 200),
        image_url: row.image_url ? String(row.image_url) : null,
        created_at: String(row.created_at ?? ""),
        like_count: Number(row.like_count ?? 0),
        author_name: row.author_name ? String(row.author_name) : null,
        author_username: row.author_username ? String(row.author_username) : null,
      };
    });

    const spark_posts = sparksRes.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        title: String(row.title ?? ""),
        video_url: String(row.video_url ?? ""),
        created_at: String(row.created_at ?? ""),
        author_name: row.author_name ? String(row.author_name) : null,
        author_username: row.author_username ? String(row.author_username) : null,
      };
    });

    return Response.json({
      members,
      inventions,
      posts,
      spark_posts,
      totals: {
        members: members.length,
        inventions: inventions.length,
        admins: adminIds.size,
        posts: posts.length,
        spark_posts: spark_posts.length,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* ------------------------------- spark reel ------------------------------- */
/* Demo video clips members post straight to the Spark reel — no invention
   row needed. The list is public (it feeds the home page reel and the Spark
   page); posting needs a session; removal is for the owner or an admin. */

/* A chunked device upload (/api/media/:id) is valid for a spark only when
 * the row exists, is finished, belongs to the caller and is video or image. */
const MEDIA_PATH_RE = /^\/api\/media\/[0-9a-f-]{16,64}$/i;

async function ownedMediaOk(
  db: ReturnType<typeof getDb>,
  url: string,
  userId: string,
): Promise<boolean> {
  if (!MEDIA_PATH_RE.test(url)) return false;
  const row = await db.execute({
    sql: "SELECT user_id, mime, status FROM media_objects WHERE id = ? LIMIT 1",
    args: [url.slice("/api/media/".length)],
  });
  const r = row.rows[0] as { user_id: string; mime: string; status: string } | undefined;
  if (!r || r.status !== "ready") return false;
  if (r.user_id !== userId) return false;
  return /^(video|image)\//i.test(r.mime);
}

async function handleSparkList(): Promise<Response> {
  try {
    const db = getDb();
    await ensureTables(db);

    const result = await db.execute(`
      SELECT s.id, s.user_id, s.video_url, s.title, s.caption, s.created_at,
             p.display_name AS author_name, p.username AS author_username,
             p.avatar_url AS author_avatar,
             (SELECT COUNT(*) FROM spark_comments c WHERE c.spark_id = s.id) AS comment_count
      FROM spark_posts s
      LEFT JOIN profiles p ON p.user_id = s.user_id
      ORDER BY s.created_at DESC
      LIMIT 100
    `);

    const posts = result.rows.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        video_url: String(row.video_url ?? ""),
        title: String(row.title ?? ""),
        caption: row.caption ? String(row.caption) : null,
        created_at: String(row.created_at ?? ""),
        comment_count: Number(row.comment_count ?? 0),
        author: {
          display_name: row.author_name ? String(row.author_name) : null,
          username: row.author_username ? String(row.author_username) : null,
          avatar_url: row.author_avatar ? String(row.author_avatar) : null,
        },
      };
    });

    return Response.json({ posts });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleSparkCreate(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to add a video to the Spark" }, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid request body" }, { status: 400 });

    // Four accepted shapes: an https link, a compressed photo data URL
    // (<=200KB), a device video data URL (<=4MB after base64) or a finished
    // chunked device upload (/api/media/:id, up to 60MB).
    const videoUrl = strTrim(body.video_url);
    const isImage = /^data:image\//i.test(videoUrl);
    const isVideo = /^data:video\//i.test(videoUrl);
    const isLink = /^https?:\/\/.+/i.test(videoUrl) && videoUrl.length <= 600;
    const sizeOk = isImage ? videoUrl.length <= 200_000 : isVideo ? videoUrl.length <= 4_000_000 : false;
    let isUpload = false;
    if (!isLink && !sizeOk && MEDIA_PATH_RE.test(videoUrl)) {
      if (!(await ownedMediaOk(db, videoUrl, user.id))) {
        return Response.json(
          { error: "That uploaded clip is not ready or not yours — upload it again" },
          { status: 400 }
        );
      }
      isUpload = true;
    }
    if (!(isLink || sizeOk || isUpload)) {
      return Response.json(
        { error: "Upload a video or photo from your device, or paste an https:// link" },
        { status: 400 }
      );
    }
    const title = strTrim(body.title);
    if (title.length < 2 || title.length > 120) {
      return Response.json({ error: "Give the spark a short title (2-120 characters)" }, { status: 400 });
    }
    const caption = strOrNull(body.caption, 300);

    const inserted = await db.execute({
      sql: "INSERT INTO spark_posts (user_id, video_url, title, caption) VALUES (?, ?, ?, ?) RETURNING id",
      args: [user.id, videoUrl, title, caption],
    });
    const id = String((inserted.rows[0] as { id: string }).id);
    return Response.json({ id }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleSparkDelete(req: Request): Promise<Response> {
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
    if (!id) return Response.json({ error: "Missing spark id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_id FROM spark_posts WHERE id = ? LIMIT 1",
      args: [id],
    });
    const row = found.rows[0] as { user_id: string } | undefined;
    if (!row) return Response.json({ error: "Spark not found" }, { status: 404 });
    if (row.user_id !== user.id && !user.isAdmin) {
      return Response.json({ error: "Only the author or an admin can remove this spark" }, { status: 403 });
    }

    await db.execute({ sql: "DELETE FROM spark_posts WHERE id = ?", args: [id] });
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------- Clip comments: public read, signed-in write ---------------------- */
/* Comments on reel clips. The list is public (the reel is public); posting
   needs a session; the author or an admin can remove a comment. The clip's
   owner gets a bell notification for every new comment. */
function sparkCommentRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    spark_id: String(row.spark_id),
    user_id: String(row.user_id),
    body: String(row.body ?? ""),
    created_at: String(row.created_at ?? ""),
    author: {
      display_name: row.author_name ? String(row.author_name) : null,
      username: row.author_username ? String(row.author_username) : null,
      avatar_url: row.author_avatar ? String(row.author_avatar) : null,
    },
  };
}

async function handleSparkComments(req: Request): Promise<Response> {
  if (req.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const url = new URL(req.url);
    const sparkId = (url.searchParams.get("spark_id") ?? "").trim();
    if (!sparkId) return Response.json({ error: "Missing spark id" }, { status: 400 });

    const result = await db.execute({
      sql: `SELECT c.id, c.spark_id, c.user_id, c.body, c.created_at,
                   p.display_name AS author_name, p.username AS author_username,
                   p.avatar_url AS author_avatar
            FROM spark_comments c
            LEFT JOIN profiles p ON p.user_id = c.user_id
            WHERE c.spark_id = ?
            ORDER BY c.created_at DESC
            LIMIT 200`,
      args: [sparkId],
    });

    return Response.json({
      comments: result.rows.map((r) => sparkCommentRow(r as Record<string, unknown>)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleSparkCommentCreate(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to comment" }, { status: 401 });

    const payload = await req.json().catch(() => null);
    const sparkId = typeof payload?.spark_id === "string" ? payload.spark_id : "";
    const text = typeof payload?.body === "string" ? payload.body.trim() : "";
    if (!sparkId) return Response.json({ error: "Missing spark id" }, { status: 400 });
    if (text.length < 1 || text.length > 500) {
      return Response.json({ error: "Comments are 1-500 characters" }, { status: 400 });
    }

    const spark = await db.execute({
      sql: "SELECT id, user_id FROM spark_posts WHERE id = ? LIMIT 1",
      args: [sparkId],
    });
    const sparkRow = spark.rows[0] as { id: string; user_id: string } | undefined;
    if (!sparkRow) return Response.json({ error: "Spark not found" }, { status: 404 });

    const inserted = await db.execute({
      sql: "INSERT INTO spark_comments (spark_id, user_id, body) VALUES (?, ?, ?) RETURNING id, created_at",
      args: [sparkId, user.id, text],
    });
    const row = inserted.rows[0] as { id: string; created_at: string };

    // Bell notification for the clip's owner (best effort, never self).
    if (sparkRow.user_id !== user.id) {
      try {
        await db.execute({
          sql: "INSERT INTO notifications (user_id, actor_id, type, ref_id, body) VALUES (?, ?, 'spark_comment', ?, ?)",
          args: [sparkRow.user_id, user.id, sparkId, text.slice(0, 140)],
        });
      } catch {
        /* notifications are best-effort */
      }
    }

    // Respond with the joined shape the UI renders.
    const profile = await db.execute({
      sql: "SELECT display_name, username, avatar_url FROM profiles WHERE user_id = ? LIMIT 1",
      args: [user.id],
    });
    const p = (profile.rows[0] ?? {}) as Record<string, unknown>;
    return Response.json(
      {
        comment: {
          id: String(row.id),
          spark_id: sparkId,
          user_id: user.id,
          body: text,
          created_at: String(row.created_at),
          author: {
            display_name: p.display_name ? String(p.display_name) : null,
            username: p.username ? String(p.username) : null,
            avatar_url: p.avatar_url ? String(p.avatar_url) : null,
          },
        },
      },
      { status: 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleSparkCommentDelete(req: Request): Promise<Response> {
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
    if (!id) return Response.json({ error: "Missing comment id" }, { status: 400 });

    const found = await db.execute({
      sql: "SELECT user_id FROM spark_comments WHERE id = ? LIMIT 1",
      args: [id],
    });
    const row = found.rows[0] as { user_id: string } | undefined;
    if (!row) return Response.json({ error: "Comment not found" }, { status: 404 });
    if (row.user_id !== user.id && !user.isAdmin) {
      return Response.json({ error: "Only the author or an admin can remove this comment" }, { status: 403 });
    }

    await db.execute({ sql: "DELETE FROM spark_comments WHERE id = ?", args: [id] });
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------- Spark send: recipients = followed members you chat with -------- */
/* The send-to sheet on the Spark reel. The only people a spark can be sent
 * to are members the viewer already follows AND already shares a chat thread
 * with — the inner circle, exactly as the product promises. */
async function handleSparkRecipients(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to send sparks" }, { status: 401 });

    // every thread the viewer participates in -> the other member
    const threads = await db.execute({
      sql: `SELECT id,
                   CASE WHEN inventor_id = ? THEN requester_id ELSE inventor_id END AS other_id
            FROM chat_threads
            WHERE inventor_id = ? OR requester_id = ?`,
      args: [user.id, user.id, user.id],
    });
    const seen = new Set<string>();
    const candidates: { thread_id: string; other_id: string }[] = [];
    for (const r of threads.rows) {
      const row = r as { id: string; other_id: string };
      const otherId = String(row.other_id ?? "");
      if (!otherId || otherId === user.id || seen.has(otherId)) continue;
      seen.add(otherId);
      candidates.push({ thread_id: String(row.id), other_id: otherId });
    }

    // keep only the ones the viewer follows
    let followings: Set<string> = new Set();
    if (candidates.length > 0) {
      const ids = candidates.map((c) => c.other_id);
      const placeholders = ids.map(() => "?").join(",");
      const res = await db.execute({
        sql: `SELECT following_id FROM follows WHERE follower_id = ? AND following_id IN (${placeholders})`,
        args: [user.id, ...ids],
      });
      followings = new Set(res.rows.map((r) => String((r as { following_id: string }).following_id)));
    }
    const circle = candidates.filter((c) => followings.has(c.other_id));

    // hydrate the profile info
    const profiles = new Map<string, { display_name: string | null; username: string | null; avatar_url: string | null }>();
    if (circle.length > 0) {
      const ids = circle.map((c) => c.other_id);
      const placeholders = ids.map(() => "?").join(",");
      const res = await db.execute({
        sql: `SELECT user_id, display_name, username, avatar_url FROM profiles WHERE user_id IN (${placeholders})`,
        args: ids,
      });
      for (const r of res.rows) {
        const row = r as Record<string, unknown>;
        profiles.set(String(row.user_id), {
          display_name: row.display_name ? String(row.display_name) : null,
          username: row.username ? String(row.username) : null,
          avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        });
      }
    }

    const recipients = circle.map((c) => ({
      user_id: c.other_id,
      thread_id: c.thread_id,
      display_name: profiles.get(c.other_id)?.display_name ?? "Inventor",
      username: profiles.get(c.other_id)?.username ?? null,
      avatar_url: profiles.get(c.other_id)?.avatar_url ?? null,
    }));

    return Response.json({ recipients });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* Send one spark into an existing chat thread — a chat message carrying the
 * deep link straight to that clip. */
async function handleSparkShare(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    const db = getDb();
    await ensureTables(db);

    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in to send sparks" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const sparkId = typeof body?.spark_id === "string" ? body.spark_id : "";
    const threadId = typeof body?.thread_id === "string" ? body.thread_id : "";
    if (!sparkId || !threadId) return Response.json({ error: "Missing spark or thread id" }, { status: 400 });

    const spark = await db.execute({
      sql: "SELECT id, title, user_id FROM spark_posts WHERE id = ? LIMIT 1",
      args: [sparkId],
    });
    if (spark.rows.length === 0) return Response.json({ error: "Spark not found" }, { status: 404 });
    const sparkRow = spark.rows[0] as { title: string; user_id: string };

    const thread = await db.execute({
      sql: "SELECT id, inventor_id, requester_id FROM chat_threads WHERE id = ? LIMIT 1",
      args: [threadId],
    });
    if (thread.rows.length === 0) return Response.json({ error: "Chat not found" }, { status: 404 });
    const t = thread.rows[0] as { inventor_id: string; requester_id: string };
    if (t.inventor_id !== user.id && t.requester_id !== user.id) {
      return Response.json({ error: "That chat is not yours" }, { status: 403 });
    }

    const origin = new URL(req.url).origin;
    const title = sparkRow.title ? String(sparkRow.title) : "a spark";
    const message = `A showcase clip for you: "${title}" — ${origin}/network/spark?i=${sparkId}`;

    const inserted = await db.execute({
      sql: "INSERT INTO chat_messages (thread_id, sender_id, body) VALUES (?, ?, ?) RETURNING id, created_at",
      args: [threadId, user.id, message],
    });
    const createdAt = String((inserted.rows[0] as { created_at: string }).created_at);
    await db.execute({
      sql: "UPDATE chat_threads SET last_message_at = ? WHERE id = ?",
      args: [createdAt, threadId],
    });

    return Response.json({ sent: true }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------------------------------- routing -------------------------------- */

const routes: Record<string, (req: Request) => Promise<Response>> = {
  signup: handleAuthSignup,
  login: handleAuthLogin,
  logout: handleAuthLogout,
  me: handleAuthMe,
  "password-change": handlePasswordChange,
  "likes-toggle": handleLikesToggle,
  "likes-summary": handleLikesSummary,
  "follow-toggle": handleFollowToggle,
  "slides-get": handleSlidesGet,
  "slides-set": handleSlidesSet,
  "admin-ban": handleAdminBan,
  "admin-moderate": handleAdminModerate,
  "admin-extra": handleAdminExtra,
  "spark-list": handleSparkList,
  "spark-create": handleSparkCreate,
  "spark-delete": handleSparkDelete,
  "spark-comments": handleSparkComments,
  "spark-comment": handleSparkCommentCreate,
  "spark-comment-delete": handleSparkCommentDelete,
  "spark-recipients": handleSparkRecipients,
  "spark-share": handleSparkShare,
};

async function handler(req: Request): Promise<Response> {
  try {
    const { pathname } = new URL(req.url);
    const path = pathname.replace(/^\/api\/auth\/?/, "").replace(/\/+$/, "");
    const route = routes[path];
    if (route) return await route(req);
    // No endpoint enumeration: unknown paths get a plain 404 with no route list
    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: handler };
