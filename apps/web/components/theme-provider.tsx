"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import {
  APPEARANCE_CHANGE_EVENT,
  GLASS_STORAGE_KEY,
  THEME_CHANGE_EVENT,
  THEME_PRESET_ATTRIBUTE,
  THEME_PRESET_STORAGE_KEY,
  THEME_STORAGE_KEY,
  applyGlassEffectsToDocument,
  applyThemePresetToDocument,
  applyThemeToDocument,
  isTelegramAppRoute,
  parseStoredGlassEffects,
  parseStoredTheme,
  parseStoredThemePreset,
  resolveDocumentThemePreset,
  resolveThemePresetValue,
  resolveThemeValue,
  type ResolvedTheme,
  type ThemePreset,
} from "@/lib/appearance"

export type Theme = "light" | "dark"
export type { ResolvedTheme, ThemePreset }

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: string) => void
  resolvedTheme: ResolvedTheme
  themes: Theme[]
  themePreset: ThemePreset
  setThemePreset: (preset: string) => void
  presets: ThemePreset[]
  glassEffects: boolean
  setGlassEffects: (enabled: boolean) => void
}

const THEMES: Theme[] = ["light", "dark"]
const PRESETS: ThemePreset[] = ["blue", "carbon"]

const ThemeContext = React.createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => undefined,
  resolvedTheme: "light",
  themes: THEMES,
  themePreset: "blue",
  setThemePreset: () => undefined,
  presets: PRESETS,
  glassEffects: false,
  setGlassEffects: () => undefined,
})

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "light"
  try {
    return parseStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return "light"
  }
}

function getServerStoredTheme(): Theme {
  return "light"
}

function subscribeStoredTheme(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) callback()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(THEME_CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(THEME_CHANGE_EVENT, callback)
  }
}

function readStoredGlassEffects(): boolean {
  if (typeof window === "undefined") return false
  try {
    return parseStoredGlassEffects(
      window.localStorage.getItem(GLASS_STORAGE_KEY)
    )
  } catch {
    return false
  }
}

function getServerStoredGlassEffects(): boolean {
  return false
}

function readStoredThemePreset(): ThemePreset {
  if (typeof window === "undefined") return "blue"
  try {
    return parseStoredThemePreset(
      window.localStorage.getItem(THEME_PRESET_STORAGE_KEY)
    )
  } catch {
    return "blue"
  }
}

function getServerStoredThemePreset(): ThemePreset {
  return "blue"
}

function subscribeStoredThemePreset(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_PRESET_STORAGE_KEY) callback()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(APPEARANCE_CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(APPEARANCE_CHANGE_EVENT, callback)
  }
}

function subscribeStoredGlassEffects(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === GLASS_STORAGE_KEY) callback()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(APPEARANCE_CHANGE_EVENT, callback)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(APPEARANCE_CHANGE_EVENT, callback)
  }
}

function syncThemeToDocument(resolved: ResolvedTheme) {
  withDisabledTransitions(() => {
    applyThemeToDocument(resolved)
  })
}

function syncThemePresetToDocument(preset: ThemePreset) {
  withDisabledTransitions(() => {
    applyThemePresetToDocument(preset)
  })
}

function withDisabledTransitions(apply: () => void) {
  if (typeof document === "undefined") return
  const style = document.createElement("style")
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;-moz-transition:none!important;-o-transition:none!important;-ms-transition:none!important;transition:none!important}"
    )
  )
  document.head.appendChild(style)

  apply()

  window.getComputedStyle(document.body)
  window.setTimeout(() => {
    style.remove()
  }, 1)
}

export function useTheme(): ThemeContextValue {
  return React.useContext(ThemeContext)
}

