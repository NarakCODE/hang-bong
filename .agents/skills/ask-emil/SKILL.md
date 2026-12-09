---
name: ask-emil
description: Ask which skill or flow fits your situation. A router over the skills in this repo.
disable-model-invocation: true
---

# Ask Emil

Before stating what a skill does or recommending one, read that skill's SKILL.md: the summaries here are for orientation only. Then recommend **one** skill (or one short sequence) for the user's situation, say why in a sentence, and name the skill they'd reach for next. Don't list the whole map back at them.

A **flow** is a path through the skills. Most UI work travels one **main flow**, from idea to shipped. Some skills are **upkeep** you run on a codebase that already exists, some are **references** that sit underneath everything, and a few stand alone.

## The main flow: idea → ship

1. **Explore or start from a design.**
   - **`/prototype`** when you aren't sure what something should look or feel like: builds several genuinely different versions behind a live picker, then promotes the one you pick.
   - **`/variant`** to spin up and iterate on multiple variants of a component you're already working on.
   - **`/build-design`** to build UI from a Figma file or design image using the project's existing tokens and components.
   - **`/explain-interface`** to reverse-engineer how a website, visual effect, or animation was built from a live URL or screenshot.

2. **Build it.** Pick the builder by what you're constructing:
   - **`/pick-ui-library`** first if the task needs a dependency (dropdown, dialog, toast, drawer, command menu, drag and drop, charts). Don't let the agent hand-roll a toast.
   - **`/shadcn`** for adding, fixing, styling, or composing shadcn/ui components, registries, presets, or applying `DESIGN.md` to shadcn/ui.
   - **`/state-machine`** to render every state of a component (loading/skeleton, empty, error, populated) on a throwaway page with a switcher so you can design and verify each state.
   - **`/animate`** for one animation on the web: whether to animate at all, then tool, properties, curve, duration, interruption, exit.
   - **`/better-motion`** for opinionated motion recipes (enters, exits, icon swaps, shared layout animation, drag) with exact duration, easing, scale, and distance values.
   - **`/choreograph`** when several elements move together: staggers, hero entrances, view swaps, an item leaving while siblings close the gap.
   - **`/gestures`** when the user's finger drives it: drag, swipe, sheets, snap points, swipe-to-dismiss.
   - **`/animate-expo`** for any of the above in React Native or Expo.
   - **`/ask-sonner`** when the work is toasts with Sonner.

3. **Polish specific design pillars.** When one visual or UX dimension feels off:
   - **`/better-layout`** for grouping, alignment, reading order, responsive structure, and room for translated or RTL text.
   - **`/better-typography`** for type scale, spacing, font features, wrapping, truncation, and punctuation.
   - **`/better-colors`** for palettes, semantic token naming, color formats, and WCAG contrast.
   - **`/better-ui`** for surfaces and icons: border radius, optical alignment, shadows, and icon states.
   - **`/better-writing`** for interface copy: labels, errors, empty states, and confirmations.
   - **`/better-accessibility`** for keyboard/focus behavior, ARIA, accessible names, forms, screen-reader announcements, motion, and zoom (WCAG 2.2).

4. **Try to break it & review before shipping.**
   - **`/break-ui`** feeds a component worst-case data (long names, empty lists, huge counts, emoji, non-Latin text) behind a toggle and reports what broke.
   - **`/break`** renders a component under every scenario that can reach it on a temporary page and stress-tests it.
   - **`/viewport-audit`** audits the app from phone to desktop, fixes what breaks or looks awkward, and saves annotated before/after screenshots.
   - **`/interface-review`** reviews a branch, PR, or uncommitted diff for interface regressions across accessibility, layout, writing, typography, color, UI, and motion.
   - **`/better-interface`** reviews a whole screen, flow, or interface across all seven pillars and returns one ranked report.
   - **`/review-animations`** reviews the motion in the diff against a strict bar. Default to flagging; approval is earned.
   - **`/mobile-native`** if it runs on a phone as a web app: sticky hover, the 100vh bug, inputs that zoom, safe areas.
   - **`/animation-performance`** if anything drops frames.

