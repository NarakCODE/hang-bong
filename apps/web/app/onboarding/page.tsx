import * as React from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { isNewOAuthPasswordSetupRequired } from "@hangbong/contracts"

import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard"
import { loadDashboardBootstrap, readSessionToken } from "@/lib/auth/dal"
import { isPlatformAdminSession } from "@/lib/models/access"
import { readAccessClaims } from "@/lib/models/session"
import { membershipToWorkspace } from "@/lib/models/workspace"

export const metadata: Metadata = {
  title: "Store setup",
  description:
    "Create your store, connect a Telegram bot, and configure KHQR payments in HangBong.",
}

type OnboardingSearchParams = {
  mode?: string | string[]
  store?: string | string[]
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams?: Promise<OnboardingSearchParams>
} = {}) {
  const token = await readSessionToken()
  const claims = readAccessClaims(token)
  if (!token || !claims) {
    redirect("/signup?next=/onboarding")
  }
  const [{ session, memberships }, params] = await Promise.all([
    loadDashboardBootstrap(),
    searchParams ?? Promise.resolve<OnboardingSearchParams>({}),
  ])
  const modeParam = Array.isArray(params.mode) ? params.mode[0] : params.mode
  const storeParam = Array.isArray(params.store)
    ? params.store[0]
    : params.store
  const wantsNewStore = modeParam === "new-store"
  const resumingExistingStore = Boolean(
    storeParam && memberships.some((membership) => membership.id === storeParam)
  )
  const isAdmin = isPlatformAdminSession(
    session.user.platformRole,
    session.user.mfaEnabled,
    session.user.amr
  )
  const registrationComplete =
    session.user.onboardingComplete && memberships.length > 0

  if (isAdmin && !wantsNewStore && !resumingExistingStore) {
    redirect("/admin")
  }
  if (registrationComplete && !wantsNewStore && !resumingExistingStore) {
    redirect("/dashboard")
  }

  const requiresPasswordSetup = isNewOAuthPasswordSetupRequired({
    hasPassword: Boolean(session.user.hasPassword),
    storeCount: memberships.length,
  })

  const initialStores =
    memberships.length > 0
      ? memberships.map((membership) =>
          membershipToWorkspace(membership, false)
        )
      : []

  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen flex-col bg-bg-base">
          <div className="h-14 border-b border-border-gray bg-bg-primary" />
          <div className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 pb-12 sm:px-6 md:pt-10">
            <SkeletonGroup
              label="Loading store setup"
              className="flex w-full flex-col gap-6 md:flex-row md:items-start md:gap-10"
            >
              <div className="flex shrink-0 flex-col gap-3 md:w-56">
                <Skeleton width="48px" height="14px" />
                <Skeleton width="180px" height="20px" />
                <Skeleton width="160px" height="20px" />
                <Skeleton width="170px" height="20px" />
              </div>
              <div className="flex max-w-xl flex-1 flex-col gap-5 md:border-l md:border-border-gray md:pl-10">
                <Skeleton width="240px" height="28px" />
                <Skeleton width="360px" height="16px" />
                <Skeleton width="100%" height="44px" />
                <Skeleton width="100%" height="44px" />
              </div>
            </SkeletonGroup>
          </div>
        </div>
      }
    >
      <OnboardingWizard
        initialStores={initialStores}
        initialUser={{
          email: session.user.email,
          displayName: session.user.displayName,
          hasPassword: Boolean(session.user.hasPassword),
          linkedProviders: session.user.linkedProviders ?? [],
        }}
        requiresPasswordSetup={requiresPasswordSetup}
      />
    </React.Suspense>
  )
}
