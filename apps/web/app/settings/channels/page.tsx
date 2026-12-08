import {
  hydrateMerchantRoute,
  prefetchChannelsSettingsPage,
} from "@/lib/query/server-prefetch"

import SettingsChannelsPageClient from "./_client"

export default function SettingsChannelsPage() {
  return hydrateMerchantRoute(
    <SettingsChannelsPageClient />,
    prefetchChannelsSettingsPage
  )
}
