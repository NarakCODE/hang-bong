import { hasPlatformPermission } from "@hangbong/contracts"
import { redirect } from "next/navigation"

import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppSidebar } from "@/components/app-sidebar"
import { AccessProvider } from "@/components/auth/access-provider"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { MerchantHangBongProvider } from "@/components/dashboard/hangbong-provider"
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav"
import {
  SidebarInset,
  SidebarProvider,
} from "@workspace/ui/components/ui/sidebar"
import {
  loadMemberships,
  readActiveStoreId,
  requireUserSession,
} from "@/lib/auth/dal"

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const session = await requireUserSession()
  const memberships = await loadMemberships(session.token)
  if (memberships.length === 0) {
    if (
      session.user.mfaEnabled &&
      session.user.amr.includes("otp") &&
      hasPlatformPermission(session.user.platformRole, "stores:read")
    ) {
      redirect("/admin")
    }
    redirect("/onboarding")
  }
  const requested = await readActiveStoreId()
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
      <MerchantHangBongProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset className="pb-16 md:pb-0">
            <ImpersonationBanner />
            <DashboardHeader />
            <div className="flex flex-1 flex-col">
              <MerchantRouteGuard>{children}</MerchantRouteGuard>
            </div>
          </SidebarInset>
          <MobileBottomNav />
        </SidebarProvider>
      </MerchantHangBongProvider>
    </AccessProvider>
  )
}
