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
// The generation logic below is the ported brainstorm engine, unchanged:
// template concept first, refined by a real model when a key is wired in
// (Gemini or Hugging Face — see api/_lib/ai.ts), with an honest ai_error
// when the model call fails (reported to the admin only).
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db.js";
import { getSessionUser } from "./_lib/auth.js";
import { ensureTables } from "./_lib/tables.js";
import { aiConfigured, aiConcept } from "./_lib/ai.js";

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

/* -------- AI: status + the real-model hookup ------------------------------ */
/* One key wired in Vercel (GEMINI_API_KEY / GOOGLE_API_KEY / HF_TOKEN /
 * HUGGINGFACE_API_KEY / AI_API_KEY) switches the brainstorm to a real model —
 * Gemini keys (AIza…) talk to generativelanguage.googleapis.com, everything
 * else goes through the Hugging Face router. Never exposed to the browser.
 * The shared implementation lives in api/_lib/ai.ts. */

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
      const { key } = aiConfigured();
      if (key) aiError = ai.error; // only report failures when a key is wired in
    }

    // Admins additionally receive the honest report about the model;
    // regular inventors get the concept alone — no engine/ai_error fields
    // in the payload at all.
    if (isAdmin) return Response.json({ concept, engine, ai_error: aiError });
    return Response.json({ concept });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Vercel Node.js runtime expects the Web Standard object form:
export default { fetch: brainstormHandler };
