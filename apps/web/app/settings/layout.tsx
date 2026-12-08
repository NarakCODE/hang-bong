import { redirect } from "next/navigation"
import { HydrationBoundary, dehydrate } from "@tanstack/react-query"

import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AccessProvider } from "@/components/auth/access-provider"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { MerchantHangBongProvider } from "@/components/dashboard/hangbong-provider"
import { SettingsShell } from "@/components/dashboard/settings-shell"
import { SettingsWorkspaceProvider } from "@/components/dashboard/settings-workspace-provider"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { MerchantPageSearchProvider } from "@/components/search/page-search"
import { isPlatformAdminSession } from "@/lib/models/access"
import { makeServerQueryClient } from "@/lib/query/client"
import { createMerchantScope } from "@/lib/query/scope"
import {
  getCachedDashboardBootstrap,
  prefetchMerchantLayoutQueries,
} from "@/lib/query/server-prefetch"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"

export default async function SettingsLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { session, memberships, requestedStoreId: requested } =
    await getCachedDashboardBootstrap()

  if (!session.user.onboardingComplete || memberships.length === 0) {
    if (
      isPlatformAdminSession(
        session.user.platformRole,
        session.user.mfaEnabled,
        session.user.amr
      )
    ) {
      redirect("/admin")
    }
    redirect("/onboarding")
  }

  const initialStore =
    memberships.find((store) => store.id === requested) ??
    memberships.find((store) => store.status === "active") ??
    memberships[0]!
  const queryClient = makeServerQueryClient()
  await prefetchMerchantLayoutQueries({
    queryClient,
    user: session.user,
    activeStore: initialStore,
    scope: createMerchantScope({
      principalId: session.user.id,
      storeId: initialStore.id,
    }),
  })

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AccessProvider
        user={session.user}
        memberships={memberships}
        initialStoreId={initialStore.id}
      >
        <NotificationsProvider principalId={session.user.id}>
          <MerchantHangBongProvider>
            <MerchantPageSearchProvider>
              <SettingsWorkspaceProvider>
                <SettingsShell banner={<ImpersonationBanner />}>
                  <MerchantRouteGuard>{children}</MerchantRouteGuard>
                </SettingsShell>
                <DrawerProvider />
              </SettingsWorkspaceProvider>
            </MerchantPageSearchProvider>
          </MerchantHangBongProvider>
        </NotificationsProvider>
      </AccessProvider>
    </HydrationBoundary>
  )
}
