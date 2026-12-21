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
// template concept first, refined by a real model when HF_TOKEN is wired in,
// with an honest ai_error when the model call fails (reported to the admin
// only).
// ---------------------------------------------------------------------------

import { getDb } from "./_lib/db";
import { getSessionUser } from "./_lib/auth";
import { ensureTables } from "./_lib/tables";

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
/* One key wired in Vercel (HF_TOKEN / HUGGINGFACE_API_KEY / AI_API_KEY)
 * switches the brainstorm to a real model. Never exposed to the browser. */
function aiConfigured(): { token: string | null; model: string } {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || process.env.AI_API_KEY || null;
  // A 70B-class model produces genuinely useful engineering concepts; the
  // old 8B default answered in vague generalities ("it's stupid").
  const model = strTrim(process.env.AI_MODEL ?? "") || "meta-llama/Llama-3.3-70B-Instruct";
  return { token, model };
}

/* Ask the model for a strict JSON concept. Returns a result object that says
 * WHY it failed when it fails — the page must be able to tell the admin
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
      const { token } = aiConfigured();
      if (token) aiError = ai.error; // only report failures when a key is wired in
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
