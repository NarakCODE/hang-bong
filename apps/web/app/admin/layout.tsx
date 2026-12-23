import type { Metadata } from "next"
import { HydrationBoundary, dehydrate } from "@tanstack/react-query"

import { AdminProvider } from "@/components/admin/admin-provider"
import { AdminShell } from "@/components/admin/admin-shell"
import { AdminRouteGuard } from "@/components/auth/admin-route-guard"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { AdminPageSearchProvider } from "@/components/search/page-search"
import { BoardUIScope } from "@/components/ui/boardui-scope"
import { makeServerQueryClient } from "@/lib/query/client"
import {
  getCachedAdminSession,
  prefetchAdminLayoutQueries,
} from "@/lib/query/server-prefetch"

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
  const session = await getCachedAdminSession()
  if (
    session.user.platformRole !== "platform_support" &&
    session.user.platformRole !== "platform_admin" &&
    session.user.platformRole !== "super_admin"
  ) {
    return null
  }
  const queryClient = makeServerQueryClient()
  await prefetchAdminLayoutQueries({
    queryClient,
    principalId: session.user.id,
    role: session.user.platformRole,
  })
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AdminProvider
        principalId={session.user.id}
        role={session.user.platformRole}
        email={session.user.email ?? session.user.displayName}
      >
        <NotificationsProvider principalId={session.user.id}>
          <AdminPageSearchProvider>
            <BoardUIScope>
              <AdminShell>
                <AdminRouteGuard>{children}</AdminRouteGuard>
              </AdminShell>
            </BoardUIScope>
          </AdminPageSearchProvider>
        </NotificationsProvider>
      </AdminProvider>
    </HydrationBoundary>
  )
}
