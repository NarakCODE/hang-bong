# Design Rules

Binding UI rules for **HangBong** (`hang-bong` — Next.js App Router + Tailwind CSS v4 + NarakUI / `@workspace/ui`). Read this before building or changing any UI.

Automated checks live in `packages/eslint-config/design-rules.js` (`error` severity on `apps/web` excluding `components/panelo-ui/**`, plus motion/weight/uppercase/active-scale/emoji checks in `packages/ui/eslint.config.js`) and the standalone design linter `scripts/design-lint.mjs` (`pnpm lint:design`, plus `--strict` for dark-mode `text-brand-cobalt` contrast advisories and `--css` for `apps/web` non-prototype CSS color/gradient checks). Note: `packages/ui/**` internals (e.g. `avatar.tsx` gradients, `emoji-picker.tsx`) and `apps/web/components/panelo-ui/**` remain exempt from raw-color/arbitrary-scale checks — never treat `panelo-ui` as a reference pattern for new `apps/web` code.

---

## BoardUI migration

HangBong is moving from NarakUI to [BoardUI](https://github.com/BoardUI/boardui), one area at a time. The person who owns the product asked for this on 2026-12-23.

- **Migrated areas:** sign in, sign up, forgot and reset password, and store invitations (`apps/web/components/auth/**`, except the two route guards). Everything else is still NarakUI and follows the rest of this file.
- **One library per page:** wrap a migrated page in `className="boardui"` and do not mix in `@workspace/ui/components/ui/*`, except for shared chrome that has not moved yet (`ModeToggle`).
- **Components:** import from `@workspace/ui/components/base/*`. Add only what the area needs, from `packages/ui`, with `npx boardui@latest add <name>` (`packages/ui/boardui.json` sets the paths). Do not edit upstream files. HangBong's additions are separate files: `base/buttons/loading-button.tsx` for pending buttons, and `ActionForm`, `ButtonNextLink` and `TextNextLink` in `apps/web/components/ui/`.
- **Props:** `variant` (not `mode`), `size="medium" | "small" | "xs"`, `leadingIcon={RiAddLine}` (a component, not an element or a name), `isRequired`, `isInvalid`, `isDisabled`, and `onChange(value)` on fields.
- **Forms:** use `ActionForm` for server actions, and `validationBehavior="aria"` on fields whose errors come from state. BoardUI's default blocks the next submit while a server error is showing. Check required fields in `onSubmit`.
- **Icons:** `@remixicon/react` only.
- **Classes:** merge with `cx` from `@workspace/ui/utils/cx`. Use BoardUI tokens (`bg-background-*`, `border-border-button-*`, `border-separator-border`, `text-foreground-icon-*`, `bg-notification-*`, `text-status-*`) and type styles (`text-title-1-medium`, `text-body-regular`, `text-caption-1-medium`).
- **Rules that change inside BoardUI components:** their own button gradient, button shadow, 0.98 press scale, 600-weight labels and filled inputs are allowed. Do not add these in `apps/web` code; every other rule here still applies there.

---

## Never

- **No raw colors:** Never use hex, RGB/RGBA, HSL, `color-mix()`, or raw Tailwind palette utilities (`bg-blue-500`, `text-slate-600`, `text-white/70`) in `apps/**` UI code.
- **No gradients or glows:** Never use `bg-gradient-*`, `bg-linear-*`, `bg-radial-*`, `linear-gradient()`, `radial-gradient()`, or ambient glow effects.
- **No non-floating shadows:** Never leave drop shadows on flat cards, stat tiles, tables, or inline containers. NarakUI `<Card>` defaults to `shadow-none`; always pass `border border-border-gray` (and `shadow-none` explicitly on `<Card>` so `design-lint` verifies flat intent) or use a flat bordered container.
- **No nested cards:** Never put bordered rounded boxes inside an already bordered card, dialog body, or drawer section. Separate inner groups with whitespace, hairline `<Separator />`, `divide-y divide-border-gray`, or a flat borderless surface tint (`bg-bg-secondary`).
- **No all-caps, eyebrows, or Title Case:** Never use `uppercase`, eyebrow kickers, or Title Case headings (`"Paid / To prepare"`, `"Confirm Paid"`, `"Chat with Store"`, `"7D"`/`"30D"`). Use sentence case everywhere (proper nouns and acronyms like `KHQR`, `Telegram`, `Bakong`, `USD`, `KHR`, `KYC`, `SKU`, `RBAC`, `Mini App` excepted).
- **No weights outside 400 and 500:** Never use `font-thin`, `font-light`, `font-semibold`, `font-bold`, `font-extrabold`, or `font-black` — and never use NarakUI `-semibold` or `text-title-regular` (600) utilities.
- **No AI icon & status clichés:** Never wrap icons in decorative rounded boxes/circles, never use green check-in-a-circle status icons (`CheckCircle2Icon` / `CircleCheck`), never use numbered list prefixes (`01`/`02`/`03`, `Step 1:`/`Step 2:`), never use emojis in UI copy, never use colored selection sidebars, never fan avatars on hover, and never use fake letter-in-a-rounded-square logos (use `rounded-full` for person avatars).
- **No slow, bouncy, or staggered motion:** Never use animations `>= 300ms`, `animate-bounce`, staggered entrance delays, or transitions on keyboard-driven focus/selection highlights.
- **No dark-mode contrast failures:** Never place `text-brand-cobalt` (`#2563ff`) on dark backgrounds or `bg-blue-muted-fill`, never place `text-text-white` on `bg-amber-base`, and never invert a KHQR code to white-on-black in `.dark` mode.
- **No copy or icon clutter:** Never write vague marketing copy (`"Seamlessly"`, `"Unlock"`, `"Supercharge"`), never keep subtitles that restate the heading, and never put a decorative icon next to static labels, badges, or repeated table action cells (functional `iconStart` slots on action buttons and account dropdown items are excepted).

## Always

- **Use exact NarakUI tokens from `packages/ui/src/styles/globals.css`** (canonical `bg-bg-*`, `text-text-*`, `border-border-gray`, `bg-control-*`, and adaptive `*-muted-fill`/`*-border`/`*-emphasis` tokens; legacy `--tone-*`, `--workflow-*`, `--ai-from`/`--ai-to`, and weight-600 `-semibold` utilities have been pruned and must not be reintroduced):
  - **Neutral surfaces:** `bg-bg-canvas` (`#FFFFFF` / `#090D16`), `bg-bg-surface` (`#F8FAFC` / `#111827`), `bg-bg-base`, `bg-bg-primary`, `bg-bg-secondary`, `bg-bg-tertiary`, `bg-bg-sidebar`, `border-border-gray`, `border-border-subtle`.
  - **Interactive controls & solved-alpha row states:** `bg-control-bg`, `hover:bg-control-hover`, `bg-control-selected`, `hover:bg-brand-tint-subtle` (row hover), `bg-brand-tint-hover` (selected chat / row), `border-brand-tint-border`, `ring-brand-focus-ring`, `focus-visible:ring-ring`.
  - **Text hierarchy (max 3 colors per view):** `text-text-primary`, `text-text-secondary`, `text-text-tertiary` (plus one semantic or accent color when active/status-bearing).
  - **Adaptive semantic status & active tints (WCAG ≥ 4.5:1 in light & `.dark`):**
    - Active / blue (solved-alpha on `#FFFFFF` & `#090D16` via `#0047FF` / `brand-blue-*`): `bg-brand-solid` (`#2563FF`), `hover:bg-brand-solid-hover`, `text-brand-text`, `bg-blue-muted-fill` (`--brand-tint-hover`), `border-blue-border` (`--brand-tint-border`), `text-blue-emphasis` (or `text-blue-base` for icons).
    - Paid / healthy / green: `bg-green-muted-fill`, `border-green-border`, `text-green-emphasis`.
    - Pending / low stock / amber: `bg-amber-muted-fill`, `border-amber-border`, `text-amber-emphasis`.
    - Rejected / out of stock / red: `bg-red-muted-fill`, `border-red-border`, `text-red-emphasis`.
    - Fulfillment / cyan & roles / purple: `bg-cyan-muted-fill` / `text-cyan-emphasis`, `bg-purple-muted-fill` / `text-purple-emphasis`.
  - **Brand identity:** Reserve `text-brand-cobalt` (`--hangbong-primary: #2563ff`) for `HangBongWordmark` and `HangBongLogo` on light/neutral surfaces. The live `HangBongMark` is the bold Crown split geometric `HB` glyph (`#2563FF` `rx="56"` tile, white mark, `fill-brand-mark`). Use `text-blue-emphasis` / `text-brand-text` / `text-blue-base` for adaptive interactive blue text and icons in dark mode.
- **Use one type scale (NarakUI utilities, weights 400 and 500 only):**
  - Page title / KPI value: `text-title-small-medium` (`24px / 32px`, 500) or `text-title-mini-medium` (`18px / 24px`, 500).
  - Section / card title: `text-body-regular-medium` (`14px / 20px`, 500).
  - Body / table primary: `text-body-small-regular` (`13px / 18px`, 400) and `text-body-small-medium` (`13px / 18px`, 500).
  - Caption / metadata / table header: `text-body-mini-regular` (`12px / 16px`, 400) and `text-body-mini-medium` (`12px / 16px`, 500).
  - Compact badge / mobile tab label: `text-body-micro-regular` (`10px / 14px`, 400) and `text-body-micro-medium` (`10px / 14px`, 500).
  - Numeric values, money (`$4.50` / `18,000៛`), SKU/order counts, and dynamic counters/tab counts/quota pills/badges: `tabular-nums` (right-aligned in tables) plus reserved `min-w-*` (`min-w-[2ch]` / `min-w-6`), left-anchored (`left-*`) when badge growth would shift sibling labels.
  - Khmer script (`locale === "km"`): apply `leading-relaxed` on Khmer text and headings so stacked consonants (*ជើង*) and diacritics never clip; keep English headings at their default tight scale line-height.
- **Use exact corner radii from `--radius: 0.625rem` (`10px`):**
  - Compact buttons / micro controls: `rounded-sm` (`6px`).
  - Inputs, regular buttons, inner media, list items: `rounded-md` (`8px`) or `rounded-lg` (`10px`).
  - Top-level cards, tables, panels, dialogs: `rounded-xl` (`14px`).
  - Device preview frames: `rounded-2xl` (`18px`).
  - Status pills and user avatars: `rounded-full`.
- **Stay within the motion budget (strictly `< 300ms`):**
  - Pointer hover / color / opacity micro-transitions: `150ms` (`duration-150`, `ease-out`).
  - Floating overlays (dialogs, drawers/sheets, popovers): enter `180ms–200ms` (`duration-200`, `ease-out`), exit faster than entry at `100ms–150ms` (`duration-150` or `duration-100`).
  - Keyboard-driven focus, tab, sidebar, combobox, and table row highlights: `0ms` (`transition-none`); pointer-triggered vertical nav `<ActiveBar>` glides at `200ms ease-in-out`; never animate layout-geometry properties (`transition-[width]`, `transition-[left,right,width]`) on persistent shells such as `Sidebar`.
  - Respect `prefers-reduced-motion` (`motion-reduce:transition-none`).
- **Keep floating chrome & drawers consistent:** Use NarakUI primitives (`Button` with `mode`, `Pill`/`Tag` from `@workspace/ui/components/ui/pill-tag`, `Badge`, `Input`, `RadioGroup`, `Dialog`, `DropdownMenu`, `Combobox`, `SegmentedTabs`, `EmptyState`, `SearchField`), passing `shadow-none border border-border-gray` on flat `<Card>` containers. When rendering right-side `Sheet` drawers, style them with NarakUI tokens (`bg-bg-primary text-text-primary border-border-gray shadow-high`, `text-title-mini-medium`, `duration-200` enter / `duration-150` exit) so they match `Dialog` without exceeding the 300ms motion budget.
- **Keep KHQR payment cards scannable in both themes:** Render the QR matrix dark-on-light (`bg-text-white text-text-black`) even when `.dark` is active, and verify high contrast on the KHQR header bar.
- **Design for `375px` mobile intentionally:** Every table or toolbar must remain legible and actionable at `375px` without horizontal clipping; keep mobile bottom navigation labels concise (1 word per tab), and keep interactive primitives (`Button`, `Input`, `SuggestionInput`, `SearchField`, `Switch`) at their declared or default `size` across breakpoints.

---

## Surfaces

- **Use the bold Crown split HangBong mark (`HangBongMark`, `#2563FF` `rx="56"` tile with the white split-bowl `HB` glyph) and `Plus Jakarta Sans` (`--font-brand`) `"HangBong"` wordmark lockup (`HangBongWordmark` / `HangBongLogo`) from `apps/web/components/brand/hangbong-logo.tsx`. Serve `apps/web/public/icon.svg` and `apps/web/public/icons/hangbong-cobalt.svg` as the favicon.**
  Why: keeps one unified, high-legibility geometric `HB` mark across favicons, Telegram circular avatars, and product surfaces without legacy mark drift.
  <!-- 2026-12-16: "apply Crown split as logo and delete the old" -->

- **Never nest cards inside cards, never add glow effects, and never stack a border, shadow, and background change on the same container.**
  Why: stacked surface treatments create visual clutter; separate groups with whitespace, a single `border-border-gray`, or a neutral surface step (`bg-bg-secondary`).
  <!-- 2026-11-25: unslop-ui-design.md "No gradients, no glow, no nested cards"; refactor-ui-design.md "Anything carrying a border and a shadow and a background change?" -->

- **Use the lightest separation that gets the job done — escalate strictly in order: whitespace (`gap-*`) → hairline divider (`<Separator />` / `divide-y divide-border-gray`) → neutral surface tint (`bg-bg-secondary`) → border (`border-border-gray`), reserving borders for independently actionable elements (inputs, buttons, selectable option cards, clickable cards) and top-level containers rather than static inner groups.**
  Why: lightest sufficient separation prevents visual noise and makes interactive boundaries stand out immediately.
  <!-- 2026-12-18: "Use the lightest separation that gets the job done. Whitespace, dividers, background color, and borders increase in strength in that order. Start light and go heavier only as needed. Reserve borders for elements that can be acted on independently." -->

- **Use shadows only on floating overlays (`Popover`, `DropdownMenu`, `Dialog`, `Sheet`/`Drawer`, `Toast`), always with light from above (positive Y, zero X offset) — never on flat cards or inline containers.**
  Why: non-floating drop shadows add AI-slop visual noise and flatten real z-order separation; flat dashboard cards separate cleanly with neutral surfaces and `1px` borders (`shadow-none border border-border-gray`).
  <!-- 2026-11-25: unslop-ui-design.md "Shadows only on elements that float (dropdowns, modals, popovers, toasts)"; refactor-ui-design.md "every shadow with a positive Y and zero X offset" -->

- **Never wrap icons in decorative rounded boxes or circles, never use green-check-in-a-circle status icons, never mark selected rows with colored sidebars, and never use letter-in-a-rounded-square placeholder logos.**
  Why: these are recognizable AI-generated UI tells that add decorative noise without improving comprehension.
  <!-- 2026-11-25: unslop-ui-design.md "No icons inside rounded boxes or circles... no green-check-in-a-circle statuses... no colored bars on selected rows, no letter-in-a-rounded-square logos" -->

- **Keep icons near their drawn size (never scaled 3–4×), constrain user-uploaded images inside fixed aspect containers with a subtle `ring-1 ring-inset ring-border` so light uploads do not bleed into `bg-bg-base`, and never shrink a full wordmark logo into a favicon.**
  Why: upscaled icons look crude, shrunken logos become illegible, and unframed light uploads lose their edges against matching backgrounds.
  <!-- 2026-11-25: refactor-ui-design.md "Small icons displayed at 3–4× their drawn size? ... A favicon that is a shrunken full logo? ... User-uploaded images constrained in fixed containers? White-background uploads that can bleed into the surface behind them?" -->

- **Compact storefront product cards (Telegram Mini App grid) display only media, title, price, and add/select controls — never product descriptions (keep descriptions in the product detail view).**
  Why: descriptions add vertical clutter and uneven card heights on mobile grids when full details are one tap away.
  <!-- 2026-12-01: "Also remove product description from the product card too" -->

- **Never add a bottom border (`border-b`) beneath standalone page or settings `<h1>` titles — separate the heading from the first content group with whitespace only (`gap-5` on subtitleless standalone settings headers with `md:pt-8 md:pb-10`, `gap-2.5` inside `SettingsGroup` with `sm:items-center` when descriptionless and `gap-8` between groups; `gap-6` when a page header includes a subtitle or filter strip), reserving hairline borders for group cards and internal row dividers.**
  Why: removing decorative subtitles and borders lets proximity carry hierarchy (`gap-2.5` inside groups < `gap-5` below `<h1>` < `gap-8` between sibling groups) without chrome clutter.
  <!-- 2026-12-07: "I notice the border between settings title and content, this is AI slop detected." + "/emil-design-eng Simplifies visual hierarchy, removes redundant copy, and recalibrates header spacing and typography once the description is gone." -->

- **Render multi-step financial breakdowns and comparative charts using `@workspace/ui/components/ui/chart` (`ChartContainer` + Recharts + `ChartTooltipContent`) with semantic `--fill-*`/`--chart-*` variables, standard Tailwind heights (`h-64`, never `h-[250px]`), and `isAnimationActive={false}` (or `< 300ms`); compose summary KPI grids with `SummaryMetricCard`, `SummarySparkline`, `SegmentedBreakdownBar`, and `SummaryMiniStatStrip` (`apps/web/components/dashboard/summary-primitives.tsx`) driven strictly by real fetched/store data (never invented deltas or synthetic series).**
  Why: progress bars hide step-to-step financial drop-offs, while shared summary primitives give Accordee-level scannability without violating token, shadow, or no-nested-card rules.
  <!-- 2026-12-07: "/shadcn Update the Profit margin waterfall section from progress bar to bar chart component" + "enhance every summary page UI more polish styles as example from ... demo.accordee.app/home" -->

- **Render messaging channel indicators (`telegram`, `messenger`, `instagram`, `whatsapp`) using standard brand SVG icons from `apps/web/public/brand/` (`ChannelBadge` / `ChannelProviderIcon` in `apps/web/components/inbox/channel-badge.tsx`) without custom colored badge fills — icon-only (`size-4` with `aria-label`) on avatar corners and icon + neutral label in headers — never abbreviated text (`FB`, `TG`, `IG`).** *(Enforced by ESLint: `design-rules/no-abbreviated-channel-badge`)*
  Why: official full-color brand SVG marks provide instant channel recognition without extra colored badge clutter or two-letter acronyms.
  <!-- 2026-12-09: "Use standard branding icon from apps/web/public/brand for Inbox channel without custom color badges." -->

## Color

- **Never use raw hex/RGB/HSL literals or raw Tailwind palette utilities (`bg-blue-500`, `text-slate-600`) in component code — use semantic tokens from `packages/ui/src/styles/globals.css`.** *(Enforced by ESLint: `design-rules/no-raw-colors`)*
  Why: raw color literals bypass the token contract, break `.dark` mode, and cause page-to-page drift.
  <!-- 2026-11-25: unslop-ui-design.md "No raw hex codes outside token definitions — semantic tokens only"; refactor-ui-design.md "Every value comes from a defined system" -->

- **Keep page and container surfaces neutral (`bg-bg-base`, `bg-bg-primary`, `bg-bg-secondary`), reserve accent/primary color for primary-action buttons and active tag pills, use neutral selected surfaces (`border-fill-secondary bg-control-selected text-text-primary`) on radio/option card grids (such as business-type cards), and use at most three text colors per view (`text-text-primary`, `text-text-secondary`, plus one semantic/accent color).**
  Why: neutral surfaces and neutral card selections keep multi-option grids calm and avoid competing with the step's single primary CTA button.
  <!-- 2026-11-25: unslop-ui-design.md "Surfaces stay neutral; the accent only appears on active or selected states"; refactor-ui-design.md "at most three text colors carry almost all UI hierarchy" -->
  <!-- 2026-12-08: "Do not use primary color for active business type choice in What does your store sell?" -->

- **Never place neutral grey (`text-text-secondary`), reduced-opacity white (`text-white/70`), or non-adaptive `text-brand-cobalt` on a colored or dark background — use adaptive semantic emphasis tokens (`text-blue-emphasis`, `text-amber-emphasis`, `text-green-emphasis`, `text-red-emphasis`) or `text-text-black` on bright fills, and enforce ≥ 4.5:1 contrast for normal text and ≥ 3:1 for large text.** *(Partially enforced by ESLint: `design-rules/no-raw-colors` flags `text-white/*`)*
  Why: grey, translucent white, or fixed cobalt washes out on colored fills and dark surfaces and fails WCAG contrast ratios.
  <!-- 2026-11-25: refactor-ui-design.md "Never put grey text on a colored background — hand-pick a color at the background's hue... not white-at-lower-opacity"; "Text contrast: 4.5:1 normal, 3:1 large" -->

- **Never convey status, validation, or meaning through color alone — always pair color with clear text, an icon, or a distinct shape.**
  Why: color-only signals fail accessibility for color-vision deficiency and low-contrast displays.
  <!-- 2026-11-25: refactor-ui-design.md "Never rely on color alone — color supports a signal the design already carries another way" -->

- **Never use gradients (`bg-gradient-*`, `bg-linear-*`, `bg-radial-*`, `linear-gradient`, `radial-gradient`) anywhere in UI components.** *(Enforced by ESLint: `design-rules/no-gradients`)* Sole exception: `packages/ui/src/components/ui/color-picker.tsx`, where the gradient is the color data being picked.
  Why: gradients are a primary AI-slop tell and introduce uncontrolled color and contrast variation.
  <!-- 2026-11-25: unslop-ui-design.md "No gradients, no glow" -->

- **Define color tokens inside `packages/ui/src/styles/globals.css`, and never call `color-mix()`, `lighten()`, or `darken()` inline in `apps/**` code.** *(Enforced in `apps/**` by ESLint: `design-rules/no-arbitrary-scale-values`)*
  Why: point-of-use color math produces inconsistent shades outside the shared token palette while shared primitives in `@workspace/ui` remain centralized.
  <!-- 2026-11-25: refactor-ui-design.md "lighten()/darken()/color-mix() at the point of use?" -->

## Typography

- **Use sentence case everywhere — never `uppercase` all-caps text, eyebrow labels, or Title Case headings.** *(Enforced by ESLint: `design-rules/no-uppercase`)*
  Why: all-caps eyebrow labels and Title Case headings are strong AI-generated UI tells and reduce scannability.
  <!-- 2026-11-25: unslop-ui-design.md "Sentence case everywhere. No all caps, no eyebrow labels", "Title Case headings" -->

- **Use only regular (`400`, `font-normal`, `*-regular`) and medium (`500`, `font-medium`, `*-medium`) font weights — never weights below 400 (`font-thin`, `font-light`) or 600+ (`font-semibold`, `font-bold`, `*-semibold`, `text-title-regular`).** *(Enforced by ESLint: `design-rules/allowed-font-weights`)*
  Why: restricting to two restrained weights creates a calm, consistent type hierarchy aligned with NarakUI without visual shouting.
  <!-- 2026-11-25: unslop-ui-design.md "Regular and medium font weights only; one type scale"; refactor-ui-design.md "never below 400 for UI text" -->

- **Choose heading tags (`h1`–`h6`) for document structure rather than font size, and align mixed font sizes of text on the same row with `items-baseline` instead of `items-center` — except rows pairing an `<img>`/thumbnail with text, which must use `items-center` and `block` on `<img>`.**
  Why: semantic heading order preserves accessibility while explicit utility classes control rank; baseline alignment anchors mixed-size text, whereas `items-center` + `block` prevents image arrival from shifting the row baseline.
  <!-- 2026-11-25: refactor-ui-design.md "Choose elements semantically, style them hierarchically"; "Mixed font sizes on one line — baseline-aligned or center-aligned?" -->
  <!-- 2026-12-02: "Record every layout shift: content that jumps when fonts, images, or data arrive..." -->

- **Constrain body paragraphs to 45–75 characters (`max-w-prose`), keep English headings at tight scale line-height (apply `leading-relaxed` to headings only for Khmer `locale === "km"` or via `containsKhmer`), left-align any text block over 2–3 lines, always apply `tabular-nums` plus a reserved `min-w-*` (`min-w-[2ch]` / `min-w-6`) to all live/dynamic counters, tab counts, quota pills, and badges (right-aligned in numeric table columns), and anchor growing badges from the left (`left-*`) when right-anchoring shifts sibling labels.**
  Why: overly wide or centered paragraphs hurt readability, tall English heading line-heights break multi-line titles apart while Khmer diacritics need vertical room, and `tabular-nums` with reserved/left-anchored sizing prevents numbers and adjacent tabs/buttons from shifting horizontally when counts update.
  <!-- 2026-11-25: refactor-ui-design.md "Text measures 45–75 characters; line-height rises with line length and falls as font size grows"; "Centered text longer than two or three lines? Numeric table columns right-aligned?" -->
  <!-- 2026-12-02: "text that changes width when a number updates... use tabular numbers" -->

- **Page and section header rows (`SettingsShell` `<h1>`, `SettingsGroup` `<h2>`, `SettingsRow` labels) must include `min-w-0` (`flex-1` in header flex rows) plus `wrap-anywhere`, guard optional titles with `.trim()`, apply `containsKhmer(...) && "leading-relaxed"`, anchor desktop save status with `shrink-0 whitespace-nowrap` (`items-baseline`), and clamp narrow `320px` mobile header links/status/actions with `truncate` and `max-w-full`.** *(Verified by `apps/web/test/appearance.test.ts`)*
  Why: unbreakable tokens, expanded translations, Khmer diacritics, and whitespace strings otherwise overflow `320px` viewports, collide with trailing status/buttons, or leave phantom vertical gaps.
  <!-- 2026-12-07: "/break-ui Stress-tests the title-only headers with long wrapping titles and narrow viewports..." + "fix all" -->

## Spacing & layout

- **Use Tailwind's spacing, sizing, typography, and radius scales in `apps/**` — never arbitrary pixel or rem utilities (`p-[13px]`, `gap-[18px]`, `text-[15px]`).** *(Enforced in `apps/**` by ESLint: `design-rules/no-arbitrary-scale-values`)*
  Why: hand-tuned off-scale values cause subtle page-to-page drift and undermine spacing rhythm.
  <!-- 2026-11-25: refactor-ui-design.md "Every value comes from a defined system... Off-scale values — arbitrary-value utilities, odd pixel numbers?" -->

- **Outer spacing between sibling groups must always exceed inner spacing within a group (forms, headings + content, lists, action rows), and multi-column form rows with mixed hints must align with `items-start` rather than `items-stretch`.**
  Why: clear outer-vs-inner spacing establishes visual grouping without extra borders, and `items-start` prevents inputs without helper hints from stretching vertically.
  <!-- 2026-11-25: refactor-ui-design.md "Space around a group must exceed space within it"; "Start with too much white space and remove it" -->

- **Let position carry meaning — assign fixed spatial slots across every sibling card or row in a family (for example, keeping primary title, status, metric/price, and action in the exact same corners or columns across every card) instead of rearranging metadata per item.**
  Why: once users learn where each type of information sits, they can locate it at a glance.
  <!-- 2026-12-18: "Let position carry meaning. Put the same type of information in the same place every time, such as the four corners of a card. Once users remember this, they can find it at a glance." -->

- **Group short, related metadata viewed together into a single multi-column block (`grid` with `items-start`), and always give long or variable-length content (descriptions, notes, addresses, URLs, Khmer paragraphs) its own full-width row.**
  Why: short related values scan faster side-by-side, while full-width rows prevent cramped wrapping and uneven column heights.
  <!-- 2026-12-18: "Group scattered information into blocks. Combine short, related information that is usually viewed together into a single block, arranged in columns; give long content its own row." -->

- **Never nest multi-column compound field pickers (such as `LocationPicker` with `showDistrict`) inside an outer `sm:grid-cols-2` form row alongside single inputs; give compound pickers their own full-width row beneath single-input groups.**
  Why: nesting a 2-column picker inside a 2-column form row cramps inputs into quarter-width columns and misaligns `Input` vs. combobox labels.
  <!-- 2026-12-08: "I dont prefer the form layout" + confirmed stacking full-width Store name + link above full-width 2-col LocationPicker -->

- **Constrain content containers to their natural width (`max-w-6xl`) instead of stretching edge-to-edge across wide viewports, give fixed-role elements (sidebars, icons, compact cards) fixed or pixel-preserved resizable widths (using percentage `maxSize` caps only on multi-pane split workspaces) rather than free percentages, and design `375px` mobile layouts intentionally rather than only collapsing desktop columns.**
  Why: edge-to-edge stretching creates awkward voids on desktop monitors, percentage sidebars distort across breakpoints, and collapsed desktop tables clip actions on `375px` phones.
  <!-- 2026-11-25: refactor-ui-design.md "Content stretched to fill the viewport rather than sized to itself? ... Fixed-size elements (sidebars, icons, cards) given percentage widths? Was the mobile layout designed, or derived by collapsing desktop?" -->

- **Desktop multi-pane split workspaces with collapsible `<aside>` panels resize horizontally via `@workspace/ui/components/ui/resizable` (`ResizablePanelGroup`, `ResizablePanel`, `ResizableHandle` with `withHandle`), using pixel `defaultSize`/`minSize` with `groupResizeBehavior="preserve-pixel-size"` and separate `localStorage` layout keys per active pane count (`>= 2` vs `3` panes), keeping slide-over drawer fallback below `1440px` (`isDesktopXl`).**
  Why: staff triage messages, order drafts, and customer history simultaneously on wide monitors where fixed sidebar widths either squeeze long threads or clip product/order inputs.
  <!-- 2026-12-07: "Make resizable to the inbox right aside panel too?" -->

- **Nested dashboard routes (create, edit, detail pages) must expose their hierarchy in the header `<Breadcrumb>` (`Store > Section > Item` with clickable parent crumbs) instead of rendering an in-page Back button above the `<h1>`.**
  Why: eliminates redundant page-level back buttons while preserving consistent parent navigation across desktop and mobile headers.
  <!-- 2026-12-01: "Fix the breadcrumb of Create new product page or edit product page to support breadcrump so we can delete the back button e.g. > products > new or > products > edit (:productId)" -->

- **Reserve space and set explicit dimensions on load and post-interaction: pass `reserveFeedbackSpace` on `<Input>` validation fields, top-anchor auth shells (`justify-start` with top padding, never `justify-center`), use `table-fixed` with explicit column widths and `truncate` on data tables, keep skeletons the same height/width as rendered content, wrap unlayered third-party buttons (`@telegram-apps/telegram-ui`) in fixed-width containers (`w-* shrink-0`), and retain the last non-null item in state during modal/drawer exit animations.** *(Tables enforced by ESLint: `design-rules/table-requires-fixed-layout` and `pnpm lint:design`)*
  Why: prevents content jumps when fonts, images, validation feedback, or data arrive, and stops buttons from moving right before a click.
  <!-- 2026-12-02: "Reserve space, set dimensions, use tabular numbers, and keep skeletons the same size as the content they stand in for." / "check for shifts after interaction too, not just on load. Fix the cause of each one, not the symptom." -->

- **Interactive primitives in `packages/ui` (`Button` + wrappers `ComboboxTrigger`/`DropdownTrigger`/`DialogCloseButton`/`PaginationLink`/`Lightbox*`, `Input`/`SuggestionInput`, `SearchField`, `Switch`) keep their declared or default `size` across breakpoints (never auto-scale `default`/`regular`/`small` controls to `large`/`lg` on mobile with `max-md:` overrides).**
  Why: keeps compact toolbars, forms, and dense rows visually proportional on mobile instead of inflating every standard control to `lg`.
  <!-- 2026-12-02: "Update the component from size lg in mobile view by keep it default." + confirmed removing all max-md mobile upscaling -->

- **Horizontal `TabsList`, `SegmentedTabsList`, `SegmentedToggleGroupRoot`, and horizontal pill strips must pair `overflow-x-auto overflow-y-hidden` with hidden scrollbars (`[scrollbar-width:none] [&::-webkit-scrollbar]:hidden`), `shrink-0` triggers, flush bottom indicators (`before:bottom-0`, never `before:-bottom-px`), and `focus-visible:ring-inset`.** *(Enforced by ESLint: `design-rules/tabs-no-overflow-y-scrollbar` and `apps/web/test/appearance.test.ts`)*
  Why: in CSS, `overflow-x: auto` forces `overflow-y: auto`; a 1px overhanging `before:-bottom-px` indicator or outward `focus-visible:ring-2` increases `scrollHeight` past `clientHeight` and spawns an unwanted vertical (`Y`) scrollbar.
  <!-- 2026-12-07: "Audit the tabs component have Y scroll bar. Check the design system and improve it" -->

- **Keep settings in a standalone Linear-inspired `/settings/*` shell (`SettingsShell`: `bg-bg-sidebar` nav rail with `← Back to app`, `/` Quick search, and `ActiveBar` + centered `max-w-3xl` main column, `max-w-6xl` for wide `team`/`billing` tables) outside `/dashboard` chrome, always ordering universal personal sections (`My settings`: `Profile`, `Appearance`, `Notifications`) above role-gated `Store` and `Features` groups (`apps/web/lib/settings-navigation.ts`).**
  Why: placing universal personal items first keeps the top of the settings sidebar identical across roles (`owner`, `manager`, `cashier`) instead of shifting with permissions, and a dedicated `/settings` shell keeps configuration focused without dashboard header or bottom-nav clutter.
  <!-- 2026-12-07: "build a seperate settings shell ... /settings/profile not /dashboard/settings/profile ... inspiration by Linear" + "why the profile at the bottom?" + "Just Try your best" -->

## Motion

- **Keep all UI transitions strictly under `300ms` (`150ms` hover/micro, `180ms–200ms` overlay enter, `100ms–150ms` faster overlay exit), and never use bounce easing (`animate-bounce`), staggered entrances, or hover-fanning avatars.** *(Enforced by ESLint: `design-rules/no-slow-or-bouncy-motion`)*
  Why: slow, bouncy, or staggered transitions feel sluggish and are a signature AI-slop tell.
  <!-- 2026-11-25: unslop-ui-design.md "Interface motion under 300ms; exits faster than entries; no bounce... Animations over 300ms, bounce easing, staggered entrances... no avatars fanning out on hover" -->

- **Keyboard-driven focus and list-selection highlights must move instantly (`transition-none`); reserve animated transitions for pointer interactions only.**
  Why: animating keyboard selection lags behind rapid arrow-key navigation and makes interactive lists feel sluggish.
  <!-- 2026-11-25: unslop-ui-design.md "keyboard-driven highlights move instantly — only the mouse gets the glide" -->

- **Do not scale NarakUI `Button` or standard interactive controls while held (`packages/ui/src/components/ui/button.tsx` applies `active:scale-100`). Pressed feedback stays on active background, border, or opacity; do not add `active:scale-[0.97]` or `active:scale-[0.985]` to `Button` or standard action links/buttons in `apps/web`.**
  Why: a hold would otherwise leave the control shrunk until release, and mixed scale/non-scale buttons feel inconsistent across screens.
  <!-- 2026-12-03: hold no longer applies active:scale-[0.97]; pressed feedback is the mode active color and opacity -->

- **Vertical navigation lists (such as `AppSidebar`) use `@workspace/ui/components/ui/active-bar` (`ActiveBar` with `bg-fill-quinary`, `duration-200 ease-in-out` on pointer clicks, `transition-none` on keyboard activation, and fixed `--item-height` matching collapsed icon size) behind transparent nav buttons instead of static per-item active fills.**
  Why: gives pointer navigation smooth spatial continuity between adjacent items while keeping keyboard navigation instant (`0ms`).
  <!-- 2026-12-01: "/emil-design-eng Update the sidebar menu to active bar component from ... <ActiveBar top={activeIndex * ITEM_HEIGHT} />" -->

- **Never animate layout-affecting geometry properties (`transition-[width]`, `transition-[left,right,width]`, etc.) on persistent shells like `Sidebar`; use `transition-none` or compositor-only `transform`/`opacity`.** *(Enforced by ESLint: `design-rules/no-layout-property-transitions` and `pnpm lint:design`)*
  Why: animating layout geometry reflows the main content column every frame during collapse/expand, causing measurable interaction CLS and jank.
  <!-- 2026-12-02: "check for shifts after interaction too, not just on load. Fix the cause of each one, not the symptom." -->

## Interaction

- **Allow at most one primary `<Button mode="primary">` per page/view; demote competing actions to `mode="secondary"` or `mode="ghost"`, and style destructive triggers by hierarchy rank (use `ghost`/`secondary` on the trigger and reserve `mode="destructive"` for confirmation when not the primary action).**
  Why: multiple filled primary buttons flatten hierarchy, and loud destructive buttons on primary screens invite accidental clicks.
  <!-- 2026-11-25: refactor-ui-design.md "one primary action per page, a couple of secondary, a few tertiary; a destructive action is not automatically loud"; "De-emphasize what competes instead of shouting louder" -->

- **Match each data type to its semantic `@workspace/ui` component — use avatar groups for sets of people, `LinearProgress` for single proportions/quotas (keeping `@workspace/ui/components/ui/chart` for multi-step financial comparisons), interactive selectors (`Dropdown.RadioGroup`, `RadioGroup`, `Switch`) for mutable states instead of static tags, and order actions by usage frequency with `mode="primary"` on the most frequent action.**
  Why: matching component form to data type signals meaning and interactivity without extra copy, and ranking actions by frequency keeps common workflows fast.
  <!-- 2026-12-18: "Match components to the type of information. Use an avatar group for a set of people, a progress bar for proportions, and a selector for states that can be changed; rank actions by how often they're used, and so on." -->

- **Every data-dependent view must render a designed empty state and hide irrelevant supporting controls rather than disabling them; every interactive component must implement consistent default, hover, focus-visible, active, disabled, loading, error, and success states.**
  Why: every first-time user sees empty states, and missing or inconsistent interaction states make screens feel stitched together from different apps.
  <!-- 2026-11-25: refactor-ui-design.md "Does every content-dependent view have a designed empty state — and is supporting UI hidden rather than disabled?"; audit-design-system-consistency.md "Check whether interactive components have consistent: Default, Hover, Focus, Active, Disabled, Loading, Error, Success, Empty states" -->

- **Every async/server-action `<Button>` uses the built-in centered spinner overlay via `loading={{ isLoading }}` across all modes (`primary`, `secondary`, `ghost`, `destructive`, `dashed`) — never add conditional loading-only `iconStart` hacks (like `iconStart={pending ? "refresh" : undefined}`) or swap label text while pending.**
  Why: NarakUI `Button` hides the label (`opacity-0`) behind a centered `<Spinner />`, preserving exact button width and giving consistent pending states across all button modes.
  <!-- 2026-12-09: "Refactor all button pending loading state to this existing variants ... <Button mode=\"primary\" loading={{ isLoading: true }}>Primary</Button>" -->

- **Never use `<Tabs>` or segmented toggles to choose between saving as draft and publishing in create/edit forms; render explicit action buttons (`Cancel` `ghost`, `Save as draft`/`Save draft` `secondary`, `Publish product`/`Save changes` `primary`) with per-action loading states.**
  Why: draft vs. publish is a submit action, not a view switcher — dedicated buttons prevent accidental mode toggles and clarify what submitting will do.
  <!-- 2026-12-01: "Save and draft should be action button not tab. please fix all" -->

- **Always use `@workspace/ui/components/ui/confirm-dialog` (`ConfirmDialog` with `variant="destructive"`, `isLoading` keeping the modal open/non-dismissible while pending, and `overlayZIndex="drawer"` when opened from a `Sheet`/drawer) for destructive confirmations instead of hand-assembled `<Dialog>` markup.**
  Why: standardizes destructive modal spacing, loading lock, and z-index layering across pages and drawers.
  <!-- 2026-12-01: "Use this confirm dialog for delete product confirm: ... <ConfirmDialog ... variant=\"destructive\" isLoading={deleting} ... />" -->

- **Account/session `DropdownMenuItem` entries in navigation menus include leading `start` icons (`16px` Lucide icons with `aria-hidden="true"`).**
  Why: leading icons speed up scanning in compact account menus containing mixed action categories.
  <!-- 2026-12-01: "Apply icon for user session dropdown at sidebar footer." -->

- **Always import shared primitives (`ActiveBar`, `Button`, `Input`, `Card`, `ConfirmDialog`, `Dialog`, `DropdownMenu`, `Combobox`, `Tooltip`, `Pill`/`Tag`, `Badge`, `RadioGroup`, `SegmentedTabs`, `EmptyState`, `SearchField`, `ScrollArea`, `ResizablePanelGroup`) from `@workspace/ui/components/ui/*` instead of recreating page-local variants, and never add a new UI or styling library without explicit approval.**
  Why: page-local duplicates cause divergent heights, padding, borders, and interaction states across the product.
  <!-- 2026-11-25: audit-design-system-consistency.md "Identify duplicated components... Identify pages that bypass shared components... Don't introduce a new UI library without approval"; refactor-ui-design.md "Never install a dependency, never migrate a styling approach" -->

- **Use `Pill` and `Tag` from `@workspace/ui/components/ui/pill-tag` (paired with contrast-safe semantic tokens such as `border-green-border bg-green-muted-fill text-green-emphasis` or `border-blue-border bg-blue-muted-fill text-blue-emphasis`) instead of `Badge` for inline status tags, validation labels, and step counters in onboarding and new UI; keep `Badge` for existing dense status tables unless migrating.**
  Why: `Pill` and `Tag` provide lighter, uniform `rounded-full` inline labeling from `@narakui/pill-tag`.
  <!-- 2026-12-08: "use this instead of badge : https://ui.narakcode.dev/docs/components/pill-tag" -->

- **Render multi-select toggle pills with `<Tag>` (`@workspace/ui/components/ui/pill-tag`) inside `<button aria-pressed={...}>`, distinguishing active (`border-transparent bg-fill-primary text-text-inverse`) from inactive (`border-border-gray bg-control-bg text-text-secondary`) without conditionally mounting checkmark icons that change pill width on click.**
  Why: conditional checkmark icons change chip width on click and cause sibling pills in a wrapping row to reflow, while solid fill vs. outline clearly separates active from inactive.
  <!-- 2026-12-08: "fix the active pill too" + confirmed Tag toggle pills without width-jumping checkmarks -->

- **Overflowing aside/sidebar panels and bounded nested lists inside them always use `@workspace/ui/components/ui/scroll-area` (`<ScrollArea>` with `min-h-0 flex-1` for flex panels, `viewportClassName="max-h-*"` + an inner `divide-y` wrapper for height-capped lists, and vertical `[&>div]:block!` on the viewport so `truncate` keeps working) instead of raw `overflow-y-auto` browser scrollbars.** *(Enforced as warning by ESLint: `design-rules/aside-requires-scroll-area`)*
  Why: native OS scrollbars vary in weight and clash with compact split panes, while `<ScrollArea>` renders a thin hover thumb (`bg-bg-quaternary`), clips flex overflow cleanly, and prevents Radix `display: table` viewports from breaking `truncate`.
  <!-- 2026-12-07: "Use scrollarea component for every overflow inbox aside panel instead of browser scroll." -->

- **Use `@workspace/ui/components/ui/dropdown-menu` (`Dropdown.RadioGroup` / `Dropdown.RadioItem` with `buttonWithChevron` + fixed `min-w-*` or `fullSizeAndButtonWithChevronToTheRight`, `z-[60]` overlay stacking above `z-50` dialogs/drawers, and `transition-none` on menu item highlights) for single-select toolbars, settings rows, and form enums with 4+ options (page size, timeframe, pricing mode, stock direction, plan/tier, language, view mode); render short 2–3 option inline form choices (such as `USD ($)` / `KHR (៛)`) with standard `<RadioGroup>` and `<RadioGroupItem>` (`@workspace/ui/components/ui/radio-group`) using concise labels without custom card-tinted wrappers or extra per-option descriptions, and reserve `<Tabs>` for `<Tabs.Content>` panels and primary directory/queue status filter bars.**
  Why: tabs signal view switching or primary queue filters, dropdown radio groups keep dense toolbars compact, and standard `<RadioGroup>` avoids heavy card-like clutter on simple 2–3 item form choices.
  <!-- 2026-12-02: "Replace some places using /emil-design-eng skills where it is option or choice to Dropdown options instead of tabs component. Here is the resouces: https://ui.narakcode.dev/docs/components/dropdown-menu" -->
  <!-- 2026-12-08: "use standard radio group <RadioGroup ...><RadioGroupItem value=\"...\">...</RadioGroupItem></RadioGroup>" -->

- **Theme controls (`ThemeToggle`, `ModeToggle`, `SettingsAppearanceSection`, `apps/web/lib/appearance.ts`, `ThemeProvider`) support only `"light"` and `"dark"` (defaulting to `"light"`, never `"system"` or `prefers-color-scheme`) — `ThemeToggle` and `ModeToggle` render as direct button toggles, while `SettingsAppearanceSection` (`Color theme`, `Theme preset` between `"blue"` Brand blue and `"carbon"` Carbon monochrome via `data-theme-preset`, `Language`, `Display currency`) uses compact `<Dropdown>` radio menus with strict `"light"`/`"dark"` theme options.** *(Verified by `apps/web/test/appearance.test.ts`)*
  Why: direct buttons switch theme in one click with a deterministic light-mode default and no OS-sync drift or extra dropdown menu.
  <!-- 2026-12-07: "Build a button theme toggle and support only Dark and Light without System prefference." -->

## Copy

- **Write short, specific UI copy: never use vague marketing filler ("Seamlessly", "Unlock", "Supercharge"), emojis in UI copy, decorative `01`/`02`/`03` or `Step 1:` numbered lists, subtitles that restate the heading, decorative icons on static labels or repeated table cells, or redundant `label: value` prefixes where context already implies the label.**
  Why: filler copy, repetitive subtitles, and decorative icons clutter operational screens without adding information.
  <!-- 2026-11-25: unslop-ui-design.md "Vague marketing copy in UI text ('Seamlessly', 'Unlock', 'Supercharge')", "no emojis in UI copy", "No numbered list styling", "Subtitles that restate the heading... An icon next to every label"; refactor-ui-design.md "label: value pairs that could be dropped, merged, or demoted?" -->

- **Never repeat a parent heading, section, or field-group noun inside child labels, tabs, or options (redundant noun repetition) — supply the shared noun once at the parent level and label children only by their differentiator (for example, `Message` → `English`, `Khmer`; `Reply` → `English`, `Khmer`; `Product name` → `English`, `Khmer` — never `English message`, `Khmer message`).**
  Why: echoing the parent category noun across every sibling adds reading overhead and visual clutter without adding information.
  <!-- 2026-12-07: "/ask-emil How can i describe this AI slop problems in UI design for example: Title : Language message / Sub title : Khmer message, English message... Why not Language message -> Khmer, English, ... ?" + "Go ahead and fix" -->

- **Keep section headers (`SettingsGroup` / settings sections) title-only without descriptions, and omit top-group `<h2>` headings when the page `<h1>` already names that section (`Store`, `Appearance`, `Profile`, `Notifications`, `Loyalty`, `Quick replies`); drop `description` props unless an interactive shortcut or non-obvious rule (such as `/` quick-reply syntax) genuinely needs explanation.**
  Why: keeps new settings and operational sections visually consistent, avoids duplicate headings (`<h1>` + matching `<h2>`), and lets spacing calibrate directly against content cards without decorative subtitles.
  <!-- 2026-12-07: "Records \"keep section headers title-only without descriptions\" as a reusable rule in your DESIGN.md so new sections stay consistent." -->

- **Never include sample money amounts (`$4.50`, `18,000៛`) inside currency selectors or non-payment setup/settings helper descriptions.**
  Why: sample currency figures on setup controls confuse users into thinking they have to pay a fee.
  <!-- 2026-12-08: "what is 4.5$ and 18000 riels?" -> "This is confuse the user tought they have to pay. Please remove it" -->

- **Keep primary step and submit button labels to concise 1–2 word actions (`Create store`, `Continue`, `Launch store`, `Save setup`); never write compound `"X & continue"` / `"X and continue"` labels when a stepper or `iconEnd="arrow-right"` already communicates advancing.**
  Why: compound `"X & continue"` labels are overly long and duplicate what the stepper and arrow icon already communicate.
  <!-- 2026-12-08: "Create store & continue is a long button meaning." -->

## Audit, Visual Verification & Cut Protocol

When auditing or cleaning up UI (an unslop pass), work in this order without changing product behavior or functionality:

1. **Scope by route group:** Audit one route group or feature surface per pass (e.g., `/dashboard/orders`, `/s/[slug]`, or auth shells) rather than sweeping the entire app in one unbounded diff.
2. **Inventory & update rules first:** Check both rendered UI and source for raw colors/Tailwind palettes, gradients/glows, non-floating shadows, nested cards, `uppercase`/Title Case/eyebrows, weights outside `400`/`500`, `active:scale-*` hold shrink, `>= 300ms`/bouncy/staggered motion, layout-geometry transitions, icon boxes/check-circles/emojis/fake logos, and marketing filler. If a newly discovered pattern is binding, update this `DESIGN.md` rather than creating a second rules file (`DESIGN_RULES.md`).
3. **Run static & lint gates before screenshots:** Pass `pnpm --filter web --filter @workspace/ui typecheck`, `pnpm --filter web --filter @workspace/ui lint`, `pnpm lint:design`, `node scripts/design-lint.mjs --strict --css`, and `pnpm --filter web test`. Remember `apps/web/components/panelo-ui/**` and `apps/web/app/prototypes/**/*.css` are excluded from automated checks.
4. **Verify rendered screens with headless screenshots:** Capture every changed screen in light mode, `.dark` mode, and `375px` mobile width. Fail and fix any clipped text, horizontal overflow, broken `.dark` contrast (including `text-brand-cobalt` and KHQR cards), load/interaction layout shift, or leaked gradient/glow. Keep ephemeral before/after screenshots and scratch reports out of git unless the user explicitly asks to commit them.
5. **Run a final Cut pass:** Delete subtitles that restate the heading, unrequested badges or decorations, redundant borders/second shadows, and decorative icons next to static labels — remove rather than restyle.
