import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { Button, buttonVariants } from "@workspace/ui/components/ui/button"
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
  applyGlassEffectsToDocument,
  applyThemeToDocument,
  parseStoredGlassEffects,
  parseStoredTheme,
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

  applyGlassEffectsToDocument(true, root)
  assert.equal(root.attrs.get("data-glass"), "true")
  assert.equal(root.classes.has("glass"), true)

  applyGlassEffectsToDocument(false, root)
  assert.equal(root.attrs.has("data-glass"), false)
  assert.equal(root.classes.has("glass"), false)

  assert.match(APPEARANCE_INIT_SCRIPT, new RegExp(GLASS_STORAGE_KEY))
  assert.doesNotMatch(APPEARANCE_INIT_SCRIPT, /prefers-color-scheme/)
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
    "apps/web/app/settings/quick-replies/page.tsx",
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
})
