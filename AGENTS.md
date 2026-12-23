Before building or changing UI, read DESIGN.md. The UI is moving from NarakUI to BoardUI: its "BoardUI migration" section says which areas have moved and the rules for them. On migrated pages use `cx` from `@workspace/ui/utils/cx` instead of `cn`.
Always import `cn` from `@workspace/ui/lib/utils` (or `@/lib/utils` in `apps/web`, never `"cn"` directly), use NarakUI design tokens from the theme (`packages/ui/src/styles/globals.css`), and read https://ui.narakcode.dev/llms.txt before adding or customizing `@narakui` components.

## Repository Overview

HangBong is a pnpm + Turborepo monorepo (Node 24+, TypeScript) for Telegram commerce, merchant operations, and Mini App storefronts:

- `apps/web` (`web`) — Next.js App Router dashboard, admin console, public marketing landing page, and Telegram Mini App storefront (`/s/[slug]`).
- `apps/api` (`@hangbong/api`) — Fastify REST API, Telegram bot engine/webhooks, auth/RBAC, orders, wallet, and media storage.
- `apps/worker` (`@hangbong/worker`) — BullMQ background workers (Telegram outbound delivery, KHQR payment polling, reservation expiry).
- `packages/db` (`@hangbong/db`) — PostgreSQL (Drizzle ORM) schema, migrations, encryption, Bakong KHQR client, and commerce/delivery helpers.
- `packages/contracts` (`@hangbong/contracts`) — Shared Zod schemas, RBAC permissions, error codes, and domain types.
- `packages/ui` (`@workspace/ui`) — Shared NarakUI primitives and Tailwind v4 design tokens (`src/styles/globals.css`).
- `packages/eslint-config` & `packages/typescript-config` — Shared ESLint flat configs (including `design-rules.js`) and TS bases.

## Verification Commands

- `pnpm typecheck` — TypeScript check across all apps and packages.
- `pnpm lint` — ESLint across `apps/web` and `packages/ui`.
- `pnpm lint:design` — Standalone zero-dep `DESIGN.md` rule check across `apps/web/**/*.{ts,tsx}` (`scripts/design-lint.mjs`; add `--strict` for dark-mode `text-brand-cobalt` contrast and `--css` for non-prototype CSS checks). Skips `packages/ui/**` and `panelo-ui`.
- `pnpm test` — Unit test suites across workspaces (`apps/api`, `apps/web`).
- `pnpm build` — Full production build across all workspaces.

## Conventions & Never

- Follow `DESIGN.md` strictly for all `apps/web` UI changes (semantic tokens only, weights 400/500, sentence case, motion `< 300ms`, no gradients or non-floating shadows, no `active:scale-[0.97]` hold shrink). Never create a duplicate `DESIGN_RULES.md` — update `DESIGN.md` instead.
- Do not treat `apps/web/components/panelo-ui/**` or `apps/web/app/prototypes/**/*.css` as compliant reference patterns (`panelo-ui` is exempt from `design-rules` and `pnpm lint:design`); always pass `shadow-none border border-border-gray` on flat `<Card>`s.
- Scope UI audit/unslop passes to one route group at a time per `DESIGN.md` ("Audit, Visual Verification & Cut Protocol"): pass lint/typecheck/`--strict` gates, verify light/`.dark`/`375px` screenshots, run the Cut pass, and keep ephemeral screenshots out of git unless explicitly requested.
- Keep shared UI primitives in `packages/ui` lean; do not add unused components or dependencies.
- Never modify applied v2.0 Drizzle migrations starting from `packages/db/drizzle/0000_init.sql`; add new idempotent migrations after `0000_init`.
- Never hardcode secrets, ask for API keys/secrets in chat, or bypass RBAC/auth checks.
- Never install paid packages, push, deploy, delete data, or spend money without explicit user approval.
- Never pretend a test or check ran; every reported result must come from a real command run in this session.
- Never pass a thinking budget parameter; use Gemini 4 Neon (`high` for plan/review, `xhigh` only for one deep bug) for orchestration and Gemini 4 Hydrogen for workers.

## Agent Team & Ownership

The user talks only to `@coordinator`. Workers edit only their owned paths and report to `@verifier`. `@verifier` runs on a different model than workers and never edits files. Keep stable rules at the top of prompts for implicit caching.

| Agent             | Spec                               | OWNS                                      | MUST NOT TOUCH                                                                                        | DONE MEANS                                                                                                                                          | REPORTS TO     |
| ----------------- | ---------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `@data-contracts` | `.agents/agents/data-contracts.md` | `packages/db/**`, `packages/contracts/**` | `packages/db/drizzle/0000_init*`, `apps/**`, `packages/ui/**`, root configs                           | `pnpm --filter @hangbong/contracts --filter @hangbong/db typecheck && pnpm --filter @hangbong/db test`                                              | `@verifier`    |
| `@backend`        | `.agents/agents/backend.md`        | `apps/api/**`, `apps/worker/**`           | `packages/db/**`, `packages/contracts/**`, `apps/web/**`, `packages/ui/**`                            | `pnpm --filter @hangbong/api --filter @hangbong/worker typecheck && pnpm --filter @hangbong/api --filter @hangbong/worker test`                     | `@verifier`    |
| `@frontend`       | `.agents/agents/frontend.md`       | `apps/web/**`, `packages/ui/**`           | `apps/api/**`, `apps/worker/**`, `packages/db/**`, `packages/contracts/**`, `scripts/design-lint.mjs` | `pnpm --filter web --filter @workspace/ui typecheck && pnpm --filter web --filter @workspace/ui lint && pnpm lint:design && pnpm --filter web test` | `@verifier`    |
| `@verifier`       | `.agents/agents/verifier.md`       | Read-only audit across all changed paths  | All files (never edits)                                                                               | Full `pnpm typecheck && pnpm lint && pnpm lint:design && pnpm test && pnpm build` + last 20 lines pasted                                            | `@coordinator` |

## Done Means & Verifier Protocol

- A task is done only when the owning worker's scoped commands pass and `@verifier` independently verifies the diff.
- `@verifier` opens every cited file, reruns tests/typecheck/lint/build, pastes the last 20 lines of command output, and rejects any claim or number with no command behind it.
- Max 2 reject rounds per task; if still failing after round 2, `@verifier` escalates to `@coordinator` to report what is still wrong to the user.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": true` in the root `turbo.json` or `turbo.jsonc` to opt in; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
