// ---------------------------------------------------------------------------
// Per-inventor AI usage accounting — the numbers behind the "AI usage" card
// on the profile page, and the (very generous) monthly limit that guards the
// shared AI key from runaway loops.
//
// The table is created lazily on first use (CREATE TABLE IF NOT EXISTS), so
// no migration script or manual step is needed on Turso — the first AI call
// or the first profile visit simply makes sure it is there.
//
// One row per user per month (YYYY-MM). Tokens are the engine's own estimate
// (estimateTokens in ai.ts: prompt + answer, ≈4 chars/token), because the
// providers report usage in different shapes. The limit is deliberately
// ENORMOUS — it exists only so an endless automated loop cannot silently
// burn the key forever; a normal inventor will never see it. Override it
// without a redeploy of code via AI_MONTHLY_TOKEN_LIMIT in Vercel env vars.
// ---------------------------------------------------------------------------

import type { Client } from "@libsql/client/web";

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function monthlyTokenLimit(): number {
  const raw = Number(strTrim(process.env.AI_MONTHLY_TOKEN_LIMIT));
  // 100M tokens/month by default — deliberately enormous ("very long limit"):
  // hundreds of heavy brainstorm sessions a day never come close, and the
  // guard only trips for a runaway automated loop. Override any time via
  // AI_MONTHLY_TOKEN_LIMIT in Vercel env vars.
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 100_000_000;
}

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

let usageTableReady = false;

async function ensureUsageTable(db: Client): Promise<void> {
  if (usageTableReady) return;
  await db.execute({
    sql: `CREATE TABLE IF NOT EXISTS ai_usage (
      user_id TEXT NOT NULL,
      month TEXT NOT NULL,
      tokens INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      PRIMARY KEY (user_id, month)
    )`,
  });
  usageTableReady = true;
}

/** Add to this month's counter for the user. Best-effort by the callers: a
 * failed metering write must never fail the AI answer itself. */
export async function recordAiUsage(db: Client, userId: string, tokens: number): Promise<void> {
  const amount = Math.max(0, Math.min(Math.round(tokens), 120_000));
  if (!amount) return;
  await ensureUsageTable(db);
  await db.execute({
    sql: `INSERT INTO ai_usage (user_id, month, tokens, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id, month) DO UPDATE
          SET tokens = tokens + excluded.tokens, updated_at = excluded.updated_at`,
    args: [userId, currentMonth(), amount, new Date().toISOString()],
  });
}

export interface AiUsage {
  month: string;
  used: number;
  limit: number;
  remaining: number;
  pct: number;
  limitReached: boolean;
}

export async function getAiUsage(db: Client, userId: string): Promise<AiUsage> {
  const month = currentMonth();
  const limit = monthlyTokenLimit();
  let used = 0;
  try {
    await ensureUsageTable(db);
    const res = await db.execute({
      sql: "SELECT tokens FROM ai_usage WHERE user_id = ? AND month = ? LIMIT 1",
      args: [userId, month],
    });
    const row = res.rows[0] as { tokens?: number | string } | undefined;
    used = Math.max(0, Number(row?.tokens ?? 0) || 0);
  } catch {
    used = 0; // a missing/unreadable counter must never block the AI itself
  }
  const remaining = Math.max(0, limit - used);
  return {
    month,
    used,
    limit,
    remaining,
    pct: Math.min(100, Math.round((used / limit) * 1000) / 10),
    limitReached: used >= limit,
  };
}

/* ---------------- AI usage events (the admin report) ----------------------
 * One row per AI call: who, what kind, did it succeed, and a rough token
 * cost. NO conversation content is ever stored — this is metering, not
 * logging; the table exists so the controller can see HOW the network uses
 * the AI (the "report" command in chat and the dashboard graph) without
 * reading anyone's ideas. Lazily created like ai_usage above. */

let eventsTableReady = false;

