# Cloud staging on managed platforms

A staging copy of MathPath that follows the `develop` branch by itself, with no
server to look after. It is for watching progress and demos until launch, not
for real users: production stays on our own server in Uzbekistan
(`docs/guides/deploy.md`), as the PRD and the security plan require.

## What runs where

| Part               | Platform                   | Why this one                                                                                    |
| ------------------ | -------------------------- | ----------------------------------------------------------------------------------------------- |
| web, studio        | Vercel (Hobby, free)       | Native Next.js host; preview URL for every push.                                                |
| API, worker, Redis | Railway (Hobby, ~$5/month) | Builds our own Dockerfiles (the worker needs ffmpeg); long-running processes; private Redis.    |
| PostgreSQL         | Neon (free)                | Managed Postgres with a SQL editor (first admin) and branches; free tier is enough for staging. |
| Media (S3)         | Cloudflare R2 (free 10 GB) | S3-compatible, no egress fees, and the same Cloudflare account gives Turnstile.                 |

Alternatives considered: **Render** (its free web service sleeps after 15
minutes, which stops the Telegram code poller, background workers are paid, and
free Postgres is deleted after 30 days), **Fly.io** (no free tier, CLI-only
setup), **Upstash Redis** (BullMQ's blocking commands burn through its
per-command quota; Railway's Redis is flat-priced and on the private network).

```
browser ──► Vercel (web / studio) ──/api rewrite──► Railway API ──► Neon, Redis, R2
                                                   Railway worker ──┘ (ffmpeg, schedules)
browser ──► R2 presigned URLs (video upload and playback)
```

The browser only talks to the Vercel origin; Next.js forwards `/api/*` to the
API (`API_ORIGIN` in `next.config.ts`), so session cookies stay first-party.

## Files in the repository

- `apps/web/vercel.json`, `apps/studio/vercel.json`: install from the
  monorepo root, build the app with its workspace packages, and skip builds
  when nothing the app uses has changed.
- `infra/railway/api.json`, `infra/railway/worker.json`: Railway
  config-as-code (Dockerfile, health check, watch paths). Set each service's
  config file path to one of them.
- `.github/workflows/staging-db.yml`: runs migrations and the (idempotent) demo
  catalogue against Neon on every push to `develop` that changes a migration.
- Worker `SMS_PROVIDER=off`: no Sunday report SMS until Eskiz is set up.

## Variables

Generate each secret separately: `openssl rand -hex 32` (Git Bash on Windows).
The JWT key: `openssl genpkey -algorithm ed25519`, pasted with its BEGIN/END
lines (multi-line values are fine on Railway).

`WEB` and `STUDIO` below are the two Vercel URLs, `API` the Railway API URL,
`R2` is `https://<account-id>.r2.cloudflarestorage.com`.

### Railway: api

| Variable                                   | Value                                             |
| ------------------------------------------ | ------------------------------------------------- |
| `NODE_ENV`                                 | `production`                                      |
| `PORT`                                     | `4000` (the domain's target port)                 |
| `METRICS_PORT`                             | `0`                                               |
| `TRUST_PROXY_HOPS`                         | `2` (Vercel, then Railway's edge)                 |
| `CORS_ORIGINS`                             | `WEB,STUDIO`                                      |
| `DATABASE_URL`                             | Neon connection string                            |
| `REDIS_URL`                                | `${{Redis.REDIS_URL}}?family=0`                   |
| `JWT_PRIVATE_KEY`, `JWT_KEY_ID`            | Ed25519 PEM; e.g. `stg-1`                         |
| `AUTH_HMAC_SECRET`                         | hex secret                                        |
| `SMS_PROVIDER`, `TELEGRAM_BOT_TOKEN`       | `telegram`; a bot of its own (one poller per bot) |
| `CAPTCHA_PROVIDER`, `TURNSTILE_SECRET_KEY` | `turnstile`; secret key                           |
| `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`        | `R2` (both)                                       |
| `S3_REGION`, `S3_BUCKET`                   | `auto`; `mathpath-media`                          |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | R2 API token (Object Read & Write, this bucket)   |
| `MEDIA_KEY_SECRET`                         | hex secret (losing it breaks transcoded videos)   |
| `MEDIA_BROWSER_ORIGINS`                    | `WEB,STUDIO`                                      |
| `PAYMENT_PROVIDERS`                        | empty (checkout closed) or test cashboxes         |

### Railway: worker

`NODE_ENV=production`, `WORKER_METRICS_PORT=0`, `SMS_PROVIDER=off`,
`WEB_ORIGIN=WEB`, and the same `DATABASE_URL`, `REDIS_URL`, `S3_*`,
`MEDIA_KEY_SECRET` and `MEDIA_BROWSER_ORIGINS` as the API (Railway's
"shared variables" avoid typing them twice).

### Vercel: web and studio (same list for both projects)

| Variable                         | Value                                          |
| -------------------------------- | ---------------------------------------------- |
| `API_ORIGIN`                     | `API` (read at build time: redeploy on change) |
| `MEDIA_ORIGIN`                   | `R2`                                           |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key (build time)                |
| `NEXT_PUBLIC_TELEGRAM_BOT`       | bot username without `@` (build time)          |
| `ENABLE_EXPERIMENTAL_COREPACK`   | `1` (uses the pinned pnpm from `package.json`) |

Project settings: Root Directory `apps/web` (or `apps/studio`), Node.js 22.x,
Production Branch `develop`.

### GitHub repository secret

`STAGING_DATABASE_URL`: the Neon connection string, for `staging-db.yml`.

## Storage CORS (R2 bucket → Settings → CORS policy)

```json
[
  {
    "AllowedOrigins": ["WEB", "STUDIO"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["content-type", "range"],
    "MaxAgeSeconds": 3600
  }
]
```

## First admin

Sign up on the web app with your phone (the code comes from the Telegram bot),
then in Neon → SQL Editor:

```sql
INSERT INTO user_roles (user_id, role)
SELECT id, 'admin' FROM users WHERE phone_e164 = '+998XXXXXXXXX'
ON CONFLICT DO NOTHING;
```

Then sign in to the studio and enrol 2FA.

## Differences from production

One database role for migrations and the app (no `grants.sql`), no WAF, no
backups beyond Neon's own history, no Prometheus or Grafana (Railway and Vercel
logs instead), and data held outside Uzbekistan. Fine for demo data; do not put
real children's data here.
