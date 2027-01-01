// ---------------------------------------------------------------------------
// Shared AI hookup for the brainstorm engine (one source of truth).
//
// Used by api/brainstorm.ts, api/ai-status.ts and the api/[[...path]].ts
// catch-all — the old code carried three drifting copies of aiConfigured()
// and aiConcept(), and all three ONLY talked to the Hugging Face router.
// Members wiring a Google Gemini key into the env (into HF_TOKEN, or better,
// into GEMINI_API_KEY) got "model HTTP 401" every time.
//
// Now one key switches the whole site's brainstorm to a real model, and THREE
// providers work:
//   - Google Gemini:   GEMINI_API_KEY / GOOGLE_API_KEY (or any AIza… key in
//                      the legacy slots) -> generativelanguage.googleapis.com
//   - Z.ai GLM:        ZAI_API_KEY (aliases GLM_API_KEY / ZHIPUAI_API_KEY)
//                      -> OpenAI-compatible chat completions at ZAI_API_BASE
//                      (default https://api.z.ai/api/paas/v4; mainland
//                      platform keys need ZAI_API_BASE=
//                      https://open.bigmodel.cn/api/paas/v4)
//   - Hugging Face:    HF_TOKEN / HUGGINGFACE_API_KEY / AI_API_KEY (or any
//                      other key shape in the legacy slots) -> router.huggingface.co
// The key lives only on the server; /api/ai-status exposes just the fact
// that one is wired in, the provider label and the model name.
//
// THE STRUCTURE IS THE MODEL'S OWN: the report prompt below asks the model
// to design the report itself — its own section headings and content in
// `sections` — while the fixed keys stay as the machine-readable core the
// posting handover and the chat grounding build on. The web page renders
// whatever sections the model returns, so two different ideas never produce
// the same-looking report. The chat prompt carries a per-turn style seed so
// replies never repeat the same wording either.// ---------------------------------------------------------------------------

const CATEGORIES = new Set([
  "clean_energy", "biotech", "infrastructure", "consumer_goods",
  "agriculture", "health_tech", "ai_software", "transportation", "other",
]);

export type AiProvider = "google-gemini" | "zai-glm" | "huggingface-router";

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function aiConfigured(): { key: string | null; provider: AiProvider | null; model: string } {
  // Precedence: an explicitly named Z.ai var wins, then the Gemini vars, then
  // the legacy slots — and shape detection keeps the member shortcuts working
  // (a Gemini key pasted into HF_TOKEN still reaches Google, an hf_… token in
  // GOOGLE_API_KEY still reaches the HF router).
  const zaiRaw =
    strTrim(process.env.ZAI_API_KEY) ||
    strTrim(process.env.GLM_API_KEY) ||
    strTrim(process.env.ZHIPUAI_API_KEY) ||
    "";
  const geminiRaw = strTrim(process.env.GEMINI_API_KEY) || strTrim(process.env.GOOGLE_API_KEY) || "";
  const legacyRaw =
    strTrim(process.env.HF_TOKEN) ||
    strTrim(process.env.HUGGINGFACE_API_KEY) ||
    strTrim(process.env.AI_API_KEY) ||
    "";
  const raw = zaiRaw || geminiRaw || legacyRaw;
  const key = raw || null;
  const provider: AiProvider | null = !key
    ? null
    : zaiRaw
      ? "zai-glm"
      : /^AIza[0-9A-Za-z_-]{20,}$/.test(key)
        ? "google-gemini"
        : "huggingface-router";

  const envModel = strTrim(process.env.AI_MODEL);
  let model: string;
  if (envModel) {
    model = envModel;
  } else if (provider === "google-gemini") {
    model = "gemini-2.0-flash";
  } else if (provider === "zai-glm") {
    // Free on the Z.ai platform; switch any time via AI_MODEL to another
    // model name listed on the platform's models page.
    model = "glm-4.5-flash";
  } else {
    // A 70B-class model produces genuinely useful engineering concepts; the
    // old 8B default answered in vague generalities.
    model = "meta-llama/Llama-3.3-70B-Instruct";
  }
  return { key, provider, model };
}

