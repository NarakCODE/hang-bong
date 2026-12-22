import type { Metadata } from "next"

import { LoginForm } from "@/components/auth/login-form"
import {
  fetchAuthProviders,
  loadInviteContext,
  readMfaChallengeToken,
} from "@/lib/auth/dal"
import { formatOAuthError } from "@/lib/auth/oauth-error"
import { safeNextPath } from "@/lib/models/access"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to the HangBong merchant dashboard.",
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    expired?: string
    reset?: string | string[]
    oauth_error?: string | string[]
    oauth_provider?: string | string[]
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
  const oauthProviderParam = Array.isArray(params.oauth_provider)
    ? params.oauth_provider[0]
    : params.oauth_provider

  const nextPath = safeNextPath(nextValue)
  const [providers, initialChallengeToken, invite] = await Promise.all([
    fetchAuthProviders(),
    params.mfa === "1" ? readMfaChallengeToken() : Promise.resolve(undefined),
    loadInviteContext(nextPath),
  ])

  return (
    <LoginForm
      nextPath={nextPath}
      invite={invite}
      expired={params.expired === "1"}
      resetSuccess={resetParam === "1"}
      googleEnabled={providers.google}
      telegramEnabled={providers.telegram}
      facebookEnabled={providers.facebook}
      oauthError={formatOAuthError(oauthErrorParam, oauthProviderParam)}
      initialChallengeToken={initialChallengeToken ?? null}
    />
  )
}
