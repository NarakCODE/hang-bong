"use client"

import * as React from "react"
import { useParams } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  OrderDetailSkeleton,
  OrderDetailView,
} from "@/components/dashboard/order-detail-view"
import { RejectPaymentSlipDialog } from "@/components/dashboard/reject-payment-slip-dialog"
import { useOrderDetail } from "@/hooks"
import { mapApiOrderToUi } from "@/lib/api/mappers"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"

export default function OrderDetailPageClient() {
  const params = useParams<{ orderId: string }>()
  const rawOrderId = params?.orderId ?? ""
  const orderId = React.useMemo(() => {
    try {
      return decodeURIComponent(rawOrderId)
    } catch {
      return rawOrderId
    }
  }, [rawOrderId])

  const { activeStore, role, orders, ordersStatus } = useHangBong()
  const impersonation = useImpersonationSession()
  const [rejectTargetId, setRejectTargetId] = React.useState<string | null>(
    null
  )

  const canViewOrders = hasStorePermission(role, "orders:view")
  const canViewAllOrders = hasStorePermission(role, "orders:view_all")

  const detailQuery = useOrderDetail(activeStore.id, orderId, {
    enabled: Boolean(activeStore.id && orderId && canViewOrders),
    impersonationSessionId: impersonation?.id,
  })

  const scopedOrders = React.useMemo(() => {
    if (canViewAllOrders) return orders
    return orders.filter((item) =>
      ["paid", "preparing", "shipped", "completed"].includes(item.status)
    )
  }, [canViewAllOrders, orders])

  const orderFromList = React.useMemo(
    () => scopedOrders.find((item) => item.id === orderId) ?? null,
    [orderId, scopedOrders]
  )

  const order = React.useMemo(() => {
    if (detailQuery.data) {
      const mapped = mapApiOrderToUi(detailQuery.data)
      if (
        canViewAllOrders ||
        ["paid", "preparing", "shipped", "completed"].includes(mapped.status)
      ) {
        return mapped
      }
      return null
    }
    return orderFromList
  }, [canViewAllOrders, detailQuery.data, orderFromList])

  const currentIndex = order ? scopedOrders.findIndex((item) => item.id === order.id) : -1
  const prevOrder =
    currentIndex > 0
      ? {
          id: scopedOrders[currentIndex - 1]!.id,
          orderNumber: scopedOrders[currentIndex - 1]!.orderNumber,
        }
      : null
  const nextOrder =
    currentIndex >= 0 && currentIndex < scopedOrders.length - 1
      ? {
          id: scopedOrders[currentIndex + 1]!.id,
          orderNumber: scopedOrders[currentIndex + 1]!.orderNumber,
        }
      : null

  if (!canViewOrders) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Orders are hidden for catalog editors"
          description="Switch to owner, manager, cashier, or fulfillment to view and process orders."
          action={
            <Button mode="primary" href="/dashboard/products">
              Open catalog
            </Button>
          }
        />
      </div>
    )
  }

  if (!order && (detailQuery.loading || ordersStatus.loading)) {
    return <OrderDetailSkeleton />
  }

  const isNotFound =
    detailQuery.error?.status === 404 ||
    detailQuery.error?.code === "NOT_FOUND"

  if (!order && detailQuery.error && !isNotFound) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-12 sm:px-6 md:pt-8">
        <DashboardQueryError
          title="Could not load order"
          message={detailQuery.error.message}
          onRetry={() => void detailQuery.refresh()}
          retrying={detailQuery.refreshing}
        />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-12 sm:px-6 md:pt-8">
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="no-results"
            title="Order not found"
            description="This order may have been removed or belongs to another store."
            action={
              <Button mode="secondary" href="/dashboard/orders">
                Back to orders
              </Button>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <>
      <OrderDetailView
        key={`${activeStore.id}:${order.id}`}
        order={order}
        prevOrder={prevOrder}
        nextOrder={nextOrder}
        onRequestReject={(id) => setRejectTargetId(id)}
      />
      <RejectPaymentSlipDialog
        orderId={rejectTargetId}
        orderNumber={rejectTargetId === order.id ? order.orderNumber : undefined}
        onClose={() => setRejectTargetId(null)}
      />
    </>
  )
}
