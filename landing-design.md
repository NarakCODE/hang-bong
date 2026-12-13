# Cilo (`https://cilo.sh/`) — Product Landing Page UI & Design Review

> Live browser review of `https://cilo.sh/` (*"Cilo — Free components for your agent"*), inspected across desktop (`1440×900`, Dark & Light themes) and mobile (`375×812`).

---

## 1. Visual Aesthetic & Architecture Summary

Cilo's landing page uses a **flat, developer-first editorial layout** built around monochrome neutral surfaces, 1px hairline borders, tight typographic hierarchy, and live interactive product proofs rather than static marketing illustrations.

- **Theme posture:** Dark mode by default (`oklch(14.5% 0 0)` canvas) with instant Light mode switching (`oklch(99% 0 0)`).
- **Accent restraint:** Saturated cobalt/electric blue (`--primary`) is reserved for eyebrows, primary CTAs, active tabs/radios, and live product highlights; amber (`#f9a005`) appears only inside the logomark dot matrix; semantic destructive red (`--destructive-soft`) appears only in realistic error states.
- **Copy rhythm:** Every major section opens with a compact centered stack: optional eyebrow or pill badge -> two-line split heading (`--foreground` statement + `--muted-foreground` consequence/modifier) -> constrained 1–3 sentence lead (`480px–680px` max width).
- **Surface depth:** Relying primarily on background step-downs (`--background` -> `--card` -> `--muted`) and `1px` borders (`--border`), reserving `--shadow-sheet` strictly for high-prominence interactive frames (Hero dual-pane showcase and `#connect` IDE viewer).

---

## 2. Layout Grid, Container & Vertical Rhythm

| Layer | Classes / Values | Behavior |
|---|---|---|
| Page shell | `body.min-h-full.flex.flex-col` -> `main.flex-1.overflow-x-clip` | Prevents horizontal scroll overflow from wide hero/collage layers |
| Primary container | `mx-auto w-full max-w-[1200px] px-4 sm:px-6` | Single centered reading/grid column across all sections |
| Header bar | `sticky top-0 z-40 h-16 border-b border-border bg-background` | Fixed 64px top bar (`flex items-center gap-x-8`) |
| Section cadence | 9 `<section>` blocks; `py-16 sm:py-20` / `pt-16 sm:pt-20` | Pure whitespace separation between main sections (no full-bleed rules between them) |
| Internal rules | `border-t border-border` | Used selectively before the 78-family directory, inside FAQ rows, and in `<footer>` |
| Copy measure | `max-w-[480px]` (`#start`), `560px` (Hero/Intro), `680px` (Directory/Connect), `720px` (FAQ), `1000px` (Logo strip) | Keeps centered copy and lists scannable regardless of `1200px` grid width |

---

## 3. Color System & Surface Tokens (OKLCH)

| Token | Dark Mode (Default) | Light Mode | Role |
|---|---|---|---|
| `--background` | `oklch(14.5% 0 0)` | `oklch(99% 0 0)` | Page canvas, sticky header, IDE file tree |
| `--foreground` | `oklch(98.5% 0 0)` | `oklch(14.5% 0 0)` | Primary text, line 1 of split display headings |
| `--card` / `--popover` | `oklch(20.5% 0 0)` | `oklch(100% 0 0)` | Bento cards, `#connect` IDE container, hero pill badges |
| `--muted` / `--secondary` | `oklch(26.9% 0 0)` | `oklch(97% 0 0)` | Code block wells, inbound chat bubbles, subtle pills |
| `--muted-foreground` | `oklch(70.8% 0 0)` | `oklch(43.9% 0 0)` | Body copy, line 2 of split headings, counts, nav/footer links |
| `--primary` (text/ring) | `oklch(70.7% 0.165 254.624)` | `oklch(54.6% 0.245 262.881)` | Eyebrow labels, links, active ring highlights |
| `--primary` (solid fills) | `oklch(54.6% 0.245 262.881)` (`#fff` text) | `oklch(54.6% 0.245 262.881)` (`#fff` text) | Primary CTA buttons, outbound chat bubbles, active badges |
| `--destructive` | `oklch(70.4% 0.191 22.216)` | `oklch(57.7% 0.245 27.325)` | Error states (Button destructive variant, Attachment error) |
| `--destructive-soft` | `#33191a` | `#f8e1dc` | Soft destructive alert/row fill |
| `--border` | `oklch(100% 0 0 / 0.1)` | `oklch(92.2% 0 0)` | 1px hairlines on cards, header, FAQ dividers, inputs |
| `--input` | `oklch(100% 0 0 / 0.15)` | `oklch(92.2% 0 0)` | Form inputs, dark-mode secondary outline buttons (`bg-input/30`) |
| `--ring` | `oklch(55.6% 0 0)` | `oklch(70.8% 0 0)` | Focus rings |
| `--row` / `--rule` | `oklch(100% 0 0 / 0.05)` / `0.06` | `oklch(0% 0 0 / 0.035)` / `oklch(95.5% 0 0)` | Subtle table/directory row and rule hairlines |

