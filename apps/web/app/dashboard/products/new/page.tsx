import {
  hydrateMerchantRoute,
  prefetchProductDetailPage,
} from "@/lib/query/server-prefetch"

import NewProductPageClient from "./_client"

export default function NewProductPage() {
  return hydrateMerchantRoute(<NewProductPageClient />, prefetchProductDetailPage)
}
