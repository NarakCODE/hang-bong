import {
  hydrateMerchantRoute,
  prefetchPaymentsSettingsPage,
} from "@/lib/query/server-prefetch"

import SettingsPaymentsPageClient from "./_client"

export default function SettingsPaymentsPage() {
  return hydrateMerchantRoute(
    <SettingsPaymentsPageClient />,
    prefetchPaymentsSettingsPage
  )
}
