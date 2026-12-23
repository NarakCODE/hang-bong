"use client"

import * as React from "react"
import type {
  Currency,
  InboxConversationItem,
  InboxProductItem,
} from "@hangbong/contracts"
import { RiCloseLine } from "@remixicon/react"

import { Drawer } from "@workspace/ui/components/base/drawer/drawer"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { cx } from "@workspace/ui/utils/cx"
import { CustomerContextBody } from "@/components/inbox/customer-context-panel"
import {
  OrderBuilder,
  type OrderBuilderProps,
} from "@/components/inbox/order-builder"
import type {
  InboxCustomerOrderSummary,
  InboxCustomerStats,
} from "@/lib/api/inbox"
import type { ProductRecord } from "@/lib/hangbong-types"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

export type RightPaneTab = "order" | "customer"

export interface InboxRightWorkspaceProps extends OrderBuilderProps {
  open: boolean
  activeTab: RightPaneTab
  onOpenChange: (open: boolean) => void
  onTabChange: (tab: RightPaneTab) => void
  canReply: boolean
  conversation: InboxConversationItem | null
  customerOrders: readonly InboxCustomerOrderSummary[]
  customerStats: InboxCustomerStats | null
  customerContextLoading: boolean
  storeProducts: readonly ProductRecord[]
  resizable?: boolean
}

export function productRecordToInboxProduct(
  product: ProductRecord,
  currency: Currency
): InboxProductItem {
  const variants = product.variants.map((v) => {
    const availableQty = Math.max(0, v.onHand - v.reserved)
    return {
      id: v.id,
      title: v.title,
      sku: v.sku,
      priceMinor: v.priceMinor,
      currency,
      stockQty: v.onHand,
      reservedQty: v.reserved,
      availableQty,
    }
  })
  const prices = variants.map((v) => v.priceMinor)
  return {
    id: product.id,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    fulfillmentType: "physical",
    active: product.active,
    imageUrl: product.imageUrl ?? null,
    currency,
    minPriceMinor: prices.length > 0 ? Math.min(...prices) : 0,
    maxPriceMinor: prices.length > 0 ? Math.max(...prices) : 0,
    totalAvailableQty: variants.reduce((sum, v) => sum + v.availableQty, 0),
    deepLink: null,
    variants,
  }
}

function subscribeDesktopXl(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const mq = window.matchMedia("(min-width: 1440px)")
  mq.addEventListener("change", callback)
  return () => mq.removeEventListener("change", callback)
}

export function useIsDesktopXl(): boolean {
  return React.useSyncExternalStore(
    subscribeDesktopXl,
    () => window.matchMedia("(min-width: 1440px)").matches,
    () => false
  )
}

export function InboxRightWorkspace(props: InboxRightWorkspaceProps) {
  const isDesktopXl = useIsDesktopXl()
  const { open, onOpenChange } = props
  // Per conversation only: saving a draft must not reset what staff is typing.
  const paneKey = props.conversation?.id ?? "none"

  if (isDesktopXl) {
    if (!open) return null
    return (
      <aside
        aria-label={
          props.locale === "km"
            ? "ផ្ទាំងបញ្ជាទិញ និងអតិថិជន"
            : "Order builder and customer panel"
        }
        className={cx(
          "flex h-full min-h-0 flex-col bg-background-full",
          props.resizable
            ? "w-full"
            : "w-96 shrink-0 border-l border-border-button-default"
        )}
      >
        <InboxRightPaneContent
          key={paneKey}
          {...props}
          onClose={() => onOpenChange(false)}
        />
      </aside>
    )
  }

  return (
    <Drawer
      isOpen={open}
      onOpenChange={onOpenChange}
      aria-label={
        props.locale === "km"
          ? "ផ្ទាំងបញ្ជាទិញ និងអតិថិជន"
          : "Order builder and customer details"
      }
      className="overflow-hidden p-0"
    >
      <InboxRightPaneContent
        key={paneKey}
        {...props}
        inDrawer
        onClose={() => onOpenChange(false)}
      />
    </Drawer>
  )
}

function InboxRightPaneContent({
  activeTab,
  onTabChange,
  onClose,
  canReply,
  conversation,
  customerOrders,
  customerStats,
  customerContextLoading,
  storeProducts,
  inDrawer = false,
  ...order
}: InboxRightWorkspaceProps & { onClose: () => void; inDrawer?: boolean }) {
  const { locale, lines, storeCurrency } = order
  const isKm = locale === "km"
  const itemCount = lines.reduce((sum, line) => sum + line.qty, 0)
  const localProducts = React.useMemo(
    () =>
      storeProducts
        .filter((product) => product.active)
        .map((product) => productRecordToInboxProduct(product, storeCurrency)),
    [storeProducts, storeCurrency]
  )

  return (
    <div className="flex h-full min-h-0 flex-col bg-background-full">
      <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-button-default px-4">
        <SegmentedControl
          aria-label={isKm ? "ទិដ្ឋភាពផ្ទាំង" : "Panel view"}
          selectedKeys={[activeTab]}
          onSelectionChange={(keys) => {
            const [next] = keys
            if (next != null)
              ((next) => onTabChange(next as RightPaneTab))(String(next))
          }}
        >
          <SegmentedControlItem id="order">
            <span
              className={cx(
                "inline-flex items-center gap-1.5",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ការបញ្ជាទិញ" : "Order"}
              {itemCount > 0 ? (
                <span className="min-w-[2ch] text-center text-text-tertiary tabular-nums">
                  {itemCount}
                </span>
              ) : null}
            </span>
          </SegmentedControlItem>
          <SegmentedControlItem id="customer">
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm ? "អតិថិជន" : "Customer"}
            </span>
          </SegmentedControlItem>
        </SegmentedControl>

        <IconButton
          icon={RiCloseLine}
          type="button"
          aria-label={isKm ? "បិទផ្ទាំង" : "Close panel"}
          onClick={onClose}
        />
      </div>

      {!conversation ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            figure="no-files"
            size="inline"
            title={isKm ? "មិនទាន់ជ្រើសការសន្ទនា" : "No conversation selected"}
            description={
              isKm
                ? "ជ្រើសការសន្ទនាមួយ ដើម្បីបង្កើតការបញ្ជាទិញ ឬមើលព័ត៌មានអតិថិជន។"
                : "Select a conversation to build an order or see customer details."
            }
          />
        </div>
      ) : activeTab === "customer" ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <CustomerContextBody
            storeId={order.storeId}
            impersonationSessionId={order.impersonationSessionId}
            conversation={conversation}
            orders={customerOrders}
            stats={customerStats}
            loading={customerContextLoading}
            locale={locale}
          />
        </div>
      ) : !canReply ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            figure="no-files"
            size="inline"
            title={isKm ? "មើលបានតែប៉ុណ្ណោះ" : "Read-only inbox access"}
            description={
              isKm
                ? "ត្រូវការសិទ្ធិឆ្លើយសារ ដើម្បីបង្កើតការបញ្ជាទិញ។"
                : "You need permission to reply in the inbox to create orders."
            }
          />
        </div>
      ) : (
        <OrderBuilder
          {...order}
          conversation={conversation}
          localProducts={localProducts}
          inDrawer={inDrawer}
        />
      )}
    </div>
  )
}
