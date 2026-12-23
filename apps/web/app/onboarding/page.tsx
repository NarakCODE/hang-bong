import * as React from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { isNewOAuthPasswordSetupRequired } from "@hangbong/contracts"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard"
import { PendingApprovalScreen } from "@/components/onboarding/pending-approval-screen"
import { BoardUIScope } from "@/components/ui/boardui-scope"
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
      <BoardUIScope>
        <PendingApprovalScreen
          status={session.user.approvalStatus}
          reviewNote={session.user.reviewNote}
          displayName={session.user.displayName}
          email={session.user.email}
          avatarUrl={session.user.avatarUrl}
          linkedProviders={session.user.linkedProviders}
        />
      </BoardUIScope>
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
    <BoardUIScope>
      <React.Suspense
        fallback={
          <div className="flex min-h-dvh flex-col bg-background-full">
            <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-12 sm:px-8 lg:max-w-4xl">
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading store setup"
                className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16"
              >
                <div className="flex flex-col gap-6">
                  <Skeleton
                    className="max-w-full"
                    style={{ width: "240px", height: "40px" }}
                  />
                  <Skeleton
                    className="hidden lg:block"
                    style={{ width: "224px", height: "224px" }}
                  />
                </div>
                <div className="flex flex-col gap-5">
                  <Skeleton style={{ width: "100%", height: "56px" }} />
                  <Skeleton style={{ width: "100%", height: "44px" }} />
                  <Skeleton style={{ width: "100%", height: "44px" }} />
                </div>
              </div>
            </div>
            <div className="flex justify-center pb-8">
              <Skeleton style={{ width: "208px", height: "4px" }} />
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
    </BoardUIScope>
  )
}
