"use client"

import * as React from "react"
import Link from "next/link"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  hasPlatformPermission,
  type PlatformAuditLogRecord,
} from "@/lib/admin-types"
import { formatMoney } from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";

const ACTION_BADGE_MAP: Record<
  PlatformAuditLogRecord["action"],
  { label: string; type: BadgeType }
> = {
  "store.suspend": { label: "Suspended", type: "red" },
  "store.reactivate": { label: "Reactivated", type: "green" },
  "store.entitlement": { label: "Entitlement", type: "blue" },
  "store.plan_activated": { label: "Plan activated", type: "green" },
  "store.impersonate": { label: "Impersonation", type: "amber" },
  "store.webhook_resync": { label: "Webhook sync", type: "cyan" },
  "store.logo_sync": { label: "Logo sync", type: "cyan" },
  "kyc.approved": { label: "KYC approved", type: "green" },
  "kyc.rejected": { label: "KYC rejected", type: "red" },
  "platform_qr.create": { label: "Platform QR added", type: "blue" },
  "platform_qr.update": { label: "Platform QR updated", type: "blue" },
  "platform_qr.archive": { label: "Platform QR archived", type: "amber" },
  "subscription_plan.update": { label: "Plan updated", type: "blue" },
  "subscription.payment_approved": {
    label: "Subscription approved",
    type: "green",
  },
  "subscription.payment_rejected": {
    label: "Subscription rejected",
    type: "red",
  },
  "user.approval_approved": {
    label: "Merchant authorized",
    type: "green",
  },
  "user.approval_rejected": {
    label: "Merchant rejected",
    type: "red",
  },
  "user.approval_pending": {
    label: "Marked pending",
    type: "amber",
  },
  "user.plan_assigned": {
    label: "Launch plan assigned",
    type: "blue",
  },
}

