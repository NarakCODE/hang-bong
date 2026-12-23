"use client"

import * as React from "react"
import { useParams } from "next/navigation"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ProductFormPage } from "@/components/dashboard/product-form-page"
import { ButtonNextLink } from "@/components/ui/links"

export default function EditProductPage() {
  const params = useParams<{ productId: string }>()
  const productId = params?.productId ?? ""
  const { activeStore, products, productsStatus, categoriesStatus } =
    useHangBong()

  const product = React.useMemo(
    () => products.find((item) => item.id === productId),
    [productId, products]
  )

  if (productsStatus.loading || categoriesStatus.loading) {
    return <DashboardRouteSkeleton label="Loading product" />
  }

  if (productsStatus.error && !product) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <DashboardQueryError
          title="Could not load product"
          message={productsStatus.error}
          onRetry={() => void productsStatus.retry()}
          retrying={productsStatus.refreshing}
        />
      </div>
    )
  }

  if (!product) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            figure="no-results"
            size="section"
            title="Product not found"
            description="This product may have been deleted or belongs to another store."
            actions={
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/dashboard/products"
              >
                Back to products
              </ButtonNextLink>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <ProductFormPage
      key={`${activeStore.id}:${product.id}`}
      mode="edit"
      product={product}
    />
  )
}