---

## 4. Typography Scale, Radii, Shadows & Controls

### Font Families
- **Sans (`--font-sans`):** `"Inter", "Inter Fallback"` (variable weight `100 900`, `antialiased`).
- **Mono (`--font-mono`):** `"Geist Mono", "Geist Mono Fallback"` (variable weight `100 900`).

### Type Scale
| Element | Mobile | Tablet (`sm`) | Desktop (`lg`) | Weight | Line Height | Tracking |
|---|---|---|---|---|---|---|
| Hero H1 & Intro H2 | `36px` | `48px` | `56px` | `500` | `1.04` | `-0.04em` |
| Section H2 (`#every-component`, `#connect`, `#faq`, `#start`) | `32px` | `44px` | `44px` | `500` | `1.08` | `-0.035em` |
| Lead / Subtitle | `15px` | `16px` | `16px` | `400` | `1.6` (`1.5` in `#start`) | default |
| FAQ trigger (`h3 > button`) | `15px` | `15px` | `15px` | `500` | `1.45` | default |
| Eyebrows & Footer links | `13.5px` | `13.5px` | `13.5px` | `500` (eyebrows/headings) / `400` | — | — |
| Directory items (78 families) | `13.5px` | `13.5px` | `13.5px` | `400` | — | `tabular-nums` counts |
| Hero/Intro pill badges | `13px` | `13px` | `13px` | `500` / `400` | — | — |
| Bento card header bar | `12.5px` | `12.5px` | `12.5px` | `500` / `400` | — | `tabular-nums` counts |
| Code viewer (`#connect`) | `11.5px` (`12.5px` commands) | `11.5px` (`12.5px`) | `11.5px` (`12.5px`) | `400` | `18px` (`20px`) | Mono |

### Radii, Shadows & Button Metrics
- **Base `--radius`:** `0.625rem` (`10px`)
  - Inline code chips: `rounded-[5px]` (`bg-[color-mix(in_oklab,var(--foreground)_6%,var(--card))] px-1 py-px`)
  - Active switcher pill: `rounded-[8px]` inside `rounded-[12px] border border-border p-[3px]`
  - Buttons & inputs: `rounded-lg` (`10px`)
  - Bento cards & agent logo tiles: `rounded-xl` (`14px`)
  - `#connect` IDE frame: `rounded-2xl` (`18px`)
  - Pill badges & avatars: `rounded-full`
- **Shadows:**
  - `--shadow-sheet` (Dark): `0 1px 2px oklch(0% 0 0/.5), 0 20px 44px -20px oklch(0% 0 0/.8)`
  - `--shadow-sheet` (Light): `0 1px 2px oklch(0% 0 0/.05), 0 12px 28px -14px oklch(0% 0 0/.16)`
- **Controls:**
  - Primary Hero CTA: `h-9` (`36px`), `px-2.5`, `text-[13px]`, `font-medium`, `rounded-lg`
  - Header `Docs` CTA & Hero `"Play it again"` ghost button: `h-8` (`32px`)
  - Header icon controls (GitHub, X, Theme toggle): `32×32`
  - Hero/Intro pill badges: `h-7` (`28px`), `px-3`, `border border-border bg-card`

---

## 5. Section-by-Section Layout Blueprint

