"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { useAdmin } from "@/components/admin/admin-provider"
import type { PlatformAuditLogRecord } from "@/lib/admin-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";

type ActionFilter =
  | "all"
  | "approval"
  | "store"
  | "entitlement"
  | "impersonate"
  | "kyc"

const ACTION_BADGE_MAP: Record<
  PlatformAuditLogRecord["action"],
  { label: string; type: BadgeType }
> = {
  "store.suspend": { label: "store.suspend", type: "red" },
  "store.reactivate": { label: "store.reactivate", type: "green" },
  "store.entitlement": { label: "store.entitlement", type: "blue" },
  "store.plan_activated": { label: "store.plan_activated", type: "green" },
  "store.impersonate": { label: "store.impersonate", type: "amber" },
  "store.webhook_resync": { label: "store.webhook_resync", type: "cyan" },
  "store.logo_sync": { label: "store.logo_sync", type: "cyan" },
  "kyc.approved": { label: "kyc.approved", type: "green" },
  "kyc.rejected": { label: "kyc.rejected", type: "red" },
  "platform_qr.create": { label: "platform_qr.create", type: "blue" },
  "platform_qr.update": { label: "platform_qr.update", type: "blue" },
  "platform_qr.archive": { label: "platform_qr.archive", type: "amber" },
  "subscription_plan.update": {
    label: "subscription_plan.update",
    type: "blue",
  },
  "subscription.payment_approved": {
    label: "subscription.payment_approved",
    type: "green",
  },
  "subscription.payment_rejected": {
    label: "subscription.payment_rejected",
    type: "red",
  },
  "user.approval_approved": {
    label: "user.approval_approved",
    type: "green",
  },
  "user.approval_rejected": {
    label: "user.approval_rejected",
    type: "red",
  },
  "user.approval_pending": {
    label: "user.approval_pending",
    type: "amber",
  },
  "user.plan_assigned": {
    label: "user.plan_assigned",
    type: "blue",
  },
}

