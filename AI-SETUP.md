# Connecting the AI — everything links through one key

The AI Brainstorm page (`/ai-brainstorm`) calls the site's own backend
(`/api/brainstorm`, `api/brainstorm.ts`). The backend talks to the model.
The key lives **only on the server** — it is never shipped to the browser,
never stored in the database, never visible in the app bundle.

## What happens without a key

Nothing breaks. The endpoint falls back to the built-in deterministic
concept engine, and the page shows a small "Built-in engine" badge.

## How to plug in a Google Gemini key (2 minutes)

1. Create a key at https://aistudio.google.com/apikey
   (it looks like `AIza…`).
2. Open the Vercel project → **Settings → Environment Variables**.
3. Add, for **Production** and **Preview**:
   - Name: `GEMINI_API_KEY`
   - Value: `AIza…`
4. (Optional) pin a different model:
   - Name: `AI_MODEL`
   - Value: e.g. `gemini-2.5-flash` (default is `gemini-2.0-flash`)
5. **Redeploy** (Deployments → latest → Redeploy). Done.

The server calls `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`
with `responseMimeType: application/json`, so Gemini answers with the strict
JSON concept directly. Every field is validated and merged over the built-in
fallback — a malformed model answer can never blank the page. If the request
fails or times out (20s), the signed-in inventor silently gets the template
concept instead, and the admin's response carries the honest `ai_error`.

**Already put the Gemini key into `HF_TOKEN`? It still works.** The server
detects the key's shape: any value starting with `AIza` is treated as a
Gemini key and sent to Google, not to the Hugging Face router. Moving it to
`GEMINI_API_KEY` is still the recommended setup — the name then matches the
provider — but the site works either way.

## How to plug in a Hugging Face key (2 minutes)

1. Create a key at https://huggingface.co/settings/tokens
   (a **fine-grained** token with "Make calls to Inference Providers" on).
2. Open the Vercel project → **Settings → Environment Variables**.
3. Add, for **Production** and **Preview**:
   - Name: `HF_TOKEN`
   - Value: `hf_xxxxxxxxxxxxxxxxxxxx`
4. (Optional) pin a different model:
   - Name: `AI_MODEL`
   - Value: e.g. `meta-llama/Llama-3.2-3B-Instruct` (default is
     `meta-llama/Llama-3.3-70B-Instruct`)
5. **Redeploy**. Done.

The server calls `https://router.huggingface.co/v1/chat/completions`
(OpenAI-compatible), asks the model for a strict JSON concept, validates
every field, and merges it over the built-in fallback.

## Other variable names that also work (same one key)

`GEMINI_API_KEY`, `GOOGLE_API_KEY`, `HF_TOKEN`, `HUGGINGFACE_API_KEY` and
`AI_API_KEY` are all accepted. Provider detection is by the key's shape, not
the variable name: `AIza…` → Google Gemini, anything else → Hugging Face
router. Gemini wins when several are set (Gemini vars are read first).

## Verify it is live

Sign in as the admin, then:

- `GET https://invenity.vercel.app/api/ai-status` (with the admin session) →
  `{"configured": true, "provider": "google-gemini", "model": "gemini-2.0-flash"}`
  for a Gemini key, `{"provider": "huggingface-router", …}` for an HF token.
- The Brainstorm page header shows **Model connected** and each generated
  concept reports `engine: "ai"` (visible in the admin's honest report).

## Where the code lives

- Shared server logic: `api/_lib/ai.ts` (`aiConfigured`, `aiConcept`,
  `aiStatusPayload`) — one copy for all entry points
- Endpoints: `api/brainstorm.ts` and `api/ai-status.ts` (dedicated files
  Vercel routes ahead of the catch-all), with the same routes registered in
  `api/[[...path]].ts`
- Page: `src/pages/AIBrainstorm.tsx`
