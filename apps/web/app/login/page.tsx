import type { Metadata } from "next"

import { LoginForm } from "@/components/auth/login-form"
import { fetchAuthProviders, readMfaChallengeToken } from "@/lib/auth/dal"
import { safeNextPath } from "@/lib/models/access"

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to the HangBong merchant dashboard.",
}

function formatOAuthError(code: string | undefined): string | null {
  if (!code) return null
  switch (code) {
    case "cancelled":
      return "Google sign-in was cancelled."
    case "invalid_state":
      return "Google sign-in expired. Try again."
    case "not_configured":
      return "Google sign-in is not configured for this environment."
    case "unavailable":
      return "HangBong API is unavailable. Try again."
    default:
      return "Google sign-in could not be completed. Try again."
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    expired?: string
    reset?: string | string[]
    oauth_error?: string | string[]
    mfa?: string
  }>
}) {
  const params = await searchParams
  const nextValue = Array.isArray(params.next) ? params.next[0] : params.next
  const resetParam = Array.isArray(params.reset)
    ? params.reset[0]
    : params.reset
  const oauthErrorParam = Array.isArray(params.oauth_error)
    ? params.oauth_error[0]
    : params.oauth_error

  const [providers, initialChallengeToken] = await Promise.all([
    fetchAuthProviders(),
    params.mfa === "1" ? readMfaChallengeToken() : Promise.resolve(undefined),
  ])

  return (
    <LoginForm
      nextPath={safeNextPath(nextValue)}
      expired={params.expired === "1"}
      resetSuccess={resetParam === "1"}
      googleEnabled={providers.google}
      oauthError={formatOAuthError(oauthErrorParam)}
      initialChallengeToken={initialChallengeToken ?? null}
    />
  )
}
