import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { Button, buttonVariants } from "@workspace/ui/components/ui/button"
import {
  EmptyState,
  resolveEmptyStateFigureSrc,
  resolveNucleoIconSrc,
} from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { InputGroup, InputGroupInput } from "@workspace/ui/components/ui/input-group"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@workspace/ui/components/ui/input-otp"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedTabs, SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { composePointerFocusProps } from "@workspace/ui/lib/pointer-focus"
import { SettingsAppearanceSection } from "@/components/dashboard/settings-appearance-section"
import { SettingsGroup } from "@/components/dashboard/settings-group"
import { ModeToggle } from "@/components/mode-toggle"
import { ThemeProvider } from "@/components/theme-provider"
import {
  APPEARANCE_INIT_SCRIPT,
  GLASS_STORAGE_KEY,
  THEME_PRESET_ATTRIBUTE,
  THEME_PRESET_STORAGE_KEY,
  applyGlassEffectsToDocument,
  applyThemePresetToDocument,
  applyThemeToDocument,
  isBlueOnlyThemePresetRoute,
  parseStoredGlassEffects,
  parseStoredTheme,
  parseStoredThemePreset,
  resolveDocumentThemePreset,
  resolveThemePresetValue,
  resolveThemeValue,
} from "@/lib/appearance"

const testDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(testDir, "../../..")

function createMockRoot() {
  const classes = new Set<string>()
  const attrs = new Map<string, string>()
  return {
    classes,
    attrs,
    classList: {
      add: (...tokens: string[]) => tokens.forEach((t) => classes.add(t)),
      remove: (...tokens: string[]) => tokens.forEach((t) => classes.delete(t)),
      toggle: (token: string, force?: boolean) => {
        if (force === undefined) {
          if (classes.has(token)) classes.delete(token)
          else classes.add(token)
          return classes.has(token)
        }
        if (force) classes.add(token)
        else classes.delete(token)
        return force
      },
    },
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    removeAttribute: (name: string) => attrs.delete(name),
    style: { colorScheme: "" },
  } as unknown as HTMLElement & {
    classes: Set<string>
    attrs: Map<string, string>
  }
}

test("appearance helpers parse storage for light and dark only and toggle document attributes", () => {
  assert.equal(parseStoredTheme(null), "light")
  assert.equal(parseStoredTheme("dark"), "dark")
  assert.equal(parseStoredTheme("system"), "light")
  assert.equal(parseStoredTheme("bogus"), "light")
  assert.equal(resolveThemeValue("dark"), "dark")
  assert.equal(resolveThemeValue("system"), "light")
  assert.equal(resolveThemeValue("light"), "light")

  assert.equal(parseStoredGlassEffects(null), false)
  assert.equal(parseStoredGlassEffects("false"), false)
  assert.equal(parseStoredGlassEffects("true"), true)
  assert.equal(parseStoredGlassEffects("1"), true)

  const root = createMockRoot()
  applyThemeToDocument("dark", root)
  assert.equal(root.classes.has("dark"), true)
  assert.equal(root.classes.has("light"), false)
  assert.equal(root.style.colorScheme, "dark")

  assert.equal(parseStoredThemePreset(null), "blue")
  assert.equal(parseStoredThemePreset("carbon"), "carbon")
  assert.equal(parseStoredThemePreset("bogus"), "blue")
  assert.equal(resolveThemePresetValue("carbon"), "carbon")
  assert.equal(resolveThemePresetValue("blue"), "blue")

  applyThemePresetToDocument("carbon", root)
  assert.equal(root.attrs.get(THEME_PRESET_ATTRIBUTE), "carbon")
  applyThemePresetToDocument("blue", root)
  assert.equal(root.attrs.get(THEME_PRESET_ATTRIBUTE), "blue")

  applyGlassEffectsToDocument(true, root)
  assert.equal(root.attrs.get("data-glass"), "true")
  assert.equal(root.classes.has("glass"), true)

  applyGlassEffectsToDocument(false, root)
  assert.equal(root.attrs.has("data-glass"), false)
  assert.equal(root.classes.has("glass"), false)

  assert.match(APPEARANCE_INIT_SCRIPT, new RegExp(GLASS_STORAGE_KEY))
  assert.match(APPEARANCE_INIT_SCRIPT, new RegExp(THEME_PRESET_STORAGE_KEY))
  assert.doesNotMatch(APPEARANCE_INIT_SCRIPT, /prefers-color-scheme/)

  for (const lockedPath of [
    "/",
    "/login",
    "/login/",
    "/signup",
    "/forgot-password",
    "/reset-password",
  ]) {
    assert.equal(isBlueOnlyThemePresetRoute(lockedPath), true)
    assert.equal(resolveDocumentThemePreset("carbon", lockedPath), "blue")
  }
  for (const unlockedPath of [
    "/dashboard",
    "/settings/appearance",
    "/admin",
    null,
  ]) {
    assert.equal(isBlueOnlyThemePresetRoute(unlockedPath), false)
    assert.equal(resolveDocumentThemePreset("carbon", unlockedPath), "carbon")
  }

  const runInitScript = (pathname: string) => {
    const initRoot = createMockRoot()
    const storage = new Map<string, string>([
      [THEME_PRESET_STORAGE_KEY, "carbon"],
    ])
    const fn = new Function(
      "localStorage",
      "document",
      "location",
      APPEARANCE_INIT_SCRIPT
    )
    fn(
      { getItem: (key: string) => storage.get(key) ?? null },
      { documentElement: initRoot },
      { pathname }
    )
    return initRoot.attrs.get(THEME_PRESET_ATTRIBUTE)
  }

  assert.equal(runInitScript("/"), "blue")
  assert.equal(runInitScript("/login"), "blue")
  assert.equal(runInitScript("/dashboard"), "carbon")
})

