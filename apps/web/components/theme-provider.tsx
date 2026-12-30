"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  isLightOnlyRoute,
  isTelegramAppRoute,
  parseStoredTheme,
  resolveThemeValue,
  type ResolvedTheme,
} from "@/lib/appearance"

export type Theme = "light" | "dark"
export type { ResolvedTheme }

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: string) => void
  resolvedTheme: ResolvedTheme
  themes: Theme[]
}

const THEMES: Theme[] = ["light", "dark"]

const ThemeContext = React.createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => undefined,
  resolvedTheme: "light",
  themes: THEMES,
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

function syncThemeToDocument(
  resolved: ResolvedTheme,
  pathname?: string | null
) {
  withDisabledTransitions(() => {
    applyThemeToDocument(resolved, undefined, pathname)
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

  const resolvedTheme = resolveThemeValue(theme)
  const followsTelegram = isTelegramAppRoute(pathname)
  const lastAppliedThemeRef = React.useRef<ResolvedTheme | null>(null)
  React.useEffect(() => {
    if (followsTelegram) return
    const themeChanged =
      lastAppliedThemeRef.current !== null &&
      lastAppliedThemeRef.current !== resolvedTheme
    lastAppliedThemeRef.current = resolvedTheme
    if (themeChanged) {
      // Only disable CSS transitions on an actual theme flip; doing so on
      // route changes aborts React Aria exit transitions and strands overlays.
      syncThemeToDocument(resolvedTheme, pathname)
    } else {
      applyThemeToDocument(resolvedTheme, undefined, pathname)
    }
  }, [followsTelegram, pathname, resolvedTheme])

  React.useEffect(() => {
    if (followsTelegram || typeof MutationObserver === "undefined") return
    const root = document.documentElement
    const expectedScheme = isLightOnlyRoute(pathname) ? "light" : resolvedTheme
    const reconcile = () => {
      const wrongTheme = resolvedTheme === "dark" ? "light" : "dark"
      if (
        !root.classList.contains(resolvedTheme) ||
        root.classList.contains(wrongTheme) ||
        root.style.colorScheme !== expectedScheme
      ) {
        applyThemeToDocument(resolvedTheme, root, pathname)
      }
    }
    const observer = new MutationObserver(reconcile)
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class", "style"],
    })
    return () => observer.disconnect()
  }, [followsTelegram, pathname, resolvedTheme])

  const setTheme = React.useCallback((nextTheme: string) => {
    const normalized = parseStoredTheme(nextTheme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized)
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }, [])

  const value = React.useMemo<ThemeContextValue>(
    () => ({ theme, setTheme, resolvedTheme, themes: THEMES }),
    [theme, setTheme, resolvedTheme]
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
