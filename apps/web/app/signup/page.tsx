import type { Metadata } from "next"

import { SignupForm } from "@/components/auth/signup-form"
import { fetchAuthProviders } from "@/lib/auth/dal"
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
  }>
}) {
  const params = await searchParams
  const nextValue = Array.isArray(params.next) ? params.next[0] : params.next
  const oauthErrorParam = Array.isArray(params.oauth_error)
    ? params.oauth_error[0]
    : params.oauth_error

  const providers = await fetchAuthProviders()

  return (
    <SignupForm
      nextPath={safeNextPath(nextValue)}
      googleEnabled={providers.google}
      oauthError={formatOAuthError(oauthErrorParam)}
    />
  )
}