test("SettingsAppearanceSection uses dropdown menus for theme, language, and currency without system option, while ModeToggle stays a direct button", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(SettingsAppearanceSection, {
        locale: "en",
        onLocaleChange: () => {},
        currency: "USD",
        onCurrencyChange: () => {},
      })
    )
  )
  assert.doesNotMatch(html, />Appearance</)
  assert.match(html, /Color theme/)
  assert.match(html, /aria-label="Color theme"/)
  assert.match(html, /Light/)
  assert.doesNotMatch(html, />System</)
  assert.match(html, /Theme preset/)
  assert.match(html, /aria-label="Theme preset"/)
  assert.match(html, /Brand blue/)
  assert.match(html, /Language &amp; display/)
  assert.match(html, /aria-label="Language"/)
  assert.match(html, /English/)
  assert.match(html, /aria-label="Display currency"/)
  assert.match(html, /USD \(\$\)/)
  assert.match(html, /Glass effects/)
  assert.match(html, /Enable glass effects/)
  assert.match(html, /role="switch"/)

  const toggleHtml = renderToStaticMarkup(
    React.createElement(ThemeProvider, null, React.createElement(ModeToggle))
  )
  assert.match(toggleHtml, /type="button"/)
  assert.match(toggleHtml, /Switch to dark mode/)
})

