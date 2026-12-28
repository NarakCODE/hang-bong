"use client"

import * as React from "react"
import { useParams, useSearchParams } from "next/navigation"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ProductPostPage } from "@/components/dashboard/product-post-page"
import { ButtonNextLink } from "@/components/ui/links"
import { useCaptionEditor, usePlannedPost } from "@/hooks"
import { parseDayKey } from "@/lib/content-calendar"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"

export default function ProductPostPageClient() {
  const params = useParams<{ productId: string }>()
  const productId = params?.productId ?? ""
  const searchParams = useSearchParams()
  const plannedId = searchParams.get("planned")
  const { activeStore, locale, products, productsStatus, role } = useHangBong()
  const impersonation = useImpersonationSession()
  const isKm = locale === "km"
  const canEdit = hasStorePermission(role, "catalog:edit")
  const product = products.find((item) => item.id === productId)
  const editor = useCaptionEditor(
    canEdit && product ? activeStore.id : undefined,
    productId,
    { impersonationSessionId: impersonation?.id }
  )
  const planned = usePlannedPost(
    canEdit && product ? activeStore.id : undefined,
    plannedId,
    { impersonationSessionId: impersonation?.id }
  )

  if (productsStatus.loading) {
    return (
      <DashboardRouteSkeleton label={isKm ? "កំពុងផ្ទុក" : "Loading post editor"} />
    )
  }

  const loadError = product
    ? (editor.error ?? planned.error)?.message
    : productsStatus.error
  if (canEdit && loadError) {
    const failed = editor.error ? editor : planned
    const retry = product ? failed.refresh : productsStatus.retry
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <DashboardQueryError
          title={isKm ? "មិនអាចផ្ទុកទំព័រនេះបានទេ" : "Could not load this page"}
          message={loadError}
          onRetry={() => void retry()}
          retrying={product ? failed.refreshing : productsStatus.refreshing}
        />
      </div>
    )
  }

  if (!product || !canEdit) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-2xl surface-card p-6">
          <EmptyState
            figure="no-results"
            size="section"
            title={
              product
                ? isKm
                  ? "អ្នកមិនមានសិទ្ធិសរសេរការផុសទេ"
                  : "You can't write posts"
                : isKm
                  ? "រកមិនឃើញផលិតផល"
                  : "Product not found"
            }
            description={
              product
                ? isKm
                  ? "សូមសុំម្ចាស់ហាងផ្តល់សិទ្ធិកែផលិតផលដល់អ្នក។"
                  : "Ask the shop owner for permission to edit products."
                : isKm
                  ? "ផលិតផលនេះប្រហែលជាត្រូវបានលុប ឬជារបស់ហាងផ្សេង។"
                  : "This product may have been deleted or belongs to another store."
            }
            actions={
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/dashboard/products"
              >
                {isKm ? "ត្រឡប់ទៅផលិតផល" : "Back to products"}
              </ButtonNextLink>
            }
          />
        </div>
      </div>
    )
  }

  if (!editor.data || (plannedId && !planned.data)) {
    return (
      <DashboardRouteSkeleton label={isKm ? "កំពុងផ្ទុក" : "Loading post editor"} />
    )
  }

  return (
    <ProductPostPage
      key={`${activeStore.id}:${product.id}:${plannedId ?? ""}`}
      product={product}
      editor={editor.data}
      planned={(plannedId && planned.data) || null}
      initialDay={parseDayKey(searchParams.get("date"))}
      impersonationSessionId={impersonation?.id}
    />
  )
}
