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
                <a
                  href="#main-content"
                  className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Skip to main content
                </a>
                <AppSidebar />
                <SidebarInset id="main-content" tabIndex={-1} className="min-h-svh pb-16 outline-none md:pb-0">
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
