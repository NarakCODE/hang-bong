# Design Rules

Binding UI rules for **HangBong** (`hang-bong` — Next.js App Router + Tailwind CSS v4 + NarakUI / shadcn/ui + `@workspace/ui`). Read this before building or changing any UI.

Automated checks live in `packages/eslint-config/design-rules.js` and run via `pnpm lint`.

## Surfaces

- **Use the HangBong refined angular `h` monogram (`HangBongMark`) and outlined wordmark (`HangBongWordmark` / `HangBongLogo`) from `apps/web/components/brand/hangbong-logo.tsx` with `text-brand-cobalt` (`--hangbong-primary: #1647ff`), and serve `apps/web/app/icon.svg` (the angular `h` isotype) as the favicon.**
  Why: keeps the single-color cobalt `#1647FF` identity consistent across the sidebar, app surfaces, and browser tab without shrinking the full wordmark into a favicon.
  <!-- 2026-11-25: HangBong-Refined-SVG-Kit "Single solid cobalt #1647FF" -->

- **Never nest cards inside cards, never add glow effects, and never stack a border, shadow, and background change on the same container.**
  Why: stacked surface treatments create visual clutter; separate groups with whitespace, a single `border-border`, or a neutral surface step (`bg-muted`).
  <!-- 2026-11-25: unslop-ui-design.md "No gradients, no glow, no nested cards"; refactor-ui-design.md "Anything carrying a border and a shadow and a background change?" -->

- **Use shadows only on floating overlays (`Popover`, `DropdownMenu`, `Dialog`, `Toast`), always with light from above (positive Y, zero X offset) — never on flat cards or buttons.**
  Why: non-floating drop shadows add AI-slop visual noise and flatten real z-order separation; shadcn `base-nova` cards and buttons separate cleanly with neutral surfaces and borders.
  <!-- 2026-11-25: unslop-ui-design.md "Shadows only on elements that float (dropdowns, modals, popovers, toasts)"; refactor-ui-design.md "every shadow with a positive Y and zero X offset" -->

- **Never wrap icons in decorative rounded boxes or circles, never use green-check-in-a-circle status icons, never mark selected rows with colored sidebars, and never use letter-in-a-rounded-square placeholder logos.**
  Why: these are recognizable AI-generated UI tells that add decorative noise without improving comprehension.
  <!-- 2026-11-25: unslop-ui-design.md "No icons inside rounded boxes or circles... no green-check-in-a-circle statuses... no colored bars on selected rows, no letter-in-a-rounded-square logos" -->

- **Keep icons near their drawn size (never scaled 3–4×), constrain user-uploaded images inside fixed aspect containers with a subtle `border-border` / inset ring so light uploads do not bleed into `bg-background`, and never shrink a full wordmark logo into a favicon.**
  Why: upscaled icons look crude, shrunken logos become illegible, and unframed light uploads lose their edges against matching backgrounds.
  <!-- 2026-11-25: refactor-ui-design.md "Small icons displayed at 3–4× their drawn size? ... A favicon that is a shrunken full logo? ... User-uploaded images constrained in fixed containers? White-background uploads that can bleed into the surface behind them?" -->

## Color

