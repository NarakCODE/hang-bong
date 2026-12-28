Before building or changing UI, read `DESIGN.md`, the "UI: BoardUI" section below, and `.agents/skills/boardui/SKILL.md`.

## Repository Overview

HangBong is a pnpm + Turborepo monorepo (Node 24+, TypeScript) for Telegram commerce, merchant operations, and Mini App storefronts:

- `apps/web` (`web`) — Next.js App Router dashboard, admin console, public marketing landing page, and Telegram Mini App storefront (`/s/[slug]`).
- `apps/api` (`@hangbong/api`) — Fastify REST API, Telegram bot engine/webhooks, auth/RBAC, orders, wallet, and media storage.
- `apps/worker` (`@hangbong/worker`) — BullMQ background workers (Telegram outbound delivery, KHQR payment polling, reservation expiry).
- `packages/db` (`@hangbong/db`) — PostgreSQL (Drizzle ORM) schema, migrations, encryption, Bakong KHQR client, and commerce/delivery helpers.
- `packages/contracts` (`@hangbong/contracts`) — Shared Zod schemas, RBAC permissions, error codes, and domain types.
- `packages/ui` (`@workspace/ui`) — Shared BoardUI components (`src/components/base`) and tokens (`src/styles/boardui`).
- `packages/eslint-config` & `packages/typescript-config` — Shared ESLint flat configs and TS bases.

## Verification Commands

- `pnpm typecheck` — TypeScript check across all apps and packages.
- `pnpm lint` — ESLint across `apps/web` and `packages/ui`.
- `pnpm test` — Unit test suites across workspaces (`apps/api`, `apps/web`).
- `pnpm build` — Full production build across all workspaces.

## UI: BoardUI

