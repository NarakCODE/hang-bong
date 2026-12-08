import {
  hydrateMerchantRoute,
  prefetchQuickRepliesSettingsPage,
} from "@/lib/query/server-prefetch"

import SettingsQuickRepliesPageClient from "./_client"

export default function SettingsQuickRepliesPage() {
  return hydrateMerchantRoute(
    <SettingsQuickRepliesPageClient />,
    prefetchQuickRepliesSettingsPage
  )
}
