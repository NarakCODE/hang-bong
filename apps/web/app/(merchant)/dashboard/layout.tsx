import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AppSidebar } from "@/components/app-sidebar"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { MobileBottomNav } from "@/components/dashboard/mobile-bottom-nav"
import {
  SidebarInset,
  SidebarProvider,
} from "@workspace/ui/components/ui/sidebar"

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <SidebarProvider>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-70 focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to main content
      </a>
      <AppSidebar />
      <SidebarInset
        id="main-content"
        tabIndex={-1}
        className="min-h-svh scroll-pt-14 pb-16 outline-none md:pb-0"
      >
        <ImpersonationBanner />
        <DashboardHeader />
        <div className="flex min-h-0 flex-1 flex-col">
          <MerchantRouteGuard>{children}</MerchantRouteGuard>
        </div>
      </SidebarInset>
      <MobileBottomNav />
    </SidebarProvider>
  )
}