test("globals.css defines all glass surface primitives and shadow tokens", () => {
  const css = fs.readFileSync(
    path.join(repoRoot, "packages/ui/src/styles/globals.css"),
    "utf8"
  )
  for (const token of [
    "--brand-blue-50: rgb(0 69 255 / 7%);",
    "--brand-blue-100: rgb(0 69 255 / 14%);",
    "--brand-blue-200: rgb(0 71 255 / 25%);",
    "--brand-blue-300: rgb(0 72 255 / 42%);",
    "--brand-blue-600: #2563ff;",
    "--brand-blue-975: rgb(17 82 245 / 13%);",
    "--brand-blue-950: rgb(20 87 252 / 27%);",
    "--brand-blue-900: rgb(25 89 254 / 50%);",
    "--brand-blue-800: rgb(25 90 252 / 69%);",
    "--bg-canvas: #ffffff;",
    "--bg-canvas: #090d16;",
    "--bg-surface: #f8fafc;",
    "--bg-surface: #111827;",
    "--border-subtle: rgb(15 23 42 / 8%);",
    "--border-subtle: rgb(255 255 255 / 10%);",
    "--brand-solid: var(--brand-blue-600);",
    "--brand-tint-subtle: var(--brand-blue-50);",
    "--brand-tint-subtle: var(--brand-blue-975);",
    "--brand-tint-hover: var(--brand-blue-100);",
    "--brand-tint-hover: var(--brand-blue-950);",
    "--brand-tint-border: var(--brand-blue-200);",
    "--brand-tint-border: var(--brand-blue-900);",
    "--brand-focus-ring: var(--brand-blue-300);",
    "--brand-focus-ring: var(--brand-blue-800);",
    '[data-theme="dark"]',
    "--blue-muted-fill: var(--brand-tint-hover);",
    "--blue-border: var(--brand-tint-border);",
    "--carbon-void: #060709;",
    "--cold-graphite: #171a21;",
    "--aero-slate: #858a92;",
    "--vapor-white: #e6e7e9;",
    ':root[data-theme-preset="carbon"]',
    '.dark[data-theme-preset="carbon"]',
    "--brand-solid: var(--cold-graphite);",
    "--brand-solid: var(--vapor-white);",
    "--blue-muted-fill: rgb(23 26 33 / 10%);",
    "--blue-muted-fill: rgb(133 138 146 / 18%);",
    "--shadow-button-destructive: var(--surface-solid-shadow)",
    "--shadow-surface-solid: var(--surface-solid-shadow)",
    "--shadow-surface-neutral: var(--surface-neutral-shadow)",
    "--shadow-surface-neutral-hover: var(--surface-neutral-hover-shadow)",
    "--shadow-surface-recessed: var(--surface-recessed-shadow)",
    "--shadow-surface-elevated: var(--surface-elevated-shadow)",
    "--surface-rim-width: 0.5px",
    "--surface-edge-width: 0.75px",
    "--surface-solid-rim:",
    "--surface-neutral-rim:",
    "--surface-recessed-inset:",
    "inset calc(var(--surface-edge-width) * -1) 0 0 0",
    ':root[data-glass="true"]',
    '[data-slot="button"],',
    ')[data-size="small"]',
    "--glass-field-focus-border:",
    "--tw-shadow: var(--surface-neutral-shadow);",
    '[data-slot="textarea"][data-variant="control"]',
  ]) {
    assert.ok(css.includes(token), `Expected globals.css to define ${token}`)
  }

  assert.match(buttonVariants({ variant: "default" }), /shadow-button-primary/)
  assert.match(
    buttonVariants({ variant: "secondary" }),
    /shadow-surface-neutral/
  )
  assert.match(
    buttonVariants({ variant: "destructive" }),
    /shadow-button-destructive/
  )
  const secondaryHtml = renderToStaticMarkup(
    React.createElement(Button, { mode: "secondary", size: "small" }, "Action")
  )
  assert.match(secondaryHtml, /data-size="small"/)
  assert.match(secondaryHtml, /data-mode="secondary"/)
  assert.match(secondaryHtml, /shadow-low-focus/)

  const inputHtml = renderToStaticMarkup(
    React.createElement(Input, { placeholder: "Name" })
  )
  assert.match(inputHtml, /focus-visible:border-ring\/70/)
  assert.doesNotMatch(inputHtml, /shadow-low-focus/)

  const textareaHtml = renderToStaticMarkup(
    React.createElement(Textarea, { placeholder: "Notes" })
  )
  assert.match(textareaHtml, /focus-visible:border-ring\/70/)
  assert.doesNotMatch(textareaHtml, /shadow-low-focus/)

  // Size consistency audit: micro=24px (h-6), small=28px (h-7),
  // regular=32px (h-8), large=36px (h-9), with rounded-sm on small/micro and rounded-md on regular/large
  const regularInput = renderToStaticMarkup(React.createElement(Input))
  assert.match(regularInput, /\bh-8\b/)
  assert.match(regularInput, /rounded-md/)
  assert.match(regularInput, /px-2\.5/)

  const smallInput = renderToStaticMarkup(
    React.createElement(Input, { size: "small" })
  )
  assert.match(smallInput, /\bh-7\b/)
  assert.match(smallInput, /rounded-sm/)

  const regularSearch = renderToStaticMarkup(
    React.createElement(SearchField, { "aria-label": "Search" })
  )
  assert.match(regularSearch, /\bh-8\b/)
  assert.match(regularSearch, /rounded-md/)

  const smallGroup = renderToStaticMarkup(
    React.createElement(InputGroup, { size: "small" })
  )
  assert.match(smallGroup, /\bh-7\b/)
  assert.match(smallGroup, /rounded-sm/)
  assert.match(inputHtml, /has-\[\[data-slot=input\]:focus-visible\]:border-ring\/70/)
  assert.doesNotMatch(inputHtml, /\bhas-focus-visible:/)
  const standaloneInputHtml = renderToStaticMarkup(
    React.createElement(Input, { standalone: true, placeholder: "Name" })
  )
  assert.match(standaloneInputHtml, /not-focus-visible:/)
  const errorGroupHtml = renderToStaticMarkup(
    React.createElement(
      InputGroup,
      null,
      React.createElement(InputGroupInput, { "aria-invalid": true })
    )
  )
  assert.match(errorGroupHtml, /has-\[\[data-slot=input-group-control\]:focus-visible\]:ring-fill-red\/20/)
  assert.doesNotMatch(errorGroupHtml, /has-\[\[data-slot\]\[aria-invalid=true\]\]:ring-\[3px\]/)
  const otpHtml = renderToStaticMarkup(
    React.createElement(InputOTP, {
      maxLength: 2,
      "aria-invalid": true,
      children: React.createElement(
        InputOTPGroup,
        null,
        React.createElement(InputOTPSlot, { index: 0 }),
        React.createElement(InputOTPSlot, { index: 1 })
      ),
    })
  )
  assert.match(otpHtml, /group\/otp-group/)
  assert.doesNotMatch(otpHtml, /has-aria-invalid:ring-\[3px\]/)

  const regularSegment = renderToStaticMarkup(
    React.createElement(
      SegmentedTabs.Root,
      { value: "a", size: "regular" },
      React.createElement(
        SegmentedTabs.List,
        null,
        React.createElement(SegmentedTabs.Trigger, { value: "a" }, "A")
      )
    )
  )
  assert.match(regularSegment, /h-8/)
  assert.match(regularSegment, /rounded-md/)
  assert.match(regularSegment, /overflow-x-auto/)
  assert.match(regularSegment, /overflow-y-hidden/)
  assert.match(regularSegment, /shrink-0/)
  assert.match(regularSegment, /focus-visible:ring-inset/)

  const toggleGroupHtml = renderToStaticMarkup(
    React.createElement(
      SegmentedToggleGroup.Root,
      { value: "a", "aria-label": "View" },
      React.createElement(SegmentedToggleGroup.Item, {
        value: "a",
        children: "A",
      })
    )
  )
  assert.match(toggleGroupHtml, /h-8/)
  assert.match(toggleGroupHtml, /rounded-md/)
  assert.match(toggleGroupHtml, /overflow-x-auto/)
  assert.match(toggleGroupHtml, /overflow-y-hidden/)

  const tabsHtml = renderToStaticMarkup(
    React.createElement(
      Tabs.Root,
      { value: "a" },
      React.createElement(
        Tabs.List,
        { "aria-label": "Sections" },
        React.createElement(Tabs.Trigger, { value: "a" }, "A")
      )
    )
  )
  assert.match(tabsHtml, /overflow-x-auto/)
  assert.match(tabsHtml, /overflow-y-hidden/)
  assert.match(tabsHtml, /shrink-0/)
  assert.match(tabsHtml, /before:bottom-0/)
  assert.match(tabsHtml, /focus-visible:ring-inset/)
  assert.match(tabsHtml, /not-data-\[pointer-focus\]:ring-2/)
  assert.doesNotMatch(tabsHtml, /before:-bottom-px/)

  const attrs = new Map<string, string>()
  const target = {
    setAttribute(name: string, value: string) {
      attrs.set(name, value)
    },
    removeAttribute(name: string) {
      attrs.delete(name)
    },
  } as unknown as HTMLButtonElement
  const focusHandlers = composePointerFocusProps<HTMLButtonElement>({})
  focusHandlers.onPointerDown({ currentTarget: target } as React.PointerEvent<HTMLButtonElement>)
  focusHandlers.onFocus({ currentTarget: target } as React.FocusEvent<HTMLButtonElement>)
  assert.equal(attrs.get("data-pointer-focus"), "")
  focusHandlers.onKeyDown({
    key: "ArrowRight",
    currentTarget: target,
  } as unknown as React.KeyboardEvent<HTMLButtonElement>)
  assert.equal(attrs.has("data-pointer-focus"), false)
  focusHandlers.onFocus({ currentTarget: target } as React.FocusEvent<HTMLButtonElement>)
  assert.equal(attrs.has("data-pointer-focus"), false)
})

