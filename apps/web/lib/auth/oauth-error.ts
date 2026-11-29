export function formatOAuthError(code: string | undefined): string | null {
  if (!code) return null
  switch (code) {
    case "cancelled":
      return "Google sign-in was cancelled."
    case "invalid_state":
      return "Google sign-in expired. Try again."
    case "not_configured":
      return "Google sign-in is not configured for this environment."
    case "conflict":
      return "This email is already linked to a different Google account."
    case "unavailable":
      return "HangBong API is unavailable. Try again."
    default:
      return "Google sign-in could not be completed. Try again."
  }
}
