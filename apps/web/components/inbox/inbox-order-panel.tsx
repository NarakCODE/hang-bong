"use client"

import * as React from "react"
import type {
  Currency,
  InboxConversationItem,
  InboxProductItem,
} from "@hangbong/contracts"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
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
import { cn } from "@/lib/utils"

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

  const INBOX_ORDER_DRAWER_ID = "inbox-order-panel"
  const onOpenChangeRef = React.useRef(onOpenChange)
  const wasOpenRef = React.useRef(false)
  const programmaticCloseRef = React.useRef(false)

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  }, [onOpenChange])

  const shouldRenderDrawer = !isDesktopXl && open
  const drawerContent = (
    <InboxRightPaneContent
      key={paneKey}
      {...props}
      inDrawer
      onClose={() => onOpenChangeRef.current(false)}
    />
  )

  React.useEffect(() => {
    if (!shouldRenderDrawer) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(INBOX_ORDER_DRAWER_ID)
        programmaticCloseRef.current = false
      }
      return
    }

    const header = {
      title:
        props.locale === "km"
          ? "ផ្ទាំងបញ្ជាទិញ និងអតិថិជន"
          : "Order builder and customer details",
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true
      useDrawerStore.getState().openDrawer({
        id: INBOX_ORDER_DRAWER_ID,
        placement: "right",
        width: 480,
        hideHeader: true,
        header,
        content: drawerContent,
        contentClassName: "p-0 h-full",
        scrollAreaClassName: "flex flex-col",
        onClose: () => {
          wasOpenRef.current = false
          if (!programmaticCloseRef.current) {
            onOpenChangeRef.current(false)
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(INBOX_ORDER_DRAWER_ID, {
        width: 480,
        header,
        content: drawerContent,
      })
    }
  })

  React.useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(INBOX_ORDER_DRAWER_ID)
        programmaticCloseRef.current = false
      }
    }
  }, [])

  if (isDesktopXl) {
    if (!open) return null
    return (
      <aside
        aria-label={
          props.locale === "km"
            ? "ផ្ទាំងបញ្ជាទិញ និងអតិថិជន"
            : "Order builder and customer panel"
        }
        className={cn(
          "flex h-full min-h-0 flex-col bg-bg-primary",
          props.resizable
            ? "w-full"
            : "w-96 shrink-0 border-l border-border-gray"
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

  return null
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
    <div className="flex h-full min-h-0 flex-col bg-bg-primary">
      <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray px-4">
        <SegmentedToggleGroup.Root
          value={activeTab}
          onValueChange={(next) => onTabChange(next as RightPaneTab)}
          size="regular"
          aria-label={isKm ? "ទិដ្ឋភាពផ្ទាំង" : "Panel view"}
        >
          <SegmentedToggleGroup.Item value="order">
            <span
              className={cn(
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
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="customer">
            <span className={cn(isKm && "leading-relaxed")}>
              {isKm ? "អតិថិជន" : "Customer"}
            </span>
          </SegmentedToggleGroup.Item>
        </SegmentedToggleGroup.Root>

        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          aria-label={isKm ? "បិទផ្ទាំង" : "Close panel"}
          onClick={onClose}
        >
          <HugeiconsIcon
            icon={Cancel01Icon}
            strokeWidth={2}
            aria-hidden="true"
            className="size-4"
          />
        </Button>
      </div>

      {!conversation ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            size="inline"
            icon="user-plus"
            title={isKm ? "មិនទាន់ជ្រើសការសន្ទនា" : "No conversation selected"}
            description={
              isKm
                ? "ជ្រើសការសន្ទនាមួយ ដើម្បីបង្កើតការបញ្ជាទិញ ឬមើលព័ត៌មានអតិថិជន។"
                : "Select a conversation to build an order or see customer details."
            }
          />
        </div>
      ) : activeTab === "customer" ? (
        <ScrollArea className="min-h-0 flex-1">
          <CustomerContextBody
            storeId={order.storeId}
            impersonationSessionId={order.impersonationSessionId}
            conversation={conversation}
            orders={customerOrders}
            stats={customerStats}
            loading={customerContextLoading}
            locale={locale}
          />
        </ScrollArea>
      ) : !canReply ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            size="inline"
            icon="lock"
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
