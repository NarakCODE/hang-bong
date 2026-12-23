import { ImpersonationBanner } from "@/components/admin/impersonation-banner"
import { MerchantRouteGuard } from "@/components/auth/route-guard"
import { SettingsShell } from "@/components/dashboard/settings-shell"
import { SettingsWorkspaceProvider } from "@/components/dashboard/settings-workspace-provider"

export default function SettingsLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <>
      <SettingsWorkspaceProvider>
        <SettingsShell banner={<ImpersonationBanner />}>
          <MerchantRouteGuard>{children}</MerchantRouteGuard>
        </SettingsShell>
      </SettingsWorkspaceProvider>
    </>
  )
}
