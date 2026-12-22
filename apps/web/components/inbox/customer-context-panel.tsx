"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  formatMinor,
  hasStorePermission,
  type Currency,
  type InboxConversationItem,
} from "@hangbong/contracts"
import { ArrowUpRightIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { CustomerLabelsField } from "@/components/dashboard/customer-labels"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ChannelBadge } from "@/components/inbox/channel-badge"
import {
  containsKhmer,
  formatCustomerName,
  safeCustomerAvatar,
} from "@/components/inbox/inbox-utils"
import {
  useCustomerDetail,
  useCustomerLabels,
  useUpdateCustomer,
} from "@/hooks/use-customers"
import type {
  InboxCustomerOrderSummary,
  InboxCustomerStats,
} from "@/lib/api/inbox"
import type { Locale } from "@/lib/hangbong-types"
import { formatCustomerChannelIdentity } from "@/lib/inbox-state"
import { rememberSettingsReturnHref } from "@/lib/settings-navigation"
import { cn } from "@/lib/utils"

const ORDER_BADGE: Record<
  string,
  { label: string; labelKm: string; type: BadgeType }
> = {
  awaiting_verification: {
    label: "Awaiting slip",
    labelKm: "រង់ចាំបង្កាន់ដៃ",
    type: "amber",
  },
  pending_payment: { label: "Unpaid", labelKm: "មិនទាន់បង់", type: "gray" },
  paid: { label: "Paid", labelKm: "បានបង់", type: "green" },
  preparing: { label: "Preparing", labelKm: "កំពុងរៀបចំ", type: "blue" },
  shipped: { label: "Out for delivery", labelKm: "កំពុងដឹក", type: "cyan" },
  completed: { label: "Completed", labelKm: "បានបញ្ចប់", type: "green" },
  rejected: { label: "Rejected", labelKm: "បានបដិសេធ", type: "red" },
  cancelled: { label: "Cancelled", labelKm: "បានបោះបង់", type: "gray" },
  expired: { label: "Expired", labelKm: "ផុតកំណត់", type: "gray" },
}

function formatOrderDate(iso: string, locale: Locale): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString(locale === "km" ? "km-KH" : "en-US", {
    month: "short",
    day: "numeric",
  })
}

function formatSpent(usdMinor: number, khrMinor: number): string {
  const parts = [
    usdMinor > 0 ? formatMinor(usdMinor, "USD") : null,
    khrMinor > 0 ? formatMinor(khrMinor, "KHR") : null,
  ].filter(Boolean)
  return parts.join(" + ")
}

/** Saves when focus leaves, like the rest of the panel. Escape restores. */
function CustomerNotesField({
  storeId,
  customerId,
  notes,
  canEdit,
  isKm,
}: {
  storeId: string
  customerId: string
  notes: string
  canEdit: boolean
  isKm: boolean
}) {
  const id = React.useId()
  const updateCustomer = useUpdateCustomer(storeId)
  const [draft, setDraft] = React.useState<string | null>(null)

  const save = async () => {
    if (draft === null) return
    const next = draft.trim()
    if (next === notes) {
      setDraft(null)
      return
    }
    const result = await updateCustomer.mutate({
      customerId,
      patch: { notes: next || null },
    })
    if (result.ok) {
      setDraft((current) => (current === draft ? null : current))
      return
    }
    toast.error({
      heading: isKm ? "មិនអាចរក្សាទុកចំណាំបានទេ" : "Could not save note",
      description: result.message,
    })
  }

  // Closing the panel by shortcut removes the field without a blur.
  const saveRef = React.useRef(save)
  React.useEffect(() => {
    saveRef.current = save
  })
  React.useEffect(() => () => void saveRef.current(), [])

  if (!canEdit && !notes) return null

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className={cn(
          "text-body-mini-medium text-text-secondary",
          isKm && "leading-relaxed"
        )}
      >
        {isKm ? "ចំណាំ" : "Notes"}
      </label>
      <div className="-mx-2.5 rounded-md px-2.5 py-1.5 transition-none hover:bg-control-hover has-[:focus-visible]:bg-bg-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <Textarea
          id={id}
          variant="chromeless"
          size="small"
          rows={1}
          maxLength={2000}
          readOnly={!canEdit}
          value={draft ?? notes}
          placeholder={isKm ? "បន្ថែមចំណាំសម្រាប់ក្រុម" : "Add a note for your team"}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void save()}
          onKeyDown={(event) => {
            if (event.key === "Escape" && draft !== null) {
              event.stopPropagation()
              setDraft(null)
            }
          }}
        />
      </div>
    </div>
  )
}

