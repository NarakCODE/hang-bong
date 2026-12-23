import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppFrame } from "@/components/app-frame"
import { AppSidebar } from "@/components/app-sidebar"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav"
import { BoardUIScope } from "@/components/ui/boardui-scope"

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <BoardUIScope>
      <AppFrame>
        <div className="flex min-h-svh w-full bg-background-full text-text-primary">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-70 focus:rounded-md focus:border focus:border-border-button-default focus:bg-background-full focus:px-3 focus:py-2 focus:text-body-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
          >
            Skip to main content
          </a>
          <AppSidebar />
          <main
            id="main-content"
            tabIndex={-1}
            className="relative flex min-h-svh w-full min-w-0 flex-1 scroll-pt-14 flex-col overflow-x-clip pb-16 outline-none md:pb-0"
          >
            <ImpersonationBanner />
            <DashboardHeader />
            <div className="flex min-h-0 flex-1 flex-col">
              <MerchantRouteGuard>{children}</MerchantRouteGuard>
            </div>
          </main>
          <MobileBottomNav />
        </div>
      </AppFrame>
    </BoardUIScope>
  )
}
