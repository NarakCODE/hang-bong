"use client"

import * as React from "react"
import { RiRefreshLine } from "@remixicon/react"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Checkbox } from "@workspace/ui/components/base/checkbox/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { toast } from "@/lib/toast"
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
import { chipColor, type ChipTone } from "@/lib/chip-color"

function checkTone(value: string | undefined): ChipTone {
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

  const events = React.useMemo(() => outboxQuery.data ?? [], [outboxQuery.data])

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

  const handleRequeue = async (mode: "selected" | "store" | "batch") => {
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
        toast.warning(result.message)
        return
      }
      setSelectedIds(new Set())
      setBatchConfirmOpen(false)
      await invalidateAfterRequeue()
      toast.success(
        `Requeued ${result.data.count} ${result.data.count === 1 ? "event" : "events"}`,
        {
          description: "Worker outbox dispatcher will retry delivery shortly.",
        }
      )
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
    MIN_ATTEMPTS_OPTIONS.find((opt) => opt.value === minAttemptsFilter)
      ?.label ?? "Any attempts"

  return (
    <>
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-title-1-medium text-text-primary">
            System & outbox
          </h1>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={healthQuery.isFetching || outboxQuery.refreshing}
            type="button"
            onClick={handleRefreshAll}
          >
            Refresh
          </LoadingButton>
        </div>

        <section
          aria-label="Service and worker readiness"
          className="grid gap-4 lg:grid-cols-2"
        >
          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-headline-medium text-text-primary">
                API readiness
              </h2>
              <div className="flex items-center gap-2">
                {health ? (
                  <span className="text-body-2-regular text-text-tertiary tabular-nums">
                    {health.api.latencyMs} ms
                  </span>
                ) : null}
                {healthQuery.isPending ? (
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "68px", height: "20px" }}
                  />
                ) : healthQuery.isError ? (
                  <Chip variant="caption" color="rose">
                    Probe failed
                  </Chip>
                ) : (
                  <Chip
                    variant="caption"
                    color={
                      health?.api.ok
                        ? "lime"
                        : health?.api.reachable
                          ? "yellow"
                          : "rose"
                    }
                  >
                    {health?.api.ok
                      ? "Healthy"
                      : health?.api.reachable
                        ? "Degraded"
                        : "Unreachable"}
                  </Chip>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4 pt-3">
              {healthQuery.isPending ? (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Loading API readiness"
                  className="flex flex-col gap-2"
                >
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "100%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "100%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "80%" }}
                  />
                </div>
              ) : healthQuery.isError ? (
                <div className="rounded-lg bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary">
                  {healthQuery.error instanceof Error
                    ? healthQuery.error.message
                    : "Could not probe API readiness."}
                </div>
              ) : (
                <>
                  <dl className="divide-y divide-separator-border text-body-regular">
                    <div className="flex items-center justify-between gap-2 py-2 first:pt-0">
                      <dt className="text-text-secondary">Database</dt>
                      <dd>
                        <Chip
                          variant="caption"
                          color={chipColor(checkTone(health?.api.checks?.db))}
                        >
                          {health?.api.checks?.db ?? "—"}
                        </Chip>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="text-text-secondary">Redis</dt>
                      <dd>
                        <Chip
                          variant="caption"
                          color={chipColor(
                            checkTone(health?.api.checks?.redis)
                          )}
                        >
                          {health?.api.checks?.redis ?? "—"}
                        </Chip>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2 last:pb-0">
                      <dt className="text-text-secondary">
                        Realtime subscriber
                      </dt>
                      <dd>
                        <Chip
                          variant="caption"
                          color={chipColor(
                            checkTone(health?.api.checks?.realtimeSubscriber)
                          )}
                        >
                          {health?.api.checks?.realtimeSubscriber ?? "—"}
                        </Chip>
                      </dd>
                    </div>
                  </dl>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border-button-default pt-3 text-body-2-regular sm:grid-cols-4">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Connected clients</dt>
                      <dd className="text-body-medium text-text-primary tabular-nums">
                        {health?.api.realtime
                          ? health.api.realtime.connectedClients
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Active channels</dt>
                      <dd className="text-body-medium text-text-primary tabular-nums">
                        {health?.api.realtime
                          ? health.api.realtime.activeChannels
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Uptime</dt>
                      <dd className="text-body-medium text-text-primary tabular-nums">
                        {health?.api.process
                          ? formatUptime(health.api.process.uptimeSeconds)
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">RSS / heap</dt>
                      <dd className="text-body-medium text-text-primary tabular-nums">
                        {health?.api.process
                          ? `${formatMb(health.api.process.rssBytes)} / ${formatMb(health.api.process.heapUsedBytes)}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  {health?.api.error ? (
                    <div className="rounded-lg bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary">
                      {health.api.error}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-headline-medium text-text-primary">
                Worker readiness
              </h2>
              <div className="flex items-center gap-2">
                {health ? (
                  <span className="text-body-2-regular text-text-tertiary tabular-nums">
                    {health.worker.latencyMs} ms
                  </span>
                ) : null}
                {healthQuery.isPending ? (
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "68px", height: "20px" }}
                  />
                ) : healthQuery.isError ? (
                  <Chip variant="caption" color="rose">
                    Probe failed
                  </Chip>
                ) : (
                  <Chip
                    variant="caption"
                    color={
                      health?.worker.ok
                        ? "lime"
                        : health?.worker.reachable
                          ? "yellow"
                          : "rose"
                    }
                  >
                    {health?.worker.ok
                      ? "Healthy"
                      : health?.worker.reachable
                        ? "Degraded"
                        : "Unreachable"}
                  </Chip>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4 pt-3">
              {healthQuery.isPending ? (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Loading worker readiness"
                  className="flex flex-col gap-2"
                >
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "100%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "100%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "80%" }}
                  />
                </div>
              ) : healthQuery.isError ? (
                <div className="rounded-lg bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary">
                  Could not probe worker readiness.
                </div>
              ) : (
                <>
                  <dl className="divide-y divide-separator-border text-body-regular">
                    <div className="flex items-center justify-between gap-2 py-2 first:pt-0">
                      <dt className="text-text-secondary">Reachability</dt>
                      <dd>
                        <Chip
                          variant="caption"
                          color={health?.worker.reachable ? "lime" : "rose"}
                        >
                          {health?.worker.reachable
                            ? "Reachable"
                            : "Unreachable"}
                        </Chip>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="text-text-secondary">Database</dt>
                      <dd>
                        <Chip
                          variant="caption"
                          color={chipColor(
                            checkTone(health?.worker.checks?.db)
                          )}
                        >
                          {health?.worker.checks?.db ?? "—"}
                        </Chip>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2 last:pb-0">
                      <dt className="text-text-secondary">Redis</dt>
                      <dd>
                        <Chip
                          variant="caption"
                          color={chipColor(
                            checkTone(health?.worker.checks?.redis)
                          )}
                        >
                          {health?.worker.checks?.redis ?? "—"}
                        </Chip>
                      </dd>
                    </div>
                  </dl>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border-button-default pt-3 text-body-2-regular">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">Uptime</dt>
                      <dd className="text-body-medium text-text-primary tabular-nums">
                        {health?.worker.process
                          ? formatUptime(health.worker.process.uptimeSeconds)
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-text-tertiary">RSS / heap</dt>
                      <dd className="text-body-medium text-text-primary tabular-nums">
                        {health?.worker.process
                          ? `${formatMb(health.worker.process.rssBytes)} / ${formatMb(health.worker.process.heapUsedBytes)}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  {health?.worker.error ? (
                    <div className="rounded-lg bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary">
                      {health.worker.error}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </section>

        <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-headline-medium text-text-primary">
                Outbox dead-letter queue
              </h2>
              <Chip
                variant="caption"
                color={events.length > 0 ? "yellow" : "lime"}
                className="min-w-6 justify-center tabular-nums"
              >
                {events.length}
              </Chip>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                aria-label={`${activeStoreFilterLabel} — filter by store`}
                className="max-w-48 min-w-32"
                selectedKey={storeFilter}
                onSelectionChange={(key) => {
                  const next = String(key)
                  setStoreFilter(next)
                  setSelectedIds(new Set())
                }}
              >
                <SelectItem id="">All stores</SelectItem>
                {stores.map((store) => (
                  <SelectItem id={store.id} key={store.id}>
                    <span className="truncate">{store.name}</span>
                  </SelectItem>
                ))}
              </Select>

              <Select
                size="sm"
                aria-label={`${activeAttemptsLabel} — minimum attempts`}
                className="min-w-32"
                selectedKey={minAttemptsFilter}
                onSelectionChange={(key) => {
                  const next = String(key)
                  setMinAttemptsFilter(next)
                  setSelectedIds(new Set())
                }}
              >
                {MIN_ATTEMPTS_OPTIONS.map((option) => (
                  <SelectItem
                    id={option.value}
                    key={option.value || "any"}
                    textValue={option.label}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-4 pt-4">
            {canRequeue && events.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-button-default pb-3">
                <span className="text-body-2-regular text-text-secondary tabular-nums">
                  {visibleSelectedIds.size > 0
                    ? `${visibleSelectedIds.size} selected`
                    : `${events.length} failed ${events.length === 1 ? "event" : "events"} shown`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {visibleSelectedIds.size > 0 ? (
                    <LoadingButton
                      size="small"
                      isLoading={requeueMode === "selected"}
                      type="button"
                      disabled={Boolean(requeueMode)}
                      onClick={() => void handleRequeue("selected")}
                    >
                      Requeue selected ({visibleSelectedIds.size})
                    </LoadingButton>
                  ) : null}
                  {storeFilter ? (
                    <LoadingButton
                      variant="secondary"
                      size="small"
                      isLoading={requeueMode === "store"}
                      type="button"
                      disabled={Boolean(requeueMode)}
                      onClick={() => void handleRequeue("store")}
                    >
                      Requeue filtered store
                    </LoadingButton>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    disabled={Boolean(requeueMode)}
                    onClick={() => setBatchConfirmOpen(true)}
                    className="text-text-error-primary hover:bg-status-rose-background"
                  >
                    Requeue batch (50)
                  </Button>
                </div>
              </div>
            ) : null}

            {outboxQuery.loading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading dead-letter outbox events"
                className="flex flex-col divide-y divide-separator-border"
              >
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "180px" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "120px" }}
                    />
                  </div>
                ))}
              </div>
            ) : outboxQuery.error && events.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-status-rose-background px-3.5 py-2.5">
                <span className="text-body-regular text-text-error-primary">
                  {outboxQuery.error.message}
                </span>
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={outboxQuery.refreshing}
                  type="button"
                  onClick={() => void outboxQuery.refresh()}
                >
                  Retry
                </LoadingButton>
              </div>
            ) : events.length === 0 ? (
              <EmptyState
                figure="no-usage"
                size="inline"
                title="No dead-letter events"
                description="All outbound and background outbox events are delivering normally."
              />
            ) : (
              <>
                <div className="flex flex-col divide-y divide-separator-border sm:hidden">
                  {events.map((item) => {
                    const isChecked = visibleSelectedIds.has(item.id)
                    const storeLabel =
                      storeNameById.get(item.storeId) ??
                      item.storeId.slice(0, 8)
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            {canRequeue ? (
                              <Checkbox
                                isSelected={isChecked}
                                aria-label={`Select outbox event ${item.eventType}`}
                                onChange={(checked) =>
                                  toggleRow(item.id, checked)
                                }
                              />
                            ) : null}
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate font-mono text-body-medium text-text-primary">
                                {item.eventType}
                              </span>
                              <span className="truncate text-body-2-regular text-text-secondary">
                                {storeLabel}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 text-body-2-medium text-status-yellow-text tabular-nums">
                            {item.attempts}/{item.maxAttempts}
                          </span>
                        </div>
                        {item.lastError ? (
                          <p className="truncate text-body-2-regular text-text-error-primary">
                            {item.lastError}
                          </p>
                        ) : null}
                        <span className="text-caption-1-regular text-text-tertiary tabular-nums">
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
                  className="hidden overflow-x-auto focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none sm:block"
                >
                  <Table
                    aria-label="Dead-letter outbox table"
                    className="w-full min-w-170 table-fixed"
                  >
                    <TableHeader>
                      {canRequeue ? (
                        <TableColumn className="w-10">
                          <Checkbox
                            isSelected={allSelected}
                            isIndeterminate={someSelected}
                            aria-label="Select all dead-letter events"
                            onChange={toggleSelectAll}
                            slot={null}
                          />
                        </TableColumn>
                      ) : null}
                      <TableColumn isRowHeader className="w-48">
                        Event type
                      </TableColumn>
                      <TableColumn className="w-40">Store</TableColumn>
                      <TableColumn className="w-24 text-end">
                        Attempts
                      </TableColumn>
                      <TableColumn className="w-64">Last error</TableColumn>
                      <TableColumn className="w-36 text-end">
                        Created
                      </TableColumn>
                    </TableHeader>
                    <TableBody>
                      {events.map((item) => {
                        const isChecked = visibleSelectedIds.has(item.id)
                        const storeLabel =
                          storeNameById.get(item.storeId) ??
                          item.storeId.slice(0, 8)
                        return (
                          <TableRow
                            key={item.id}
                            id={item.id}
                            className="cursor-pointer hover:bg-background-secondary-default"
                          >
                            {canRequeue ? (
                              <TableCell>
                                <Checkbox
                                  isSelected={isChecked}
                                  aria-label={`Select outbox event ${item.eventType}`}
                                  onChange={(checked) =>
                                    toggleRow(item.id, checked)
                                  }
                                  slot={null}
                                />
                              </TableCell>
                            ) : null}
                            <TableCell>
                              <span
                                title={item.eventType}
                                className="block truncate font-mono text-body-2-medium text-text-primary"
                              >
                                {item.eventType}
                              </span>
                            </TableCell>
                            <TableCell>
                              <span
                                title={storeLabel}
                                className="block truncate text-body-regular text-text-primary"
                              >
                                {storeLabel}
                              </span>
                            </TableCell>
                            <TableCell className="text-end text-status-yellow-text tabular-nums">
                              {item.attempts}/{item.maxAttempts}
                            </TableCell>
                            <TableCell>
                              <span
                                title={item.lastError ?? undefined}
                                className="block truncate text-body-2-regular text-text-secondary"
                              >
                                {item.lastError || "—"}
                              </span>
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {formatTimestamp(item.createdAt)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        variant="danger"
        isOpen={batchConfirmOpen}
        onOpenChange={(open) => {
          if (requeueMode !== "batch") setBatchConfirmOpen(open)
        }}
        title="Requeue 50 dead-letter events?"
        description="Moves up to 50 dead-letter outbox events across all stores back to pending delivery and writes an audit log entry."
        confirmLabel="Requeue batch (50)"
        isLoading={requeueMode === "batch"}
        onConfirm={() => void handleRequeue("batch")}
      />
    </>
  )
}
