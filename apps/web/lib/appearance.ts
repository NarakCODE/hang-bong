export type AppearanceTheme = "light" | "dark"
export type ResolvedTheme = "light" | "dark"
export type ThemePreset = "blue" | "carbon"

export const THEME_STORAGE_KEY = "theme"
export const THEME_PRESET_STORAGE_KEY = "hb-theme-preset"
export const THEME_PRESET_ATTRIBUTE = "data-theme-preset"
export const GLASS_STORAGE_KEY = "hb-glass-effects"
export const THEME_CHANGE_EVENT = "hb-theme-change"
export const APPEARANCE_CHANGE_EVENT = "hb-appearance-change"
export const BLUE_ONLY_THEME_PRESET_ROUTES = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
] as const

export function isBlueOnlyThemePresetRoute(
  pathname: string | null | undefined
): boolean {
  if (!pathname) return false
  const trimmed = pathname.trim()
  const normalized =
    trimmed.length > 1 && trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed
  return (BLUE_ONLY_THEME_PRESET_ROUTES as readonly string[]).includes(
    normalized
  )
}

/** The shop and the staff console follow Telegram's light or dark mode. */
export function isTelegramAppRoute(pathname?: string | null): boolean {
  return /^\/(s|tg-admin)\//.test(pathname ?? "")
}

export function resolveDocumentThemePreset(
  preset: ThemePreset,
  pathname?: string | null
): ThemePreset {
  return isBlueOnlyThemePresetRoute(pathname) ? "blue" : preset
}

export function parseStoredTheme(value: string | null): AppearanceTheme {
  return value === "dark" ? "dark" : "light"
}

export function parseStoredThemePreset(value: string | null): ThemePreset {
  return value === "carbon" ? "carbon" : "blue"
}

export function parseStoredGlassEffects(value: string | null): boolean {
  return value === "true" || value === "1"
}

export function resolveThemeValue(theme: string): ResolvedTheme {
  return theme === "dark" ? "dark" : "light"
}

export function resolveThemePresetValue(preset: string): ThemePreset {
  return preset === "carbon" ? "carbon" : "blue"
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

export function applyThemePresetToDocument(
  preset: ThemePreset,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null
) {
  if (!root) return
  root.setAttribute(THEME_PRESET_ATTRIBUTE, preset)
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

export const APPEARANCE_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var r=t==="dark"?"dark":"light";var pn=(typeof location!=="undefined"&&location.pathname?location.pathname:"").trim();if(pn.length>1&&pn.charAt(pn.length-1)==="/"){pn=pn.slice(0,-1);}var locked=${JSON.stringify(BLUE_ONLY_THEME_PRESET_ROUTES)}.indexOf(pn)!==-1;var p=locked?"blue":(localStorage.getItem("${THEME_PRESET_STORAGE_KEY}")==="carbon"?"carbon":"blue");var g=localStorage.getItem("${GLASS_STORAGE_KEY}")==="true";var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=r;d.setAttribute("${THEME_PRESET_ATTRIBUTE}",p);if(g){d.setAttribute("data-glass","true");d.classList.add("glass");}else{d.removeAttribute("data-glass");d.classList.remove("glass");}}catch(e){}})()`
