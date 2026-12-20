# Why deploys fail at "Provisioning Integrations" — and the permanent fix

## What is happening

The Vercel project is connected to Turso through the **Vercel–Turso
integration** (the store shown as `database-violet-door`). That integration
provisions a **fresh, deployment-scoped database for every deployment** — the
database URL it injects looks like:

```
TURSO_DATABASE_URL = libsql://dpl-<deployment-id>-vercel-icfg-<hash>.aws-us-east-1.turso.io
```

Two consequences:

1. **Every deployment tries to create another per-deployment database/branch.**
   These pile up in the Turso account (one per deploy). When the account hits
   its plan's database/branch limit — or the integration's authorization
   expires — the step `database-violet-door: Create database branch for
   deployment` fails, and with it **every production deploy fails at
   "Provisioning Integrations" before the build even starts**. This is a
   platform-configuration failure, not a code failure (the same code deployed
   fine from the canary branch: `Ready 19s`).
2. Anything whose host starts with `dpl-` is per-deployment: members,
   inventions, posts and sessions in the previous deployment's database are
   not migrated — so after each push the site looks wiped and every signed-in
   device gets "sign in first".

Status on 2026-12-20: all main-branch deploys fail at provisioning; the live
site still runs an older deployment whose database is
`dpl-b8zqu9m8gjn1cvlpmh9azx-vercel-icfg-s26guwgdkpa7o4jzx47q2tn5.aws-us-east-1.turso.io`
(that database currently holds the community data: profiles, inventions,
sessions).

You can always check which mode you are in:

- `GET https://invenity.vercel.app/api/health` →
  `"scope": "deployment"` (bad) or `"permanent"` (good). The endpoint also
  returns `rescue_configured` and `db: connected/unreachable`.

## The permanent fix (Option A — remove the integration, use plain env vars)

1. In Vercel, **remove the Turso integration from the project**
   (Project → Storage, or Settings → Integrations → `database-violet-door` →
   Disconnect). The failing "Provisioning Integrations" step disappears
   entirely; builds no longer depend on Turso provisioning.
2. In Turso (https://app.turso.io) create an auth token for the database that
   should be permanent — either the current live database listed above (keeps
   all existing accounts and content) or a freshly created one (clean slate:
   the schema and the admin account re-bootstrap automatically on first boot,
   but existing content is not carried over and users must sign in again).
   Optional hygiene: delete the pile of old `dpl-*` databases to free plan
   quota.
3. In Vercel: **Settings → Environment Variables**, set for Production +
   Preview:
   - `TURSO_DATABASE_URL` = `libsql://<your-db>-<org>.turso.io`
   - `TURSO_AUTH_TOKEN` = `<token>`
4. Redeploy. `/api/health` should now report `"scope": "permanent"` and the
   build should go green. Nothing else changes — the schema bootstrap is
   idempotent and will add any missing columns/tables on first boot.

## Removed diagnostics

The temporary `/api/auth/wipe-forensics` diagnostic endpoint was removed for
security (no-endpoint-enumeration cleanup); `/api/health` with its `scope`
field covers the same verification need without exposing the database host.

## Rescue mode (NOT yet implemented)

Older revisions of this document promised an automatic per-deployment rescue
copy driven by `DATA_SOURCE_DB_URL` / `DATA_SOURCE_DB_TOKEN`. Only the
configuration flag is read by `api/_lib/db.ts`; **no copy engine exists in the
API**, so do not rely on those variables. If a clean database is chosen in
step 2, content must be migrated manually (or the rescue engine implemented)
before switching.

## Notes

- The admin account (`admin` / default password `12345678`) is re-seeded
  idempotently on every database, so you can always sign in to check.
