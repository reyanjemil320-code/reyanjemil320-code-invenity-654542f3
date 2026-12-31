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