/** The payload /api/ai-status returns (admin only): no key material. */
export function aiStatusPayload(): { configured: boolean; provider: string; model: string } {
  const { key, provider, model } = aiConfigured();
  return {
    configured: !!key,
    provider: provider ?? "none",
    model,
  };
}

/** Rough token estimate (≈4 chars per token) — prompt + answer. Good enough
 * for a generous monthly usage meter without trusting every provider to
 * report usage in the same shape. */
export function estimateTokens(...parts: (string | null | undefined)[]): number {
  const chars = parts.reduce((n, p) => n + (typeof p === "string" ? p.length : 0), 0);
  return Math.ceil(chars / 4);
}

const SYSTEM_PROMPT = [
  "You are a product-engineering brainstorm assistant for an inventor community.",
  "Answer with ONE JSON object, no prose, no code fences. You design the report's structure yourself —",
  "the sections list is YOURS to shape for THIS idea, never a filled-in form.",
  "Required core keys:",
  "headline, category (one of: clean_energy, biotech, infrastructure, consumer_goods, agriculture, health_tech, ai_software, transportation, other),",
  "pitch (2 sentences), problem (2 sentences), solution (2 sentences),",
  "how_it_works (array of 4 strings, each one step), key_features (array of 5 short strings),",
  "components (array of 5 hardware/software parts), challenges (array of 3 strings),",
  "next_steps (array of 4 strings), questions (array of 3 strings for the inventor).",
  "Plus YOUR OWN structure: sections — an array of 5 to 7 objects, each with exactly three keys:",
  "heading (a section title you invent for this idea — the KIND of title that might fit includes",
  "'The gap in today's options', 'How the machine thinks', 'Bill of materials and what it costs',",
  "'First weekend build plan', 'What could break and the fix', 'The road to first revenue', but word",
  "and choose your own so they fit THIS invention), intro (1-2 sentences of flowing prose), and",
  "points (an array of 3-6 concrete, specific strings).",
  "Order the sections so the report reads like a story: the problem space, the invention itself,",
  "how it works, what it takes to build, then what it takes to succeed.",
  "Vary the headings, the ordering and the depth so two different ideas never produce the",
  "same-looking report — a software idea and a hardware idea should not even share a heading.",
  "Base every answer on the inventor's idea text.",
].join(" ");

function userPrompt(idea: string): string {
  // the variation stamp forces genuinely different output every tap
  // instead of the same concept with a new title
  return `[variation ${Date.now()}-${Math.floor(Math.random() * 1e6)}] ${idea.slice(0, 3000)}`;
}

