# Design Rules

Project-specific UI taste rules. Read alongside `AGENTS.md` and `.agents/skills/boardui/SKILL.md`.

## Surfaces

- **Email `Input` fields in forms always pass `leadingIcon={RiMailLine}` from `@remixicon/react`.**
  Why (*inferred*): gives quick visual field recognition matching BoardUI's input examples.
  <!-- 2026-12-23: BoardUI snippet `<Input label="Email address" type="email" placeholder="name@company.com" leadingIcon={RiMailLine} isRequired />` -->

- **All search bars (`SearchField`, `DataTableSearch`, `SearchMenu`, and sidebar search triggers) always use `shape="rounded"` (`rounded-2lg`), never `shape="pill"` (`rounded-full`).** Keep each bar's own `aria-label` and `placeholder`.
  Why (*inferred*): aligns search fields visually with standard form `Input` corners across the whole app.
  <!-- 2026-12-23: "Apply this search field for entire app search bar <SearchField label=\"Rounded\" shape=\"rounded\" placeholder=\"Search\" />" -->

- **In media grid cards (such as `ProductGridCard`), status chips (`Published`/`Draft`) overlay the image at `pointer-events-none absolute end-2 top-2 z-10 shadow-xs` (top-trailing corner for RTL).**
  Why (*inferred*): frees vertical space in the card body and lets merchants scan publish status directly over each photo. (Trade-off: contrast over busy/matching uploaded photos is unguaranteed without a scrim.)
  <!-- 2026-12-23: "Move the product status badge to absolute overlay the product image top right corner for Grid view." -->

- **`<Popover>` callers pass only width (such as `w-107.5`, `w-80`, or `w-[360px]`), `placement`/`offset`, and `aria-label` — never override its default border, shadow, radius (`rounded-[20px]`), background, or padding (`p-1.5` / `dialogClassName`).** Narrow exceptions: compact reaction pills and full-bleed pickers such as emoji pickers.
  Why (*inferred*): keeps every popover on the same BoardUI surface and aligned with future component updates.
  <!-- 2026-12-23: "Ensure to use this popover structure without override style or border, shadow or round?" -->

- **Notification popovers follow BoardUI `NotificationCenter`'s inner layout inside an unstyled-override `<Popover>`: title + unread subtitle + `variant="ghost"` `Mark all read`, pill-count `SegmentedControl` tabs, inset `rounded-2xl bg-background-secondary-default` tray holding `rounded-notification-card bg-background-primary-default` cards (`size-10` icon disc, timestamp + unread dot), and `RiNotificationOffLine` empty/error cards.**
  Why (*inferred*): separates notifications into discrete cards with clear hierarchy inside the standard `Popover` frame.
  <!-- 2026-12-23: "Install this component and replace the notication popover design follow this pnpm dlx boardui@latest add notification-center" -->

- **Every card in the dashboard and admin is the borderless gray surface of Settings (`rounded-2xl surface-card`), never a bordered `rounded-3xl` card. This includes tables, KPI strips and loading states; Settings sections use it through `SettingsGroup`.**
  Why: one card style across Settings and the dashboard. Floating bars, canvas nodes and public pages keep their border.
  <!-- 2026-12-24: "Update all the app dashboard surface card the same design as Settings." -->

- **Settings sections are BoardUI's borderless gray groups (`SettingsGroup`), never a bordered card. Nested content inside a group is plain divided rows, never another box; use `bg-background-tertiary-default` only where a fill is needed.**
  Why: matches the settings rows in BoardUI's `settings-modal`.
  <!-- 2026-12-23: "What about settings content section layout? I see the border and round feel like out of the boardui design system" -->

- **Always install and wire the real BoardUI component instead of hand-building lookalikes: KPI rows use `StatCards`, color pickers use `ColorPicker`, numeric quantity steppers use `NumberField`, and drag-and-drop uploads use `FileUpload` wired to the real `onUpload` handler (never hardcoded/demo metrics or fake upload delays).**
  Why (*inferred*): prior generic guidance ("install real BoardUI components") failed repeatedly, producing hand-built lookalikes that drifted from BoardUI styling and behavior.
  <!-- 2026-12-23: "Rebuild me the stat card in Overview page... BoardUI Stat Cards"; "change to the built in color picker component from boardui"; "use the boardui provide number field component"; "Migrate the form upload in the product form to this file upload instead"; "Ensure the UI data is API or correct not fixed>" -->

