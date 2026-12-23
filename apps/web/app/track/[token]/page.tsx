import { cache } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { formatMinor } from "@hangbong/contracts"
import {
  RiBox3Line,
  RiCheckLine,
  RiExternalLinkLine,
  RiTimeLine,
  RiTruckLine,
} from "@remixicon/react"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { StoreLogo } from "@/components/brand/store-logo"
import { fetchPublicOrderTracking } from "@/lib/api/growth"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { BoardUIScope } from "@/components/ui/boardui-scope"
import { ButtonNextLink } from "@/components/ui/links"

const getCachedTracking = cache((token: string) =>
  fetchPublicOrderTracking(token)
)

const STATUS_BADGE: Record<string, { label: string; type: ChipTone }> = {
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
      <BoardUIScope>
        <main className="flex min-h-dvh w-full flex-col items-center justify-start bg-background-full px-4 py-10">
          <div className="w-full max-w-md rounded-3xl border border-border-button-default bg-background-full p-6">
            <EmptyState
              figure="no-results"
              size="section"
              title="Order link unavailable"
              description={loaded.message}
            />
          </div>
        </main>
      </BoardUIScope>
    )
  }

  const order = loaded.data
  const badge = STATUS_BADGE[order.status] ?? {
    label: order.status.replaceAll("_", " "),
    type: "gray" as ChipTone,
  }
  const supportHref = order.store.supportHandle
    ? `https://t.me/${order.store.supportHandle.replace(/^@/, "")}`
    : null

  return (
    <BoardUIScope>
      <main className="flex min-h-dvh w-full flex-col items-center bg-background-full px-4 py-8">
        <div className="w-full max-w-lg space-y-4">
          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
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
                  <p className="text-body-regular text-text-secondary tabular-nums">
                    Order {order.orderNumber}
                  </p>
                </div>
              </div>
              <Chip variant="caption" color={chipColor(badge.type)}>
                {badge.label}
              </Chip>
            </div>

            <div
              role="separator"
              className="my-4 h-px w-full shrink-0 bg-separator-border"
            />

            <div className="grid grid-cols-2 gap-3 text-body-regular">
              <div>
                <p className="text-body-2-regular text-text-tertiary">Placed</p>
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
                <p className="text-body-2-regular text-text-tertiary">Total</p>
                <p className="mt-0.5 text-body-medium text-text-primary tabular-nums">
                  {order.totalLabel}
                </p>
              </div>
            </div>

            {order.deliveryProviderName || order.trackingNumber ? (
              <div className="mt-4 rounded-xl bg-background-secondary-default p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-body-regular text-text-primary">
                    <RiTruckLine
                      className="size-4 text-text-secondary"
                      aria-hidden="true"
                    />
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
                      className="inline-flex items-center gap-1 text-body-medium text-accent-600 hover:underline"
                    >
                      Track
                      <RiExternalLinkLine
                        className="size-3.5"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
            <h2 className="text-headline-medium text-text-primary">
              Order items
            </h2>
            <div className="mt-3 divide-y divide-separator-border">
              {order.items.map((item, idx) => (
                <div
                  key={`${item.name}-${idx}`}
                  className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-body-regular text-text-primary">
                      {item.name}
                    </p>
                    <p className="text-body-2-regular text-text-secondary">
                      {item.variantTitle} · Qty {item.quantity}
                    </p>
                  </div>
                  <span className="shrink-0 text-body-regular text-text-primary tabular-nums">
                    {formatMinor(item.lineTotalMinor, order.currency)}
                  </span>
                </div>
              ))}
            </div>

            <div
              role="separator"
              className="my-4 h-px w-full shrink-0 bg-separator-border"
            />

            <div className="space-y-1.5 text-body-regular">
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

          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
            <h2 className="text-headline-medium text-text-primary">
              Status history
            </h2>
            <div className="mt-3 space-y-3">
              {order.timeline.length > 0 ? (
                order.timeline.map((step, idx) => {
                  const isLatest = idx === order.timeline.length - 1
                  const meta = STATUS_BADGE[step.status]
                  return (
                    <div
                      key={`${step.status}-${idx}`}
                      className="flex items-start gap-2.5"
                    >
                      {isLatest ? (
                        <RiCheckLine
                          className="mt-0.5 size-4 shrink-0 text-accent-600"
                          aria-hidden="true"
                        />
                      ) : (
                        <RiTimeLine
                          className="mt-0.5 size-4 shrink-0 text-text-tertiary"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                        <span className="text-body-regular text-text-primary">
                          {meta?.label ?? step.status.replaceAll("_", " ")}
                        </span>
                        <span className="text-body-2-regular text-text-secondary tabular-nums">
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
                <div className="flex items-center gap-2 text-body-regular text-text-secondary">
                  <RiBox3Line className="size-4" aria-hidden="true" />
                  <span>Order recorded</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ButtonNextLink
              variant="secondary"
              size="small"
              href={`/s/${encodeURIComponent(order.store.slug)}`}
            >
              Visit store
            </ButtonNextLink>
            {supportHref ? (
              <ButtonNextLink
                variant="secondary"
                size="small"
                href={supportHref}
              >
                Message support
              </ButtonNextLink>
            ) : null}
          </div>
        </div>
      </main>
    </BoardUIScope>
  )
}
