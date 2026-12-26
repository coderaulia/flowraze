# FlowRaze Cloudflare Deployment Guide

This guide covers an **optional** serverless deployment of FlowRaze on **Cloudflare Pages** (frontend) and **Cloudflare Workers** (API), backed by an externally hosted PostgreSQL database via **Cloudflare Hyperdrive**. The existing Node.js/VPS deployment in [docs/deployment.md](./deployment.md) continues to work unchanged.

## Architecture Overview

| Component | Service | Notes |
|-----------|---------|-------|
| Frontend (`@flowraze/web`) | Cloudflare Pages | Static Vite SPA built from `apps/web/dist` |
| API (`@flowraze/api`) | Cloudflare Workers (`flowraze-api`) | Entry `apps/api/src/worker.ts` with `nodejs_compat` |
| Database connection | Cloudflare Hyperdrive (`HYPERDRIVE`) | Points to an external PostgreSQL 14+ instance with query caching disabled |
| Auth rate limiting | Durable Objects (`RATE_LIMITER`) | SQLite-backed `RateLimiter` class (one object per limiter key) |
| Transactional email | Resend REST API (`RESEND_API_KEY`) | HTTP `fetch` transport (replaces SMTP on Workers) |
| Background jobs | Workers Cron Triggers | Runs webhook retries, automation retries, and subscription renewals |

## Prerequisites & Workers Plan Requirements

- **Node.js 22.23.4+ or 24.22.1+ (LTS)** and **pnpm 8+** on your local machine / CI runner.
- **Externally hosted PostgreSQL 14+** reachable over TLS (e.g., Neon, Supabase, AWS RDS, or managed Postgres).
- **Cloudflare Workers Paid plan ($5/month base, Standard usage model) — Required:**
  - FlowRaze hashes and verifies passwords with `bcryptjs` (cost factor 10), which takes tens of milliseconds of CPU time in JavaScript.
  - The **Workers Free plan** enforces a hard **10 ms** CPU limit per invocation, which will cause login, registration, password reset, and invite acceptance requests to fail with CPU limit errors (`Error 1102`).
  - The **Workers Paid plan** provides a **30 second** default CPU limit per HTTP invocation (configurable up to **5 minutes**) and includes 30 million CPU-ms and 10 million requests per month. Hyperdrive and SQLite-backed Durable Objects are also available on the Free plan, so CPU time is the reason to upgrade.
  - Reference: [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) and [Cloudflare Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/).
- **Resend account** (with a verified sending domain) for transactional emails (verification, invites, password resets, billing notices).

## 1. Run Database Migrations (Outside Workers)

Always run Prisma schema migrations from a trusted developer machine or CI/CD pipeline against the **direct** PostgreSQL connection string — **never** from inside the Worker.

```bash
pnpm install
pnpm --filter @flowraze/api run prisma:generate
DATABASE_URL="postgresql://user:password@db-host.example.com:5432/flowraze?sslmode=require" \
  pnpm --filter @flowraze/api run prisma:deploy
```

Skip `prisma:seed` on real production databases unless you intentionally want the demo tenants and users.

## 2. Create a Hyperdrive Configuration (Caching Disabled)

FlowRaze reads its own writes across authentication (email verification, password reset), billing/checkout updates, and CRM mutations. **Query caching must be disabled** (`--caching-disabled`) so Hyperdrive provides connection pooling without serving stale reads.

```bash
pnpm --filter @flowraze/api exec wrangler hyperdrive create flowraze-db \
  --connection-string="postgresql://user:password@db-host.example.com:5432/flowraze?sslmode=require" \
  --caching-disabled
```

Copy the returned Hyperdrive ID into [`apps/api/wrangler.jsonc`](../apps/api/wrangler.jsonc):

```jsonc
"hyperdrive": [
  { "binding": "HYPERDRIVE", "id": "<YOUR_HYPERDRIVE_ID>" }
]
```

Verify the required bindings in `apps/api/wrangler.jsonc` remain intact:
- `HYPERDRIVE` — Hyperdrive database pool binding
- `RATE_LIMITER` — Durable Object binding (`class_name: "RateLimiter"`, SQLite migration `v1`)

