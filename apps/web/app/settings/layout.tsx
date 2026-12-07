import { redirect } from "next/navigation"

import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { AccessProvider } from "@/components/auth/access-provider"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { MerchantHangBongProvider } from "@/components/dashboard/hangbong-provider"
import { SettingsShell } from "@/components/dashboard/settings-shell"
import { SettingsWorkspaceProvider } from "@/components/dashboard/settings-workspace-provider"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { loadDashboardBootstrap } from "@/lib/auth/dal"
import { isPlatformAdminSession } from "@/lib/models/access"
import { StaticMvpProvider } from "@/lib/static-mvp-store"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"

export default async function SettingsLayout({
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

  return (
    <AccessProvider
      user={session.user}
      memberships={memberships}
      initialStoreId={initialStore.id}
    >
      <NotificationsProvider principalId={session.user.id}>
        <MerchantHangBongProvider>
          <StaticMvpProvider>
            <SettingsWorkspaceProvider>
              <SettingsShell banner={<ImpersonationBanner />}>
                <MerchantRouteGuard>{children}</MerchantRouteGuard>
              </SettingsShell>
              <DrawerProvider />
            </SettingsWorkspaceProvider>
          </StaticMvpProvider>
        </MerchantHangBongProvider>
      </NotificationsProvider>
    </AccessProvider>
  )
}