export function CustomerContextBody({
  storeId,
  impersonationSessionId,
  conversation,
  orders,
  stats,
  loading,
  locale,
}: {
  storeId: string
  impersonationSessionId?: string
  conversation: InboxConversationItem
  orders: readonly InboxCustomerOrderSummary[]
  stats: InboxCustomerStats | null
  loading: boolean
  locale: Locale
}) {
  const isKm = locale === "km"
  const router = useRouter()
  const { role } = useHangBong()
  const { customer, customerId } = conversation
  const canView = hasStorePermission(role, "customers:view")
  const canEdit =
    !impersonationSessionId && hasStorePermission(role, "customers:edit")
  const detailQuery = useCustomerDetail(
    canView ? storeId : undefined,
    customerId,
    { impersonationSessionId }
  )
  const labelsQuery = useCustomerLabels(canView ? storeId : undefined, {
    impersonationSessionId,
  })
  const detail = detailQuery.data?.id === customerId ? detailQuery.data : null

  const name = formatCustomerName(customer)
  const phone = detail?.phone ?? customer.phone
  const identity = formatCustomerChannelIdentity(customer, conversation.channel)
  const spent = detail
    ? formatSpent(detail.totalSpentUsdMinor, detail.totalSpentKhrMinor)
    : ""

  const copyPhone = async () => {
    if (!phone) return
    try {
      await navigator.clipboard.writeText(phone)
      toast.success({ heading: isKm ? "បានចម្លងលេខ" : "Phone number copied" })
    } catch {
      toast.warning({
        heading: isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy",
      })
    }
  }

  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="flex items-center gap-3">
        <Avatar
          src={safeCustomerAvatar(
            customer.avatarUrl,
            customer.externalUserId ?? customer.telegramUserId ?? name
          )}
          fallbackText={name}
          imageAlt={name}
          size={40}
          className="rounded-full"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-1.5">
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
          {identity ? (
            <span className="truncate text-body-mini-regular text-text-tertiary">
              {identity}
            </span>
          ) : null}
        </div>
        {canView ? (
          <Button
            mode="ghost"
            size="small"
            href={`/dashboard/customers?customer=${encodeURIComponent(customerId)}`}
            iconEnd={
              <HugeiconsIcon
                icon={ArrowUpRightIcon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
          >
            {isKm ? "ប្រវត្តិរូប" : "Profile"}
          </Button>
        ) : null}
      </div>

      {phone ? (
        <div className="flex items-center justify-between gap-3">
          <span className="truncate text-body-small-regular text-text-primary tabular-nums">
            {phone}
          </span>
          <Button
            type="button"
            mode="ghost"
            size="small"
            aria-label={isKm ? "ចម្លងលេខទូរស័ព្ទ" : "Copy phone number"}
            onClick={() => void copyPhone()}
          >
            {isKm ? "ចម្លង" : "Copy"}
          </Button>
        </div>
      ) : null}

      {detail ? (
        <React.Fragment key={customerId}>
          <CustomerLabelsField
            storeId={storeId}
            customerId={customerId}
            labels={detail.labels}
            availableLabels={labelsQuery.data ?? detail.labels}
            canEdit={canEdit}
            locale={locale}
            impersonationSessionId={impersonationSessionId}
            onCreateLabel={(newName = "") => {
              rememberSettingsReturnHref(
                `/dashboard/inbox?conversation=${encodeURIComponent(conversation.id)}`
              )
              router.push(
                `/settings/labels?${new URLSearchParams({ new: newName })}`
              )
            }}
          />
          <CustomerNotesField
            storeId={storeId}
            customerId={customerId}
            notes={detail.notes ?? ""}
            canEdit={canEdit}
            isKm={isKm}
          />
        </React.Fragment>
      ) : detailQuery.loading ? (
        <div aria-hidden="true" className="flex flex-col gap-5">
          <Skeleton height="50px" />
          <Skeleton height="50px" />
        </div>
      ) : null}

      <div className="flex flex-col gap-1 border-t border-border-gray pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            className={cn(
              "text-body-small-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ការបញ្ជាទិញ" : "Orders"}
          </h2>
          {stats && stats.totalOrders > 0 ? (
            <span
              className={cn(
                "text-body-mini-regular text-text-tertiary tabular-nums",
                isKm && "leading-relaxed"
              )}
            >
              {isKm
                ? `បានបង់ ${stats.paidOrders} / ${stats.totalOrders}`
                : `${stats.paidOrders} of ${stats.totalOrders} paid`}
              {spent ? ` · ${spent}` : ""}
            </span>
          ) : null}
        </div>

        {loading && orders.length === 0 ? (
          <div className="flex flex-col gap-3 py-2">
            <SkeletonText variant="text-body-small-regular" width="85%" />
            <SkeletonText variant="text-body-small-regular" width="75%" />
          </div>
        ) : orders.length === 0 ? (
          <p
            className={cn(
              "py-1 text-body-small-regular text-text-tertiary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "មិនទាន់មានការបញ្ជាទិញទេ" : "No orders yet"}
          </p>
        ) : (
          <ul className="flex flex-col">
            {orders.map((order) => {
              const badge = ORDER_BADGE[order.status]
              return (
                <li key={order.id}>
                  <Link
                    href={`/dashboard/orders/${encodeURIComponent(order.id)}`}
                    className="-mx-2.5 flex min-h-9 items-center gap-2 rounded-md px-2.5 text-body-small-regular text-text-primary transition-none outline-none hover:bg-control-hover focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate tabular-nums">
                      {order.orderNumber}
                    </span>
                    <Badge
                      title={
                        badge
                          ? isKm
                            ? badge.labelKm
                            : badge.label
                          : order.status
                      }
                      type={badge?.type ?? "gray"}
                      size="micro"
                    />
                    <span className="ml-auto shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                      {formatOrderDate(order.createdAt, locale)}
                    </span>
                    <span className="min-w-16 shrink-0 text-right tabular-nums">
                      {formatMinor(
                        order.totalMinor,
                        order.currency as Currency
                      )}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