- **Never use raw hex/RGB/HSL literals or raw Tailwind palette utilities (`bg-blue-500`, `text-slate-600`) in component code — use semantic OKLCH tokens from `packages/ui/src/styles/globals.css` (`bg-background`, `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `bg-accent`, `text-destructive`).** *(Enforced by ESLint: `design-rules/no-raw-colors`)*
  Why: raw color literals bypass the token contract, break `.dark` mode, and cause page-to-page drift.
  <!-- 2026-11-25: unslop-ui-design.md "No raw hex codes outside token definitions — semantic tokens only"; refactor-ui-design.md "Every value comes from a defined system" -->

- **Keep page and container surfaces neutral (`bg-background`, `bg-card`, `bg-muted`), reserve accent/primary color for active, selected, or primary-action states, and use at most three text colors per view (`text-foreground`, `text-muted-foreground`, plus one semantic/accent color).**
  Why: neutral surfaces let active states and primary actions carry clear hierarchy instead of competing visually.
  <!-- 2026-11-25: unslop-ui-design.md "Surfaces stay neutral; the accent only appears on active or selected states"; refactor-ui-design.md "at most three text colors carry almost all UI hierarchy" -->

- **Never place neutral grey (`text-muted-foreground`) or reduced-opacity white (`text-white/70`) on a colored background — pick a tint or shade in that background's hue, and enforce ≥ 4.5:1 contrast for normal text and ≥ 3:1 for large text.** *(Partially enforced by ESLint: `design-rules/no-raw-colors` flags `text-white/*`)*
  Why: grey or translucent white washes out on colored fills and fails WCAG contrast ratios.
  <!-- 2026-11-25: refactor-ui-design.md "Never put grey text on a colored background — hand-pick a color at the background's hue... not white-at-lower-opacity"; "Text contrast: 4.5:1 normal, 3:1 large" -->

- **Never convey status, validation, or meaning through color alone — always pair color with text, an icon, or a distinct shape.**
  Why: color-only signals fail accessibility for color-vision deficiency and low-contrast displays.
  <!-- 2026-11-25: refactor-ui-design.md "Never rely on color alone — color supports a signal the design already carries another way" -->

- **Never use gradients (`bg-gradient-*`, `bg-linear-*`, `bg-radial-*`, `linear-gradient`, `radial-gradient`) anywhere in UI components.** *(Enforced by ESLint: `design-rules/no-gradients`)*
  Why: gradients are a primary AI-slop tell and introduce uncontrolled color and contrast variation.
  <!-- 2026-11-25: unslop-ui-design.md "No gradients, no glow" -->

- **Define color tokens in OKLCH inside `packages/ui/src/styles/globals.css`, and never call `color-mix()`, `lighten()`, or `darken()` inline in `apps/**` code.** *(Enforced in `apps/**` by ESLint: `design-rules/no-arbitrary-scale-values`)*
  Why: point-of-use color math produces inconsistent shades outside the shared token palette while shadcn-managed primitives in `@workspace/ui` remain untouched.
  <!-- 2026-11-25: refactor-ui-design.md "lighten()/darken()/color-mix() at the point of use?" adapted to shadcn b0 OKLCH tokens -->

## Typography

- **Use sentence case everywhere — never `uppercase` all-caps text, eyebrow labels, or Title Case headings.** *(Enforced by ESLint: `design-rules/no-uppercase`)*
  Why: all-caps eyebrow labels and Title Case headings are strong AI-generated UI tells and reduce scannability.
  <!-- 2026-11-25: unslop-ui-design.md "Sentence case everywhere. No all caps, no eyebrow labels", "Title Case headings" -->

- **Use only regular (`font-normal`, 400) and medium (`font-medium`, 500) font weights — never weights below 400 (`font-thin`, `font-light`) or 600+ (`font-semibold`, `font-bold`).** *(Enforced by ESLint: `design-rules/allowed-font-weights`)*
  Why: restricting to two restrained weights creates a calm, consistent type hierarchy aligned with shadcn `base-nova` without visual shouting.
  <!-- 2026-11-25: unslop-ui-design.md "Regular and medium font weights only; one type scale"; refactor-ui-design.md "never below 400 for UI text" -->

- **Choose heading tags (`h1`–`h6`) for document structure rather than font size, and align mixed font sizes on the same row with `items-baseline` instead of `items-center`.**
  Why: semantic heading order preserves accessibility while explicit utility classes control rank; baseline alignment keeps mixed-size text visually anchored.
  <!-- 2026-11-25: refactor-ui-design.md "Choose elements semantically, style them hierarchically"; "Mixed font sizes on one line — baseline-aligned or center-aligned?" -->

- **Constrain body paragraphs to 45–75 characters (`max-w-prose`), tighten line-height on headings (never apply body `leading-relaxed`/`leading-loose` to headings), left-align any text block over 2–3 lines, and right-align numeric table columns with `text-right tabular-nums`.**
  Why: overly wide or centered paragraphs hurt readability, tall heading line-heights break multi-line titles apart, and right-aligned tabular figures scan cleanly down columns.
  <!-- 2026-11-25: refactor-ui-design.md "Text measures 45–75 characters; line-height rises with line length and falls as font size grows"; "Centered text longer than two or three lines? Numeric table columns right-aligned?" -->

## Spacing & layout

- **Use Tailwind's spacing, sizing, typography, and radius scales in `apps/**` — never arbitrary pixel or rem utilities (`p-[13px]`, `gap-[18px]`, `text-[15px]`).** *(Enforced in `apps/**` by ESLint: `design-rules/no-arbitrary-scale-values`)*
  Why: hand-tuned off-scale values cause subtle page-to-page drift and undermine spacing rhythm.
  <!-- 2026-11-25: refactor-ui-design.md "Every value comes from a defined system... Off-scale values — arbitrary-value utilities, odd pixel numbers?" -->

- **Outer spacing between sibling groups must always exceed inner spacing within a group (forms, headings + content, lists, action rows); start generous and tighten down.**
  Why: clear outer-vs-inner spacing establishes visual grouping without extra borders and prevents ambiguous form-field associations.
  <!-- 2026-11-25: refactor-ui-design.md "Space around a group must exceed space within it"; "Start with too much white space and remove it" -->

- **Constrain content containers to their natural width instead of stretching edge-to-edge across wide viewports, give fixed-role elements (sidebars, icons, compact cards) fixed widths rather than percentages, and design `375px` mobile layouts intentionally rather than only collapsing desktop columns.**
  Why: edge-to-edge stretching creates awkward voids on desktop monitors, percentage sidebars distort across breakpoints, and collapsed desktop grids often break mobile usability.
  <!-- 2026-11-25: refactor-ui-design.md "Content stretched to fill the viewport rather than sized to itself? ... Fixed-size elements (sidebars, icons, cards) given percentage widths? Was the mobile layout designed, or derived by collapsing desktop?" -->

## Motion

- **Keep all UI transitions strictly under `300ms` (`duration-150` / `duration-200`), make exits faster than entries, and never use bounce easing (`animate-bounce`), staggered entrances, or hover-fanning avatars.** *(Enforced by ESLint: `design-rules/no-slow-or-bouncy-motion`)*
  Why: slow, bouncy, or staggered transitions feel sluggish and are a signature AI-slop tell.
  <!-- 2026-11-25: unslop-ui-design.md "Interface motion under 300ms; exits faster than entries; no bounce... Animations over 300ms, bounce easing, staggered entrances... no avatars fanning out on hover" -->

- **Keyboard-driven focus and list-selection highlights must move instantly (`transition-none`); reserve animated transitions for pointer interactions only.**
  Why: animating keyboard selection lags behind rapid arrow-key navigation and makes interactive lists feel sluggish.
  <!-- 2026-11-25: unslop-ui-design.md "keyboard-driven highlights move instantly — only the mouse gets the glide" -->

- **Keep shadcn `base-nova`'s built-in `active:not-aria-[haspopup]:translate-y-px` button press feedback instead of overriding it with custom scale transforms.**
  Why: following the existing `@workspace/ui` primitive keeps tactile feedback consistent and avoids fighting upstream shadcn `b0` updates.
  <!-- 2026-11-25: conflict resolution between unslop-ui-design.md "buttons press down to ~0.97 scale" and packages/ui/src/components/button.tsx -->

## Interaction

- **Allow at most one primary `<Button variant="default">` per page/view; demote competing actions to `outline`/`secondary` or `ghost`/`link`, and style destructive triggers by hierarchy rank (use `ghost`/`outline` on the trigger and reserve `destructive` emphasis for confirmation when not the primary action).**
  Why: multiple filled primary buttons flatten hierarchy, and loud destructive buttons on primary screens invite accidental clicks.
  <!-- 2026-11-25: refactor-ui-design.md "one primary action per page, a couple of secondary, a few tertiary; a destructive action is not automatically loud"; "De-emphasize what competes instead of shouting louder" -->

- **Every data-dependent view must render a designed empty state and hide irrelevant supporting controls rather than disabling them; every interactive component must implement consistent default, hover, focus-visible, active, disabled, loading, error, and success states.**
  Why: every first-time user sees empty states, and missing or inconsistent interaction states make screens feel stitched together from different apps.
  <!-- 2026-11-25: refactor-ui-design.md "Does every content-dependent view have a designed empty state — and is supporting UI hidden rather than disabled?"; audit-design-system-consistency.md "Check whether interactive components have consistent: Default, Hover, Focus, Active, Disabled, Loading, Error, Success, Empty states" -->

- **Always import shared primitives (`Button`, `Input`, `Card`, `Dialog`, `DropdownMenu`, `Tooltip`) from `@workspace/ui/components/*` instead of recreating page-local variants, and never add a new UI or styling library without explicit approval.**
  Why: page-local duplicates cause divergent heights, padding, borders, and interaction states across the product.
  <!-- 2026-11-25: audit-design-system-consistency.md "Identify duplicated components... Identify pages that bypass shared components... Don't introduce a new UI library without approval"; refactor-ui-design.md "Never install a dependency, never migrate a styling approach" -->

## Copy

- **Write short, specific UI copy: never use vague marketing filler ("Seamlessly", "Unlock", "Supercharge"), emojis in UI copy, decorative `01`/`02`/`03` numbered lists, subtitles that restate the heading, an icon next to every label, or redundant `label: value` prefixes where context already implies the label.**
  Why: filler copy, repetitive subtitles, and decorative icons clutter operational screens without adding information.
  <!-- 2026-11-25: unslop-ui-design.md "Vague marketing copy in UI text ('Seamlessly', 'Unlock', 'Supercharge')", "no emojis in UI copy", "No numbered list styling", "Subtitles that restate the heading... An icon next to every label"; refactor-ui-design.md "label: value pairs that could be dropped, merged, or demoted?" -->
