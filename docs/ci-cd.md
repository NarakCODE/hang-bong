# HangBong CI/CD Operations & Setup Guide

This document describes the automated CI/CD pipeline in `.github/workflows/` for promoting code from `feature/*` / `fix/*` -> `development` (staging) -> `main` (production) and recovering from incidents.

---

## 1. Branching & Release Workflow

| Branch | Target Environment | Protection / Merge Policy |
| --- | --- | --- |
| `feature/*`, `fix/*` | — | Open PR into `development`. Squash-merged when `CI / gate` and `Security / secrets-and-deps` pass. |
| `development` | **Staging** | Protected. Auto-deploys via `deploy-staging.yml` on merge. Green staging automatically opens/updates a Release PR to `main` via `release-pr.yml`. |
| `main` | **Production** | Protected. Requires green `CI / gate`, `Security / secrets-and-deps`, reviewer approval, and `CODEOWNERS` sign-off on DB/CI/Docker changes. Auto-deploys via `deploy-production.yml` on merge. |
| `hotfix/*` | **Production** | Branched from `main`, PR merged to `main`. `hotfix-backport.yml` automatically opens a backport PR from `main` -> `development`. |

---

## 2. One-Time GitHub Repository Setup

### A. Create `development` Branch
From an up-to-date `main`:
```bash
git checkout main && git pull origin main
git checkout -b development
git push -u origin development
```

### B. Configure Repository Rulesets (`Settings -> Rules -> Rulesets`)
Create two branch rulesets:

1. **Protect `development`:**
   - Restrict deletions and force pushes.
   - Require a pull request before merging (`>= 1` approval, dismiss stale approvals).
   - Require status checks to pass (`Require branches to be up to date before merging`):
     - `CI / gate`
     - `Security / secrets-and-deps`
   - Require conversation resolution.
   - Allowed merge methods: Squash + Merge commit (for `hotfix/*` backports).

2. **Protect `main`:**
   - Restrict deletions and force pushes (no bypass).
   - Require a pull request before merging (`>= 1` or `2` approvals, **Require review from Code Owners**, dismiss stale approvals).
   - Require status checks to pass (`Require branches to be up to date before merging`):
     - `CI / gate`
     - `Security / secrets-and-deps`
   - Require conversation resolution.
   - Allowed merge method: Merge commit (preserves `development` -> `main` release history cleanly).

### C. Configure GitHub Environments (`Settings -> Environments`)
1. **`staging`:**
   - Deployment branches: Selected branches -> `development` only.
   - No manual approval wait (auto-deploys on merge).
2. **`production`:**
   - Deployment branches: Selected branches -> `main` only.
   - **Required reviewers:** Add repository maintainers.
   - *(Optional)* Wait timer: `0`–`5` minutes.

### D. Optional GitHub App for Automated Release PRs
GitHub intentionally blocks PRs created by the default `GITHUB_TOKEN` from triggering `pull_request` CI workflows. To ensure auto-opened Release PRs (`release-pr.yml`) and hotfix backport PRs (`hotfix-backport.yml`) trigger `ci.yml` automatically:
1. Create a minimal GitHub App owned by your account/org with **Contents: Read & Write** and **Pull requests: Read & Write**.
2. Install it on `NarakCODE/hang-bong`.
3. Set repo variable `RELEASE_APP_ID` and repo secret `RELEASE_APP_PRIVATE_KEY`.
*(If unset, workflows fall back to `GITHUB_TOKEN`; close/reopen or push an empty commit to trigger CI if needed.)*

---

## 3. GitHub Variables & Secrets Reference

### Repository-Level (`Settings -> Secrets and variables -> Actions`)
| Kind | Name | Example / Notes |
| --- | --- | --- |
| Variable | `NODE_VERSION` | `24` (matches `Dockerfile.api` / `Dockerfile.worker`) |
| Variable | `PNPM_VERSION` | `11.25.0` (matches `package.json`) |
| Variable | `RELEASE_APP_ID` | *(Optional)* GitHub App ID for Release/Backport PRs |
| Variable | `TURBO_TEAM` | *(Optional)* Turborepo Remote Cache team |
| Secret | `RELEASE_APP_PRIVATE_KEY` | *(Optional)* GitHub App private PEM key |
| Secret | `TURBO_TOKEN` | *(Optional)* Turborepo Remote Cache token |
| Secret | `TELEGRAM_NOTIFY_BOT_TOKEN` | *(Optional)* DevOps alert bot token (never share with tenant bots) |
| Secret | `TELEGRAM_NOTIFY_CHAT_ID` | *(Optional)* DevOps alert chat/group ID |

### Environment-Scoped (`staging` and `production` — completely isolated values)
| Kind | Name | Notes |
| --- | --- | --- |
| Variable | `CD_DEPLOY_ENABLED` | Set to `true` once VPS (`VPS_HOST` / `VPS_SSH_KEY`) and Vercel credentials are populated; otherwise workflows pass CI and push GHCR images while skipping automated deployment |
| Variable | `API_PUBLIC_URL` | e.g. `https://api-staging.hangbong.dev` / `https://api.hangbong.com` |
| Variable | `WEB_PUBLIC_URL` | e.g. `https://staging.hangbong.dev` / `https://hangbong.com` |
| Variable | `WORKER_HEALTH_URL` | *(Optional)* Public/reachable health probe URL if exposed |
| Variable | `SMOKE_STOREFRONT_SLUG` | *(Optional)* Storefront slug probed at `/s/<slug>` (e.g. `roastco` on staging) |
| Variable | `VERCEL_ORG_ID` | Vercel team/organization ID |
| Variable | `VERCEL_PROJECT_ID` | Vercel project ID (separate projects or staging/prod targets) |
| Variable | `VPS_USER` | *(Optional)* SSH user for VPS Compose deploy (defaults to `root`) |
| Variable | `NEON_PROJECT_ID` | *(Optional, external Postgres)* Neon project ID for pre-migration snapshot branches |
| Variable | `NEON_PARENT_BRANCH_ID` | *(Optional, external Postgres)* Neon production branch ID |
| Secret | `VPS_HOST` | VPS hostname or IP for Docker Compose + Caddy SSH deployment |
| Secret | `VPS_SSH_KEY` | SSH private key for `/opt/hangbong` Compose deployment |
| Secret | `VERCEL_TOKEN` | Scoped Vercel deployment token |
| Secret | `DATABASE_URL` | *(Optional)* External direct Postgres 17 URI if running migrations outside VPS Docker Compose |
| Secret | `DATABASE_SSL_CA` | *(Optional)* Base64 CA certificate for external TLS Postgres |
| Secret | `NEON_API_KEY` | *(Optional, external Postgres)* Neon API key for automated pre-migration branch snapshots |

