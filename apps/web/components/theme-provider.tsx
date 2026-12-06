"use client"

import * as React from "react"

import {
  APPEARANCE_CHANGE_EVENT,
  GLASS_STORAGE_KEY,
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  applyGlassEffectsToDocument,
  applyThemeToDocument,
  parseStoredGlassEffects,
  resolveThemeValue,
  type ResolvedTheme,
} from "@/lib/appearance"

export type Theme = "light" | "dark" | "system"
export type { ResolvedTheme }

interface ThemeContextValue {
  theme: string
  setTheme: (theme: string) => void
  resolvedTheme: ResolvedTheme
  themes: string[]
  systemTheme: ResolvedTheme
  glassEffects: boolean
  setGlassEffects: (enabled: boolean) => void
}

const MEDIA_QUERY = "(prefers-color-scheme: dark)"
const THEMES: string[] = ["light", "dark", "system"]

const ThemeContext = React.createContext<ThemeContextValue>({
  theme: "system",
  setTheme: () => undefined,
  resolvedTheme: "light",
  themes: THEMES,
  systemTheme: "light",
  glassEffects: false,
  setGlassEffects: () => undefined,
})

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light"
  return window.matchMedia(MEDIA_QUERY).matches ? "dark" : "light"
}

function getServerSystemTheme(): ResolvedTheme {
  return "light"
}

function subscribeSystemTheme(callback: () => void) {
  const media = window.matchMedia(MEDIA_QUERY)
  media.addEventListener("change", callback)
  return () => media.removeEventListener("change", callback)
}

function readStoredTheme(): string {
  if (typeof window === "undefined") return "system"
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) || "system"
  } catch {
    return "system"
  }
}

function getServerStoredTheme(): string {
  return "system"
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
  if (typeof document === "undefined") return
  const style = document.createElement("style")
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;-moz-transition:none!important;-o-transition:none!important;-ms-transition:none!important;transition:none!important}"
    )
  )
  document.head.appendChild(style)

  applyThemeToDocument(resolved)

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
  const theme = React.useSyncExternalStore(
    subscribeStoredTheme,
    readStoredTheme,
    getServerStoredTheme
  )
  const systemTheme = React.useSyncExternalStore(
    subscribeSystemTheme,
    getSystemTheme,
    getServerSystemTheme
  )
  const glassEffects = React.useSyncExternalStore(
    subscribeStoredGlassEffects,
    readStoredGlassEffects,
    getServerStoredGlassEffects
  )

  const resolvedTheme = resolveThemeValue(theme, systemTheme === "dark")

  React.useEffect(() => {
    syncThemeToDocument(resolvedTheme)
  }, [resolvedTheme])

  React.useEffect(() => {
    applyGlassEffectsToDocument(glassEffects)
  }, [glassEffects])

  const setTheme = React.useCallback((nextTheme: string) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }, [])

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
      systemTheme,
      glassEffects,
      setGlassEffects,
    }),
    [theme, setTheme, resolvedTheme, systemTheme, glassEffects, setGlassEffects]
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

      if (isTypingTarget(event.target)) {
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
