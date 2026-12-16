"use client"

import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { RepeatIcon } from "@hugeicons/core-free-icons"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { useAdmin } from "@/components/admin/admin-provider"
import {
  runServerAction,
  useAdminDeadLetterOutbox,
  useAdminSystemHealth,
} from "@/hooks"
import { requeueAdminDeadLetterOutbox } from "@/lib/api/admin"
import { hasPlatformPermission } from "@/lib/admin-types"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { createAdminScope } from "@/lib/query/scope"

function checkTone(value: string | undefined): BadgeType {
  if (!value) return "gray"
  if (value === "ok" || value === "ready" || value === "idle") return "green"
  if (value === "connecting" || value === "skipped") return "amber"
  return "red"
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function formatMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const MIN_ATTEMPTS_OPTIONS = [
  { value: "", label: "Any attempts" },
  { value: "3", label: ">= 3 attempts" },
  { value: "5", label: ">= 5 attempts" },
] as const

export default function AdminSystemPage() {
  const { principalId, adminRole, impersonation, stores } = useAdmin()
  const queryClient = useAppQueryClient()
  const canRequeue = hasPlatformPermission(adminRole, "stores:suspend")

  const adminScope = React.useMemo(
    () =>
      createAdminScope({
        principalId,
        impersonationSessionId: impersonation?.id,
      }),
    [impersonation?.id, principalId]
  )

  const [storeFilter, setStoreFilter] = React.useState("")
  const [minAttemptsFilter, setMinAttemptsFilter] = React.useState("")
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [requeueMode, setRequeueMode] = React.useState<
    "selected" | "store" | "batch" | null
  >(null)
  const [batchConfirmOpen, setBatchConfirmOpen] = React.useState(false)

  const healthQuery = useAdminSystemHealth({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
  })

  const outboxQuery = useAdminDeadLetterOutbox({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
    storeId: storeFilter || undefined,
    minAttempts: minAttemptsFilter ? Number(minAttemptsFilter) : undefined,
    limit: 50,
  })

  const storeNameById = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const store of stores) {
      map.set(store.id, store.name)
    }
    return map
  }, [stores])

  const events = React.useMemo(
    () => outboxQuery.data ?? [],
    [outboxQuery.data]
  )

  const visibleSelectedIds = React.useMemo(() => {
    const visibleSet = new Set(events.map((item) => item.id))
    const next = new Set<string>()
    for (const id of selectedIds) {
      if (visibleSet.has(id)) next.add(id)
    }
    return next
  }, [events, selectedIds])

  const allSelected =
    events.length > 0 && visibleSelectedIds.size === events.length
  const someSelected =
    visibleSelectedIds.size > 0 && visibleSelectedIds.size < events.length

  const toggleSelectAll = (checked: boolean | "indeterminate") => {
    if (checked === true) {
      setSelectedIds(new Set(events.map((item) => item.id)))
    } else {
      setSelectedIds(new Set())
    }
  }

  const toggleRow = (id: string, checked: boolean | "indeterminate") => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked === true) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const invalidateAfterRequeue = async () => {
    if (!principalId) return
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.adminScope(adminScope), "dead-letter-outbox"],
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.adminOverview(adminScope),
      }),
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.adminScope(adminScope), "audit-logs"],
      }),
    ])
  }

  const handleRequeue = async (
    mode: "selected" | "store" | "batch"
  ) => {
    if (!canRequeue || requeueMode) return
    const payload =
      mode === "selected"
        ? { ids: Array.from(visibleSelectedIds) }
        : mode === "store"
          ? { storeId: storeFilter, limit: 50 }
          : { includeAll: true, limit: 50 }

    if (mode === "selected" && (!payload.ids || payload.ids.length === 0)) {
      return
    }
    if (mode === "store" && !storeFilter) {
      return
    }

    setRequeueMode(mode)
    try {
      const result = await runServerAction(() =>
        requeueAdminDeadLetterOutbox(payload)
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setSelectedIds(new Set())
      setBatchConfirmOpen(false)
      await invalidateAfterRequeue()
      toast.success({
        heading: `Requeued ${result.data.count} ${result.data.count === 1 ? "event" : "events"}`,
        description: "Worker outbox dispatcher will retry delivery shortly.",
      })
    } finally {
      setRequeueMode(null)
    }
  }

  const handleRefreshAll = () => {
    void healthQuery.refetch()
    void outboxQuery.refresh()
  }

  const health = healthQuery.data ?? null
  const activeStoreFilterLabel = storeFilter
    ? (storeNameById.get(storeFilter) ?? storeFilter.slice(0, 8))
    : "All stores"
  const activeAttemptsLabel =
    MIN_ATTEMPTS_OPTIONS.find((opt) => opt.value === minAttemptsFilter)?.label ??
    "Any attempts"

  return (
    <>
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-title-mini-medium text-text-primary">
            System & outbox
          </h1>
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart={
              <HugeiconsIcon
                icon={RepeatIcon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
            loading={{
              isLoading: healthQuery.isFetching || outboxQuery.refreshing,
            }}
            onClick={handleRefreshAll}
          >
            Refresh
          </Button>
        </div>

        <section
          aria-label="Service and worker readiness"
          className="grid gap-4 lg:grid-cols-2"
        >
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader className="flex items-center justify-between gap-2">
              <CardTitle className="text-body-regular-medium text-text-primary">
                API readiness
              </CardTitle>
              <div className="flex items-center gap-2">
                {health ? (
                  <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                    {health.api.latencyMs} ms
                  </span>
                ) : null}
                {healthQuery.isPending ? (
                  <Skeleton width="68px" height="20px" className="rounded-full" />
                ) : healthQuery.isError ? (
                  <Badge title="Probe failed" type="red" size="micro" />
                ) : (
                  <Badge
                    title={
                      health?.api.ok
                        ? "Healthy"
                        : health?.api.reachable
                          ? "Degraded"
                          : "Unreachable"
                    }
                    type={
                      health?.api.ok
                        ? "green"
                        : health?.api.reachable
                          ? "amber"
                          : "red"
                    }
                    size="micro"
                  />
                )}
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-4 pt-3">
              {healthQuery.isPending ? (
                <SkeletonGroup
                  label="Loading API readiness"
                  className="flex flex-col gap-2"
                >
                  <SkeletonText variant="text-body-small-regular" width="100%" />
                  <SkeletonText variant="text-body-small-regular" width="100%" />
                  <SkeletonText variant="text-body-small-regular" width="80%" />
                </SkeletonGroup>
              ) : healthQuery.isError ? (
                <div className="rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis">
                  {healthQuery.error instanceof Error
                    ? healthQuery.error.message
                    : "Could not probe API readiness."}
                </div>
              ) : (
                <>
                  <dl className="divide-y divide-border-gray text-body-small-regular">
                    <div className="flex items-center justify-between gap-2 py-2 first:pt-0">
                      <dt className="text-text-secondary">Database</dt>
                      <dd>
                        <Badge
                          title={health?.api.checks?.db ?? "—"}
                          type={checkTone(health?.api.checks?.db)}
                          size="micro"
                        />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="text-text-secondary">Redis</dt>
                      <dd>
                        <Badge
                          title={health?.api.checks?.redis ?? "—"}
                          type={checkTone(health?.api.checks?.redis)}
                          size="micro"
                        />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2 last:pb-0">
                      <dt className="text-text-secondary">
                        Realtime subscriber
                      </dt>
                      <dd>
                        <Badge
                          title={health?.api.checks?.realtimeSubscriber ?? "—"}
                          type={checkTone(health?.api.checks?.realtimeSubscriber)}
                          size="micro"
                        />
                      </dd>
                    </div>
                  </dl>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border-gray pt-3 text-body-mini-regular sm:grid-cols-4">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Connected clients</dt>
                      <dd className="text-body-small-medium text-text-primary tabular-nums">
                        {health?.api.realtime
                          ? health.api.realtime.connectedClients
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Active channels</dt>
                      <dd className="text-body-small-medium text-text-primary tabular-nums">
                        {health?.api.realtime
                          ? health.api.realtime.activeChannels
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Uptime</dt>
                      <dd className="text-body-small-medium text-text-primary tabular-nums">
                        {health?.api.process
                          ? formatUptime(health.api.process.uptimeSeconds)
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">RSS / heap</dt>
                      <dd className="text-body-small-medium text-text-primary tabular-nums">
                        {health?.api.process
                          ? `${formatMb(health.api.process.rssBytes)} / ${formatMb(health.api.process.heapUsedBytes)}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  {health?.api.error ? (
                    <div className="rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis">
                      {health.api.error}
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader className="flex items-center justify-between gap-2">
              <CardTitle className="text-body-regular-medium text-text-primary">
                Worker readiness
              </CardTitle>
              <div className="flex items-center gap-2">
                {health ? (
                  <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                    {health.worker.latencyMs} ms
                  </span>
                ) : null}
                {healthQuery.isPending ? (
                  <Skeleton width="68px" height="20px" className="rounded-full" />
                ) : healthQuery.isError ? (
                  <Badge title="Probe failed" type="red" size="micro" />
                ) : (
                  <Badge
                    title={
                      health?.worker.ok
                        ? "Healthy"
                        : health?.worker.reachable
                          ? "Degraded"
                          : "Unreachable"
                    }
                    type={
                      health?.worker.ok
                        ? "green"
                        : health?.worker.reachable
                          ? "amber"
                          : "red"
                    }
                    size="micro"
                  />
                )}
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-4 pt-3">
              {healthQuery.isPending ? (
                <SkeletonGroup
                  label="Loading worker readiness"
                  className="flex flex-col gap-2"
                >
                  <SkeletonText variant="text-body-small-regular" width="100%" />
                  <SkeletonText variant="text-body-small-regular" width="100%" />
                  <SkeletonText variant="text-body-small-regular" width="80%" />
                </SkeletonGroup>
              ) : healthQuery.isError ? (
                <div className="rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis">
                  Could not probe worker readiness.
                </div>
              ) : (
                <>
                  <dl className="divide-y divide-border-gray text-body-small-regular">
                    <div className="flex items-center justify-between gap-2 py-2 first:pt-0">
                      <dt className="text-text-secondary">Reachability</dt>
                      <dd>
                        <Badge
                          title={
                            health?.worker.reachable
                              ? "Reachable"
                              : "Unreachable"
                          }
                          type={health?.worker.reachable ? "green" : "red"}
                          size="micro"
                        />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="text-text-secondary">Database</dt>
                      <dd>
                        <Badge
                          title={health?.worker.checks?.db ?? "—"}
                          type={checkTone(health?.worker.checks?.db)}
                          size="micro"
                        />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2 last:pb-0">
                      <dt className="text-text-secondary">Redis</dt>
                      <dd>
                        <Badge
                          title={health?.worker.checks?.redis ?? "—"}
                          type={checkTone(health?.worker.checks?.redis)}
                          size="micro"
                        />
                      </dd>
                    </div>
                  </dl>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border-gray pt-3 text-body-mini-regular">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Uptime</dt>
                      <dd className="text-body-small-medium text-text-primary tabular-nums">
                        {health?.worker.process
                          ? formatUptime(health.worker.process.uptimeSeconds)
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">RSS / heap</dt>
                      <dd className="text-body-small-medium text-text-primary tabular-nums">
                        {health?.worker.process
                          ? `${formatMb(health.worker.process.rssBytes)} / ${formatMb(health.worker.process.heapUsedBytes)}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  {health?.worker.error ? (
                    <div className="rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis">
                      {health.worker.error}
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </section>

        <Card
          padding="md"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <CardTitle className="text-body-regular-medium text-text-primary">
                Outbox dead-letter queue
              </CardTitle>
              <Badge
                title={events.length}
                type={events.length > 0 ? "amber" : "green"}
                size="micro"
                className="min-w-6 justify-center tabular-nums"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Dropdown.Root>
                <Dropdown.Trigger
                  mode="secondary"
                  size="small"
                  buttonWithChevron
                  aria-label={`${activeStoreFilterLabel} — filter by store`}
                  className="max-w-48 min-w-32"
                >
                  <span className="truncate">{activeStoreFilterLabel}</span>
                </Dropdown.Trigger>
                <Dropdown.Content
                  align="end"
                  className="max-h-64 w-56 overflow-y-auto"
                >
                  <Dropdown.RadioGroup
                    value={storeFilter}
                    onValueChange={(next) => {
                      setStoreFilter(next)
                      setSelectedIds(new Set())
                    }}
                  >
                    <Dropdown.RadioItem value="" className="transition-none">
                      All stores
                    </Dropdown.RadioItem>
                    {stores.map((store) => (
                      <Dropdown.RadioItem
                        key={store.id}
                        value={store.id}
                        className="transition-none"
                      >
                        <span className="truncate">{store.name}</span>
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>

              <Dropdown.Root>
                <Dropdown.Trigger
                  mode="secondary"
                  size="small"
                  buttonWithChevron
                  aria-label={`${activeAttemptsLabel} — minimum attempts`}
                  className="min-w-32"
                >
                  {activeAttemptsLabel}
                </Dropdown.Trigger>
                <Dropdown.Content align="end" className="min-w-36">
                  <Dropdown.RadioGroup
                    value={minAttemptsFilter}
                    onValueChange={(next) => {
                      setMinAttemptsFilter(next)
                      setSelectedIds(new Set())
                    }}
                  >
                    {MIN_ATTEMPTS_OPTIONS.map((option) => (
                      <Dropdown.RadioItem
                        key={option.value || "any"}
                        value={option.value}
                        className="transition-none"
                      >
                        {option.label}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 pt-4">
            {canRequeue && events.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-gray pb-3">
                <span className="text-body-mini-regular text-text-secondary tabular-nums">
                  {visibleSelectedIds.size > 0
                    ? `${visibleSelectedIds.size} selected`
                    : `${events.length} failed ${events.length === 1 ? "event" : "events"} shown`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {visibleSelectedIds.size > 0 ? (
                    <Button
                      type="button"
                      mode="primary"
                      size="small"
                      disabled={Boolean(requeueMode)}
                      loading={{ isLoading: requeueMode === "selected" }}
                      onClick={() => void handleRequeue("selected")}
                    >
                      Requeue selected ({visibleSelectedIds.size})
                    </Button>
                  ) : null}
                  {storeFilter ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      disabled={Boolean(requeueMode)}
                      loading={{ isLoading: requeueMode === "store" }}
                      onClick={() => void handleRequeue("store")}
                    >
                      Requeue filtered store
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    disabled={Boolean(requeueMode)}
                    onClick={() => setBatchConfirmOpen(true)}
                    className="text-red-emphasis hover:bg-red-muted-fill"
                  >
                    Requeue batch (50)
                  </Button>
                </div>
              </div>
            ) : null}

            {outboxQuery.loading ? (
              <SkeletonGroup
                label="Loading dead-letter outbox events"
                className="flex flex-col divide-y divide-border-gray"
              >
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <SkeletonText variant="text-body-small-medium" width="180px" />
                    <SkeletonText variant="text-body-mini-regular" width="120px" />
                  </div>
                ))}
              </SkeletonGroup>
            ) : outboxQuery.error && events.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-muted-fill px-3.5 py-2.5">
                <span className="text-body-small-regular text-red-emphasis">
                  {outboxQuery.error.message}
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  secondarySurface="page"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: outboxQuery.refreshing }}
                  onClick={() => void outboxQuery.refresh()}
                >
                  Retry
                </Button>
              </div>
            ) : events.length === 0 ? (
              <EmptyState
                size="inline"
                icon="thumbs-up"
                title="No dead-letter events"
                description="All outbound and background outbox events are delivering normally."
              />
            ) : (
              <>
                <div className="flex flex-col divide-y divide-border-gray sm:hidden">
                  {events.map((item) => {
                    const isChecked = visibleSelectedIds.has(item.id)
                    const storeLabel =
                      storeNameById.get(item.storeId) ?? item.storeId.slice(0, 8)
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            {canRequeue ? (
                              <Checkbox
                                disablePadding
                                checked={isChecked}
                                aria-label={`Select outbox event ${item.eventType}`}
                                onCheckedChange={(checked) =>
                                  toggleRow(item.id, checked)
                                }
                              />
                            ) : null}
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate font-mono text-body-small-medium text-text-primary">
                                {item.eventType}
                              </span>
                              <span className="truncate text-body-mini-regular text-text-secondary">
                                {storeLabel}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 text-body-mini-medium text-amber-emphasis tabular-nums">
                            {item.attempts}/{item.maxAttempts}
                          </span>
                        </div>
                        {item.lastError ? (
                          <p className="truncate text-body-mini-regular text-red-emphasis">
                            {item.lastError}
                          </p>
                        ) : null}
                        <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                          {formatTimestamp(item.createdAt)}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Dead-letter outbox table"
                  className="hidden overflow-x-auto focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:block"
                >
                  <table className="w-full min-w-170 table-fixed border-collapse text-start">
                    <colgroup>
                      {canRequeue ? <col className="w-10" /> : null}
                      <col className="w-48" />
                      <col className="w-40" />
                      <col className="w-24" />
                      <col className="w-64" />
                      <col className="w-36" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                        {canRequeue ? (
                          <th className="px-3 py-2.5 font-medium">
                            <Checkbox
                              disablePadding
                              checked={allSelected}
                              indeterminate={someSelected}
                              aria-label="Select all dead-letter events"
                              onCheckedChange={toggleSelectAll}
                            />
                          </th>
                        ) : null}
                        <th className="px-3 py-2.5 font-medium">Event type</th>
                        <th className="px-3 py-2.5 font-medium">Store</th>
                        <th className="px-3 py-2.5 text-end font-medium">
                          Attempts
                        </th>
                        <th className="px-3 py-2.5 font-medium">Last error</th>
                        <th className="px-3 py-2.5 text-end font-medium">
                          Created
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {events.map((item) => {
                        const isChecked = visibleSelectedIds.has(item.id)
                        const storeLabel =
                          storeNameById.get(item.storeId) ??
                          item.storeId.slice(0, 8)
                        return (
                          <tr
                            key={item.id}
                            className="transition-none hover:bg-brand-tint-subtle"
                          >
                            {canRequeue ? (
                              <td className="px-3 py-2.5">
                                <Checkbox
                                  disablePadding
                                  checked={isChecked}
                                  aria-label={`Select outbox event ${item.eventType}`}
                                  onCheckedChange={(checked) =>
                                    toggleRow(item.id, checked)
                                  }
                                />
                              </td>
                            ) : null}
                            <td className="px-3 py-2.5">
                              <span
                                title={item.eventType}
                                className="block truncate font-mono text-body-mini-medium text-text-primary"
                              >
                                {item.eventType}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                title={storeLabel}
                                className="block truncate text-body-small-regular text-text-primary"
                              >
                                {storeLabel}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-end text-body-mini-medium text-amber-emphasis tabular-nums">
                              {item.attempts}/{item.maxAttempts}
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                title={item.lastError ?? undefined}
                                className="block truncate text-body-mini-regular text-text-secondary"
                              >
                                {item.lastError || "—"}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-end text-body-mini-regular text-text-tertiary tabular-nums">
                              {formatTimestamp(item.createdAt)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={batchConfirmOpen}
        onOpenChange={(open) => {
          if (requeueMode !== "batch") setBatchConfirmOpen(open)
        }}
        variant="destructive"
        title="Requeue 50 dead-letter events?"
        description="Moves up to 50 dead-letter outbox events across all stores back to pending delivery and writes an audit log entry."
        confirmText="Requeue batch (50)"
        isLoading={requeueMode === "batch"}
        onConfirm={() => void handleRequeue("batch")}
      />
    </>
  )
}
