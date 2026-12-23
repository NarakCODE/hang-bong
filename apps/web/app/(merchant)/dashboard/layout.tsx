import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppFrame } from "@/components/app-frame"
import { AppFrameLayout } from "@/components/app-frame-nav"
import { AppSidebar } from "@/components/app-sidebar"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav"

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <>
      <AppFrame>
        <AppFrameLayout
          sidebar={<AppSidebar />}
          header={
            <>
              <ImpersonationBanner />
              <DashboardHeader />
            </>
          }
          bottomNav={<MobileBottomNav />}
        >
          <MerchantRouteGuard>{children}</MerchantRouteGuard>
        </AppFrameLayout>
      </AppFrame>
    </>
  )
}
