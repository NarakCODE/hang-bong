import {
  hydrateMerchantRoute,
  prefetchOrdersPage,
} from "@/lib/query/server-prefetch"

import OrdersPageClient from "./_client"

export default function OrdersPage() {
  return hydrateMerchantRoute(<OrdersPageClient />, prefetchOrdersPage)
}