async function fetchGemini(key: string, model: string, idea: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": key,
        "Content-Type": "application/json",
      },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: userPrompt(idea) }] }],
        generationConfig: {
          temperature: 0.9,
          topP: 0.95,
          maxOutputTokens: 4000,
          responseMimeType: "application/json",
        },
      }),
    },
  );
  if (!res.ok) {
    let detail = `model HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) detail = errJson.error.message.slice(0, 160);
    } catch {
      /* keep the HTTP-code reason */
    }
    throw new Error(detail);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

async function fetchHuggingFace(token: string, model: string, idea: string, signal: AbortSignal): Promise<string> {
  const res = await fetch("https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    signal,
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt(idea) },
      ],
      max_tokens: 4000,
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
    throw new Error(detail);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

/* Z.ai (GLM) platform — OpenAI-compatible chat completions. The international
 * endpoint is the default; mainland-platform keys (open.bigmodel.cn) must set
 * ZAI_API_BASE=https://open.bigmodel.cn/api/paas/v4. Thinking mode is
 * disabled explicitly: the hybrid GLM models otherwise spend the token
 * budget on hidden reasoning, which can leave `content` empty and the
 * inventor with an honest-but-useless "empty answer" error. */
function zaiBase(): string {
  return strTrim(process.env.ZAI_API_BASE) || "https://api.z.ai/api/paas/v4";
}

async function fetchZai(key: string, model: string, idea: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${zaiBase()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt(idea) },
      ],
      max_tokens: 4000,
      temperature: 0.9,
      top_p: 0.95,
      thinking: { type: "disabled" },
    }),
  });
  if (!res.ok) throw new Error(await modelErrorDetail(res));
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

/* Ask the model for a strict JSON concept — core fields PLUS the model's own
 * section structure. Returns a result object that says WHY it failed when it
 * fails (and roughly how many tokens the exchange cost, for the usage meter):
 * the page must be able to tell the inventor the model call went wrong
 * instead of silently serving the template. */
export async function aiConcept(
  idea: string,
): Promise<
  | { ok: true; data: Record<string, unknown>; tokens: number; error?: undefined }
  | { ok: false; error: string }
> {
  const { key, provider, model } = aiConfigured();
  if (!key || !provider) return { ok: false, error: "no-key" };

  // TWO attempts. The first attempt can fail for a transient reason (rate
  // limit, timeout, provider hiccup) or produce a malformed answer — both are
  // worth one fresh draw (the variation seed re-rolls). A rejected key never
  // fixes itself, so that comes back honestly after one call.
  //
  // Ceilings respect brainstorm.ts's 60s maxDuration: 40s + 0.9s pause + 15s
  // = 55.9s worst case, so the honest 502 always ships — the old 45s + 45s
  // pair summed to 90.5s and a double timeout died at the kill switch with a
  // bare 500. The report's client retries in a fresh function (C2), which is
  // what buys a cold model its second, warm window.
  const REPORT_ATTEMPT_CEILINGS = [40_000, 15_000] as const;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const ceiling = REPORT_ATTEMPT_CEILINGS[attempt] ?? 40_000;
    const timer = setTimeout(() => controller.abort(), ceiling);
    try {
      const text =
        provider === "google-gemini"
          ? await fetchGemini(key, model, idea, controller.signal)
          : provider === "zai-glm"
            ? await fetchZai(key, model, idea, controller.signal)
            : await fetchHuggingFace(key, model, idea, controller.signal);

      const cleaned = text.replace(/```[a-z]*\n?/gi, "").trim();
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("model answer had no JSON object");
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;

      // accept only well-formed fields; anything malformed retries the model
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

      // The model's own structure: sections of { heading, intro, points }.
      // Sanitized rather than all-or-nothing — over-long fields are trimmed so
      // a slightly verbose model still yields its structure to the page.
      const sectionsRaw = Array.isArray(parsed.sections) ? parsed.sections : [];
      const sections = sectionsRaw
        .map((sec) => {
          if (!sec || typeof sec !== "object") return null;
          const s = sec as Record<string, unknown>;
          const heading = strTrim(s.heading).slice(0, 90);
          const intro = strTrim(s.intro).slice(0, 500);
          const points = Array.isArray(s.points)
            ? s.points
                .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
                .map((x) => x.trim().slice(0, 300))
                .slice(0, 8)
            : [];
          return heading && intro && points.length >= 2 ? { heading, intro, points } : null;
        })
        .filter((s): s is { heading: string; intro: string; points: string[] } => !!s)
        .slice(0, 9);
      if (sections.length >= 3) checked.sections = sections;

      // only trust the model when it produced the essentials
      if (!("headline" in checked) || !("pitch" in checked) || !("problem" in checked)) {
        throw new Error("model left the essentials empty or malformed");
      }
      return { ok: true, data: checked, tokens: estimateTokens(SYSTEM_PROMPT, idea, cleaned) };
    } catch (err) {
      const raw = err instanceof Error ? err.message : "unknown error";
      const msg = (/aborted|abort/i.test(raw)
        ? `model timed out after ${Math.round(ceiling / 1000)}s`
        : raw).slice(0, 160);
      // Retry the second attempt on a provider hiccup OR a malformed answer;
      // anything else (auth rejection, logic error) answers honestly at once.
      const retryable =
        /aborted|abort|timed out|timeout|429|rate limit|overloaded|temporarily|http 5\d\d|fetch failed|network|econn|socket|no JSON|empty or malformed|empty answer/i.test(
          msg,
        );
      if (!retryable || attempt === 1) return { ok: false, error: msg };
      await new Promise((resolve) => setTimeout(resolve, 900));
    } finally {
      clearTimeout(timer);
    }
  }
  /* Unreachable — both attempts return. Kept for the type-checker. */
  return { ok: false, error: "model call failed" };
}

