import { cache } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import {
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  PackageIcon,
  TruckIcon,
} from "lucide-react"

import { formatMinor } from "@hangbong/contracts"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Separator } from "@workspace/ui/components/ui/separator"
import { StoreLogo } from "@/components/brand/store-logo"
import { fetchPublicOrderTracking } from "@/lib/api/growth"

const getCachedTracking = cache((token: string) =>
  fetchPublicOrderTracking(token)
)

const STATUS_BADGE: Record<string, { label: string; type: BadgeType }> = {
  pending_payment: { label: "Awaiting payment", type: "amber" },
  awaiting_verification: { label: "Verifying slip", type: "blue" },
  partially_paid: { label: "Deposit paid", type: "blue" },
  paid: { label: "Paid", type: "green" },
  preparing: { label: "Preparing", type: "blue" },
  shipped: { label: "Shipped", type: "blue" },
  completed: { label: "Completed", type: "green" },
  cancelled: { label: "Cancelled", type: "gray" },
  rejected: { label: "Payment rejected", type: "red" },
  expired: { label: "Expired", type: "gray" },
  refunded: { label: "Refunded", type: "gray" },
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const loaded = await getCachedTracking(token)
  if (!loaded.ok) {
    return { title: "Order tracking" }
  }
  return {
    title: `Order ${loaded.data.orderNumber} — ${loaded.data.store.name}`,
    description: `Live order status for ${loaded.data.orderNumber}`,
  }
}

export default async function PublicOrderTrackingPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const loaded = await getCachedTracking(token)

  if (!loaded.ok) {
    return (
      <main className="flex min-h-dvh w-full flex-col items-center justify-start bg-bg-base px-4 py-10">
        <div className="w-full max-w-md rounded-xl border border-border-gray bg-bg-primary p-6 shadow-none">
          <EmptyState
            size="section"
            icon="warning"
            title="Order link unavailable"
            description={loaded.message}
          />
        </div>
      </main>
    )
  }

  const order = loaded.data
  const badge = STATUS_BADGE[order.status] ?? {
    label: order.status.replaceAll("_", " "),
    type: "neutral" as BadgeType,
  }
  const supportHref = order.store.supportHandle
    ? `https://t.me/${order.store.supportHandle.replace(/^@/, "")}`
    : null

  return (
    <main className="flex min-h-dvh w-full flex-col items-center bg-bg-base px-4 py-8">
      <div className="w-full max-w-lg space-y-4">
        <div className="rounded-xl border border-border-gray bg-bg-primary p-5 shadow-none">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <StoreLogo
                name={order.store.name}
                src={order.store.logoUrl}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-body-medium text-text-primary">
                  {order.store.name}
                </p>
                <p className="text-body-s text-text-secondary tabular-nums">
                  Order {order.orderNumber}
                </p>
              </div>
            </div>
            <Badge title={badge.label} type={badge.type} size="small" />
          </div>

          <Separator className="my-4" />

          <div className="grid grid-cols-2 gap-3 text-body-s">
            <div>
              <p className="text-text-secondary">Placed</p>
              <p className="mt-0.5 text-text-primary tabular-nums">
                {new Date(order.createdAt).toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
            <div className="text-right">
              <p className="text-text-secondary">Total</p>
              <p className="mt-0.5 text-body-medium text-text-primary tabular-nums">
                {order.totalLabel}
              </p>
            </div>
          </div>

          {order.deliveryProviderName || order.trackingNumber ? (
            <div className="mt-4 rounded-lg border border-border-gray bg-bg-secondary p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-body-s text-text-primary">
                  <TruckIcon className="size-4 text-text-secondary" aria-hidden="true" />
                  <span>
                    {order.deliveryProviderName || "Delivery carrier"}
                    {order.trackingNumber ? ` · ${order.trackingNumber}` : ""}
                  </span>
                </div>
                {order.trackingUrl ? (
                  <Link
                    href={order.trackingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-body-small-medium text-blue-emphasis hover:underline"
                  >
                    Track
                    <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-border-gray bg-bg-primary p-5 shadow-none">
          <h2 className="text-body-medium text-text-primary">Order items</h2>
          <div className="mt-3 divide-y divide-border-gray">
            {order.items.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-body-s text-text-primary">
                    {item.name}
                  </p>
                  <p className="text-body-xs text-text-secondary">
                    {item.variantTitle} · Qty {item.quantity}
                  </p>
                </div>
                <span className="shrink-0 text-body-s text-text-primary tabular-nums">
                  {formatMinor(item.lineTotalMinor, order.currency)}
                </span>
              </div>
            ))}
          </div>

          <Separator className="my-4" />

          <div className="space-y-1.5 text-body-s">
            <div className="flex justify-between text-text-secondary">
              <span>Subtotal</span>
              <span className="tabular-nums">
                {formatMinor(order.subtotalMinor, order.currency)}
              </span>
            </div>
            {order.deliveryFeeMinor > 0 ? (
              <div className="flex justify-between text-text-secondary">
                <span>Delivery</span>
                <span className="tabular-nums">
                  {formatMinor(order.deliveryFeeMinor, order.currency)}
                </span>
              </div>
            ) : null}
            {order.discountMinor > 0 ? (
              <div className="flex justify-between text-text-secondary">
                <span>Discount</span>
                <span className="tabular-nums">
                  -{formatMinor(order.discountMinor, order.currency)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between pt-1 text-body-medium text-text-primary">
              <span>Total</span>
              <span className="tabular-nums">{order.totalLabel}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border-gray bg-bg-primary p-5 shadow-none">
          <h2 className="text-body-medium text-text-primary">Status history</h2>
          <div className="mt-3 space-y-3">
            {order.timeline.length > 0 ? (
              order.timeline.map((step, idx) => {
                const isLatest = idx === order.timeline.length - 1
                const meta = STATUS_BADGE[step.status]
                return (
                  <div key={`${step.status}-${idx}`} className="flex items-start gap-2.5">
                    {isLatest ? (
                      <CheckIcon
                        className="mt-0.5 size-4 shrink-0 text-blue-emphasis"
                        aria-hidden="true"
                      />
                    ) : (
                      <ClockIcon
                        className="mt-0.5 size-4 shrink-0 text-text-tertiary"
                        aria-hidden="true"
                      />
                    )}
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <span className="text-body-s text-text-primary">
                        {meta?.label ?? step.status.replaceAll("_", " ")}
                      </span>
                      <span className="text-body-xs text-text-secondary tabular-nums">
                        {new Date(step.at).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>
                )
              })
            ) : (
              <div className="flex items-center gap-2 text-body-s text-text-secondary">
                <PackageIcon className="size-4" aria-hidden="true" />
                <span>Order recorded</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            mode="secondary"
            href={`/s/${encodeURIComponent(order.store.slug)}`}
          >
            Visit store
          </Button>
          {supportHref ? (
            <Button mode="ghost" href={supportHref}>
              Message support
            </Button>
          ) : null}
        </div>
      </div>
    </main>
  )
}