Every screen uses [BoardUI](https://github.com/BoardUI/boardui), and it is the only design system here. BoardUI's own rules apply: `.agents/skills/boardui/SKILL.md`, with its catalog, page patterns, theming and motion references. Do not add shadcn/ui, Radix or a second icon set.

- **Where things are:** import from `@workspace/ui/components/base/*` and merge classes with `cx` from `@workspace/ui/utils/cx`. `packages/ui/boardui.json` sets the paths for `npx boardui@latest add <name>`, which you run inside `packages/ui`. Add only what the area needs, and do not edit upstream files.
- **Colors and fonts:** `src/styles/globals.css` adds only the Khmer font, the logo's colors and a few helper classes to BoardUI's tokens. `theme.css`, `typography.css` and `components.css` in `src/styles/boardui` are upstream files; HangBong's changes go in `index.css` beside them.
- **Telegram shop and staff console:** wrap the page in `TelegramAppShell` (`apps/web/components/storefront/telegram-app-shell.tsx`), which follows Telegram's light or dark mode, safe areas and the merchant's accent color. Its lists, rows and bottom bar are in `shop-parts.tsx` and `shop-dock.tsx`.
- **HangBong's additions:** `loading-button.tsx` (pending) and `icon-button.tsx` (icon only) in `base/buttons/`, `base/input/number-input.tsx` (legacy; use BoardUI's `base/number-field/number-field.tsx` for new numeric stepper fields), `base/dropdown/search-menu.tsx` (searchable list in a menu, or on the page with `SearchResults`), `base/dropdown/action-menu.tsx` (menu of actions), `base/tooltip/hint.tsx` (tooltip on any button), `base/date-picker/date-field.tsx` (BoardUI's date picker with a label, 36px high, in Khmer or English; put `base/time-field/time-field.tsx` beside it for the time), `base/select/select-section.tsx`, `base/chat/` (messages, bubbles, scroller, composer), `base/resizable/`, `base/emoji-picker/`, and `ActionForm`, `ButtonNextLink`, `TextNextLink`, `SearchSelect` (searchable list), `ListPagination`, `PersonAvatar` and `ValueBarChart` in `apps/web/components/ui/`. The dashboard and admin share their sidebar and phone bar from `apps/web/components/app-frame-nav.tsx`. The landing page is always dark; its photos, headings and logos are in `components/marketing/landing-parts.tsx`, its words in `landing-copy.ts`, and its sample chat in `chat-script.ts`. `chipColor` in `apps/web/lib/chip-color.ts` maps a status tone to a chip color.
- **Cards and buttons:** cards in the dashboard and admin are `rounded-2xl surface-card`: the borderless gray of Settings. `surface-card` (`src/styles/boardui/index.css`) also makes `bg-background-secondary-default` one step darker for everything inside, so chips, nested boxes and row hovers stay visible; a hover on the card itself is `hover:bg-background-secondary-hover`. Bars that float over the page and canvas nodes keep their border on `bg-background-full`, and so do public pages (landing, payment, tracking) and the Telegram shop. Quiet bordered buttons are `variant="secondary"`; `variant="ghost"` is transparent with background on hover, and `variant="link"` is accent text with underline on hover.
- **Settings sections:** use `SettingsGroup` and `SettingsRow` (`apps/web/components/dashboard/settings-group.tsx`), which copy BoardUI's settings: a `rounded-2xl surface-card ps-3` card under a small gray heading, sections 24px apart. Custom rows inside use `pe-2.5` and no start padding, and gray chips are `color="neutral"`, because `soft` and `gray` match the card.
- **Tables:** always BoardUI's `Table` inside `DataTableCard` (`apps/web/components/ui/data-table.tsx`), which copies BoardUI's Data Table example: one `rounded-2xl surface-card` card, with headings on the same gray, with the count on the left and filters/`DataTableSearch` on the right (or, when the count is omitted, start-aligned with `DataTableSearch` first, filters next, and any view toggle at `sm:ms-auto`), the table edge to edge, then `ListPagination` or "Load more" as `footer`. The same card holds `DataTableList` (phones), `DataTableSkeleton`, `DataTableMessage` (empty or error) and `DataTableSelectionBar`. In table rows, status chips are `variant="bold"`, a row's main amount is a `subtle` gray chip, and the row menu opens from `RowMenuButton`. Do not write plain `<table>` markup.
- **Forms:** use `ActionForm` for server actions, and `validationBehavior="aria"` on fields whose errors come from state. BoardUI's default blocks the next submit while a server error is showing.
- **Field spacing:** every control beside a field is 36px: Input, Select and Button at their default size. Tight rows, such as the inbox header, use the 32px sizes (`size="small"`, or `size="sm"` on Select). Do not mix the two in one row. Labels come from the control's own `label` prop, 4px above it; RadioGroup, SegmentedControl, and labels with an action beside them use `LabeledField` (`base/input/labeled-field.tsx`). Never write a label by hand. Rows of fields use `gap-x-3 gap-y-4`, and an optional field says "Optional" in `LabeledField`'s `action` slot (or in its `hint` where no label action exists), never in the label text itself.
- **Not used:** BoardUI Pro items. Build what the free set lacks from BoardUI tokens and parts.

Product requirements that hold in any design:

- KHQR codes stay dark on a light background, also in dark mode, so phones can scan them.
- Khmer text needs extra line height (`leading-relaxed`), so stacked consonants and marks do not clip.
- Prices, quantities and counts use `tabular-nums`, and align right in tables.
- Every page works at 375px wide without clipping or sideways scrolling.

## Conventions & Never

- Keep ephemeral screenshots out of git unless explicitly requested.
- Keep shared UI primitives in `packages/ui` lean; do not add unused components or dependencies.
- Never modify applied v2.0 Drizzle migrations starting from `packages/db/drizzle/0000_init.sql`; add new idempotent migrations after `0000_init`.
- Never hardcode secrets, ask for API keys/secrets in chat, or bypass RBAC/auth checks.
- Never install paid packages, push, deploy, delete data, or spend money without explicit user approval.
- Never pretend a test or check ran; every reported result must come from a real command run in this session.
- Never pass a thinking budget parameter; use Gemini 4 Neon (`high` for plan/review, `xhigh` only for one deep bug) for orchestration and Gemini 4 Hydrogen for workers.

## Agent Team & Ownership

The user talks only to `@coordinator`. Workers edit only their owned paths and report to `@verifier`. `@verifier` runs on a different model than workers and never edits files. Keep stable rules at the top of prompts for implicit caching.

| Agent             | Spec                               | OWNS                                      | MUST NOT TOUCH                                                              | DONE MEANS                                                                                                                      | REPORTS TO     |
| ----------------- | ---------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `@data-contracts` | `.agents/agents/data-contracts.md` | `packages/db/**`, `packages/contracts/**` | `packages/db/drizzle/0000_init*`, `apps/**`, `packages/ui/**`, root configs | `pnpm --filter @hangbong/contracts --filter @hangbong/db typecheck && pnpm --filter @hangbong/db test`                          | `@verifier`    |
| `@backend`        | `.agents/agents/backend.md`        | `apps/api/**`, `apps/worker/**`           | `packages/db/**`, `packages/contracts/**`, `apps/web/**`, `packages/ui/**`  | `pnpm --filter @hangbong/api --filter @hangbong/worker typecheck && pnpm --filter @hangbong/api --filter @hangbong/worker test` | `@verifier`    |
| `@frontend`       | `.agents/agents/frontend.md`       | `apps/web/**`, `packages/ui/**`           | `apps/api/**`, `apps/worker/**`, `packages/db/**`, `packages/contracts/**`  | `pnpm --filter web --filter @workspace/ui typecheck && pnpm --filter web --filter @workspace/ui lint && pnpm --filter web test` | `@verifier`    |
| `@verifier`       | `.agents/agents/verifier.md`       | Read-only audit across all changed paths  | All files (never edits)                                                     | Full `pnpm typecheck && pnpm lint && pnpm test && pnpm build` + last 20 lines pasted                                            | `@coordinator` |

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
