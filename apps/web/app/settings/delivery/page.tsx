import {
  hydrateMerchantRoute,
  prefetchDeliverySettingsPage,
} from "@/lib/query/server-prefetch"

import SettingsDeliveryPageClient from "./_client"

export default function SettingsDeliveryPage() {
  return hydrateMerchantRoute(
    <SettingsDeliveryPageClient />,
    prefetchDeliverySettingsPage
  )
}