test("theme files enforce light/dark only without system preference", () => {
  for (const relPath of [
    "apps/web/lib/appearance.ts",
    "apps/web/components/theme-provider.tsx",
    "apps/web/components/theme-switcher.tsx",
    "apps/web/components/dashboard/settings-appearance-section.tsx",
  ]) {
    const content = fs.readFileSync(path.join(repoRoot, relPath), "utf8")
    assert.doesNotMatch(
      content,
      /prefers-color-scheme/,
      `Expected ${relPath} not to query prefers-color-scheme`
    )
    assert.doesNotMatch(
      content,
      /["']system["']/,
      `Expected ${relPath} not to include "system" theme option`
    )
  }
})

test("SettingsGroup and SettingsShell guard whitespace titles, wrap long tokens, and keep bilingual labels deduped", () => {
  const emptyTitleHtml = renderToStaticMarkup(
    React.createElement(SettingsGroup, {
      title: "   ",
      children: React.createElement("div", null, "Body"),
    })
  )
  assert.doesNotMatch(emptyTitleHtml, /<h2/)

  const khmerLongHtml = renderToStaticMarkup(
    React.createElement(SettingsGroup, {
      title: "ប្រព័ន្ធការពារសុវត្ថិភាពStorefrontWebhookEndpoint",
      children: React.createElement("div", null, "Body"),
    })
  )
  assert.match(khmerLongHtml, /wrap-anywhere/)
  assert.match(khmerLongHtml, /leading-relaxed/)

  const shellSource = fs.readFileSync(
    path.join(repoRoot, "apps/web/components/dashboard/settings-shell.tsx"),
    "utf8"
  )
  assert.match(shellSource, /min-w-0 flex-1 wrap-anywhere text-title-small-medium/)
  assert.match(shellSource, /items-baseline justify-between/)
  assert.match(shellSource, /shrink-0 whitespace-nowrap/)

  for (const relPath of [
    "apps/web/app/(merchant)/settings/quick-replies/page.tsx",
    "apps/web/components/inbox/quick-replies-dialog.tsx",
  ]) {
    const content = fs.readFileSync(path.join(repoRoot, relPath), "utf8")
    assert.doesNotMatch(
      content,
      /label=["'](?:English|Khmer) (?:message|reply)["']/,
      `Expected ${relPath} not to repeat noun in child label`
    )
  }
})

test("Button applies mutually exclusive optical padding and consistent border-box geometry", () => {
  const startIconHtml = renderToStaticMarkup(
    React.createElement(Button, { iconStart: "plus" }, "Add")
  )
  assert.match(startIconHtml, /\bps-2\b/)
  assert.match(startIconHtml, /\bpe-2\.5\b/)
  assert.doesNotMatch(startIconHtml, /\bpx-2\.5\b/)

  const dualIconHtml = renderToStaticMarkup(
    React.createElement(Button, { iconStart: "filter", iconEnd: "chevron-down" }, "Filter")
  )
  assert.match(dualIconHtml, /\bpx-2\b/)
  assert.doesNotMatch(dualIconHtml, /\bpx-2\.5\b/)

  const falsyIconHtml = renderToStaticMarkup(
    React.createElement(Button, { iconStart: null, iconEnd: "not-an-icon" }, "Plain")
  )
  assert.match(falsyIconHtml, /\bpx-2\.5\b/)
  assert.doesNotMatch(falsyIconHtml, /\bps-2\b/)

  const ghostHtml = renderToStaticMarkup(
    React.createElement(Button, { mode: "ghost" }, "Cancel")
  )
  assert.match(ghostHtml, /\bborder\b/)
  assert.match(ghostHtml, /\bborder-transparent\b/)

  const linkHtml = renderToStaticMarkup(
    React.createElement(Button, { variant: "link" }, "Learn more")
  )
  assert.match(linkHtml, /\bpx-0\b/)
  assert.match(linkHtml, /\bh-auto\b/)
  assert.match(linkHtml, /\bborder-0\b/)
  assert.doesNotMatch(linkHtml, /\bpx-2\.5\b/)

  const asChildHtml = renderToStaticMarkup(
    React.createElement(
      Button,
      { asChild: true },
      React.createElement("a", { href: "/demo" }, "Open")
    )
  )
  assert.match(asChildHtml, /has-\[&gt;svg:first-child\]:ps-2/)
  assert.match(asChildHtml, /has-\[&gt;svg:last-child\]:pe-2/)

  assert.match(buttonVariants({ variant: "link" }), /\bpx-0\b/)
  assert.match(buttonVariants({ variant: "link" }), /\bh-auto\b/)

  assert.equal(resolveNucleoIconSrc("inbox", "blue"), "/nucleo/inbox.svg")
  assert.equal(resolveNucleoIconSrc("inbox", "carbon"), "/nucleo/carbon/inbox.svg")
  assert.equal(resolveEmptyStateFigureSrc("inbox"), "/empty/no-files-figure.svg")
  assert.equal(resolveEmptyStateFigureSrc("search"), "/empty/no-results-figure.svg")
  assert.equal(resolveEmptyStateFigureSrc("drop-files"), "/empty/drop-files-figure.svg")
  assert.equal(resolveEmptyStateFigureSrc("message"), "/empty/no-prompts-figure.svg")
  assert.equal(resolveEmptyStateFigureSrc("receipt"), "/empty/no-usage-figure.svg")
  assert.equal(resolveEmptyStateFigureSrc("unknown-icon"), null)
  const emptyHtml = renderToStaticMarkup(
    React.createElement(EmptyState, { icon: "inbox", title: "Empty" })
  )
  assert.match(emptyHtml, /src="\/empty\/no-files-figure\.svg"/)
  const emptyDir = path.join(repoRoot, "apps/web/public/empty")
  assert.equal(fs.existsSync(path.join(emptyDir, "carbon")), false)
  const emptyBlueSvgs = fs
    .readdirSync(emptyDir)
    .filter((entry) => entry.endsWith(".svg"))
  assert.equal(emptyBlueSvgs.length, 5)
  for (const file of emptyBlueSvgs) {
    const blueSvg = fs.readFileSync(path.join(emptyDir, file), "utf8")
    assert.match(blueSvg, /#2563ff/i)
    assert.doesNotMatch(blueSvg, /#(?:2d74e7|0c2154|171a21|060709)/i)
  }

  const nucleoDir = path.join(repoRoot, "apps/web/public/nucleo")
  const blueSvgs = fs
    .readdirSync(nucleoDir)
    .filter((entry) => entry.endsWith(".svg"))
  assert.ok(blueSvgs.length > 0)
  for (const file of blueSvgs) {
    const carbonSvg = fs.readFileSync(
      path.join(nucleoDir, "carbon", file),
      "utf8"
    )
    assert.doesNotMatch(
      carbonSvg,
      /rgba\((?:37,\s*99,\s*255|20,\s*60,\s*214|214,\s*228,\s*255|163,\s*194,\s*255)/,
      `Expected carbon Nucleo SVG ${file} not to contain blue stops`
    )
  }
})
