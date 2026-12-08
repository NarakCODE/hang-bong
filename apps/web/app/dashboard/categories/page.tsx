import {
  hydrateMerchantRoute,
  prefetchCategoriesPage,
} from "@/lib/query/server-prefetch"

import CategoriesPageClient from "./_client"

export default function CategoriesPage() {
  return hydrateMerchantRoute(<CategoriesPageClient />, prefetchCategoriesPage)
}
