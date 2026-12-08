import {
  hydrateMerchantRoute,
  prefetchOverviewPage,
} from "@/lib/query/server-prefetch"

import DashboardOverviewPageClient from "./_client"

export default function DashboardOverviewPage() {
  return hydrateMerchantRoute(<DashboardOverviewPageClient />, prefetchOverviewPage)
}
