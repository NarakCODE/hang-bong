const GOOGLE_OAUTH_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  invalid_state: "Google sign-in expired. Try again.",
  not_configured: "Google sign-in is not configured for this environment.",
  conflict: "This email is already linked to a different Google account.",
  region_not_supported:
    "Registration is not currently available in your region. HangBong currently supports Cambodia (KH).",
  region_verification_required:
    "Additional region verification is required to register a new merchant account.",
  unavailable: "HangBong API is unavailable. Try again.",
}

const TELEGRAM_OAUTH_ERRORS: Record<string, string> = {
  cancelled: "Telegram sign-in was cancelled.",
  invalid_state: "Telegram sign-in expired. Try again.",
  not_configured: "Telegram sign-in is not configured for this environment.",
  conflict: "This Telegram account is already linked to another user.",
  region_not_supported:
    "Registration is not currently available in your region. HangBong currently supports Cambodia (KH).",
  region_verification_required:
    "Additional region verification is required to register a new merchant account.",
  unavailable: "HangBong API is unavailable. Try again.",
}

const FACEBOOK_OAUTH_ERRORS: Record<string, string> = {
  cancelled: "Facebook sign-in was cancelled.",
  invalid_state: "Facebook sign-in expired. Try again.",
  not_configured: "Facebook sign-in is not configured for this environment.",
  conflict: "This email is already linked to a different Facebook account.",
  region_not_supported:
    "Registration is not currently available in your region. HangBong currently supports Cambodia (KH).",
  region_verification_required:
    "Additional region verification is required to register a new merchant account.",
  unavailable: "HangBong API is unavailable. Try again.",
}

export function formatOAuthError(
  code: string | undefined,
  provider = "google"
): string | null {
  if (!code) return null
  if (provider === "telegram") {
    return (
      TELEGRAM_OAUTH_ERRORS[code] ??
      "Telegram sign-in could not be completed. Try again."
    )
  }
  if (provider === "facebook") {
    return (
      FACEBOOK_OAUTH_ERRORS[code] ??
      "Facebook sign-in could not be completed. Try again."
    )
  }
  return (
    GOOGLE_OAUTH_ERRORS[code] ??
    "Google sign-in could not be completed. Try again."
  )
}