5. **Learn from the session.**
   - **`/learn-taste`** closes the loop: run it at the end of a session to turn every design correction into a rule with its why in `DESIGN.md`, a project skill, or a lint check.
   - **`/upskill`** studies the project and past sessions, proposes skills/hooks/automations that would save time, and builds the ones you pick.

## Upkeep: a codebase that already exists

Not feature work. Run these when you have a spare moment, or when the app "feels off".

- **A screen or flow feels off overall** → **`/better-interface`** for a ranked cross-pillar audit, or **`/viewport-audit`** if it breaks across widths.
- **The motion needs work across the app** → **`/improve-animations`**. Read-only: it audits every animation and writes prioritized, self-contained plans another agent (or a cheaper model) can execute.
- **It feels static** → **`/find-animation-opportunities`**. Read-only: it proposes motion with exact values, and rejects everything that shouldn't move. Build the ones you accept with `/animate`.
- **It feels slow or over-animated** → **`/remove-animations`**. Edits code, but only to subtract: motion on keyboard actions, high-frequency surfaces, decoration with no purpose.
- **Explore improvements autonomously** → **`/afk`** works through the project while you're away, builds the best ideas on a local branch, and leaves a report.

These three motion upkeep skills cover different questions. If the user isn't sure which, ask whether the problem is *bad* motion, *missing* motion, or *too much* motion.

## References underneath

Model-invoked skills the others lean on. Reach for them directly when the **knowledge**, not a process, is what's missing.

- **`/emil-design-eng`**: the core philosophy for UI polish, component interactions, and the invisible details. The fallback when no narrower skill fits.
- **`/apple-design`**: Apple's principles for interface design and fluid, physical motion, translated for the web.
- **`/animation-vocabulary`**: when the problem is the **word**. "What's it called when…" turns a vague description into the exact term to prompt with.

## Standalone

- **`/write-swift`**: modern Swift, Swift 6 concurrency, and native iOS code. Off the web flow entirely.

## Common situations

| You say | Reach for |
| --- | --- |
| "Build this from Figma / screenshot" | `/build-design` |
| "How was this site / effect built?" | `/explain-interface` |
| "Give me a few directions" / "Try variants" | `/prototype` or `/variant` |
| "Work on loading / empty / error states" | `/state-machine` |
| "Which library should I use?" | `/pick-ui-library` |
| "Add or customize a shadcn component" | `/shadcn` |
| "This layout feels cluttered / misaligned" | `/better-layout` |
| "Fix the typography / truncation / spacing" | `/better-typography` |
| "Fix colors / tokens / contrast" | `/better-colors` |
| "Polish borders, shadows, radii, or icons" | `/better-ui` |
| "Improve labels, errors, or empty-state copy" | `/better-writing` |
| "Check keyboard, focus, ARIA, or WCAG" | `/better-accessibility` |
| "Review this whole screen / flow" | `/better-interface` |
| "Review my PR / diff for UI regressions" | `/interface-review` |
| "Check every viewport from mobile to desktop" | `/viewport-audit` |
| "Animate this" | `/animate` or `/better-motion` |
| "These should come in one after another" | `/choreograph` |
| "It doesn't follow my finger" | `/gestures` |
| "It stutters" / "it's janky" | `/animation-performance` |
| "Does this animation feel right?" | `/review-animations` |
| "Make the app feel better" | `/improve-animations` |
| "What could animate here?" | `/find-animation-opportunities` |
| "Too much is moving" | `/remove-animations` |
| "Works in Chrome, feels wrong on my phone" | `/mobile-native` |
| "Try the worst case" | `/break-ui` or `/break` |
| "What's that bouncy thing called?" | `/animation-vocabulary` |
| "Stop making that mistake" | `/learn-taste` |
