"use client"

import * as React from "react"
import Link from "next/link"
import type { InboxConversationItem } from "@hangbong/contracts"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { ChannelBadge } from "@/components/inbox/channel-badge"
import {
  containsKhmer,
  formatCustomerName,
  safeCustomerAvatar,
} from "@/components/inbox/inbox-utils"
import type {
  InboxCustomerOrderSummary,
  InboxCustomerStats,
} from "@/lib/api/inbox"
import { formatMoney, type Currency, type Locale } from "@/lib/hangbong-types"
import { formatCustomerChannelIdentity } from "@/lib/inbox-state"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRightIcon } from "@hugeicons/core-free-icons";

const ORDER_BADGE: Record<string, { label: string; type: BadgeType }> = {
  awaiting_verification: { label: "Awaiting slip", type: "amber" },
  pending_payment: { label: "Pending QR", type: "gray" },
  paid: { label: "Paid", type: "green" },
  preparing: { label: "Preparing", type: "blue" },
  shipped: { label: "Out for delivery", type: "cyan" },
  completed: { label: "Completed", type: "green" },
  rejected: { label: "Rejected", type: "red" },
  cancelled: { label: "Cancelled", type: "gray" },
  expired: { label: "Expired", type: "gray" },
}

function formatOrderDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })
}

export interface CustomerContextContentProps {
  conversation: InboxConversationItem | null
  orders: readonly InboxCustomerOrderSummary[]
  stats: InboxCustomerStats | null
  loading: boolean
  currency: Currency
  locale: Locale
  onNavigateOrder?: () => void
}