### Header (`<header>`)
- **Structure:** Sticky `h-16` bar (`transition-[border-color] duration-200`).
- **Left:** `cilo` wordmark + `28×28` rounded-square (`rx="24"`) isometric/architectural `C` logomark with `#f9a005` dot-matrix accent.
- **Middle:** `<nav aria-label="Main">` acting as flexible spacer on the landing page.
- **Right:** GitHub icon (`32×32`), X icon (`32×32`), Dark/Light theme toggle (`32×32`, `aria-pressed`), and `Docs` solid primary button (`h-8`).

### Section 0 — Hero Copy & Primary CTA (`pt-16 sm:pt-20`)
- **Pill badge:** `1,163 components your agent can reach` (`1,163` bolded in `--foreground`, remaining text in `--muted-foreground`).
- **H1:** `"Ask for a component."` (line 1, `--foreground`) / `"Your agent adds it."` (line 2, `--muted-foreground`).
- **Subtitle (`max-w-[560px]`):** Explains Cilo MCP discovery and read-only handoff (`"Cilo MCP connects your agent to every component..."`).
- **Primary CTA (`mt-8`):** `"Set up your agent"` (`h-9`, links to `/docs/mcp`).

### Section 1 — Interactive Hero Product Demo (`<figure>`, `pb-6 sm:pb-14`, `.mcp-hero`)
- **Sizing:** `lg:h-[640px] lg:w-[1152px] min-[1248px]:w-[clamp(1152px,calc(100vw-96px),1600px)]`, proportionally scaled via CSS `zoom` between `1024px–1247px`.
- **Dual-Pane Split Mockup:**
  - **Left Pane (`Claude Code` / `~/lattice`):** Auto-playing chat thread with user prompt (*"Using Cilo, add an order progress tracker to the order page."*), expandable tool-execution card (`Using Cilo Added order progress`) listing 3 steps (`Found Order Progress Stepper / b-stepper-5`, `Ran npx shadcn@latest add / Installed with @cilo/stepper and use-mobile`, `Added to the order page / app/orders/[id]/page.tsx`), and assistant summary.
  - **Right Pane (`localhost:3000/orders/hs-4417-qg#progress`):** Live e-commerce order detail (*Lattice* top nav: `Shop`, `Journal`, `Lattice`, `Stockists`, `Bag (0)`), order header `#HS-4417-QG` with `In transit` soft-blue pill, live 4-step horizontal Stepper (`Ordered Nov 3` -> `Packed Nov 4` -> `Shipped Nov 5` [active ring] -> `Delivered Expected Nov 7`), 3-item list (`Field Hoodie`, `Logo Cap`, `Postcard set`), and payment summary (`Total paid $134.18`, `Apple Pay ···· 8102`).
- **Replay Control:** `"Play it again"` ghost button (`h-8`, `lg:top-[596px]`) centered below the chat pane.

### Section 2 — Value Proposition Intro (`pt-16 sm:pt-20`)
- **Pill badge:** `MIT license No account, no key` (`MIT license` bolded).
- **H2:** `"1,163 components,"` / `"free for your agent."`
- **Body (`max-w-[560px]`):** Highlights MIT licensing, zero account/API-key friction, and `14` custom Cilo components complementing shadcn.

### Section 3 — Live Component Bento Grid (`py-16 sm:py-20 pt-12 pb-10 sm:pt-14 sm:pb-10`)
- **Grid:** `grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-6`.
- **Card anatomy:** `24px` (`h-6`) meta header (`icon + family` left, `N variants` `tabular-nums` right at `12.5px`) sitting outside above `rounded-xl border border-border bg-card p-6`.
- **Rows & Spans:**
  1. **Row 1 (`3 × lg:col-span-2`, `400px` tall):** `Empty` (`17 variants`, icon + empty-state CTAs), `Bubble` (`22 variants`, two-sided chat + emoji reaction pills), `Avatar` (`15 variants`, 4 status rows + 3-avatar stack).
  2. **Row 2 (`3 × lg:col-span-2`, `400px` tall):** `Radio group` (`17 variants`, interactive `Plus`/`Pro`/`Enterprise` cards), `Field` (`23 variants`, interactive address inputs), `Attachment` (`22 variants`, 5 upload/processing/error/done states).
  3. **Row 3 (`sm:col-span-2 lg:col-span-4` + `lg:col-span-2`, `300px` tall):** `Button` (`21 variants`, matrix of variants, icon pairs, and 4 size tiers) + `Marker` (`14 variants`, agent timeline items + animated `.shimmer` `Thinking...`).
  4. **Row 4 (Teaser fade-out):** `Calendar` (`21 variants`), `Chart` (`37 variants`), `Tabs` (`23 variants`), visually masked downward into transparent background.

