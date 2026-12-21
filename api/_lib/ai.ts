// ---------------------------------------------------------------------------
// Shared AI hookup for the brainstorm engine (one source of truth).
//
// Used by api/brainstorm.ts, api/ai-status.ts and the api/[[...path]].ts
// catch-all — the old code carried three drifting copies of aiConfigured()
// and aiConcept(), and all three ONLY talked to the Hugging Face router.
// Members wiring a Google Gemini key into the env (into HF_TOKEN, or better,
// into GEMINI_API_KEY) got "model HTTP 401" every time.
//
// Now one key switches the whole site's brainstorm to a real model, and BOTH
// providers work, detected by the key's shape:
//   - Google Gemini:   key starts with "AIza" (or set GEMINI_API_KEY /
//                      GOOGLE_API_KEY)  -> generativelanguage.googleapis.com
//   - Hugging Face:    anything else (hf_...) -> router.huggingface.co
// The key lives only on the server; /api/ai-status exposes just the fact
// that one is wired in, the provider label and the model name.
// ---------------------------------------------------------------------------

const CATEGORIES = new Set([
  "clean_energy", "biotech", "infrastructure", "consumer_goods",
  "agriculture", "health_tech", "ai_software", "transportation", "other",
]);

export type AiProvider = "google-gemini" | "huggingface-router";

function strTrim(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function aiConfigured(): { key: string | null; provider: AiProvider | null; model: string } {
  // Gemini vars first, then the legacy slots — so a Gemini key pasted into
  // HF_TOKEN (a member shortcut) still works through provider detection.
  const raw =
    strTrim(process.env.GEMINI_API_KEY) ||
    strTrim(process.env.GOOGLE_API_KEY) ||
    strTrim(process.env.HF_TOKEN) ||
    strTrim(process.env.HUGGINGFACE_API_KEY) ||
    strTrim(process.env.AI_API_KEY) ||
    "";
  const key = raw || null;
  const provider: AiProvider | null = key ? (/^AIza[0-9A-Za-z_-]{20,}$/.test(key) ? "google-gemini" : "huggingface-router") : null;

  const envModel = strTrim(process.env.AI_MODEL);
  let model: string;
  if (envModel) {
    model = envModel;
  } else if (provider === "google-gemini") {
    model = "gemini-2.0-flash";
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

const SYSTEM_PROMPT = [
  "You are a product-engineering brainstorm assistant for an inventor community.",
  "Answer with ONE JSON object, no prose, no code fences, with exactly these keys:",
  "headline (short title), category (one of: clean_energy, biotech, infrastructure, consumer_goods, agriculture, health_tech, ai_software, transportation, other),",
  "pitch (2 sentences), problem (2 sentences), solution (2 sentences),",
  "how_it_works (array of 4 strings, each one step), key_features (array of 5 short strings),",
  "components (array of 5 hardware/software parts), challenges (array of 3 strings),",
  "next_steps (array of 4 strings), questions (array of 3 strings for the inventor).",
  "Base every answer on the inventor's idea text.",
].join(" ");

function userPrompt(idea: string): string {
  // the variation stamp forces genuinely different output every tap
  // instead of the same concept with a new title
  return `[variation ${Date.now()}-${Math.floor(Math.random() * 1e6)}] ${idea.slice(0, 600)}`;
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
          maxOutputTokens: 1400,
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
    throw new Error(detail);
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new Error("model returned an empty answer");
  return text;
}

/* Ask the model for a strict JSON concept. Returns a result object that says
 * WHY it failed when it fails — the page must be able to tell the inventor
 * the model call went wrong instead of silently serving the template. */
export async function aiConcept(
  idea: string,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const { key, provider, model } = aiConfigured();
  if (!key || !provider) return { ok: false, error: "no-key" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const text =
      provider === "google-gemini"
        ? await fetchGemini(key, model, idea, controller.signal)
        : await fetchHuggingFace(key, model, idea, controller.signal);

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