## Spacing & layout

- **Dashboard list, table, and grid pages fill the content area width (`flex w-full flex-1 flex-col gap-5 p-4 md:p-6`), never centered with `mx-auto max-w-6xl`.** Keep form/detail reading pages capped only where a narrower measure helps.
  Why (*inferred*): gives wide tables and multi-column grids room to breathe on desktop monitors instead of wasting side margins.
  <!-- 2026-12-23: "Make the page content full width" -->

- **Data-table toolbars that omit the `Total results` / count block align controls to the leading edge (`sm:justify-start`) with the search bar first, followed by filter controls.**
  Why (*inferred*): keeps the toolbar compact and puts primary lookup (search) at the reading start instead of pushing it opposite a redundant count.
  <!-- 2026-12-23: "Remove the label Total results / 8 products / and move the filter to the start and search bar first." -->

- **View-mode toggles (such as a `Table` / `Grid` `SegmentedControl`) sit at the trailing end (`sm:ms-auto`) of the same toolbar row as search and filters on `sm+` screens, staying inline on phones.**
  Why (*inferred*): separates layout switching from data filtering while avoiding an extra header row.
  <!-- 2026-12-23: "Place the view option button at the end the same filtering section" -->

- **Form modals always stack fields vertically inside `ModalBody` with `<form className="flex flex-col gap-4">`, never a side-by-side grid.**
  Why (*inferred*): single-column spacing gives inputs readable width inside a 480px modal and on 375px phones.
  <!-- 2026-12-23: BoardUI snippet `<form id="invite-form" className="flex flex-col gap-4">` -->

- **`Select` inside `ModalBody` always sets `triggerClassName="w-full"`, `popoverClassName="w-(--trigger-width)"`, and `textValue` on every `SelectItem`.** Keep label spacing at 4px (`gap-1`) per `AGENTS.md` so `Input` and `Select` labels align, and include a summary line inside `SelectItem` (with `renderValue` showing the label) only when options need explanation (such as RBAC roles).
  Why (*inferred*): aligns the dropdown trigger and popover cleanly with stacked inputs instead of overflowing or hugging content.
  <!-- 2026-12-23: BoardUI snippet `<Select label="Role" className="gap-1.5" triggerClassName="w-full" popoverClassName="w-(--trigger-width)"><SelectItem id="admin" textValue="Admin">Admin</SelectItem>...</Select>` -->

- **`ModalFooter` buttons always use default `size="medium"` (36px), never `size="small"` (32px).**
  Why (*inferred*): matches the 36px default fields inside the modal and BoardUI's modal anatomy.
  <!-- 2026-12-23: BoardUI snippet `<ModalFooter><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" form="invite-form">Send invite</Button></ModalFooter>` -->

- **Never stack multiple tab bars, `SegmentedControl` rows, or custom pill strips to filter one list/table page.** Keep at most one navigation `Tabs` bar above the card for switching routes/sections, and place list filters (status, label, payment method, etc.) as `Select` controls inside `DataTableCard`'s single `filters` row beside `DataTableSearch`.
  Why (*inferred*): multiple stacked tab/pill rows read as nested tabs, duplicate `"All"` labels, and push table rows below the fold.
  <!-- 2026-12-24: "I see there are nested tabs such as label and all customers and labels and active archived and all? wtf is this." -->

- **Primary high-frequency row actions (such as `Adjust stock`) sit inline as a `size="small"` `variant="secondary"` button beside `RowMenuButton` in the trailing action column, while less frequent actions stay inside the menu.**
  Why (*inferred*): saves a click on the most common table operation.
  <!-- 2026-12-23: "Move the Adjust stock dropdown menu to a button Adjust stock at the same action columns" -->

## Interaction

