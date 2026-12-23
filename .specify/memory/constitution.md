# HangBong Constitution

This constitution states the rules every spec, plan and task list is checked against. It collects
rules the repository already follows, except Principle VII, which parts of `apps/web` do not meet
yet. `AGENTS.md`, `DESIGN.md`, `.agents/agents/*.md` and `.github/PULL_REQUEST_TEMPLATE.md` hold the
detail.

## Core Principles

### I. Tenant Isolation and Access Control (NON-NEGOTIABLE)

- Every read or write of store-owned data MUST be scoped by `storeId`, and tenant indexes on
  store-owned tables MUST lead with `store_id`.
- Merchant and Telegram Mini App authentication, RBAC checks, and OAuth PKCE/state/nonce
  verification MUST NOT be bypassed or relaxed.
- Secrets, tokens and `.env*` values MUST NOT be hardcoded, committed, logged, or requested in chat.
  Decrypted key payloads MUST NOT be logged.

Rationale: many merchants share one database, so one missing scope exposes another store's data.

### II. Payment Integrity and Idempotency (NON-NEGOTIABLE)

- Money MUST be stored as `BIGINT` minor units (USD cents, KHR riels), never as floats.
- Payment settlement, Bakong KHQR polling, digital-key delivery and BullMQ jobs MUST stay
  idempotent: a retry or duplicate event MUST NOT charge, credit or deliver twice.
- A plan that touches these paths MUST say how retries and duplicates are handled, and its tasks
  MUST include tests for them.

Rationale: jobs and webhooks are retried in normal operation, and mistakes here cost real money.

### III. Safe Schema Evolution

- Applied migrations in `packages/db/drizzle/` MUST NOT be edited. Changes ship as new, idempotent
  migrations.
- Schema changes MUST be backward compatible (expand and contract) with the API and worker versions
  already running.
- Destructive DDL MUST be intentional: the PR carries the `allow-destructive-migration` label and
  describes a rollback plan.

Rationale: CI applies migrations twice, and old and new services can run against the same database.

### IV. Shared Contracts and Package Ownership

- Types, Zod schemas, permissions and error codes shared across workspaces MUST live in
  `packages/contracts`, not be redefined in an app.
- Plans and tasks MUST respect the ownership table in `AGENTS.md`. Work that crosses areas MUST be
  split into tasks by owner, with schema and contract tasks before the API, worker and web tasks
  that depend on them.

Rationale: clear boundaries keep the web, API and worker in agreement and allow parallel work.

### V. One Design System, Every Phone

- UI MUST use BoardUI from `@workspace/ui` and follow `AGENTS.md`, `DESIGN.md` and
  `.agents/skills/boardui/SKILL.md`. shadcn/ui, Radix, a second icon set and BoardUI Pro items
  MUST NOT be added.
- Every page MUST work at 375px wide without clipping or sideways scrolling.
- KHQR codes MUST stay dark on a light background, also in dark mode.
- Khmer text MUST have enough line height (`leading-relaxed`) that marks do not clip.
- Prices, quantities and counts MUST use `tabular-nums` and align right in tables.

Rationale: customers and staff work inside Telegram on phones, in Khmer, and pay by scanning.

### VI. Verified, Not Claimed (NON-NEGOTIABLE)

- A result MUST NOT be reported unless it comes from a command that was actually run. Failures and
  skipped checks MUST be reported as such.
- Work is done only when the owner's scoped checks pass and `@verifier` has independently verified
  the diff.

Rationale: an unverified claim hides defects until they reach merchants.

### VII. Client-Server Communication

- All server data in `apps/web` MUST be read and written through TanStack Query.
- Server data MUST NOT be copied into local or global state. Form drafts are the only exception.
- Components MUST NOT call `fetch` directly; requests go through the shared API client.
- Query keys MUST come from one key factory per feature, never from keys written inline.
- Every mutation MUST invalidate the queries it affects.
- An optimistic update MUST roll back on failure, and its reason MUST be stated in the plan or in a
  code comment.
- Every screen MUST handle loading, empty, error and success states.
- API responses MUST be validated at the boundary with shared schemas (see Principle IV).
- Migrations to this pattern MUST preserve existing behavior and API contracts.

Rationale: one path for server data keeps screens in agreement with the server and makes failures
visible to the user.

## Technical Constraints

- **Stack**: Node 24+, TypeScript, pnpm workspaces and Turborepo; Next.js App Router (`apps/web`),
  Fastify (`apps/api`), BullMQ (`apps/worker`), PostgreSQL with Drizzle ORM (`packages/db`).
- **Version-matched docs**: before changing Next.js or Turborepo code or configuration, the docs
  bundled with the installed package MUST be read, because APIs differ between versions.
- **Dependencies**: shared UI stays lean, with no unused components or dependencies. Paid packages
  MUST NOT be installed without explicit user approval.

## Development Workflow and Quality Gates

- `feature/*` and `fix/*` branches target `development`; `hotfix/*` targets `main`; releases are
  promoted from `development` to `main`.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` MUST pass before merging. CI also
  checks migrations, secrets, dependency vulnerabilities and container images.
- Pushing, deploying, deleting data and spending money each require explicit user approval.
- After 2 rejected verification rounds on a task, the remaining failures MUST be escalated to the
  user.

## Governance

- The Constitution Check in each `plan.md` MUST test the plan against these principles. A violation
  MUST be justified in Complexity Tracking or removed. Violations of a NON-NEGOTIABLE principle
  MUST be removed.
- If this document and `AGENTS.md` disagree, work on the affected point MUST stop until the user
  decides, and both files MUST then be brought into line.
- Amendments are made through `/speckit-constitution` and reviewed in a pull request.
- Versions follow semantic versioning: MAJOR for removing or redefining a principle, MINOR for
  adding or materially expanding one, PATCH for wording.
- Reviewers MUST check pull requests against these principles.

**Version**: 1.1.0 | **Ratified**: 2026-12-23 | **Last Amended**: 2026-12-23
