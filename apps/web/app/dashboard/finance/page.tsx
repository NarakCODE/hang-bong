import {
  hydrateMerchantRoute,
  prefetchFinancePage,
} from "@/lib/query/server-prefetch"

import FinancePageClient from "./_client"

export default function FinancePage() {
  return hydrateMerchantRoute(<FinancePageClient />, prefetchFinancePage)
}
