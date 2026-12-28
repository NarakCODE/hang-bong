<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/hangbong/hangbong-logo-dark.svg">
    <img src="apps/web/public/brand/hangbong/hangbong-logo-light.svg" alt="HangBong" height="56">
  </picture>
</p>

<p align="center">
  Sell on Telegram, and run the whole shop from one dashboard.<br>
  Built for merchants in Cambodia: Khmer and English, USD and KHR, KHQR payments.
</p>

<p align="center">
  <a href="https://github.com/NarakCODE/hang-bong/actions/workflows/deploy-production.yml"><img src="https://github.com/NarakCODE/hang-bong/actions/workflows/deploy-production.yml/badge.svg" alt="Production deploy status"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D24-339933" alt="Node 24 or newer">
  <img src="https://img.shields.io/badge/pnpm-11-F69220" alt="pnpm 11">
</p>

![HangBong: Telegram, Messenger and Instagram stores in one console](apps/web/public/og-image.png)

## Contents

- [What it does](#what-it-does)
- [How it fits together](#how-it-fits-together)
- [Quick start](#quick-start)
- [Connect a Telegram bot locally](#connect-a-telegram-bot-locally)
- [Configuration](#configuration)
- [Commands](#commands)
- [Database](#database)
- [Testing](#testing)
- [API overview](#api-overview)
- [Interface and components](#interface-and-components)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [Troubleshooting](#troubleshooting)

## What it does

HangBong is a subscription service. Each merchant connects their own Telegram bot, and HangBong gives them a shop that customers open inside Telegram and a web dashboard to run it.

**For customers**

- Browse and order in a Telegram Mini App (`/s/<shop>`) or by chatting with the shop's bot.
- Pay by KHQR, then follow the order on a tracking page.
- Choose delivery or pickup, with fees worked out from the shop's zones and rates.

**For merchants**

| Area | What they can do |
| --- | --- |
| Inbox | Answer customers from every connected channel, use quick replies, and take orders in the chat. AI reply drafts are optional. |
| Orders | Check payments, fulfil, cancel, and print invoices, receipts and parcel labels. |
| Catalog | Manage products, variants, categories, stock and media. Products can be physical, digital keys or services. |
| Customers | Keep profiles and labels, and send broadcasts to chosen groups. |
| Content | Post products to a Telegram channel, write captions with AI, and plan posts on a calendar. Posts for Facebook, Instagram and TikTok are reminders, not automatic. |
| Shop design | Change the look of the Mini App and the bot's menu and messages. |
| Finance | See revenue and export it as CSV or XLSX. |
| Team | Invite staff as manager, cashier, fulfillment or catalog editor. |
| Integrations | Send signed webhooks to other systems, or connect an AI assistant through the MCP server. |

**For the platform team**, the admin console (`/admin`) covers merchant approvals, stores, subscription billing, sign-up countries, system health and an audit log.

### Channel and payment status

| Feature | Status |
| --- | --- |
| Telegram bot and Mini App | Available |
| Facebook Messenger | Behind `OMNICHANNEL_MESSENGER_ENABLED`; needs a reviewed Meta app |
| Instagram | Behind `OMNICHANNEL_INSTAGRAM_ENABLED`; needs a Meta app |
| WhatsApp | Not built yet |
| KHQR, checked by the merchant | Available |
| KHQR, confirmed automatically through Bakong | Needs `BAKONG_API_TOKEN` |
| ABA PayWay | API and worker support only; no dashboard setup screen yet |

## How it fits together

```mermaid
flowchart LR
  customer([Customer in Telegram]) --> web
  merchant([Merchant or admin]) --> web
  telegram[Telegram and Meta] -- webhooks --> api
  web["apps/web<br>Next.js"] --> api["apps/api<br>Fastify"]
  api --> pg[(PostgreSQL)]
  api <--> redis[(Redis)]
  redis <--> worker["apps/worker<br>BullMQ"]
  worker --> pg
  worker -- messages --> telegram
  worker -- payment checks --> bank[Bakong and PayWay]
  api --> media[(Cloudflare R2<br>or local disk)]
```

| Path | Package | Role |
| --- | --- | --- |
| `apps/web` | `web` | Landing page, dashboard, admin console and Mini App shop. Next.js App Router. |
| `apps/api` | `@hangbong/api` | REST API, Telegram bot, webhooks, sign-in, permissions, live updates and MCP server. Fastify. |
| `apps/worker` | `@hangbong/worker` | Background jobs: sending messages, checking payments, releasing expired stock holds, scheduled posts and broadcasts, subscription reminders. BullMQ. |
| `packages/db` | `@hangbong/db` | PostgreSQL schema and migrations (Drizzle), encryption, KHQR and shared commerce logic. |
| `packages/contracts` | `@hangbong/contracts` | Zod schemas, permissions, error codes and types shared by every app. |
| `packages/location` | `@hangbong/location` | Location data, lookup and delivery zone matching. |
| `packages/ui` | `@workspace/ui` | Shared BoardUI components and design tokens. |
| `packages/eslint-config`, `packages/typescript-config` | `@workspace/*` | Shared lint and TypeScript settings. |

Other folders: `deploy/` (Compose files and the production runbook), `scripts/` (CI and operations), `ops/` (Prometheus alerts) and `postman/` (API collection).

Three rules shape most of the code:

- **Every store's data is separate.** Queries on store data are always limited by `storeId`, and permissions are checked on the API.
- **Money is a whole number in the smallest unit.** That means cents for USD and riel for KHR, never decimals.
- **Jobs and payments can safely run twice.** Retries and repeated webhooks must not charge, credit or deliver again.

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer, [pnpm](https://pnpm.io/installation) 11 and [Docker](https://docs.docker.com/get-docker/).

```bash
git clone https://github.com/NarakCODE/hang-bong.git
cd hang-bong
pnpm install

# Local settings. The defaults work as they are.
cp .env.example .env

# PostgreSQL 17 and Redis 7
docker compose up -d

# Build the database package and what it needs, then create and fill the database
pnpm --filter "@hangbong/db..." build
pnpm --filter @hangbong/db db:migrate
pnpm --filter @hangbong/db db:seed

# Start the web app, API and worker together
pnpm dev
```

| Open | Address |
| --- | --- |
| Web app | <http://localhost:3000> |
| Sample shop | <http://localhost:3000/s/roastco> |
| API health | <http://localhost:4000/ready> |
| Worker health | <http://localhost:4001/ready> |

Sign in at <http://localhost:3000/login> with a sample account:

| Account | Email | Password |
| --- | --- | --- |
| Shop owner | `owner@roastco.shop` | `HangBong-Owner-1` |
| Super admin | `admin@hangbong.dev` | `HangBong-Super-Admin-1` |

The super admin also needs a six-digit code. Add `SEED_SUPER_ADMIN_TOTP_SECRET` from `.env` to an authenticator app to get one. These accounts are for local use only: change every `SEED_*` value before seeding a shared environment.

Emails, including sign-up codes, are printed in the API log instead of being sent, because `EMAIL_MODE=console`.

## Connect a Telegram bot locally

The sample shop works in a normal browser. To test a real bot, Telegram has to reach your computer over HTTPS:

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Open two HTTPS tunnels, for example with ngrok: one to port 3000 and one to port 4000.
3. Put the addresses in `.env.local`, which overrides `.env` and stays out of git:

   ```dotenv
   API_PUBLIC_URL=https://<your-api-tunnel>
   MINI_APP_BASE_URL=https://<your-web-tunnel>
   CORS_ORIGIN=http://localhost:3000,https://<your-web-tunnel>
   ```

4. Restart `pnpm dev`, sign in as the shop owner, and add the token in the dashboard's channel settings.

HangBong then registers the webhook and sets the bot's menu button to open the shop.

## Configuration

Settings are read from the repository root. The first match wins: real environment variables, then `.env.<NODE_ENV>.local`, `.env.local` (not in tests), `.env.<NODE_ENV>` and `.env`.

[`.env.example`](.env.example) lists the common settings with notes, and [`deploy/.env.prod.example`](deploy/.env.prod.example) covers production.

**Required**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection |
| `REDIS_URL` | Redis connection for queues, rate limits and live updates |
| `JWT_SECRET` | Signs sessions. Changing it signs everyone out. |
| `MASTER_ENCRYPTION_KEY` | 32 bytes, as 64 hex characters. Encrypts bot tokens, two-step sign-in secrets, PayWay keys and digital stock. |

> [!WARNING]
> Keep a safe copy of the production `MASTER_ENCRYPTION_KEY`. If it is lost or changed, the data it encrypted cannot be read again, even from a backup.

**Addresses**

| Variable | Purpose |
| --- | --- |
| `API_PUBLIC_URL` | Public address of the API. Must be HTTPS for Telegram webhooks. |
| `MINI_APP_BASE_URL` | Public address of the web app, used in shop links |
| `CORS_ORIGIN` | Web addresses allowed to call the API, separated by commas |
| `NEXT_PUBLIC_SSE_ORIGIN` | API address the browser uses for live updates in production |

**Optional services**

| Variables | Turns on |
| --- | --- |
| `S3_*` | Media storage on Cloudflare R2. Without it, uploads go to local disk. |
| `EMAIL_MODE`, `RESEND_API_KEY`, `EMAIL_FROM` | Real email through Resend |
| `BAKONG_API_TOKEN` | Automatic KHQR payment checks |
| `GEMINI_API_KEY` | AI replies and captions |
| `GOOGLE_*`, `TELEGRAM_CLIENT_*`, `FACEBOOK_*` | Sign-in with Google, Telegram and Facebook |
| `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare bot protection on sign-in forms |
| `OMNICHANNEL_*`, `META_*` | Messenger and Instagram |
| `COUNTRY_ACCESS_MODE`, `ALLOWED_SIGNUP_COUNTRIES` | Limits on which countries can sign up |
| `TELEGRAM_NOTIFY_*`, `DAILY_OPS_*` | Security alerts and a daily summary for the platform team |
| `METRICS_TOKEN` | Access to `/metrics` from outside the server |

Never commit real secrets. CI scans every pull request for them.

## Commands

Run these from the repository root:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the web app, API and worker, and reloads on changes |
| `pnpm build` | Builds everything for production |
| `pnpm typecheck` | Checks types in every package |
| `pnpm lint` | Runs ESLint on the web app and UI package |
| `pnpm lint:css` | Checks the CSS files |
| `pnpm test` | Runs the unit tests, plus the database tests |
| `pnpm format` | Formats the web app and UI package with Prettier |

To work on one package, use a filter, for example `pnpm --filter @hangbong/api dev` or `pnpm --filter web test`.

## Database

| Command | What it does |
| --- | --- |
| `pnpm --filter @hangbong/db db:migrate` | Applies new migrations |
| `pnpm --filter @hangbong/db db:seed` | Adds the sample shop and accounts, if they are missing |
| `pnpm --filter @hangbong/db db:provision-roles` | Creates separate, limited database users for migrations, API and worker |

Rules for migrations:

- Never edit a migration that has been applied. Add a new one that is safe to run twice.
- Write new migrations by hand: add the next numbered SQL file in `packages/db/drizzle`, its entry in `meta/_journal.json`, and the same change in `packages/db/src/schema.ts`. Do not commit the output of `db:generate` as it is. The saved schema snapshots stop at `0003`, so it repeats changes that are already applied.
- Check your files with `node scripts/ci/check-migrations.mjs`.
- Keep changes compatible with the API and worker versions already running: add first, remove in a later release.
- Dropping data needs the `allow-destructive-migration` label on the pull request and a rollback plan.

To start again with an empty local database, run `docker compose down -v`. This deletes all local data. Then repeat the steps from `docker compose up -d`.

## Testing

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

The database tests use the PostgreSQL in your `.env`, so point it at a local database, never a shared one.

The API also has integration tests that need PostgreSQL and Redis. They are not part of `pnpm test` or CI. Run one file at a time from `apps/api`:

```bash
cd apps/api
NODE_ENV=test node --import tsx --test --test-force-exit test/store-currency-e2e.test.ts
```

## API overview

The API listens on port 4000. Most routes are under `/api/v1`, and store routes are under `/api/v1/stores/:storeId`.

| Route | Purpose |
| --- | --- |
| `/api/v1/auth/*` | Sign-up, sign-in, two-step codes, password reset and social sign-in |
| `/api/v1/stores/:storeId/*` | Catalog, orders, inbox, customers, finance, delivery and settings |
| `/api/v1/storefront/*` | Mini App shop: catalog, cart and checkout |
| `/api/v1/admin/*` | Platform administration |
| `/api/v1/realtime/events`, `/api/v1/ws` | Live updates over server-sent events and WebSocket |
| `/webhooks/telegram/:storeId` | Messages from Telegram |
| `/mcp` | MCP server with OAuth, for AI assistants |
| `/health`, `/ready`, `/metrics` | Health checks and Prometheus metrics |

A successful JSON response has a `data` field. An error has an `error` field with `code`, `message`, `details` and `requestId`. To try the routes, import [`postman/HangBong.postman_collection.json`](postman/HangBong.postman_collection.json) into Postman.

## Interface and components

Every screen uses [BoardUI](https://github.com/BoardUI/boardui) with Tailwind CSS 4 and Remix icons. Do not add another component library or icon set.

```tsx
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
```

To add a component, run the BoardUI tool inside `packages/ui`:

```bash
cd packages/ui
npx boardui@latest add <component> --yes
```

Before you change a screen, read [`DESIGN.md`](DESIGN.md) and the BoardUI section of [`AGENTS.md`](AGENTS.md). Text is in `apps/web/messages/en` and `apps/web/messages/km`, and some components keep their own Khmer and English text. Check both languages, and check each page at 375px wide.

## Deployment

The web app runs on Vercel. The API, worker, PostgreSQL and Redis run in Docker Compose on a server, behind Caddy. Media is stored in Cloudflare R2.

```mermaid
flowchart LR
  branch[Feature branch] -- pull request --> dev[development]
  dev -- tests, then deploy --> staging[Staging]
  staging -- automatic release PR --> main[main]
  main -- tests, then deploy --> prod[Production]
```

- A push to `development` or `main` runs the full checks, builds one Docker image for the API and worker, scans it, and deploys it.
- After a staging deploy, a workflow opens the release pull request from `development` to `main`. Merge it with **Create a merge commit**, not squash, or the next release will have false conflicts.
- To undo a release, run the **Rollback Environment** workflow in GitHub Actions. It does not undo database migrations.

Server setup, DNS, backups, restore tests and the smoke test list are in the [production runbook](deploy/CUTOVER.md).

## Contributing

1. Branch from `development`: `feature/<name>` or `fix/<name>`. For an urgent production fix, branch `hotfix/<name>` from `main`.
2. Make the change, with tests for the behavior you changed.
3. Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`.
4. Open a pull request into `development` and fill in the template. Hotfixes go into `main`, and a workflow opens the pull request that brings them back to `development`.

The rules for access control, payments and database changes are in the [project constitution](.specify/memory/constitution.md). AI coding agents should start with [`AGENTS.md`](AGENTS.md).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `REDIS_URL is required`, or a similar message | Copy `.env.example` to `.env` in the repository root. |
| Seeding fails because a module is missing | Run `pnpm --filter "@hangbong/db..." build` first. |
| Port 5432 or 6379 is already in use | Stop the other PostgreSQL or Redis, or change the port in `docker-compose.yml` and `.env`. |
| `API_PUBLIC_URL must be an https:// URL` when connecting a bot | Use an HTTPS tunnel, as in [Connect a Telegram bot locally](#connect-a-telegram-bot-locally). |
| The worker logs `bakong_token_missing` | Expected without `BAKONG_API_TOKEN`. Merchants can still check payments by hand. |
| One web test expects `http://127.0.0.1:4000` | The test reads `API_PUBLIC_URL` from your `.env`. Comment that line and `API_URL` out while you run it. |
