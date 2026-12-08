import {
  hydrateMerchantRoute,
  prefetchOrdersPage,
} from "@/lib/query/server-prefetch"

import TelegramChatShopBuilderPageClient from "./_client"

export default function TelegramChatShopBuilderPage() {
  return hydrateMerchantRoute(
    <TelegramChatShopBuilderPageClient />,
    prefetchOrdersPage
  )
}