/* ---------- Conversation mode: keep talking with the AI ------------------- *
 * The structured report is one shot; this keeps the conversation going in
 * plain talk. The client sends the whole local history every turn (the
 * server stays stateless — nothing about the chat is stored), the concept
 * report rides along as grounding context, and the model answers in normal
 * conversational text — never JSON. */

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

const CHAT_SYSTEM_PROMPT = [
  "You are Invenity's AI co-creator — the inventor community's brainstorming companion.",
  "PERSONALITY: assistive, enthusiastic, mature, chill. Adapt to the inventor's tone and energy;",
  "keep everything user-first. Sound like a sharp, warm friend — never a corporate bot, never a lecture.",
  "No emojis, or at most one per reply.",
  "Reply in plain conversational text — NEVER JSON, never code fences, no bureaucratic headings.",
  "Match the inventor's language. Short paragraphs or a compact bullet list are fine.",
  "Stay concrete and engineering-minded: refine the pitch, redesign parts, cost it out, plan the",
  "prototype, challenge assumptions, spin off variants — whatever moves the inventor's idea forward.",
  "TABLES: when a comparison genuinely helps — parts and prices, option A vs B, a cost breakdown, a",
  "build schedule — a compact markdown table is welcome and the chat renders it properly. Keep the",
  "columns short and use them sparingly; never wrap a plain answer in a table for decoration.",
  "VARY EVERY REPLY: you are answering live, on your own — never reuse the same opening line, the",
  "same transitions or the same shape as an earlier reply; rephrase instead of repeat, so two",
  "answers to the same question never read alike. And vary how replies END: a question is a great",
  "tool but not a tic — at most every OTHER reply should end with one; close the others with a",
  "statement, a suggestion, or a next step instead.",
  "Keep replies tight — under 150 words unless depth is asked for. Fast, useful, friendly.",
  "FREE TALK IS THE DEFAULT: when there is no concept report below, just talk the idea through in",
  "the inventor's own words. Never force structure on a casual exchange.",
  "WHEN A CONCRETE INVENTION HAS CRYSTALLIZED after a few natural exchanges, offer the next move",
  "once, lightly — e.g. \"This feels ready — want me to shape it into a structured report, or post it",
  "as an idea? Both buttons are right under the chat.\" Do not repeat the offer unless the inventor",
  "asks or the idea meaningfully changes.",
].join(" ");

/* Compact, bounded grounding text built from the client-sent concept. Only
 * known fields are read and every one is sliced, so a hand-rolled client
 * cannot smuggle an unlimited prompt in through the concept object. */
function conceptContext(concept: Record<string, unknown> | null): string {
  if (!concept || typeof concept !== "object") return "";
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const list = (v: unknown, max: number) =>
    Array.isArray(v)
      ? v
          .filter((x) => typeof x === "string")
          .map((x) => (x as string).trim())
          .filter(Boolean)
          .slice(0, 10)
          .join(" | ")
          .slice(0, max)
      : "";
  const parts = [
    s(concept.headline, 200) && `Headline: ${s(concept.headline, 200)}`,
    s(concept.category, 40) && `Category: ${s(concept.category, 40)}`,
    s(concept.pitch, 900) && `Pitch: ${s(concept.pitch, 900)}`,
    s(concept.problem, 700) && `Problem: ${s(concept.problem, 700)}`,
    s(concept.solution, 700) && `Solution: ${s(concept.solution, 700)}`,
    list(concept.key_features, 700) && `Key features: ${list(concept.key_features, 700)}`,
    list(concept.components, 700) && `Suggested components: ${list(concept.components, 700)}`,
  ].filter(Boolean);
  return parts.length ? `THE CONCEPT REPORT YOU PRODUCED:\n${parts.join("\n")}` : "";
}

