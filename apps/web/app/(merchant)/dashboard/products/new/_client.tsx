"use client"

import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { DashboardRouteSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { ProductFormPage } from "@/components/dashboard/product-form-page"

export default function NewProductPage() {
  const { activeStore, categoriesStatus } = useHangBong()

  if (categoriesStatus.loading) {
    return <DashboardRouteSkeleton label="Loading product form" />
  }

  return <ProductFormPage key={`${activeStore.id}:new`} mode="create" />
}
