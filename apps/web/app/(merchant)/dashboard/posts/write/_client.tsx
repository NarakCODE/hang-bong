"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { PostEditor } from "@/components/dashboard/posts/post-editor"
import { ButtonNextLink } from "@/components/ui/links"
import { useCaptionDrafts, usePlannedPost } from "@/hooks"
import { useIsInBrowser } from "@/hooks/use-is-in-browser"
import { parseDayKey } from "@/lib/content-calendar"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { postsHref, readPostCopy } from "@/lib/posts"

export default function WritePostPageClient() {
  const searchParams = useSearchParams()
  const productId = searchParams.get("product")
  const plannedId = searchParams.get("planned")
  const isCopy = searchParams.get("copy") === "1"
  const isInBrowser = useIsInBrowser()
  const { activeStore, locale, products, productsStatus, role } = useHangBong()
  const impersonationSessionId = useImpersonationSession()?.id
  const isKm = locale === "km"
  const canEdit =
    Boolean(impersonationSessionId) || hasStorePermission(role, "catalog:edit")
  const storeId = canEdit ? activeStore.id : undefined
  const drafts = useCaptionDrafts(storeId, { impersonationSessionId })
  const planned = usePlannedPost(storeId, plannedId, { impersonationSessionId })

  const failed = [drafts, planned].find((query) => query.error && !query.data)
  const loadError = productsStatus.error ?? failed?.error?.message
  if (canEdit && loadError) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <DashboardQueryError
          title={isKm ? "មិនអាចផ្ទុកទំព័រនេះបានទេ" : "Could not load this page"}
          message={loadError}
          onRetry={() =>
            void (productsStatus.error
              ? productsStatus.retry()
              : failed?.refresh())
          }
          retrying={failed?.refreshing ?? productsStatus.refreshing}
        />
      </div>
    )
  }

  // The same product as in the link, unless it was deleted.
  const product = products.find(
    (item) => item.id === (planned.data?.productId ?? productId)
  )
  const isLoading =
    !isInBrowser ||
    productsStatus.loading ||
    !drafts.data ||
    (plannedId !== null && !planned.data)
  if (canEdit && isLoading) {
    return (
      <DashboardRouteSkeleton label={isKm ? "កំពុងផ្ទុក" : "Loading post editor"} />
    )
  }

  if (
    !canEdit ||
    !drafts.data ||
    ((productId || plannedId) && !product && !isCopy)
  ) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-2xl surface-card p-6">
          <EmptyState
            figure="no-results"
            size="section"
            title={
              canEdit
                ? isKm
                  ? "រកមិនឃើញផលិតផល"
                  : "Product not found"
                : isKm
                  ? "អ្នកមិនមានសិទ្ធិសរសេរការផុសទេ"
                  : "You can't write posts"
            }
            description={
              canEdit
                ? isKm
                  ? "ផលិតផលនេះប្រហែលជាត្រូវបានលុប ឬជារបស់ហាងផ្សេង។"
                  : "This product may have been deleted or belongs to another store."
                : isKm
                  ? "សូមសុំម្ចាស់ហាងផ្តល់សិទ្ធិកែផលិតផលដល់អ្នក។"
                  : "Ask the shop owner for permission to edit products."
            }
            actions={
              <ButtonNextLink
                variant="secondary"
                size="small"
                href={canEdit ? postsHref("calendar") : "/dashboard/products"}
              >
                {canEdit
                  ? isKm
                    ? "ត្រឡប់ទៅការផុស"
                    : "Back to posts"
                  : isKm
                    ? "ត្រឡប់ទៅផលិតផល"
                    : "Back to products"}
              </ButtonNextLink>
            }
          />
        </div>
      </div>
    )
  }

  const opensDraft = !isCopy && !plannedId
  return (
    <PostEditor
      key={[activeStore.id, productId, plannedId, isCopy].join(":")}
      start={{
        productId: product?.id ?? "",
        planned: (plannedId && planned.data) || null,
        draft:
          (opensDraft &&
            drafts.data.drafts.find(
              (item) => item.productId === product?.id
            )) ||
          null,
        copiedCaption: isCopy ? readPostCopy() : "",
        day: parseDayKey(searchParams.get("date")),
      }}
      draftList={drafts.data}
      impersonationSessionId={impersonationSessionId}
    />
  )
}
