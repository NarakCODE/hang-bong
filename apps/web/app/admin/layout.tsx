import type { Metadata } from "next"

import { AdminProvider } from "@/components/admin/admin-provider"
import { AdminShell } from "@/components/admin/admin-shell"
import { AdminRouteGuard } from "@/components/auth/admin-route-guard"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { requireAdminSession } from "@/lib/auth/dal"

export const metadata: Metadata = {
  title: "Platform admin",
  description:
    "HangBong internal operations console for store lifecycle, KYC verification, entitlements, and audit logs.",
}

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const session = await requireAdminSession()
  if (
    session.user.platformRole !== "platform_support" &&
    session.user.platformRole !== "platform_admin" &&
    session.user.platformRole !== "super_admin"
  ) {
    return null
  }
  return (
    <AdminProvider
      principalId={session.user.id}
      role={session.user.platformRole}
      email={session.user.email ?? session.user.displayName}
    >
      <NotificationsProvider principalId={session.user.id}>
        <AdminShell>
          <AdminRouteGuard>{children}</AdminRouteGuard>
        </AdminShell>
      </NotificationsProvider>
    </AdminProvider>
  )
}