export const useAppearance = useTheme

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const theme = React.useSyncExternalStore(
    subscribeStoredTheme,
    readStoredTheme,
    getServerStoredTheme
  )
  const themePreset = React.useSyncExternalStore(
    subscribeStoredThemePreset,
    readStoredThemePreset,
    getServerStoredThemePreset
  )
  const glassEffects = React.useSyncExternalStore(
    subscribeStoredGlassEffects,
    readStoredGlassEffects,
    getServerStoredGlassEffects
  )

  const resolvedTheme = resolveThemeValue(theme)
  const storedPreset = resolveThemePresetValue(themePreset)
  const effectivePreset = resolveDocumentThemePreset(storedPreset, pathname)

  const followsTelegram = isTelegramAppRoute(pathname)
  React.useEffect(() => {
    if (!followsTelegram) syncThemeToDocument(resolvedTheme)
  }, [followsTelegram, resolvedTheme])

  React.useEffect(() => {
    syncThemePresetToDocument(effectivePreset)
  }, [effectivePreset])

  React.useEffect(() => {
    applyGlassEffectsToDocument(glassEffects)
  }, [glassEffects])

  React.useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return
    }
    const root = document.documentElement
    const reconcile = () => {
      const wrongTheme = resolvedTheme === "dark" ? "light" : "dark"
      if (
        !followsTelegram &&
        (!root.classList.contains(resolvedTheme) ||
          root.classList.contains(wrongTheme) ||
          root.style.colorScheme !== resolvedTheme)
      ) {
        applyThemeToDocument(resolvedTheme, root)
      }
      if (root.getAttribute(THEME_PRESET_ATTRIBUTE) !== effectivePreset) {
        applyThemePresetToDocument(effectivePreset, root)
      }
      const hasGlassClass = root.classList.contains("glass")
      const hasGlassAttr = root.getAttribute("data-glass") === "true"
      if (hasGlassClass !== glassEffects || hasGlassAttr !== glassEffects) {
        applyGlassEffectsToDocument(glassEffects, root)
      }
    }
    const observer = new MutationObserver(reconcile)
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class", "style", "data-glass", THEME_PRESET_ATTRIBUTE],
    })
    return () => observer.disconnect()
  }, [followsTelegram, resolvedTheme, effectivePreset, glassEffects])

  const setTheme = React.useCallback((nextTheme: string) => {
    const normalized = parseStoredTheme(nextTheme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized)
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }, [])

  const setThemePreset = React.useCallback(
    (nextPreset: string) => {
      const normalized = parseStoredThemePreset(nextPreset)
      try {
        window.localStorage.setItem(THEME_PRESET_STORAGE_KEY, normalized)
      } catch {
        // ignore storage errors
      }
      syncThemePresetToDocument(resolveDocumentThemePreset(normalized, pathname))
      window.dispatchEvent(new Event(APPEARANCE_CHANGE_EVENT))
    },
    [pathname]
  )

  const setGlassEffects = React.useCallback((enabled: boolean) => {
    try {
      window.localStorage.setItem(
        GLASS_STORAGE_KEY,
        enabled ? "true" : "false"
      )
    } catch {
      // ignore storage errors
    }
    applyGlassEffectsToDocument(enabled)
    window.dispatchEvent(new Event(APPEARANCE_CHANGE_EVENT))
  }, [])

  const value = React.useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      resolvedTheme,
      themes: THEMES,
      themePreset: effectivePreset,
      setThemePreset,
      presets: PRESETS,
      glassEffects,
      setGlassEffects,
    }),
    [
      theme,
      setTheme,
      resolvedTheme,
      effectivePreset,
      setThemePreset,
      glassEffects,
      setGlassEffects,
    ]
  )

  return (
    <ThemeContext.Provider value={value}>
      <ThemeHotkey />
      {children}
    </ThemeContext.Provider>
  )
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  )
}

function ThemeHotkey() {
  const { resolvedTheme, setTheme } = useTheme()

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat) {
        return
      }

      if (event.metaKey || event.ctrlKey || event.altKey) {
        return
      }

      if (event.key?.toLowerCase() !== "d") {
        return
      }

      // A search field in a menu passes its key presses on to the focused item,
      // so also check which element has the focus.
      if (
        isTypingTarget(event.target) ||
        isTypingTarget(document.activeElement)
      ) {
        return
      }

      setTheme(resolvedTheme === "dark" ? "light" : "dark")
    }

    window.addEventListener("keydown", onKeyDown)

    return () => {
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [resolvedTheme, setTheme])

  return null
}
