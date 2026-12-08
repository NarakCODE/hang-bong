import {
  hydrateMerchantRoute,
  prefetchProductDetailPage,
} from "@/lib/query/server-prefetch"

import EditProductPageClient from "./_client"

export default function EditProductPage() {
  return hydrateMerchantRoute(<EditProductPageClient />, prefetchProductDetailPage)
}