Reference: [Cloudflare Hyperdrive Query Caching](https://developers.cloudflare.com/hyperdrive/configuration/query-caching/).

## 3. Configure Worker Vars vs. Secrets

### Non-sensitive `vars` (`apps/api/wrangler.jsonc`)

Update the `"vars"` block in `apps/api/wrangler.jsonc` for your domains and environment:

```jsonc
"vars": {
  "NODE_ENV": "production",
  "APP_URL": "https://app.yourdomain.com",
  "ALLOWED_ORIGINS": "https://app.yourdomain.com",
  "MIDTRANS_PRODUCTION": "true",
  "MIDTRANS_MERCHANT_ID": "G000000000",
  "EMAIL_FROM": "FlowRaze <noreply@yourdomain.com>"
}
```

- `ALLOWED_ORIGINS` accepts a comma-separated list of allowed frontend origins.
- `EMAIL_FROM` (or `SMTP_FROM`) must use a sender domain verified in Resend.

### Secrets (`wrangler secret put`)

Never commit secrets to `wrangler.jsonc`. Set them with Wrangler (from the repo root via `pnpm --filter @flowraze/api exec`):

```bash
# Required — generate with: openssl rand -hex 32
pnpm --filter @flowraze/api exec wrangler secret put JWT_SECRET

# Required for transactional email on Workers (takes precedence over SMTP)
pnpm --filter @flowraze/api exec wrangler secret put RESEND_API_KEY

# Required for paid self-service billing via Midtrans
pnpm --filter @flowraze/api exec wrangler secret put MIDTRANS_SERVER_KEY
pnpm --filter @flowraze/api exec wrangler secret put MIDTRANS_CLIENT_KEY
```

> **Note on email delivery:** When `RESEND_API_KEY` is set, FlowRaze sends email via Resend's REST API (`POST https://api.resend.com/emails`) with a 10-second timeout. If neither `RESEND_API_KEY` nor SMTP credentials are configured while `NODE_ENV=production`, no email is sent and a warning is logged without leaking recipients, bodies, or tokens.

## 4. Build, Verify & Deploy the API Worker

The `@flowraze/api` package exposes three Worker scripts in `apps/api/package.json`:

```bash
# Optional: run locally against Wrangler dev runtime
pnpm --filter @flowraze/api run worker:dev

# Verify the Worker bundle compiles cleanly without deploying
pnpm --filter @flowraze/api run worker:build

# Deploy to Cloudflare Workers
pnpm --filter @flowraze/api run worker:deploy
```

After deploying, attach your API custom domain (e.g., `api.yourdomain.com`) in **Cloudflare Dashboard → Workers & Pages → `flowraze-api` → Settings → Domains & Routes**.

## 5. Deploy the Frontend on Cloudflare Pages

1. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Pages → Connect to Git** and select the FlowRaze repository.
2. Configure the build settings from the **monorepo root** (`/`):
   - **Build command:** `pnpm --filter @flowraze/web build`
   - **Build output directory:** `apps/web/dist`
3. Add build-time environment variables:
   - `VITE_API_URL=https://api.yourdomain.com`
   - `NODE_VERSION=22` (or `24`)
4. Deploy and attach your frontend custom domain (e.g., `app.yourdomain.com`), ensuring it matches `APP_URL` and `ALLOWED_ORIGINS` on the Worker.

> **Important:** `VITE_API_URL` is a **build-time** Vite variable baked into the compiled JavaScript bundle. If you change the API domain, trigger a fresh Pages build so the new URL takes effect.

Cloudflare Pages serves `index.html` automatically for unmatched client-side routes (SPA fallback) as long as no `404.html` exists in `apps/web/dist`.

## 6. Configure the Midtrans Webhook URL

In the Midtrans Dashboard (**Settings → Configuration → Payment Notification URL**), set the webhook endpoint to your Worker's custom domain:

```text
https://api.yourdomain.com/api/checkout/webhook
```

Confirm that `MIDTRANS_PRODUCTION` (`"true"` or `"false"`), `MIDTRANS_SERVER_KEY`, and `MIDTRANS_CLIENT_KEY` all match the same Midtrans environment (Production vs. Sandbox).

## 7. Scheduled Jobs (Crons)

`apps/api/wrangler.jsonc` registers two Cron Triggers dispatched by `apps/api/src/worker.ts` into `apps/api/src/jobs.ts`:

| Schedule | Handler | Work Performed |
|----------|---------|----------------|
| `* * * * *` (every minute) | `runFrequentJobs` | Processes pending outbound webhook retries and automation retries |
| `0 * * * *` (hourly) | `runRenewalJob` | Processes subscription renewals and expiry notifications |

> **Warning — Do not run VPS and Workers schedulers permanently together:** While jobs claim work in PostgreSQL, permanently running both the VPS Node server (`apps/api/dist/index.js` intervals) and the Cloudflare Worker Cron Triggers against the same database adds unnecessary database contention and risks overlapping lifecycle checks. During a migration from VPS to Workers, keep any dual-running window brief and stop the VPS PM2 process (`pm2 stop flowraze-api`) as soon as DNS/traffic cutover is complete.

## 8. Post-Deploy Checks

```bash
# 1. Health check
curl -i https://api.yourdomain.com/api/health

# 2. Stream live Worker logs while testing
pnpm --filter @flowraze/api exec wrangler tail
```

Verify end-to-end from `https://app.yourdomain.com`:
- **CORS & Auth:** Sign up, verify login works, and confirm 6 rapid invalid login attempts from one IP return HTTP `429` with `RateLimit-*` headers (while another IP still succeeds).
- **Email delivery:** Trigger a verification or password-reset email and confirm delivery in the Resend dashboard.
- **Billing & Midtrans:** Open Settings → Billing, verify `GET /api/checkout/config` succeeds, and send a test webhook notification from Midtrans.
- **Crons:** Check **Cloudflare Dashboard → `flowraze-api` → Logs / Triggers** after 1–2 minutes to confirm `* * * * *` invocations complete cleanly.

## 9. Rollback

### API Worker

List recent deployments and roll back immediately to the previous (or a specific) version:

```bash
pnpm --filter @flowraze/api exec wrangler deployments list
pnpm --filter @flowraze/api exec wrangler rollback
# Or roll back to a specific deployment/version ID:
pnpm --filter @flowraze/api exec wrangler rollback <DEPLOYMENT_OR_VERSION_ID>
```

You can also roll back from **Cloudflare Dashboard → Workers & Pages → `flowraze-api` → Deployments → (⋮) → Rollback** (available for the 100 most recent versions; see [Cloudflare Workers Rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)).

### Frontend (Cloudflare Pages)

In **Cloudflare Dashboard → Workers & Pages → your Pages project → Deployments**, open the menu on a previous known-good deployment and choose **Rollback to this deployment**.

### Database

Prisma migrations are forward-only. Keep schema migrations backward-compatible with the previous application version when deploying, or restore from a PostgreSQL backup/snapshot if a destructive schema change must be reverted.