- **Dialogs opened by a primary button always use `<ModalTrigger>` with the `<Modal>` render prop `{({ close }) => (<><ModalHeader /><ModalBody /><ModalFooter /></>)}`, wiring Cancel/Done to `close`.** Keep `isOpen`/`onOpenChange` controlled on `ModalTrigger` when secondary entry points (such as an empty-state button or query parameter) also open the dialog; row-menu and programmatic modals may stay standalone controlled `<Modal>`.
  Why (*inferred*): keeps focus return, trigger wiring, and exit cleanup inside React Aria's `DialogTrigger` instead of duplicating open/close plumbing.
  <!-- 2026-12-23: BoardUI snippet `<ModalTrigger><Button leadingIcon={RiUserAddLine}>Invite teammates</Button><Modal>{({ close }) => ...}</Modal></ModalTrigger>` -->

- **Primary, submit, and confirm buttons inside `ModalFooter` never pass `leadingIcon` (keep the icon on the button that opens the modal, not the submit button inside it).** `iconOnly` triggers (which would otherwise render blank) and secondary utility buttons (such as `Reconnect`, `Check payment`, `Copy link`, `Download PNG`, or `Send to chat`) are exempt.
  Why (*inferred*): keeps footer submit/action labels visually clean and avoids repeating the trigger's icon inside the dialog without breaking icon-only overflow triggers.
  <!-- 2026-12-23: "Wait, remove the icon from the modal submit button"; "Check every modal action submit button and remove the icon from it" -->

- **Header back-navigation links at the top of form and detail pages (such as `← Products`) use `variant="ghost"` (with `-ml-2 self-start`), never bordered `variant="secondary"`.** Flow/step `Back` buttons (such as wizard navigation) remain `variant="secondary"`.
  Why (*inferred*): lowers visual noise above the page heading so the heading and primary save action lead.
  <!-- 2026-12-23: "Build the ghost and link"; "Ok now replace the back button to ghost variants in product form page." -->

- **Every `<TableRow>` styled with `cursor-pointer` must wire `onAction` to open the record's edit or detail view.**
  Why (*inferred*): clicking or pressing Enter anywhere on a row matches the pointer affordance and keeps keyboard navigation consistent.
  <!-- 2026-12-23: "navigate to form page for product row select" -->

- **Quick single-record inline form popovers (such as `AdjustStockPopover`) render only the payload fields: no `PopoverHeader` title/description, no `Cancel` button (outside press/Escape dismisses), a single full-width `size="small"` submit button disabled until values change, and `Select` for enumerated fields.**
  Why (*inferred*): keeps action popovers focused and compact when triggered directly from a table row instead of duplicating a modal layout.
  <!-- 2026-12-23: "Design the adjust stock to popover component... remove the popover title... remove the popover product description... remove the cancel button and make the save adjustment button to be full width... Turn The save adjustment button size small... disable the button Save adjustment if there is no changes" -->

- **Utility action buttons in canvas/floating toolbars (such as bot connection beside copy-link) always render as `variant="secondary" iconOnly size="small"` with `leadingIcon` and an EN/KM `aria-label` across all states (connected and disconnected), never toggling between text and icon-only or mixing `size="medium"` with `size="small"`.**
  Why (*inferred*): keeps floating toolbar chrome compact and height-aligned beside neighboring icon buttons.
  <!-- 2026-12-23: "Update the button Connect Telegram bot in the chat bot to button icon." -->

## Copy

- **Inventory cards display `<qty> in stock` (or `Out of stock` at `0`, yellow tone when low), never terse abbreviations like `<qty> avail` or compound `In stock · <qty> avail`.**
  Why (*inferred*): reads more naturally and keeps stock state and count in one scannable phrase.
  <!-- 2026-12-23: "Display the <stock-qty> in stock for card footer instead" -->

- **Inline adjustment previews show the field label and a `current → next` value readout directly above the numeric input.**
  Why (*inferred*): makes the before/after effect immediately scannable while changing the value without adding a separate summary panel.
  <!-- 2026-12-23: "Show the On hand label above the quantity input"; "use the arrow point for On hand instruction" -->
