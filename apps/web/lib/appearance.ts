export type AppearanceTheme = "light" | "dark"
export type ResolvedTheme = "light" | "dark"
export type ThemePreset = "blue" | "carbon"

export const THEME_STORAGE_KEY = "theme"
export const THEME_PRESET_STORAGE_KEY = "hb-theme-preset"
export const THEME_PRESET_ATTRIBUTE = "data-theme-preset"
export const GLASS_STORAGE_KEY = "hb-glass-effects"
export const THEME_CHANGE_EVENT = "hb-theme-change"
export const APPEARANCE_CHANGE_EVENT = "hb-appearance-change"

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

export const APPEARANCE_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var r=t==="dark"?"dark":"light";var p=localStorage.getItem("${THEME_PRESET_STORAGE_KEY}")==="carbon"?"carbon":"blue";var g=localStorage.getItem("${GLASS_STORAGE_KEY}")==="true";var d=document.documentElement;d.classList.remove("light","dark");d.classList.add(r);d.style.colorScheme=r;d.setAttribute("${THEME_PRESET_ATTRIBUTE}",p);if(g){d.setAttribute("data-glass","true");d.classList.add("glass");}else{d.removeAttribute("data-glass");d.classList.remove("glass");}}catch(e){}})()`
