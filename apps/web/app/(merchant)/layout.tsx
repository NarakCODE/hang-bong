import { redirect } from "next/navigation"
import { HydrationBoundary, dehydrate } from "@tanstack/react-query"

import { AccessProvider } from "@/components/auth/access-provider"
import { MerchantHangBongProvider } from "@/components/dashboard/hangbong-provider"
import { NotificationsProvider } from "@/components/notifications/notifications-provider"
import { MerchantPageSearchProvider } from "@/components/search/page-search"
import { isPlatformAdminSession } from "@/lib/models/access"
import { makeServerQueryClient } from "@/lib/query/client"
import { createMerchantScope } from "@/lib/query/scope"
import {
  getCachedDashboardBootstrap,
  prefetchMerchantLayoutQueries,
} from "@/lib/query/server-prefetch"
import { DrawerProvider } from "@workspace/ui/components/ui/drawer"

export default async function MerchantLayout({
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
              {children}
              <DrawerProvider />
            </MerchantPageSearchProvider>
          </MerchantHangBongProvider>
        </NotificationsProvider>
      </AccessProvider>
    </HydrationBoundary>
  )
}
