import * as React from "react"
import type { Metadata } from "next"

import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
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
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-bg-base p-4 md:p-8">
          <SkeletonGroup
            label="Loading store setup"
            className="flex w-full max-w-4xl flex-col gap-8 md:flex-row md:items-start md:gap-12"
          >
            <div className="flex shrink-0 flex-col gap-3 md:w-56">
              <Skeleton width="48px" height="14px" />
              <Skeleton width="180px" height="20px" />
              <Skeleton width="160px" height="20px" />
              <Skeleton width="170px" height="20px" />
            </div>
            <div className="flex max-w-xl flex-1 flex-col gap-5">
              <Skeleton width="240px" height="28px" />
              <Skeleton width="360px" height="16px" />
              <Skeleton width="100%" height="44px" />
              <Skeleton width="100%" height="44px" />
            </div>
          </SkeletonGroup>
        </div>
      }
    >
      <OnboardingWizard
        isAuthenticated={isAuthenticated}
        initialStores={initialStores}
        googleOAuthEnabled={providers.google}
      />
    </React.Suspense>
  )
}
