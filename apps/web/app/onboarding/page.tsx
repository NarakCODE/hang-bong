import * as React from "react"
import type { Metadata } from "next"

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard"
import {
  fetchAuthProviders,
  loadMemberships,
  readSessionToken,
} from "@/lib/auth/dal"
import { readAccessClaims } from "@/lib/models/session"
import { membershipToWorkspace } from "@/lib/models/workspace"

export const metadata: Metadata = {
  title: "Store setup",
  description:
    "Register your owner account, connect a Telegram bot, and configure KHQR payments in HangBong.",
}

export default async function OnboardingPage() {
  const token = await readSessionToken()
  const claims = readAccessClaims(token)
  const isAuthenticated = Boolean(token && claims)
  const [memberships, providers] = await Promise.all([
    isAuthenticated && token
      ? loadMemberships(token).catch(() => [])
      : Promise.resolve([]),
    isAuthenticated
      ? Promise.resolve({ google: false })
      : fetchAuthProviders(),
  ])
  const initialStores = memberships.map((membership) =>
    membershipToWorkspace(membership, false)
  )

  return (
    <React.Suspense fallback={null}>
      <OnboardingWizard
        isAuthenticated={isAuthenticated}
        initialStores={initialStores}
        googleOAuthEnabled={providers.google}
      />
    </React.Suspense>
  )
}