### Section 4 — Complete 78-Family Directory (`#every-component`, `scroll-mt-20 py-16 sm:py-20`)
- **Header (`max-w-[680px]`):** Eyebrow `"The set"`, H2 `"1,163 components,"` / `"in 78 families."`, subtitle `"Each figure is a family’s count of variants. All of them are free."`
- **Directory:** Separated by `border-t border-border pt-10 mt-12 sm:mt-14`; CSS multi-column flow (`columns-2 gap-x-8 text-[13.5px] sm:columns-3 lg:columns-5`) listing all 78 families A–Z (`Accordion 17` -> `Working arc 1`) with `justify-between` and `tabular-nums` counts.

### Section 5 — Interactive Agent Setup (`#connect`, `scroll-mt-20 py-16 sm:py-20`)
- **Header (`max-w-[680px]`):** Eyebrow `"Connect your agent"`, H2 `"One file of yours,"` / `"and one of your agent's."`, explanatory lead, and dynamic link (`"<Agent>'s full setup ↗"`).
- **16-Agent Selector (`role="radiogroup"`):** Segmented rail (`rounded-[12px] border border-border p-[3px]`) with 16 brand-icon buttons, animated sliding active pill (`240ms ease-in-out`), and active agent label displayed beside it.
- **IDE Dual-Pane Card (`rounded-2xl border border-border bg-card shadow-sheet`):**
  - Left File Tree (`md:w-[240px]` / `lg:w-[300px]`, `bg-background p-3 border-e border-border`): Interactive `components.json` (`Cilo's registry`, `https://api.cilo.sh/r/styles/{style}/{name}.json`) and agent server config (e.g., `.mcp.json`), plus non-interactive project context nodes (`app`, `package.json`).
  - Right Viewer: Header (`filename + format` + `Copy` -> `"Copied"` ghost button), line-numbered code panel (`bg-muted`), `Run` CLI command row, and `Then check` verification row with inline code chips.

### Section 6 — Ecosystem Logo Strip (`scroll-mt-20 py-12 sm:py-16`)
- Muted caption (`"Works with the agent you already use"`) above `max-w-[1000px] grid-cols-4 gap-y-3 sm:grid-cols-8` containing 16 `size-14 rounded-xl` links (`/docs/agents/<slug>`): Claude Code, Codex, Gemini CLI, Grok Build (Cursor), OpenCode, Devin, Devin Desktop, Amp, Cline, GitHub Copilot, Junie, Kilo Code, Kiro, Roo Code, Trae, Zed.

### Section 7 — FAQ Accordion (`#faq`, `scroll-mt-20 py-16 sm:py-20`)
- Centered header: Eyebrow `"FAQ"`, H2 `"Questions,"` / `"answered."`
- `max-w-[720px]` stack (`border-t border-border`, each row `border-b border-border`) with 9 Base UI collapsible `h3 > button` triggers (`py-4`, 16px chevron rotating `180deg` at `200ms ease-out`) and inline code chips inside answers.

### Section 8 — Bottom Conversion Banner (`#start`, `scroll-mt-20 pt-8 pb-20 sm:pt-20 sm:pb-26`)
- `lg:h-[500px]` stage with vertical edge-fade mask (`[mask-image:linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)]`) over a low-opacity component card collage.
- Centered `max-w-[480px]` foreground: Eyebrow `"1,163 components in 78 families"`, H2 `"Start with these."` / `"They are free."`, body copy, and dual CTAs (`"Start free"` primary + `"Connect your agent"` secondary outline).

### Footer (`<footer>`, `border-t border-border`)
- **Upper 4-column grid (`py-10 grid-cols-2 sm:grid-cols-3 lg:grid-cols-[1.4fr_repeat(3,1fr)]`):** Brand/social summary (`cilo` + GitHub + X), `Docs` (3 links), `Cilo components` (`Overview` + 14 custom components), `Built on` (`shadcn/ui`, `Base UI`, `Tailwind CSS`, `React 19`).
- **Bottom legal bar (`border-t border-border py-6 flex justify-between`):** `© 2026 Preline Labs.` + `Terms`, `Privacy`, `License`.
- **Floating widget:** Fixed bottom-right blue circular Crisp chat button (`Open chat`).