export function CustomerContextBody({
  conversation,
  orders,
  stats,
  loading,
  currency,
  locale,
  onNavigateOrder,
}: CustomerContextContentProps) {
  if (!conversation) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="inline"
          icon="user-plus"
          title="No customer selected"
          description="Select a conversation to view customer profile and order history."
        />
      </div>
    )
  }

  const name = formatCustomerName(conversation.customer)
  const channelIdentity = formatCustomerChannelIdentity(
    conversation.customer,
    conversation.channel
  )
  const avatarSeed =
    conversation.customer.externalUserId ??
    conversation.customer.telegramUserId ??
    name
  const langLabel = conversation.customer.languageCode
    ? conversation.customer.languageCode.toUpperCase()
    : "Unknown"

  return (
    <div className="flex flex-col gap-5 px-4 py-5">
      <div className="flex items-center gap-3">
        <Avatar
          src={safeCustomerAvatar(conversation.customer.avatarUrl, avatarSeed)}
          fallbackText={name}
          imageAlt={name}
          size={44}
          className="rounded-full"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "truncate text-body-regular-medium text-text-primary",
                containsKhmer(name) && "leading-relaxed"
              )}
            >
              {name}
            </span>
            <ChannelBadge channel={conversation.channel} locale={locale} />
          </div>
          {channelIdentity ? (
            <span className="truncate font-mono text-body-mini-regular text-text-tertiary tabular-nums">
              {channelIdentity}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2 text-body-mini-regular">
        {conversation.customer.phone ? (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-text-tertiary">
              {locale === "km" ? "ទូរស័ព្ទ" : "Phone"}
            </span>
            <span className="font-mono text-text-primary tabular-nums">
              {conversation.customer.phone}
            </span>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-text-tertiary">
            {locale === "km" ? "ភាសា" : "Language"}
          </span>
          <span className="text-text-primary">{langLabel}</span>
        </div>
        <div className="pt-1">
          <Link
            href={`/dashboard/customers?customer=${encodeURIComponent(conversation.customerId)}`}
            onClick={onNavigateOrder}
            className="inline-flex items-center gap-1 text-body-mini-medium text-text-link hover:underline"
          >
            <span>
              {locale === "km" ? "មើលព័ត៌មានអតិថិជន" : "Manage customer profile"}
            </span>
            <HugeiconsIcon
              icon={ArrowUpRightIcon}
              strokeWidth={2}
              aria-hidden="true"
              className="size-3.5"
            />
          </Link>
        </div>
      </div>

      {loading && !stats ? (
        <div className="grid grid-cols-3 gap-2">
          <Skeleton height="56px" />
          <Skeleton height="56px" />
          <Skeleton height="56px" />
        </div>
      ) : (
        <div className="grid grid-cols-3 divide-x divide-border-gray rounded-xl bg-bg-secondary py-3.5">
          <div className="flex min-w-0 flex-col gap-1 px-3">
            <span className="text-body-micro-regular text-text-tertiary">
              {locale === "km" ? "ការបញ្ជាទិញ" : "Orders"}
            </span>
            <span className="text-body-regular-medium text-text-primary tabular-nums">
              {stats?.totalOrders ?? 0}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-1 px-3">
            <span className="text-body-micro-regular text-text-tertiary">
              {locale === "km" ? "បានបង់" : "Paid"}
            </span>
            <span className="text-body-regular-medium text-text-primary tabular-nums">
              {stats?.paidOrders ?? 0}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-1 px-3">
            <span className="text-body-micro-regular text-text-tertiary">
              {locale === "km" ? "សរុប" : "Spent"}
            </span>
            <span className="truncate text-body-regular-medium text-text-primary tabular-nums">
              {formatMoney(stats?.totalSpentMinor ?? 0, currency)}
            </span>
          </div>
        </div>
      )}

      <Separator />

      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2
            className={cn(
              "text-body-small-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ការបញ្ជាទិញថ្មីៗ" : "Recent orders"}
          </h2>
          <span className="min-w-[2ch] text-right text-body-mini-regular text-text-tertiary tabular-nums">
            {orders.length}
          </span>
        </div>

        {loading && orders.length === 0 ? (
          <div className="flex flex-col gap-2.5 py-2">
            <SkeletonText variant="text-body-small-regular" width="85%" />
            <SkeletonText variant="text-body-small-regular" width="75%" />
          </div>
        ) : orders.length === 0 ? (
          <p className="py-2 text-body-mini-regular text-text-tertiary">
            No orders placed by this customer yet.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-border-gray">
            {orders.map((order) => {
              const badge = ORDER_BADGE[order.status] ?? {
                label: order.status,
                type: "gray" as const,
              }
              return (
                <Link
                  key={order.id}
                  href={`/dashboard/orders/${encodeURIComponent(order.id)}`}
                  onClick={onNavigateOrder}
                  className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2.5 transition-none hover:bg-brand-tint-subtle"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-body-small-medium text-text-primary tabular-nums">
                        #{order.orderNumber}
                      </span>
                      <Badge
                        title={badge.label}
                        type={badge.type}
                        size="micro"
                      />
                    </div>
                    <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                      {formatOrderDate(order.createdAt)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-body-small-medium text-text-primary tabular-nums">
                      {formatMoney(order.totalMinor, currency)}
                    </span>
                    <HugeiconsIcon icon={ArrowUpRightIcon} strokeWidth={2} aria-hidden="true" className="size-3.5 text-text-tertiary" />
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

const CUSTOMER_CONTEXT_DRAWER_ID = "inbox-customer-context"

export function CustomerContextSheet({
  open,
  onOpenChange,
  ...props
}: CustomerContextContentProps & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const onOpenChangeRef = React.useRef(onOpenChange)
  const wasOpenRef = React.useRef(false)
  const programmaticCloseRef = React.useRef(false)

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  }, [onOpenChange])

  const header = {
    title: props.locale === "km" ? "ព័ត៌មានអតិថិជន" : "Customer details",
    showCloseButton: true,
  }

  const content = (
    <CustomerContextBody
      {...props}
      onNavigateOrder={() => onOpenChangeRef.current(false)}
    />
  )

  const footer = {
    customRenderer: ({ closeDrawer }: { closeDrawer: () => void }) => (
      <div className="flex justify-end gap-2 border-t border-fill-quaternary p-4">
        <Button type="button" mode="secondary" onClick={closeDrawer}>
          Close
        </Button>
      </div>
    ),
  }

  React.useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(CUSTOMER_CONTEXT_DRAWER_ID)
        programmaticCloseRef.current = false
      }
      return
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true
      useDrawerStore.getState().openDrawer({
        id: CUSTOMER_CONTEXT_DRAWER_ID,
        placement: "right",
        width: 800,
        header,
        content,
        footer,
        contentClassName: "p-0",
        onClose: () => {
          wasOpenRef.current = false
          if (!programmaticCloseRef.current) {
            onOpenChangeRef.current(false)
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(CUSTOMER_CONTEXT_DRAWER_ID, {
        width: 800,
        header,
        content,
        footer,
      })
    }
  })

  React.useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(CUSTOMER_CONTEXT_DRAWER_ID)
        programmaticCloseRef.current = false
      }
    }
  }, [])

  return null
}
