export type AppearanceTheme = "light" | "dark"
export type ResolvedTheme = "light" | "dark"

export const THEME_STORAGE_KEY = "theme"
export const THEME_CHANGE_EVENT = "hb-theme-change"

/** The shop and the staff console follow Telegram's light or dark mode. */
export function isTelegramAppRoute(pathname?: string | null): boolean {
  return /^\/(s|tg-admin)\//.test(pathname ?? "")
}

export function parseStoredTheme(value: string | null): AppearanceTheme {
  return value === "dark" ? "dark" : "light"
}

export function resolveThemeValue(theme: string): ResolvedTheme {
  return theme === "dark" ? "dark" : "light"
}

export function isLightOnlyRoute(pathname?: string | null): boolean {
  return pathname === "/"
}

export function isAuthShellRoute(pathname?: string | null): boolean {
  const path = pathname ?? ""
  return (
    path === "/login" ||
    path === "/signup" ||
    path === "/forgot-password" ||
    path === "/reset-password" ||
    /^\/invite(\/|$)/.test(path)
  )
}

export const THEME_COLOR_BY_SCHEME: Record<ResolvedTheme, string> = {
  light: "#ffffff",
  dark: "#121212",
}

export function resolveThemeColor(
  resolved: ResolvedTheme,
  pathname?: string | null
): string {
  if (isLightOnlyRoute(pathname)) return "#afd4ff"
  if (isAuthShellRoute(pathname)) return "#0a0a0a"
  return THEME_COLOR_BY_SCHEME[resolved]
}

export function applyThemeToDocument(
  resolved: ResolvedTheme,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null,
  pathname?: string | null
) {
  if (!root) return
  const activePath =
    pathname ??
    (typeof window !== "undefined" ? window.location?.pathname : undefined)
  const effectiveScheme: ResolvedTheme = isLightOnlyRoute(activePath)
    ? "light"
    : resolved
  const wrongTheme = resolved === "dark" ? "light" : "dark"
  if (root.classList.contains(wrongTheme)) root.classList.remove(wrongTheme)
  if (!root.classList.contains(resolved)) root.classList.add(resolved)
  if (root.style.colorScheme !== effectiveScheme) {
    root.style.colorScheme = effectiveScheme
  }
  if (
    typeof document !== "undefined" &&
    typeof document.querySelectorAll === "function"
  ) {
    const color = resolveThemeColor(resolved, activePath)
    const metas = document.querySelectorAll('meta[name="theme-color"]')
    if (metas.length > 0) {
      metas.forEach((meta) => {
        meta.setAttribute("content", color)
      })
    }
  }
}

export const APPEARANCE_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var r=t==="dark"?"dark":"light";var p=typeof location!=="undefined"?location.pathname:"";var lightOnly=p==="/";var auth=p==="/login"||p==="/signup"||p==="/forgot-password"||p==="/reset-password"||/^\\/invite(\\/|$)/.test(p);var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=lightOnly?"light":r;var c=lightOnly?"#afd4ff":auth?"#0a0a0a":r==="dark"?"#121212":"#ffffff";if(document.querySelectorAll){var ms=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<ms.length;i++){ms[i].setAttribute("content",c);}}}catch(e){}})()`
