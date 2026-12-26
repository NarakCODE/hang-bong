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

export const THEME_COLOR_BY_SCHEME: Record<ResolvedTheme, string> = {
  light: "#ffffff",
  dark: "#121212",
}

export function applyThemeToDocument(
  resolved: ResolvedTheme,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null
) {
  if (!root) return
  root.classList.remove("light", "dark")
  root.classList.add(resolved)
  root.style.colorScheme = resolved
  if (typeof document !== "undefined") {
    const color = THEME_COLOR_BY_SCHEME[resolved]
    const metas = document.querySelectorAll('meta[name="theme-color"]')
    if (metas.length > 0) {
      metas.forEach((meta) => {
        meta.setAttribute("content", color)
      })
    }
  }
}

export const APPEARANCE_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var r=t==="dark"?"dark":"light";var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=r;var c=r==="dark"?"#121212":"#ffffff";var ms=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<ms.length;i++){ms[i].setAttribute("content",c);}}catch(e){}})()`
