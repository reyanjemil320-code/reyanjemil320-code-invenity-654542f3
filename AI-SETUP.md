# Connecting the AI — everything links through one key

The AI Brainstorm page (`/ai-brainstorm`) calls the site's own backend
(`/api/brainstorm`, inside `api/[[...path]].ts`). The backend talks to the
model. The key lives **only on the server** — it is never shipped to the
browser, never stored in the database, never visible in the app bundle.

## What happens without a key

Nothing breaks. The endpoint falls back to the built-in deterministic
concept engine, and the page shows a small "Built-in engine" badge.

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
     `meta-llama/Llama-3.1-8B-Instruct`)
5. **Redeploy** (Deployments → latest → Redeploy). Done.

The server calls `https://router.huggingface.co/v1/chat/completions`
(OpenAI-compatible), asks the model for a strict JSON concept, validates
every field, and merges it over the built-in fallback — so a malformed
model answer can never blank the page. If the request fails or times out
(14s), the visitor silently gets the template concept instead.

## Other keys that also work (same one variable)

`HUGGINGFACE_API_KEY` or `AI_API_KEY` are accepted as the same token —
use whichever name you prefer. Any OpenAI-compatible provider that
Hugging Face routes to works; the model id decides who serves it.

## Verify it is live

- `GET https://invenity.vercel.app/api/ai-status` →
  `{"configured": true, "provider": "huggingface-router", "model": "..."}`
- The Brainstorm page header shows **Model connected** and each generated
  concept reports `engine: "ai"`.

## Where the code lives

- Server: `aiConcept()` + `handleBrainstorm` in `api/[[...path]].ts`
- Status endpoint: `GET /api/ai-status` in the same file
- Page: `src/pages/AIBrainstorm.tsx`