async function ensureEventsTable(db: Client): Promise<void> {
  if (eventsTableReady) return;
  await db.execute({
    sql: `CREATE TABLE IF NOT EXISTS ai_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      ok INTEGER NOT NULL DEFAULT 1,
      tokens INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
  });
  eventsTableReady = true;
}

/** kinds: "report" = structured brainstorm report, "chat" = conversation
 * turn, "report_cmd" = the admin's "report" command in chat. Best-effort
 * by the callers: a failed telemetry write must never fail the answer. */
export async function recordAiEvent(
  db: Client,
  userId: string,
  kind: "report" | "chat" | "report_cmd",
  ok: 0 | 1,
  tokens: number,
): Promise<void> {
  try {
    await ensureEventsTable(db);
    await db.execute({
      sql: `INSERT INTO ai_events (user_id, kind, ok, tokens, created_at)
            VALUES (?, ?, ?, ?, ?)`,
      args: [userId, kind, ok, Math.max(0, Math.min(Math.round(tokens), 120_000)), new Date().toISOString()],
    });
  } catch {
    /* telemetry must never break the AI */
  }
}

export interface AiUsageDayPoint {
  day: string;
  calls: number;
  tokens: number;
  fails: number;
}

export interface AiUsageTopUser {
  user_id: string;
  label: string;
  calls: number;
  tokens: number;
  last_seen: string;
}

export interface AiUsageOverview {
  month: string;
  limit: number;
  totals: {
    calls: number;
    tokens: number;
    fails: number;
    activeUsers: number;
    reportCalls: number;
    chatCalls: number;
    reportCmdCalls: number;
    monthTokens: number;
    monthUsers: number;
  };
  byDay: AiUsageDayPoint[];
  topUsers: AiUsageTopUser[];
}

/** Aggregates for the controller: this month's totals, the last 14 days as
 * a graph series, and the top inventors by calls this month. Every query is
 * wrapped so a missing table simply reads as "no usage yet". */
export async function aiUsageOverview(db: Client): Promise<AiUsageOverview> {
  const month = currentMonth();
  const monthStart = `${month}-01T00:00:00.000Z`;
  const since = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sinceStart = `${since}T00:00:00.000Z`;

  const totals = {
    calls: 0, tokens: 0, fails: 0, activeUsers: 0,
    reportCalls: 0, chatCalls: 0, reportCmdCalls: 0,
    monthTokens: 0, monthUsers: 0,
  };
  const byDay: AiUsageDayPoint[] = [];
  const topUsers: AiUsageTopUser[] = [];

  try {
    await ensureEventsTable(db);

    const tRes = await db.execute({
      sql: `SELECT COUNT(*) AS calls,
                   COALESCE(SUM(tokens), 0) AS tokens,
                   COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS fails,
                   COUNT(DISTINCT user_id) AS active_users,
                   COALESCE(SUM(CASE WHEN kind = 'report' THEN 1 ELSE 0 END), 0) AS report_calls,
                   COALESCE(SUM(CASE WHEN kind = 'chat' THEN 1 ELSE 0 END), 0) AS chat_calls,
                   COALESCE(SUM(CASE WHEN kind = 'report_cmd' THEN 1 ELSE 0 END), 0) AS report_cmd_calls
            FROM ai_events WHERE created_at >= ?`,
      args: [monthStart],
    });
    const t = tRes.rows[0] as unknown as
      | { calls?: number | string; tokens?: number | string; fails?: number | string; active_users?: number | string; report_calls?: number | string; chat_calls?: number | string; report_cmd_calls?: number | string }
      | undefined;
    if (t) {
      totals.calls = Math.max(0, Number(t.calls ?? 0) || 0);
      totals.tokens = Math.max(0, Number(t.tokens ?? 0) || 0);
      totals.fails = Math.max(0, Number(t.fails ?? 0) || 0);
      totals.activeUsers = Math.max(0, Number(t.active_users ?? 0) || 0);
      totals.reportCalls = Math.max(0, Number(t.report_calls ?? 0) || 0);
      totals.chatCalls = Math.max(0, Number(t.chat_calls ?? 0) || 0);
      totals.reportCmdCalls = Math.max(0, Number(t.report_cmd_calls ?? 0) || 0);
    }

    const dRes = await db.execute({
      sql: `SELECT substr(created_at, 1, 10) AS day,
                   COUNT(*) AS calls,
                   COALESCE(SUM(tokens), 0) AS tokens,
                   COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS fails
            FROM ai_events WHERE created_at >= ?
            GROUP BY day ORDER BY day ASC`,
      args: [sinceStart],
    });
    for (const row of dRes.rows as unknown as { day: string; calls?: number | string; tokens?: number | string; fails?: number | string }[]) {
      byDay.push({
        day: row.day,
        calls: Math.max(0, Number(row.calls ?? 0) || 0),
        tokens: Math.max(0, Number(row.tokens ?? 0) || 0),
        fails: Math.max(0, Number(row.fails ?? 0) || 0),
      });
    }

    const uRes = await db.execute({
      sql: `SELECT e.user_id AS user_id,
                   COALESCE(NULLIF(p.display_name, ''), NULLIF(p.username, ''), e.user_id) AS label,
                   COUNT(*) AS calls,
                   COALESCE(SUM(e.tokens), 0) AS tokens,
                   MAX(e.created_at) AS last_seen
            FROM ai_events e
            LEFT JOIN profiles p ON p.user_id = e.user_id
            WHERE e.created_at >= ?
            GROUP BY e.user_id, label
            ORDER BY calls DESC
            LIMIT 10`,
      args: [monthStart],
    });
    for (const row of uRes.rows as unknown as { user_id: string; label: string; calls?: number | string; tokens?: number | string; last_seen?: string }[]) {
      topUsers.push({
        user_id: row.user_id,
        label: row.label,
        calls: Math.max(0, Number(row.calls ?? 0) || 0),
        tokens: Math.max(0, Number(row.tokens ?? 0) || 0),
        last_seen: row.last_seen ?? "",
      });
    }
  } catch {
    /* a missing/unreadable events table reads as "no usage yet" */
  }

  try {
    await ensureUsageTable(db);
    const mRes = await db.execute({
      sql: `SELECT COALESCE(SUM(tokens), 0) AS t, COUNT(*) AS u FROM ai_usage WHERE month = ?`,
      args: [month],
    });
    const m = mRes.rows[0] as unknown as { t?: number | string; u?: number | string } | undefined;
    if (m) {
      totals.monthTokens = Math.max(0, Number(m.t ?? 0) || 0);
      totals.monthUsers = Math.max(0, Number(m.u ?? 0) || 0);
    }
  } catch {
    /* the counter table is optional for the overview */
  }

  return { month, limit: monthlyTokenLimit(), totals, byDay, topUsers };
}

/* Human-ish token counts for the report: 1234 -> "1.2K", 3400000 -> "3.4M". */
function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(Math.round((n / 1_000_000) * 10) / 10).toFixed(1)}M`;
  if (n >= 1_000) return `${(Math.round((n / 1_000) * 10) / 10).toFixed(1)}K`;
  return `${n}`;
}

/** The textual AI usage report — what the controller gets back in the chat
 * when they type "report". Markdown tables, rendered by the chat. */
export async function buildAiUsageReport(db: Client): Promise<string> {
  const o = await aiUsageOverview(db);
  const lines: string[] = [];
  lines.push(`**AI usage report — ${o.month}**`);
  lines.push("");
  lines.push("| Metric | This month |");
  lines.push("|---|---|");
  lines.push(`| Model calls | ${o.totals.calls} |`);
  lines.push(`| Structured reports | ${o.totals.reportCalls} |`);
  lines.push(`| Chat turns | ${o.totals.chatCalls} |`);
  lines.push(`| Failed calls | ${o.totals.fails} |`);
  lines.push(`| Inventors using AI | ${o.totals.activeUsers} |`);
  lines.push(`| Tokens metered | ~${fmtTokens(o.totals.monthTokens)} (limit ${fmtTokens(o.limit)}) |`);
  lines.push("");

  if (o.byDay.length > 0) {
    lines.push("**Last 14 days**");
    lines.push("");
    lines.push("| Day | Calls | Tokens | Failed |");
    lines.push("|---|---|---|---|");
    for (const d of o.byDay.slice(-14)) {
      lines.push(`| ${d.day} | ${d.calls} | ${fmtTokens(d.tokens)} | ${d.fails} |`);
    }
    lines.push("");
  }

  if (o.topUsers.length > 0) {
    lines.push("**Top inventors this month**");
    lines.push("");
    lines.push("| Inventor | Calls | Tokens | Last seen |");
    lines.push("|---|---|---|---|");
    for (const u of o.topUsers) {
      const seen = u.last_seen ? u.last_seen.slice(0, 10) : "—";
      lines.push(`| ${u.label} | ${u.calls} | ${fmtTokens(u.tokens)} | ${seen} |`);
    }
    lines.push("");
  }

  if (o.totals.calls === 0) {
    lines.push("No AI usage recorded yet — the tables fill as inventors brainstorm.");
  }
  return lines.join("\n");
}
