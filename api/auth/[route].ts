// ---------------------------------------------------------------------------
// Auth sub-router: /api/auth/signup | login | logout | me
//
// Why a second file? Vercel built the root optional catch-all
// (api/[[...path]].ts) as a SINGLE-segment dynamic route, so multi-segment
// paths like /api/auth/signup never reached it (platform-level 404).
// This file gives /api/auth/* its own dynamic segment, which Vercel
// matches reliably. Handler bodies are identical to the root catch-all.
// ---------------------------------------------------------------------------

import { getDb } from "../_lib/db.js";
import {
  hashPassword,
  verifyPassword,
  hashToken,
  createSession,
  getSessionUser,
} from "../_lib/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
    return Response.json({ user });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

const routes: Record<string, (req: Request) => Promise<Response>> = {
  signup: handleAuthSignup,
  login: handleAuthLogin,
  logout: handleAuthLogout,
  me: handleAuthMe,
};

async function handler(req: Request): Promise<Response> {
  try {
    const { pathname } = new URL(req.url);
    const path = pathname.replace(/^\/api\/auth\/?/, "").replace(/\/+$/, "");
    const route = routes[path];
    if (route) return await route(req);
    const available = Object.keys(routes).map((k) => `/api/auth/${k}`).join(", ");
    return Response.json(
      { error: `Unknown endpoint: /api/auth/${path}. Available: ${available}` },
      { status: 404 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: handler };
