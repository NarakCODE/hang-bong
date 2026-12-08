import {
  hydrateMerchantRoute,
  prefetchInboxPage,
} from "@/lib/query/server-prefetch"

import InboxPageClient from "./_client"

export default function InboxPage() {
  return hydrateMerchantRoute(<InboxPageClient />, prefetchInboxPage)
}
