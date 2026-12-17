import type { Metadata } from "next"

import { SignupForm } from "@/components/auth/signup-form"
import { fetchAuthProviders, readSignupOtpCookie } from "@/lib/auth/dal"
import { formatOAuthError } from "@/lib/auth/oauth-error"
import { safeNextPath } from "@/lib/models/access"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your HangBong owner account.",
}

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    oauth_error?: string | string[]
    oauth_provider?: string | string[]
  }>
}) {
  const params = await searchParams
  const nextValue = Array.isArray(params.next) ? params.next[0] : params.next
  const oauthErrorParam = Array.isArray(params.oauth_error)
    ? params.oauth_error[0]
    : params.oauth_error
  const oauthProviderParam = Array.isArray(params.oauth_provider)
    ? params.oauth_provider[0]
    : params.oauth_provider

  const [providers, pendingSignup] = await Promise.all([
    fetchAuthProviders(),
    readSignupOtpCookie(),
  ])

  return (
    <SignupForm
      nextPath={safeNextPath(nextValue)}
      googleEnabled={providers.google}
      telegramEnabled={providers.telegram}
      facebookEnabled={providers.facebook}
      oauthError={formatOAuthError(oauthErrorParam, oauthProviderParam)}
      initialStep={pendingSignup?.stage ?? "details"}
      initialPendingEmail={pendingSignup?.email ?? null}
    />
  )
}
