export const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
export const TURNSTILE_MISSING_MESSAGE =
  "Complete the security verification first."
export const TURNSTILE_EXPIRED_MESSAGE =
  "Security verification expired. Please try again."
export const TURNSTILE_ERROR_MESSAGE =
  "Security verification could not load. Please retry."

export function resolveTurnstileSiteKey(): string | null {
  const value = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
  return value ? value : null
}
