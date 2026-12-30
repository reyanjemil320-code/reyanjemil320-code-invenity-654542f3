# invenity

https://lovable.dev/projects/c5e40eef-c99d-4fce-90a1-2a7037985704?magic_link=mc_ea23e84b-7c3e-4ed7-bb28-364960ed0760

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/154cb8e9-84ab-453f-8958-3c66dfc2d9f5).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Production

Deployed on Vercel at https://invenity.vercel.app — every push to `main` triggers a production deploy automatically.

## AI Brainstorm (deployed 2025-12-30)

- One shared AI engine: `api/_lib/ai.ts` — Z.ai GLM / Gemini / Hugging Face, one key per provider in Vercel env vars.
- The structured report's sections are designed by the model itself; chat replies re-roll their phrasing every turn.
- Per-inventor token metering: `GET /api/ai-usage`, ~2,000,000-token monthly limit (`AI_MONTHLY_TOKEN_LIMIT` to override), "limit reached — try again later" when it trips.