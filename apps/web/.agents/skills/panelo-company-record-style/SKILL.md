---
name: panelo-company-record-style
description: Builds new pages and parts in the Panelo CRM Company style (a foldable workspace sidebar on the page ground with a switcher, search, a Workspace/Reports switch and hairline trees, one flat sheet with hairline regions, white cards lifted by a shadow-as-border, one blue accent, toned 24px kind tiles on a timeline rail, grey fact chips, gliding underline tabs with counts, 13–14px type). Use whenever adding, restyling or reviewing a record page, timeline, details panel, list, menu or popover in this app, so it looks like it shipped with the CRM Company page (@panelo/dashboard-pages-17).
---

# CRM Company style

Every new screen should look like it shipped with the CRM Company page. Its code is the source of truth and is already in this project at `components/panelo-ui/blocks/dashboard-pages/seventeen/`. **Import its parts; never redraw them.** If this file and the code disagree, the code wins.

## The idea

1. **One sheet, lines for regions.** The sidebar sits on `bg-background`; everything else is one `bg-card` sheet inset 6px with a `ring-border/70` edge. Top bar, tabs and the details column are split by `border-border/70` hairlines, never by tinted panels.
2. **Cards are lifted, not boxed.** Things you read (a meeting, an email, a comment) are white cards with `raise`, a shadow-as-border: three transparent layers in light, one white ring in dark. Outline buttons take the same edge.
3. **One accent.** `--cr-accent` (the theme's blue) marks the brand mark, the selected tab, the current nav row, checked filters and unread. Other colours name a kind of row (orange meetings, violet emails, cyan notes, green tasks) or a stage (violet Proposal, orange Negotiation, green Won). Nothing else is coloured.
4. **Every count is rows.** Tab badges, filter counts, "N items" and the folded group count are counted from `groups` in `data.ts`. Add a row and they move.
5. **Every control does something.** A file's "Files" token and the last-email chip switch tabs, the head count opens the guest list, Filters narrows the timeline, groups fold, the star toggles, the panel button opens the details.

## Parts

All from `@/components/panelo-ui/blocks/dashboard-pages/seventeen/…`:

| Need | Module | Exports |
|---|---|---|
| Buttons, chips, record tokens, cards, popups, folds, labels, depth | `parts` | `outline`, `iconButton`, `chip`, `token`, `card`, `popup`, `foldBase`, `groupLabel`, `raise`, `press` |
| Brand marks (record logo, workspace) | `parts` | `PaneloMark`, `CompanyLogo`, `WorkspaceMark` |
| People and connection strength | `parts` | `Face` (photo, or initials on a neutral tint), `Faces` (2px cut-outs, overflow count), `Signal` (four bars + word) |
| The workspace sidebar (column that folds, and drawer) | `sidebar` | `Sidebar` |
| Timeline, filters menu, empty state, stage pill | `timeline` | `Timeline`, `Filters`, `ALL`, `Empty`, `StageToken` |
| Record details column and the people list | `details` | `Details`, `Team` |
| People, the company, rows, filters, counts | `data` | `PEOPLE`, `company`, `groups`, `FILTERS`, `kindsOf`, `countOf`, `cut`, `usd`, `focusRing` |

`index.tsx` is the shell to copy for a new screen.

## Shell

```tsx
<div className="flex h-svh overflow-hidden bg-background [&:dir(rtl)]:[--dir:-1]">
  <div inert={!rail} className={rail ? 'w-[248px]' : 'w-0'}><Sidebar onFold={…} /></div>  {/* folds 248 → 0 */}
  <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card lg:my-1.5 lg:me-1.5 lg:rounded-xl lg:ring-1 lg:ring-border/70">
    <header className="flex h-[52px] items-center gap-2 border-b border-border/70 px-4">{/* menu · breadcrumb · star · details */}</header>
    <div className="flex min-h-0 flex-1">
      <main className="min-w-0 flex-1 overflow-y-auto">{/* record header, sticky tabs, px-6 pt-5 panel */}</main>
      <aside className="hidden w-[340px] border-s border-border/70 xl:block"><Details /></aside>
    </div>
  </div>
  {/* <1024px the sidebar is a left Sheet; <1280px the details are a right Sheet. Both close when the layout grows. */}
</div>
```

## Values

- **Type.** Record name 22px semibold `-0.015em`; panel titles 17px; details title 15px. Sentences 14px `leading-6` at `foreground/70` with names `font-medium text-foreground`; chips, tokens and facts 13px; meta 12px. Labels 11px uppercase `tracking-[0.06em]`. Every number `tabular-nums`.
- **Greys.** `foreground` at an alpha: chips `0.045`, hover `0.04–0.06`, current nav `0.07`.
- **Radius.** Controls and nav rows `rounded-lg`; chips and tokens `rounded-md`; cards and popups `rounded-xl`; kind tiles `rounded-[7px]`; faces `rounded-full`.
- **Tones.** Tiles and pills use the theme's `--tone-*-bg/border/solid`: a wash, an inset hairline, the glyph mixed 82% toward the foreground. Text on the accent is `--cr-ink` (accent mixed 76% toward the foreground).
- **Icons.** `@keyline-icons/react`: stroke for chrome and actions, `/fill` for kinds, nav and status. `size-4`, `size-3.5` in chips and tokens, 18px in the top bar.
- **Logos.** The company is the Panelo UI mark (`PaneloMark`, in `currentColor`): bare in breadcrumbs and tokens, on a white raised tile (`CompanyLogo`) in the header. Workspaces are the same star on their own tile (`WorkspaceMark`). Never a letter in a square.

## Patterns

- **Sidebar.** Top to bottom: the workspace switcher (mark, name, ⇅; a menu of workspaces with a check, then New workspace and settings) and the fold button; a search field (⌘K) whose results replace the views while you type; a Workspace / Reports segmented switch whose white pill glides; places with counts; Records, where each type folds open to its views on a hairline tree (a trunk from the icon, a rounded elbow per child); Lists; Recent (an accent dot marks new activity); then Settings, Help and you, with a menu for profile, dark mode and sign out. The page you're on is the one white, raised row. Focus rings draw inset so folds never clip them.

- **Timeline row.** A 24px kind tile; the rail runs from under it to just above the next tile. Then the sentence (people and records as tokens, wrapping), the when as a grey chip at the end, and a card below if there's more to read.
- **Groups.** Upcoming (orange pill and line) shows the next item and folds the rest behind "Show N upcoming activities". Past groups are grey pills; a year heads the first group of each year. Every group folds; folded, its count fades in.
- **Filters.** A checkbox menu that stays open, each type with its count; the trigger badge counts types still on; "Show everything" resets. Nothing matching shows a two-line empty state with the reset.
- **Guest list.** The faces and head count open a popover: title, a tally ("4 going · 1 maybe · 2 awaiting"), and a row per guest with their RSVP icon.
- **Details.** Label/value rows in a `dl` (116px label column), then About, Deal and Lists sections under hairlines with small-caps titles.

## Motion

| What | How |
|---|---|
| Hover, colour | 150ms on named properties. Never `transition-all`. |
| Press | `active:not-disabled:scale-[0.96]`. |
| Tab change | the 2px underline glides (`left`, `width`, 200ms); the first measure lands without a slide. Panels switch **instantly**. |
| Filter change | rows swap in place, instantly. |
| Folds | `--collapsible-panel-height`, 250ms open, 200ms close; chevrons rotate with them (mirrored by `--dir`). |
| Popups | scale from 0.96 at `--transform-origin`, 150ms in, 100ms out; a closed part stays at `opacity-0`. |
| Icon swaps (star, Show more) | cross-fade at scale 0.25 and 4px blur, 300ms on `cubic-bezier(0.2,0,0,1)`; both icons stay mounted. |
| Sheets | slide themselves. |

Every transform transition carries `motion-reduce:transition-none`.

## Don't

- Colour gradients, tinted card backgrounds, or a second accent.
- A shadow on a static surface other than `raise` cards and buttons; `shadow-lg` is for popups only.
- A fade on tab panels or filtered lists, or re-keying a list to replay an entrance.
- A letter-in-a-square logo, raw palette greys, or hex outside brand marks.
- A number that isn't counted from rows, or a control with no outcome.

## Check before calling it done

1. `grep -nE "shadow-(sm|md|xl)|transition-all|(gray|zinc|slate)-[0-9]|ease-in\b|#[0-9a-fA-F]{3,6}\b" <new files>`: hex only in brand marks, `shadow-lg` only on popups.
2. Screenshot beside the Company page at 1440, 1024, 768 and 390, light and dark.
3. Click every control; tab through; Escape closes popups and sheets.
4. Reduced motion: nothing moves. `dir="rtl"` with `lang="ar"`: sidebar, rail, arrows and chevrons mirror.
