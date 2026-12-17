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
          <div className="h-14 border-b border-border-gray bg-bg-primary" />
          <div className="w-full flex-1 px-0 pt-0 pb-0 md:mx-auto md:max-w-5xl md:px-6 md:pt-10 md:pb-12 lg:px-8">
            <SkeletonGroup
              label="Loading store setup"
              className="flex flex-col md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border-gray px-4 py-2.5 sm:px-6 md:hidden">
                <Skeleton width="220px" height="28px" className="max-w-full" />
                <Skeleton width="44px" height="20px" className="shrink-0" />
              </div>
              <div className="hidden shrink-0 flex-col gap-3 md:flex">
                <Skeleton width="120px" height="16px" />
                <Skeleton width="180px" height="24px" />
                <Skeleton width="160px" height="24px" />
                <Skeleton width="170px" height="24px" />
              </div>
              <div className="flex w-full flex-col gap-6 bg-bg-base px-4 py-5 sm:px-6 sm:py-6 md:max-w-2xl md:rounded-xl md:border md:border-border-gray md:bg-bg-primary md:p-7">
                <div className="flex flex-col gap-2">
                  <Skeleton width="240px" height="28px" className="max-w-full" />
                  <Skeleton width="360px" height="18px" className="max-w-full" />
                </div>
                <Skeleton width="100%" height="32px" />
                <Skeleton width="100%" height="32px" />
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
