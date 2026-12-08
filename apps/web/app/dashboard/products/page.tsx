import {
  hydrateMerchantRoute,
  prefetchProductsPage,
} from "@/lib/query/server-prefetch"

import ProductsPageClient from "./_client"

export default function ProductsPage() {
  return hydrateMerchantRoute(<ProductsPageClient />, prefetchProductsPage)
}