---

## 6. Interactive Mechanics & Motion Patterns

1. **Zero-latency Theme Switching:** Toggling the header button flips `html` `.dark`/`.light`, updating OKLCH tokens, mockups, and SVG fill tokens (`#2a2b2f` vs `#1a1a1c`).
2. **Live Widget Previews:** Bento cards use working controls (`Radio group` selection ring updates, editable `Field` inputs) so visitors verify component polish directly without leaving the landing page.
3. **Scroll Reveals (`.reveal`):** Elements transition `data-reveal="waiting"` -> `"arrived"` (`opacity 0.4s linear`, `translate 0.6s cubic-bezier(0.23,1,0.32,1)` from `translateY(16px)`).
4. **Shimmer Indicator:** `.shimmer` runs `2s linear infinite` at a `20deg` angle across `"Thinking..."` inside the `Marker` card.
5. **Agent Config Switcher:** `role="radiogroup"` slides its active indicator (`240ms ease-in-out`) and dynamically rewrites setup link, config filename/JSON, `Run`, and `Then check` instructions.

---

## 7. Responsive Adaptation (`1440×900` vs `375×812`)

| Area | Desktop (`1440×900`) | Mobile (`375×812`) |
|---|---|---|
| Header | Single-row `h-16` with full icon row + `Docs` | Same compact single-row `h-16` without overflow |
| Hero & Demo | `56px` H1; `1152px+` side-by-side chat + browser (`640px` tall) | `36px` H1; `max-w-[720px]` stacked pane (chat first, `"Play it again"` below) |
| Bento Grid | `lg:grid-cols-6` (`3 + 3 + 2` cards) | `sm:grid-cols-2` -> single vertical column (`grid-cols-1`) |
| 78-Family Directory | `lg:columns-5` | `sm:columns-3` -> `columns-2` |
| `#connect` Selector & IDE | Single horizontal row of 16 icons + side-by-side `300px \| 1fr` IDE | `grid-cols-8` (`8×2`) icon grid + stacked IDE (`max-md:border-b`, `max-lg:hidden` descriptions) |
| Logo Strip | `sm:grid-cols-8` (2 rows) | `grid-cols-4` (4 rows) |
| Footer | `1.4fr 1fr 1fr 1fr` + single-row legal bar | `grid-cols-2` (brand spans `col-span-2`) + stacked legal bar (`order-1` / `order-2`) |

---

## 8. Key Design Review Takeaways (For Reuse & Adaptation)

- **Strengths to adopt:**
  - **Proof-first hero:** Pairing a compact value statement with an interactive before/after workflow (agent prompt -> rendered UI) communicates product value faster than abstract feature cards.
  - **Two-tone split headings:** Separating the primary claim (`--foreground`) from the payoff (`--muted-foreground`) creates visual contrast without changing font size or adding clutter.
  - **Label-above-card Bento pattern:** Placing `family name + tabular-nums variant count` in a clean `24px` row above `bg-card` keeps every live UI sample unpolluted by chrome or overlays.
  - **Interactive onboarding right on the landing page:** Letting users pick their exact tool (`#connect` 16-agent switcher) and copy config/CLI commands eliminates separate setup guesswork.
  - **Scannable catalog density:** Using CSS multi-column (`columns-5`) with `tabular-nums` proves breadth (`78` families / `1,163` components) in one screen height without pagination or heavy borders.
- **Adaptation notes (if applying to another codebase such as HangBong):**
  - Cilo uses `0.4s–0.6s` scroll reveals, `-0.04em` tight tracking (`1.04` line-height), inline `color-mix()` chips, and `.mcp-hero` CSS `zoom` scaling; check project-specific design rules (e.g., HangBong's `< 300ms` motion cap and strict semantic token rules in `DESIGN.md`) before copying implementation CSS verbatim.
  - Empty `<nav aria-label="Main">` in `<header>` works for a minimal docs-focused tool site, though multi-product SaaS landing pages typically populate top-level anchor links (`#every-component`, `#connect`, `#faq`).
