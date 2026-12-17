import * as React from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { isNewOAuthPasswordSetupRequired } from "@hangbong/contracts"

import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard"
import { PendingApprovalScreen } from "@/components/onboarding/pending-approval-screen"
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
  if (
    !isAdmin &&
    memberships.length === 0 &&
    !resumingExistingStore &&
    (session.user.approvalStatus === "pending" ||
      session.user.approvalStatus === "rejected")
  ) {
    return (
      <PendingApprovalScreen
        status={session.user.approvalStatus}
        reviewNote={session.user.reviewNote}
        displayName={session.user.displayName}
        email={session.user.email}
        avatarUrl={session.user.avatarUrl}
        linkedProviders={session.user.linkedProviders}
      />
    )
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
        <div className="flex min-h-dvh flex-col bg-bg-base">
          <div className="flex w-full flex-1 flex-col justify-center px-5 py-12 sm:px-8">
            <SkeletonGroup
              label="Loading store setup"
              className="mx-auto flex w-full max-w-5xl flex-col gap-8"
            >
              <div className="flex items-end justify-between gap-4">
                <Skeleton width="260px" height="32px" className="max-w-full" />
                <Skeleton width="220px" height="36px" className="hidden sm:block" />
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <Skeleton width="100%" height="256px" />
                <Skeleton width="100%" height="256px" />
              </div>
            </SkeletonGroup>
          </div>
          <div className="flex justify-center pb-6">
            <Skeleton width="240px" height="4px" />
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
