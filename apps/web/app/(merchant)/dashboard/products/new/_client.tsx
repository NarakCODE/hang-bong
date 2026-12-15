"use client"

import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { DashboardRouteSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { ProductFormPage } from "@/components/dashboard/product-form-page"

export default function NewProductPage() {
  const { categoriesStatus } = useHangBong()

  if (categoriesStatus.loading) {
    return <DashboardRouteSkeleton label="Loading product form" />
  }

  return <ProductFormPage mode="create" />
}
