# Why the site "resets" after every push — and the permanent fix

## What is happening

The Vercel project is connected to Turso through the **Vercel–Turso integration**.
That integration provisions a **fresh, deployment-scoped database for every
deployment** — the database URL it injects looks like:

```
TURSO_DATABASE_URL = libsql://dpl-<deployment-id>-vercel-icfg-<hash>.aws-us-east-1.turso.io
```

Anything whose host starts with `dpl-` is per-deployment: every push creates a
new deployment **and a new empty database**. Members, inventions, posts and
sessions in the previous deployment's database are not migrated — so after each
push the site looks wiped and every signed-in device gets "sign in first"
(its session token simply doesn't exist in the new database).

You can always check which mode you are in:

- `GET https://invenity.vercel.app/api/health` → `"scope": "deployment"` (bad) or `"permanent"` (good)
- Sign in as admin → the dashboard shows a red banner while the scope is `deployment`.

## The permanent fix (two options — pick ONE)

### Option A — point the app at your own permanent database (recommended)

1. Create (or open) your database at https://app.turso.io — this is the one that
   already holds your community's data.
2. In Turso: copy the database URL and create an auth token for it.
3. In Vercel: **Settings → Environment Variables**, set for Production +
   Preview:
   - `TURSO_DATABASE_URL` = `libsql://<your-db>-<org>.turso.io`
   - `TURSO_AUTH_TOKEN` = `<token>`
4. Remove the Turso integration from the project (**Settings → Integrations**),
   so it stops overriding those variables with per-deployment databases.
5. Redeploy. `/api/health` should now report `"scope": "permanent"` and the
   admin banner disappears. Nothing else changes — the schema bootstrap is
   idempotent and will add any missing columns/tables on first boot.

### Option B — keep the integration, auto-rescue content on every deploy

If you'd rather not touch the integration, the app now supports a rescue mode:
set these two environment variables in Vercel (same screen as above):

- `DATA_SOURCE_DB_URL` = your permanent database URL on app.turso.io
- `DATA_SOURCE_DB_TOKEN` = an auth token for it

On every fresh deployment the bootstrap copies members, roles, profiles,
sessions, inventions, network posts, spark posts, votes, follows, likes,
tech requests, chats and site settings (live-preview slides, hero emblem)
from that source into the new deployment database — once per deployment,
guarded by the `rescue_done` flag. Writes made after the rescue still land in
the ephemeral database, so **Option A is still the real fix**; Option B only
stops the site from *looking* empty.

## Notes

- The admin account (`admin` / default password `12345678`) is re-seeded
  idempotently on every database, so you can always sign in to check the banner.
- `/api/auth/wipe-forensics` shows the current host, bootstrap-mark count and
  content counts — marks accumulate only while a database persists.