export default function AdminOverviewPage() {
  const {
    adminRole,
    stores,
    storesStatus,
    auditLogs,
    auditLogsStatus,
    pendingApprovalsCount,
    pendingKycCount,
    kycStatus,
  } = useAdmin()
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")

  const activeCount = stores.filter((s) => s.status === "active").length
  const draftCount = stores.filter((s) => s.status === "draft").length
  const suspendedCount = stores.filter((s) => s.status === "suspended").length
  const totalGmvMinor = stores.reduce((sum, s) => sum + s.gmv24hMinorUsd, 0)
  const totalOrders24h = stores.reduce((sum, s) => sum + s.orders24h, 0)
  const unhealthyWebhooks = stores.filter(
    (s) => s.status !== "suspended" && !s.webhookHealthy
  )

  const attentionStores = React.useMemo(
    () =>
      stores.filter(
        (store) =>
          store.status !== "active" ||
          !store.webhookHealthy ||
          store.kycStatus === "pending"
      ),
    [stores]
  )

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-mini-medium text-text-primary">
          Platform overview
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {canManageUsers && pendingApprovalsCount > 0 ? (
            <Button
              mode="secondary"
              size="small"
              href="/admin/approvals"
            >
              <span className="tabular-nums">
                Approvals ({pendingApprovalsCount})
              </span>
            </Button>
          ) : null}
          <Button
            mode="primary"
            size="small"
            href="/admin/stores"
            iconEnd={<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" />}
          >
            Manage stores
          </Button>
        </div>
      </div>

      <section
        aria-label="Platform metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardContent className="flex flex-col gap-1.5 p-0">
            <span className="text-body-mini-medium text-text-secondary">
              Active stores
            </span>
            {storesStatus.loading ? (
              <>
                <SkeletonText variant="text-title-small-medium" width="96px" />
                <SkeletonText variant="text-body-mini-regular" width="132px" />
              </>
            ) : storesStatus.error && stores.length === 0 ? (
              <>
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  --
                </span>
                <span className="text-body-mini-regular text-red-emphasis">
                  Unavailable
                </span>
              </>
            ) : (
              <>
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {activeCount} / {stores.length}
                </span>
                <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                  {draftCount} draft · {suspendedCount} suspended
                </span>
              </>
            )}
          </CardContent>
        </Card>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardContent className="flex flex-col gap-1.5 p-0">
            <span className="text-body-mini-medium text-text-secondary">
              24h platform GMV
            </span>
            {storesStatus.loading ? (
              <>
                <SkeletonText variant="text-title-small-medium" width="112px" />
                <SkeletonText variant="text-body-mini-regular" width="144px" />
              </>
            ) : storesStatus.error && stores.length === 0 ? (
              <>
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  --
                </span>
                <span className="text-body-mini-regular text-red-emphasis">
                  Unavailable
                </span>
              </>
            ) : (
              <>
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {formatMoney(totalGmvMinor, "USD")}
                </span>
                <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                  {totalOrders24h} paid orders across bots
                </span>
              </>
            )}
          </CardContent>
        </Card>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardContent className="flex flex-col gap-1.5 p-0">
            <span className="text-body-mini-medium text-text-secondary">
              Webhook health
            </span>
            {storesStatus.loading ? (
              <SkeletonText variant="text-title-small-medium" width="120px" />
            ) : storesStatus.error && stores.length === 0 ? (
              <div className="flex items-baseline gap-2">
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  --
                </span>
                <Badge title="Unavailable" type="red" size="small" />
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {unhealthyWebhooks.length}
                </span>
                {unhealthyWebhooks.length > 0 ? (
                  <Badge title="Degraded" type="amber" size="small" />
                ) : (
                  <Badge title="All healthy" type="green" size="small" />
                )}
              </div>
            )}
            <span className="text-body-mini-regular text-text-tertiary">
              BullMQ Telegram delivery queue
            </span>
          </CardContent>
        </Card>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardContent className="flex flex-col gap-1.5 p-0">
            <span className="text-body-mini-medium text-text-secondary">
              Pending KYC reviews
            </span>
            {kycStatus.loading ? (
              <SkeletonText variant="text-title-small-medium" width="120px" />
            ) : kycStatus.error ? (
              <div className="flex items-baseline gap-2">
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  --
                </span>
                <Badge title="Unavailable" type="red" size="small" />
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {pendingKycCount}
                </span>
                {pendingKycCount > 0 ? (
                  <Badge title="Needs review" type="amber" size="small" />
                ) : (
                  <Badge title="Queue clear" type="green" size="small" />
                )}
              </div>
            )}
            <span className="text-body-mini-regular text-text-tertiary">
              Dynamic Bakong KHQR upgrades
            </span>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader>
            <CardTitle className="text-body-regular-medium text-text-primary">
              Stores needing attention
            </CardTitle>
            <CardAction>
              <Button mode="ghost" size="small" href="/admin/stores">
                {attentionStores.length > 5
                  ? `Directory (${attentionStores.length})`
                  : "Directory"}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="min-h-40 pt-3">
            {storesStatus.loading ? (
              <SkeletonGroup
                label="Loading stores needing attention"
                className="flex flex-col divide-y divide-border-gray"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Skeleton width="36px" height="36px" className="shrink-0 rounded-full" />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <SkeletonText variant="text-body-small-medium" width="130px" />
                        <SkeletonText variant="text-body-mini-regular" width="170px" />
                      </div>
                    </div>
                    <Skeleton width="72px" height="22px" className="shrink-0 rounded-full" />
                  </div>
                ))}
              </SkeletonGroup>
            ) : storesStatus.error && stores.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-border bg-red-muted-fill px-3.5 py-3">
                <span className="text-body-small-regular text-red-emphasis">
                  {storesStatus.error}
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  secondarySurface="page"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: storesStatus.refreshing }}
                  onClick={() => void storesStatus.retry()}
                >
                  Retry
                </Button>
              </div>
            ) : attentionStores.length === 0 ? (
              <EmptyState
                size="inline"
                icon="thumbs-up"
                title="All stores healthy"
                description="No suspended stores, webhook failures, or pending KYC checks."
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                {attentionStores.slice(0, 5).map((store) => (
                  <Link
                    key={store.id}
                    href={`/admin/stores?store=${store.id}`}
                    className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 transition-none hover:bg-brand-tint-subtle"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <StoreLogo
                        src={store.logoUrl}
                        name={store.name}
                        size="md"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {store.name}
                          </span>
                          <span className="hidden truncate font-mono text-body-mini-regular text-text-tertiary sm:inline">
                            {store.botUsername}
                          </span>
                        </div>
                        <span className="truncate text-body-mini-regular text-text-secondary">
                          {store.suspendedReason ??
                            (!store.webhookHealthy
                              ? "Telegram webhook disconnected"
                              : "KYC documents awaiting review")}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        title={
                          store.status === "suspended"
                            ? "Suspended"
                            : !store.webhookHealthy
                              ? "Webhook 502"
                              : "KYC pending"
                        }
                        type={store.status === "suspended" ? "red" : "amber"}
                        size="small"
                      />
                      <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 text-text-tertiary" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader>
            <CardTitle className="text-body-regular-medium text-text-primary">
              Recent platform audit log
            </CardTitle>
            <CardAction>
              <Button mode="ghost" size="small" href="/admin/audit-logs">
                View all
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="min-h-40 pt-3">
            {auditLogsStatus.loading ? (
              <SkeletonGroup
                label="Loading recent audit log"
                className="flex flex-col divide-y divide-border-gray"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <SkeletonText variant="text-body-small-medium" width="150px" />
                      <SkeletonText variant="text-body-mini-regular" width="200px" />
                    </div>
                    <Skeleton width="72px" height="16px" className="hidden shrink-0 sm:block" />
                  </div>
                ))}
              </SkeletonGroup>
            ) : auditLogsStatus.error && auditLogs.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-border bg-red-muted-fill px-3.5 py-3">
                <span className="text-body-small-regular text-red-emphasis">
                  {auditLogsStatus.error}
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  secondarySurface="page"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: auditLogsStatus.refreshing }}
                  onClick={() => void auditLogsStatus.retry()}
                >
                  Retry
                </Button>
              </div>
            ) : auditLogs.length === 0 ? (
              <EmptyState
                size="inline"
                icon="timeline"
                title="No audit events"
                description="Platform actions will appear here chronologically."
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                {auditLogs.slice(0, 5).map((entry) => {
                  const badge = ACTION_BADGE_MAP[entry.action]
                  return (
                    <Link
                      key={entry.id}
                      href={`/admin/audit-logs?q=${encodeURIComponent(entry.requestId)}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 transition-none hover:bg-brand-tint-subtle"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {entry.storeName}
                          </span>
                          <Badge
                            title={badge.label}
                            type={badge.type}
                            size="micro"
                          />
                        </div>
                        <span className="truncate text-body-mini-regular text-text-tertiary">
                          {entry.actorEmail} · {entry.createdAt}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden font-mono text-body-mini-regular text-text-tertiary sm:inline">
                          {entry.requestId}
                        </span>
                        <HugeiconsIcon
                          icon={ArrowRight01Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3.5 text-text-tertiary"
                        />
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {!storesStatus.loading && !storesStatus.error && stores.length === 0 ? (
        <EmptyState
          size="page"
          icon="shopping"
          title="No stores registered"
          description="Merchant stores created through HangBong onboarding will appear here."
        />
      ) : null}
    </div>
  )
}
