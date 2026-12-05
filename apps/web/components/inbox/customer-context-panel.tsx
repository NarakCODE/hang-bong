"use client"

import * as React from "react"
import Link from "next/link"
import type { InboxConversationItem } from "@hangbong/contracts"
import { ArrowUpRightIcon, GlobeIcon, PhoneIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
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
import {
  formatChannelProviderLabel,
  formatCustomerChannelIdentity,
} from "@/lib/inbox-state"
import { cn } from "@/lib/utils"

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
  const channelLabel = formatChannelProviderLabel(conversation.channel, locale)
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
    <div className="flex flex-col gap-5 p-4">
      <div className="flex items-center gap-3">
        <Avatar
          src={safeCustomerAvatar(conversation.customer.avatarUrl, avatarSeed)}
          fallbackText={name}
          imageAlt={name}
          size={44}
          className="rounded-full"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "truncate text-body-regular-medium text-text-primary",
                containsKhmer(name) && "leading-relaxed"
              )}
            >
              {name}
            </span>
            <Badge
              title={channelLabel}
              type={conversation.channel === "messenger" ? "cyan" : "blue"}
              size="micro"
            />
          </div>
          {channelIdentity ? (
            <span className="truncate font-mono text-body-mini-regular text-text-tertiary tabular-nums">
              {channelIdentity}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2 text-body-mini-regular text-text-secondary">
        {conversation.customer.phone ? (
          <div className="flex items-center gap-2">
            <PhoneIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-text-tertiary"
            />
            <span className="font-mono tabular-nums">
              {conversation.customer.phone}
            </span>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <GlobeIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-text-tertiary"
          />
          <span>
            {locale === "km" ? "ភាសា" : "Language"} {langLabel}
          </span>
        </div>
      </div>

      <Separator />

      {loading && !stats ? (
        <div className="grid grid-cols-3 gap-2">
          <Skeleton className="h-12 rounded-lg" />
          <Skeleton className="h-12 rounded-lg" />
          <Skeleton className="h-12 rounded-lg" />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-bg-secondary p-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-micro-regular text-text-tertiary">
              {locale === "km" ? "ការបញ្ជាទិញ" : "Orders"}
            </span>
            <span className="text-body-small-medium text-text-primary tabular-nums">
              {stats?.totalOrders ?? 0}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-micro-regular text-text-tertiary">
              {locale === "km" ? "បានបង់" : "Paid"}
            </span>
            <span className="text-body-small-medium text-text-primary tabular-nums">
              {stats?.paidOrders ?? 0}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body-micro-regular text-text-tertiary">
              {locale === "km" ? "សរុប" : "Spent"}
            </span>
            <span className="truncate text-body-small-medium text-text-primary tabular-nums">
              {formatMoney(stats?.totalSpentMinor ?? 0, currency)}
            </span>
          </div>
        </div>
      )}

      <Separator />

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2
            className={cn(
              "text-body-small-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ការបញ្ជាទិញថ្មីៗ" : "Recent orders"}
          </h2>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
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
                  href={`/dashboard/orders?order=${order.id}`}
                  onClick={onNavigateOrder}
                  className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2.5 transition-none hover:bg-control-hover/60"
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
                    <ArrowUpRightIcon
                      aria-hidden="true"
                      className="size-3.5 text-text-tertiary"
                    />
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

export function CustomerContextSheet({
  open,
  onOpenChange,
  ...props
}: CustomerContextContentProps & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-sm"
      >
        <SheetHeader className="shrink-0 border-b border-border-gray px-4 py-3.5">
          <SheetTitle
            className={cn(
              "text-title-mini-medium text-text-primary",
              props.locale === "km" && "leading-relaxed"
            )}
          >
            {props.locale === "km" ? "ព័ត៌មានអតិថិជន" : "Customer details"}
          </SheetTitle>
          <SheetDescription
            className={cn(
              "text-body-mini-regular text-text-secondary",
              props.locale === "km" && "leading-relaxed"
            )}
          >
            {props.locale === "km"
              ? "ព័ត៌មានអតិថិជន និងការបញ្ជាទិញថ្មីៗ"
              : "Channel profile and recent store orders."}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CustomerContextBody
            {...props}
            onNavigateOrder={() => onOpenChange(false)}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}
