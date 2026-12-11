export const SUPPORTED_LOCALES = ["en", "km"] as const

export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: AppLocale = "en"
export const LOCALE_COOKIE_NAME = "hb_locale"

const SUPPORTED_LOCALE_SET = new Set<string>(SUPPORTED_LOCALES)

export function isSupportedLocale(value: string | null | undefined): value is AppLocale {
  if (!value) return false
  return SUPPORTED_LOCALE_SET.has(value.trim().toLowerCase())
}

export function resolveSupportedLocale(
  raw: string | null | undefined
): AppLocale {
  const normalized = raw?.trim().toLowerCase()
  if (normalized && SUPPORTED_LOCALE_SET.has(normalized)) {
    return normalized as AppLocale
  }
  return DEFAULT_LOCALE
}

export function setLocaleCookie(locale: AppLocale): void {
  if (typeof document === "undefined") return
  document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(locale)}; Path=/; Max-Age=31536000; SameSite=Lax`
}

export function applyLocaleToDocument(
  locale: AppLocale,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null,
  body: HTMLElement | null = typeof document !== "undefined"
    ? document.body
    : null
): void {
  if (root) {
    root.lang = locale
  }
  if (body) {
    body.classList.toggle("leading-relaxed", locale === "km")
  }
}
