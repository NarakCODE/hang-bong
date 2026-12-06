export type AppearanceTheme = "system" | "light" | "dark"
export type ResolvedTheme = "light" | "dark"

export const THEME_STORAGE_KEY = "theme"
export const GLASS_STORAGE_KEY = "hb-glass-effects"
export const THEME_CHANGE_EVENT = "hb-theme-change"
export const APPEARANCE_CHANGE_EVENT = "hb-appearance-change"

export function parseStoredTheme(value: string | null): AppearanceTheme {
  if (value === "light" || value === "dark" || value === "system") {
    return value
  }
  return "system"
}

export function parseStoredGlassEffects(value: string | null): boolean {
  return value === "true" || value === "1"
}

export function resolveThemeValue(
  theme: string,
  prefersDark: boolean
): ResolvedTheme {
  if (theme === "dark") return "dark"
  if (theme === "light") return "light"
  return prefersDark ? "dark" : "light"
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
}

export function applyGlassEffectsToDocument(
  enabled: boolean,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null
) {
  if (!root) return
  if (enabled) {
    root.setAttribute("data-glass", "true")
    root.classList.add("glass")
    return
  }
  root.removeAttribute("data-glass")
  root.classList.remove("glass")
}

export const APPEARANCE_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}")||"system";var r=t==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):(t==="dark"||t==="light"?t:"light");var g=localStorage.getItem("${GLASS_STORAGE_KEY}")==="true";var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=r;if(g){d.setAttribute("data-glass","true");d.classList.add("glass");}else{d.removeAttribute("data-glass");d.classList.remove("glass");}}catch(e){}})()`
