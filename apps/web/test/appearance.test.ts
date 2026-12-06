import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { Button, buttonVariants } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { InputGroup } from "@workspace/ui/components/ui/input-group"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { SettingsAppearanceSection } from "@/components/dashboard/settings-appearance-section"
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

test("appearance helpers parse storage, resolve system theme, and toggle document attributes", () => {
  assert.equal(parseStoredTheme(null), "system")
  assert.equal(parseStoredTheme("dark"), "dark")
  assert.equal(parseStoredTheme("bogus"), "system")
  assert.equal(resolveThemeValue("system", true), "dark")
  assert.equal(resolveThemeValue("system", false), "light")
  assert.equal(resolveThemeValue("light", true), "light")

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
})

test("SettingsAppearanceSection renders system appearance and glass effects controls", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(SettingsAppearanceSection, { locale: "en" })
    )
  )
  assert.match(html, /System appearance/)
  assert.match(html, /Color theme/)
  assert.match(html, /Glass effects/)
  assert.match(html, /Enable glass effects/)
  assert.match(html, /role="switch"/)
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

  // Size consistency audit: micro=24px (h-6/min-h-6), small=28px (h-7/min-h-7),
  // regular=32px (h-8/min-h-8), large=36px (h-9/min-h-9), with rounded-sm on small/micro and rounded-md on regular/large
  const regularInput = renderToStaticMarkup(React.createElement(Input))
  assert.match(regularInput, /min-h-8/)
  assert.match(regularInput, /rounded-md/)
  assert.match(regularInput, /px-2\.5/)

  const smallInput = renderToStaticMarkup(
    React.createElement(Input, { size: "small" })
  )
  assert.match(smallInput, /min-h-7/)
  assert.match(smallInput, /rounded-sm/)

  const regularSearch = renderToStaticMarkup(
    React.createElement(SearchField, { "aria-label": "Search" })
  )
  assert.match(regularSearch, /min-h-8/)
  assert.match(regularSearch, /rounded-md/)

  const smallGroup = renderToStaticMarkup(
    React.createElement(InputGroup, { size: "small" })
  )
  assert.match(smallGroup, /min-h-7/)
  assert.match(smallGroup, /rounded-sm/)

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
})
