import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { SettingsAppearanceSection } from "@/components/dashboard/settings-appearance-section"
import { SettingsGroup } from "@/components/dashboard/settings-group"
import { ModeToggle } from "@/components/mode-toggle"
import { ThemeMenuRow } from "@/components/theme-switcher"
import { ThemeProvider } from "@/components/theme-provider"
import {
  APPEARANCE_INIT_SCRIPT,
  applyThemeToDocument,
  isTelegramAppRoute,
  parseStoredTheme,
  resolveThemeColor,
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
      contains: (token: string) => classes.has(token),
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

  const root = createMockRoot()
  applyThemeToDocument("dark", root)
  assert.equal(root.classes.has("dark"), true)
  assert.equal(root.classes.has("light"), false)
  assert.equal(root.style.colorScheme, "dark")
  assert.equal(resolveThemeColor("dark", "/dashboard"), "#121212")
  assert.equal(resolveThemeColor("dark", "/"), "#afd4ff")
  assert.equal(resolveThemeColor("light", "/login"), "#0a0a0a")
  applyThemeToDocument("dark", root, "/")
  assert.equal(root.style.colorScheme, "light")

  assert.doesNotMatch(APPEARANCE_INIT_SCRIPT, /prefers-color-scheme/)
  const initRoot = createMockRoot()
  new Function("localStorage", "document", APPEARANCE_INIT_SCRIPT)(
    { getItem: (key: string) => (key === "theme" ? "dark" : null) },
    { documentElement: initRoot }
  )
  assert.equal(initRoot.classes.has("dark"), true)
  assert.equal(initRoot.style.colorScheme, "dark")

  assert.equal(isTelegramAppRoute("/s/roastco"), true)
  assert.equal(isTelegramAppRoute("/tg-admin/roastco"), true)
  assert.equal(isTelegramAppRoute("/settings/appearance"), false)
  assert.equal(isTelegramAppRoute(null), false)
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

  const toggleHtml = renderToStaticMarkup(
    React.createElement(ThemeProvider, null, React.createElement(ModeToggle))
  )
  assert.match(toggleHtml, /type="button"/)
  assert.match(toggleHtml, /Switch to dark mode/)
})

test("ThemeMenuRow offers labelled light and dark buttons with the current theme selected", () => {
  const render = (isKm: boolean) =>
    renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ThemeMenuRow, { isKm })
      )
    )

  const html = render(false)
  const light = html.match(/<button[^>]*aria-label="Light"[^>]*>/)?.[0] ?? ""
  const dark = html.match(/<button[^>]*aria-label="Dark"[^>]*>/)?.[0] ?? ""
  assert.match(light, /aria-checked="true"/)
  assert.match(dark, /aria-checked="false"/)

  const kmHtml = render(true)
  assert.match(kmHtml, /aria-label="ភ្លឺ"/)
  assert.match(kmHtml, /aria-label="ងងឹត"/)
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
  // Settings use BoardUI's gray groups, not the dashboard's bordered card.
  assert.match(khmerLongHtml, /surface-card/)
  assert.doesNotMatch(khmerLongHtml, /border-border-button-default/)
  assert.match(khmerLongHtml, /leading-relaxed/)

  const shellSource = fs.readFileSync(
    path.join(repoRoot, "apps/web/components/dashboard/settings-shell.tsx"),
    "utf8"
  )
  assert.match(shellSource, /min-w-0 flex-1 text-title-1-medium wrap-anywhere/)
  assert.match(shellSource, /items-baseline justify-between/)
  assert.match(shellSource, /whitespace-nowrap/)

  for (const relPath of [
    "apps/web/app/(merchant)/dashboard/quick-replies/_client.tsx",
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

test("every empty state picture has its file", () => {
  const emptyDir = path.join(repoRoot, "apps/web/public/empty")
  const source = fs.readFileSync(
    path.join(
      repoRoot,
      "packages/ui/src/components/base/empty-state/empty-state.tsx"
    ),
    "utf8"
  )
  const figures = [...source.matchAll(/^ {2}\| "([\w-]+)"/gm)].map((m) => m[1])
  assert.equal(figures.length, 5)
  for (const figure of figures) {
    assert.ok(
      fs.existsSync(path.join(emptyDir, `${figure}-figure.svg`)),
      `Expected a picture for ${figure}`
    )
  }
})