> Runtime secrets (`MASTER_ENCRYPTION_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD`, `S3_*`, `BAKONG_API_TOKEN`, `GOOGLE_CLIENT_*`, `RESEND_API_KEY`) live only inside the VPS `/opt/hangbong/.env` (or Dokploy) and **Vercel** environment configs — not in GitHub Actions.

---

## 4. Hosting Configuration Checklist

### Vercel (`apps/web`)
- Root Directory: `apps/web` (`apps/web/vercel.json` drives monorepo install & build).
- Disable automatic Git production deployments on `development`/`main` (or configure Vercel **Ignored Build Step** to exit `0` when `VERCEL_GIT_COMMIT_REF` is `main` or `development`) so GitHub Actions deploys `apps/web` via `vercel deploy --prebuilt` **only after** DB migrations and API `/ready` succeed.
- PR Preview deployments can remain enabled for UI review.

### VPS Compose Stack (`apps/api`, `apps/worker`, `postgres`, `redis`, `caddy`)
- Deployed from immutable GHCR runtime digests (`ghcr.io/narakcode/hang-bong-runtime`) via [deploy/docker-compose.ghcr.yml](../deploy/docker-compose.ghcr.yml) + [deploy/Caddyfile](../deploy/Caddyfile) (or via Dokploy using [deploy/docker-compose.prod.yml](../deploy/docker-compose.prod.yml)).
- `provision-roles` and `migrate` run as one-shot Compose dependencies before `api` and `worker` start (`RUN_MIGRATIONS_ON_BOOT=false` on `api`).
- **Health / Readiness Probes:**
  - `api`: HTTP `GET /ready` on port `4000` (probes Postgres + Redis).
  - `worker`: HTTP `GET /ready` on port `4001`.
- **Production Availability:**
  - `deploy-vps` runs before `_deploy-env.yml` so `api` `/ready` passes before Vercel `--prebuilt` cutover and smoke tests.
  - Never share a Telegram bot token between staging and production (`setWebhook` overwrites the URL globally per bot).

---

## 5. Database Migration Rules

1. **Always generate SQL migrations:** Run `pnpm --filter @hangbong/db db:generate` whenever `packages/db/src/schema.ts` changes and commit both `packages/db/drizzle/*.sql` and `packages/db/drizzle/meta/_journal.json`. CI verifies journal integrity and runs `drizzle-kit check`.
2. **Expand-and-Contract (Backward Compatibility):**
   - Release `N`: add nullable columns/tables or defaults; ship code compatible with both old and new schemas.
   - Release `N+1`: remove deprecated columns/constraints only after Release `N` is stable and outside the rollback window.
3. **Destructive DDL Gate:** `scripts/ci/check-migrations.mjs` blocks `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `ALTER COLUMN ... TYPE`, and `ADD COLUMN ... NOT NULL` without `DEFAULT` unless the PR explicitly carries the `allow-destructive-migration` label and `CODEOWNERS` approval.
4. **Concurrency & Locking:** `packages/db/src/migrate.ts` acquires `pg_advisory_lock(hashtext('hangbong_drizzle_migrate'))` with `lock_timeout = 10s` and `statement_timeout = 120s`, and `audit-trigger.ts` checks `pg_trigger` before creating the trigger so no-op runs take zero exclusive table locks.

---

## 6. Rollback SOP

### Fast Code Rollback (Backward-Compatible Schema)
1. Open **Actions -> Rollback Environment -> Run workflow**.
2. Choose `environment` (`staging` or `production`).
3. Enter `target_sha` (the 12+ char commit SHA of the previous healthy release, or full `sha256:...` digest from the previous GitHub Release).
4. *(Optional)* Enter `vercel_deployment_url` (required for staging web rollback; production defaults to `vercel rollback`).
5. Enter a concise `reason` and run. Concurrency group `deploy-<env>` serializes the rollback against any active deploy, updates VPS Compose (`API_IMAGE` / `WORKER_IMAGE`) to the immutable GHCR digest, rolls back Vercel, runs smoke checks, and alerts Telegram.

### Database Rollback (Non-Backward-Compatible Migration)
Drizzle does **not** run automatic down-migrations. If a migration corrupts schema or data:
1. Stop `worker` and put `api` in maintenance mode (`docker compose stop worker api`).
2. Prefer a **forward-fix** migration PR if existing data is intact.
3. Otherwise restore Postgres from your R2/pg_dump backup (see [deploy/CUTOVER.md](../deploy/CUTOVER.md)), run `Rollback Environment` to restore the prior API/Worker/Web release, and let `khqr-poller` reconcile any Tier-2 Bakong payments that settled during the window.