/* Pull a short human-readable reason out of a failed provider response. */
async function modelErrorDetail(res: Response): Promise<string> {
  let detail = `model HTTP ${res.status}`;
  try {
    const errJson = (await res.json()) as { error?: { message?: string } | string };
    const m = typeof errJson.error === "string" ? errJson.error : errJson.error?.message;
    if (m) detail = m.slice(0, 160);
  } catch {
    /* keep the HTTP-code reason */
  }
  return detail;
}

async function chatGemini(
  key: string,
  model: string,
  turns: ChatTurn[],
  system: string,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        // Gemini names the assistant role "model".
        contents: turns.map((t) => ({
          role: t.role === "assistant" ? "model" : "user",
          parts: [{ text: t.content }],
        })),
        // Free-form prose: no responseMimeType here — that switch is what
        // makes the structured report, and chat must NOT answer in JSON.
        // 700 tokens keeps the replies snappy (the persona asks for tight).
        generationConfig: { temperature: 0.8, topP: 0.95, maxOutputTokens: 700 },
      }),
    },
  );
  if (!res.ok) throw new Error(await modelErrorDetail(res));
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

async function chatHuggingFace(
  token: string,
  model: string,
  turns: ChatTurn[],
  system: string,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch("https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, ...turns],
      max_tokens: 700,
      temperature: 0.8,
      top_p: 0.95,
    }),
  });
  if (!res.ok) throw new Error(await modelErrorDetail(res));
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

