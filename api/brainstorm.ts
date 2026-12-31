// ---------------------------------------------------------------------------
// POST /api/brainstorm — the AI Brainstorm report. OPEN TO EVERY SIGNED-IN
// INVENTOR; the honest model-status report (engine/ai_error) is ADMIN ONLY.
//
// This is a dedicated function (not a route in api/[[...path]].ts) for two
// reasons:
//   1. The role split is enforced here, in its own deployable unit: anonymous
//      callers get 401, signed-in inventors get the concept WITHOUT the model
//      plumbing (no engine/ai_error fields — a hand-rolled client cannot read
//      the honest model report either), and only the admin response carries
//      it. The page hides the panel for non-admins; THIS stripping is the
//      real lock — the browser can be bypassed, the API cannot.
//   2. Vercel routes a static path (api/brainstorm.ts) ahead of the dynamic
//      catch-all — the same precedence /api/health.ts already relies on — so
//      the 99KB catch-all never had to be rewritten for this change.
//
// The template below is now ONLY the no-key draft (labeled the built-in
// engine). When a key is wired in, the concept comes from the real model or
// not at all — a failed model call is an honest 502, never the template
// pretending to be AI output.
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";
import { aiConfigured, aiConcept } from "./_lib/ai.js";
import { getAiUsage, recordAiUsage } from "./_lib/usage.js";

// Vercel's default 10s kill was THE reason reports kept falling back to the
// template: the model was still writing when the function died. Claim the
// room explicitly — but stay at 60s, the duration ceiling Vercel enforces
// for this project's plan at deploy time. The earlier 90s claim made every
// deployment since 6bdbfdd fail its build; 60s keeps the same intent with
// margin over the engine's 45s single-attempt ceiling (brainstorm-chat.ts
// already claims 60).
export const maxDuration = 60;

const CATEGORIES = new Set([
  "clean_energy", "biotech", "infrastructure", "consumer_goods",
  "agriculture", "health_tech", "ai_software", "transportation", "other",
]);

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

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

async function brainstormHandler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  try {
    // OPEN to every signed-in inventor (401 for anonymous callers only).
    // The honest model-status report (engine + ai_error) is the controller's
    // privilege: non-admin responses omit those fields entirely, so the
    // report about the model never leaves the server for regular users.
    const db = getDb();
    await ensureTables(db);
    const user = await getSessionUser(db, req);
    if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
    const isAdmin = !!user.isAdmin;

    const body = await req.json().catch(() => null);
    const idea = strTrim(body?.idea);
    if (idea.length < 4 || idea.length > 600) {
      return Response.json({ error: "Describe your idea in 4-600 characters" }, { status: 400 });
    }

    // The generous monthly usage meter: a member who somehow burned through
    // it gets one calm message instead of a silent charge on the shared key
    // (the controller is exempt — the tool must never lock its maintainer
    // out). The default limit is deliberately enormous (100M tokens/month).
    if (!isAdmin) {
      const usage = await getAiUsage(db, user.id);
      if (usage.limitReached) {
        return Response.json(
          { error: "AI limit reached — try again later. Your usage resets monthly." },
          { status: 429 },
        );
      }
    }

    // REAL MODEL when a key is wired in — and only the model's own output.
    // When the call fails, the response is an honest ERROR (502), never the
    // template pretending to be AI: the "Smart <topic> system" form with the
    // inventor's words substituted was exactly the complaint — it read like
    // generated output while saying nothing about the actual idea. The
    // template remains ONLY for the no-key case, clearly the built-in engine.
    const { key } = aiConfigured();
    if (!key) {
      // No model wired in: the built-in engine drafts the concept (labeled as
      // such — the admin response carries engine: "template").
      const concept = buildTemplateConcept(idea);
      if (isAdmin) return Response.json({ concept, engine: "template", ai_error: null });
      return Response.json({ concept });
    }

    const ai = await aiConcept(idea);
    if (ai.ok) {
      // Meter the real model usage (best-effort; never fails the answer).
      await recordAiUsage(db, user.id, ai.tokens).catch(() => {});
      if (isAdmin) return Response.json({ concept: ai.data, engine: "ai", ai_error: null });
      return Response.json({ concept: ai.data });
    }

    // The key exists but the model call failed twice. Be honest: no template
    // masquerade. The controller gets the reason; every other inventor gets
    // a calm note — nothing they wrote is lost, retry is one tap.
    if (isAdmin) {
      return Response.json(
        { error: `The model call failed just now — ${ai.error}. Nothing was faked: no template was served. Try again; if it keeps failing, check the key's permissions or renew it in Vercel → Settings → Environment Variables.` },
        { status: 502 },
      );
    }
    return Response.json(
      { error: "The AI couldn't shape your report just now — try again in a moment." },
      { status: 502 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/* -------- The built-in engine (no-key draft only) ------------------------
 * A keyword-shaped draft, clearly labeled "template" in the admin payload.
 * It is never served when a real model is wired in. */
const STOPWORDS_TEMPLATE = STOPWORDS;

function buildTemplateConcept(idea: string): Record<string, unknown> {
  const kws = keywordsOf(idea);
  const subject = kws.slice(0, 3).join(" ") || "your idea";
  const focus = kws[0] ? cap(kws[0]) : "the idea";
  const second = kws[1] ? cap(kws[1]) : null;
  const category = pickCategory(idea);
  return {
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
}

void STOPWORDS_TEMPLATE;

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: brainstormHandler };
