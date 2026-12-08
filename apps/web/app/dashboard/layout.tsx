import { redirect } from "next/navigation"
import { HydrationBoundary, dehydrate } from "@tanstack/react-query"

import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppSidebar } from "@/components/app-sidebar"
import { AccessProvider } from "@/components/auth/access-provider"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { MerchantHangBongProvider } from "@/components/dashboard/hangbong-provider"
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { MerchantPageSearchProvider } from "@/components/search/page-search"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"
import {
  SidebarInset,
  SidebarProvider,
} from "@workspace/ui/components/ui/sidebar"
import { isPlatformAdminSession } from "@/lib/models/access"
import { makeServerQueryClient } from "@/lib/query/client"
import { createMerchantScope } from "@/lib/query/scope"
import {
  getCachedDashboardBootstrap,
  prefetchMerchantLayoutQueries,
} from "@/lib/query/server-prefetch"

export default async function DashboardLayout({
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
  const initialStoreId = initialStore.id
  const queryClient = makeServerQueryClient()
  await prefetchMerchantLayoutQueries({
    queryClient,
    user: session.user,
    activeStore: initialStore,
    scope: createMerchantScope({
      principalId: session.user.id,
      storeId: initialStoreId,
    }),
  })

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AccessProvider
        user={session.user}
        memberships={memberships}
        initialStoreId={initialStoreId}
      >
        <NotificationsProvider principalId={session.user.id}>
          <MerchantHangBongProvider>
            <MerchantPageSearchProvider>
              <SidebarProvider>
                <AppSidebar />
                <SidebarInset className="min-h-svh pb-16 md:pb-0">
                  <ImpersonationBanner />
                  <DashboardHeader />
                  <div className="flex min-h-0 flex-1 flex-col">
                    <MerchantRouteGuard>{children}</MerchantRouteGuard>
                  </div>
                </SidebarInset>
                <MobileBottomNav />
              </SidebarProvider>
              <DrawerProvider />
            </MerchantPageSearchProvider>
          </MerchantHangBongProvider>
        </NotificationsProvider>
      </AccessProvider>
    </HydrationBoundary>
  )
}