function AdminAuditLogsContent() {
  const searchParams = useSearchParams()
  const initialQuery = searchParams.get("q") ?? ""
  const { auditLogs, auditLogsStatus } = useAdmin()
  const [queryState, setQueryState] = React.useState<{
    base: string
    value: string
  } | null>(null)
  const query =
    queryState?.base === initialQuery ? queryState.value : initialQuery
  const setQuery = React.useCallback(
    (value: string) => setQueryState({ base: initialQuery, value }),
    [initialQuery]
  )
  const [actionFilter, setActionFilter] = React.useState<ActionFilter>("all")
  const [expandedState, setExpandedState] = React.useState<{
    userToggled: boolean
    id: string | null
  }>(() => ({ userToggled: false, id: auditLogs[0]?.id ?? null }))

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return auditLogs.filter((entry) => {
      if (actionFilter === "store") {
        if (
          entry.action !== "store.suspend" &&
          entry.action !== "store.reactivate" &&
          entry.action !== "store.webhook_resync" &&
          entry.action !== "store.logo_sync"
        ) {
          return false
        }
      } else if (actionFilter === "entitlement") {
        if (
          entry.action !== "store.entitlement" &&
          entry.action !== "store.plan_activated"
        ) {
          return false
        }
      } else if (actionFilter === "impersonate") {
        if (entry.action !== "store.impersonate") return false
      } else if (actionFilter === "approval") {
        if (
          !entry.action.startsWith("user.approval_") &&
          entry.action !== "user.plan_assigned"
        ) {
          return false
        }
      } else if (actionFilter === "kyc") {
        if (!entry.action.startsWith("kyc.")) return false
      }

      if (!q) return true
      return (
        entry.storeName.toLowerCase().includes(q) ||
        entry.actorEmail.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.requestId.toLowerCase().includes(q)
      )
    })
  }, [actionFilter, auditLogs, query])

  const autoMatchedId =
    query.trim() && filtered.length === 1 && filtered[0] ? filtered[0].id : null
  const expandedId = expandedState.userToggled
    ? expandedState.id
    : (autoMatchedId ?? expandedState.id)

  return (
    <div className="flex flex-1 flex-col gap-5">
      <h1 className="text-title-mini-medium text-text-primary">
        Immutable audit log
      </h1>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="w-full md:max-w-sm">
          <SearchField
            value={query}
            onValueChange={setQuery}
            placeholder="Search actor, store, action, or request ID"
            aria-label="Search audit logs"
          />
        </div>
        <Tabs.Root
          value={actionFilter}
          onValueChange={(next) => setActionFilter(next as ActionFilter)}
        >
          <Tabs.List
            aria-label="Filter audit logs by action type"
            className="border-b border-fill-quaternary"
          >
            <Tabs.Trigger value="all" className="h-9">
              All
            </Tabs.Trigger>
            <Tabs.Trigger value="approval" className="h-9">
              Approvals
            </Tabs.Trigger>
            <Tabs.Trigger value="store" className="h-9">
              Lifecycle
            </Tabs.Trigger>
            <Tabs.Trigger value="entitlement" className="h-9">
              Entitlements
            </Tabs.Trigger>
            <Tabs.Trigger value="impersonate" className="h-9">
              Impersonation
            </Tabs.Trigger>
            <Tabs.Trigger value="kyc" className="h-9">
              KYC
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
      </div>

      {auditLogsStatus.loading ? (
        <SkeletonGroup
          label="Loading audit logs"
          className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex flex-col gap-1.5">
                <Skeleton width="220px" height="16px" />
                <Skeleton width="260px" height="12px" />
              </div>
              <Skeleton width="16px" height="16px" />
            </div>
          ))}
        </SkeletonGroup>
      ) : auditLogsStatus.error && auditLogs.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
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
      ) : filtered.length === 0 ? (
        <EmptyState
          size="page"
          icon="timeline"
          title="No matching audit events"
          description="Try another filter or search query."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div
            key={`${actionFilter}:${query.trim()}`}
            className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary"
          >
            {filtered.map((entry) => {
              const isExpanded = expandedId === entry.id
              const badge = ACTION_BADGE_MAP[entry.action]
              return (
                <div key={entry.id} className="flex flex-col">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedState((prev) => ({
                        userToggled: true,
                        id:
                          (prev.userToggled ? prev.id : expandedId) === entry.id
                            ? null
                            : entry.id,
                      }))
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-start transition-none hover:bg-brand-tint-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          title={badge.label}
                          type={badge.type}
                          size="small"
                        />
                        <span className="truncate text-body-small-medium text-text-primary">
                          {entry.storeName}
                        </span>
                        <span className="hidden font-mono text-body-mini-regular text-text-tertiary sm:inline">
                          {entry.requestId}
                        </span>
                      </div>
                      <span className="truncate text-body-mini-regular text-text-secondary">
                        {entry.actorEmail} ({entry.actorRole}) · {entry.createdAt}
                      </span>
                    </div>

                    <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} aria-hidden="true" className={cn(
                                                  "size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out motion-reduce:transition-none",
                                                  isExpanded && "rotate-180"
                                                )} />
                  </button>

                  {isExpanded ? (
                    <div className="px-4 pb-4 starting:opacity-0 starting:blur-[2px] transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none">
                      <pre
                        tabIndex={0}
                        role="region"
                        aria-label="Audit log payload"
                        className="overflow-x-auto rounded-lg bg-bg-secondary p-3 font-mono text-body-mini-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {JSON.stringify(
                          {
                            id: entry.id,
                            requestId: entry.requestId,
                            actor: entry.actorEmail,
                            role: entry.actorRole,
                            storeId: entry.storeId,
                            action: entry.action,
                            metadata: entry.metadata,
                          },
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          {auditLogsStatus.error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-border bg-red-muted-fill px-3.5 py-2.5">
              <span className="text-body-mini-regular text-red-emphasis">
                {auditLogsStatus.error}
              </span>
              <Button
                type="button"
                mode="secondary"
                secondarySurface="page"
                size="micro"
                iconStart="refresh"
                loading={{ isLoading: auditLogsStatus.refreshing }}
                onClick={() => void auditLogsStatus.retry()}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {auditLogsStatus.hasMore ? (
            <div className="flex justify-center">
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart="refresh"
                loading={{ isLoading: auditLogsStatus.loadingMore }}
                onClick={() => void auditLogsStatus.loadMore()}
              >
                Load more events
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

export default function AdminAuditLogsPage() {
  return (
    <React.Suspense
      fallback={
        <SkeletonGroup
          label="Loading audit logs"
          className="flex flex-1 flex-col gap-5"
        >
          <Skeleton width="180px" height="24px" />
          <Skeleton width="100%" height="240px" className="rounded-xl" />
        </SkeletonGroup>
      }
    >
      <AdminAuditLogsContent />
    </React.Suspense>
  )
}
