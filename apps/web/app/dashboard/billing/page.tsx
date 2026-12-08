import { BillingWorkspace } from "@/components/billing/billing-workspace"
import {
  hydrateMerchantRoute,
  prefetchBillingPage,
} from "@/lib/query/server-prefetch"

export default function BillingPage() {
  return hydrateMerchantRoute(<BillingWorkspace />, prefetchBillingPage)
}