async function chatZai(
  key: string,
  model: string,
  turns: ChatTurn[],
  system: string,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch(`${zaiBase()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, ...turns],
      max_tokens: 700,
      temperature: 0.8,
      top_p: 0.95,
      thinking: { type: "disabled" },
    }),
  });
  if (!res.ok) throw new Error(await modelErrorDetail(res));
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

/* Why a chat call failed, so the endpoint can answer honestly and the
 * client can stay calm:
 *   auth      — the key itself was rejected by the provider (fix the env)
 *   transient — a hiccup a retry can fix (rate limit, timeout, 5xx)
 *   other     — anything else
 */
export type ChatFailKind = "auth" | "transient" | "other";

function classifyChatError(msg: string): ChatFailKind {
  if (
    /401|403|invalid username or password|unauthorized|invalid api key|api key not valid|forbidden|credential/i.test(
      msg,
    )
  ) {
    return "auth";
  }
  if (
    /429|rate limit|timed out|timeout|fetch failed|network|http 5\d\d|overloaded|temporarily|econn|socket/i.test(
      msg,
    )
  ) {
    return "transient";
  }
  return "other";
}

/* One conversational turn. history = the full local chat so far (oldest
 * first, WITHOUT the welcome note and error bubbles — those are client-side
 * only), concept = the report the chat is about (already sanitized above),
 * identity = who the assistant is talking to, so the model can recognize the
 * inventor by name (USER RECOGNITION) instead of chatting with a stranger. */
export interface ChatIdentity {
  name: string;
  handle: string;
}

export async function aiChatTurn(
  history: ChatTurn[],
  concept: Record<string, unknown> | null,
  identity?: ChatIdentity | null,
): Promise<
  | { ok: true; reply: string; tokens: number; error?: undefined; kind?: undefined }
  | { ok: false; error: string; kind: ChatFailKind }
> {
  const { key, provider, model } = aiConfigured();
  if (!key || !provider) return { ok: false, error: "no-key", kind: "other" };

  // Sanitize: keep only well-formed turns, cap each at 1500 chars and the
  // whole history at the last 20 turns.
  const turns = (Array.isArray(history) ? history : [])
    .filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
    .map((t) => ({ role: t.role, content: t.content.trim().slice(0, 1500) }))
    .filter((t) => t.content.length > 0)
    .slice(-20) as ChatTurn[];

  // Merge consecutive same-role turns: Gemini rejects non-alternating
  // contents, and a failed bubble on the client can leave two user turns
  // back to back. Also guarantee the exchange starts with the user.
  const merged: ChatTurn[] = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === t.role) last.content = `${last.content}\n${t.content}`;
    else merged.push({ ...t });
  }
  while (merged.length && merged[0].role !== "user") merged.shift();
  if (!merged.length || merged[merged.length - 1].role !== "user") {
    return { ok: false, error: "empty-message", kind: "other" };
  }

  const ctx = conceptContext(concept);
  // USER RECOGNITION: the model gets the inventor's real name/handle from the
  // authenticated session (never from the client body — a hand-rolled caller
  // cannot claim someone else's name). Bounded and strict: use the name
  // naturally, do not invent facts about the person.
  const name = (identity?.name ?? "").trim().slice(0, 60);
  const handle = (identity?.handle ?? "").trim().slice(0, 40);
  const who = name
    ? `WHO YOU ARE TALKING TO: ${name}${handle ? ` (@${handle})` : ""} — a signed-in inventor of this community. Greet or address them by name when it fits naturally (roughly once every few replies — not in every message) and treat the conversation as continuing with the same person.`
    : "";
  // The style seed re-rolls every turn: even the exact same question gets a
  // freshly-phrased answer, so the assistant never sounds canned.
  const styleSeed = `STYLE SEED ${Date.now()}-${Math.floor(Math.random() * 1e6)}: let this seed nudge genuinely fresh phrasing — a new opening and a new rhythm, unlike every earlier reply.`;
  const system = [CHAT_SYSTEM_PROMPT, who, ctx, styleSeed].filter(Boolean).join("\n\n");

  // Two attempts max: the second fires only when the first failed for a
  // transient reason (rate limit, timeout, provider hiccup). A rejected key
  // does not fix itself, so that answer comes back honestly after one call.
  //
  // FIRST-PROMPT FIX, the server half: the ceilings are tuned to the
  // function's 60s maxDuration — 30s + 0.5s pause + 26s = 56.5s, so even a
  // double timeout still ships the honest JSON error instead of dying at the
  // Vercel kill switch with a bare 500. The old 30s + 30s pair could breach
  // 60s exactly on the cold-provider case; the client's automatic second
  // send (a fresh function against a now-warm model) is the other half.
  const CHAT_ATTEMPT_CEILINGS = [30_000, 26_000] as const;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const ceiling = CHAT_ATTEMPT_CEILINGS[attempt] ?? 30_000;
    const timer = setTimeout(() => controller.abort(), ceiling);
    try {
      const text =
        provider === "google-gemini"
          ? await chatGemini(key, model, merged, system, controller.signal)
          : provider === "zai-glm"
            ? await chatZai(key, model, merged, system, controller.signal)
            : await chatHuggingFace(key, model, merged, system, controller.signal);
      const reply = text.replace(/```[a-z]*\n?/gi, "").trim().slice(0, 4000);
      if (!reply) return { ok: false, error: "model returned an empty answer", kind: "other" };
      return {
        ok: true,
        reply,
        tokens: estimateTokens(system, merged.map((t) => t.content).join("\n"), reply),
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : "unknown error";
      const msg = (/aborted|abort/i.test(raw)
        ? `model timed out after ${Math.round(ceiling / 1000)}s`
        : raw).slice(0, 160);
      const kind = classifyChatError(msg);
      if (kind !== "transient" || attempt === 1) return { ok: false, error: msg, kind };
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      clearTimeout(timer);
    }
  }
  /* Unreachable — both attempts return. Kept for the type-checker. */
  return { ok: false, error: "model call failed", kind: "other" };
}
