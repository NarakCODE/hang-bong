import { redirect } from "next/navigation"

import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppSidebar } from "@/components/app-sidebar"
import { AccessProvider } from "@/components/auth/access-provider"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { MerchantHangBongProvider } from "@/components/dashboard/hangbong-provider"
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { StaticMvpProvider } from "@/lib/static-mvp-store"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"
import {
  SidebarInset,
  SidebarProvider,
} from "@workspace/ui/components/ui/sidebar"
import { loadDashboardBootstrap } from "@/lib/auth/dal"
import { isPlatformAdminSession } from "@/lib/models/access"

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { session, memberships, requestedStoreId: requested } =
    await loadDashboardBootstrap()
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

  return (
    <AccessProvider
      user={session.user}
      memberships={memberships}
      initialStoreId={initialStoreId}
    >
      <NotificationsProvider principalId={session.user.id}>
        <MerchantHangBongProvider>
          <StaticMvpProvider>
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
          </StaticMvpProvider>
        </MerchantHangBongProvider>
      </NotificationsProvider>
    </AccessProvider>
  )
}
