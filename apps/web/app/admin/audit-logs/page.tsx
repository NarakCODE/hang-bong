"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { RiArrowDownSLine, RiRefreshLine } from "@remixicon/react"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { useAdmin } from "@/components/admin/admin-provider"
import { useAuditLogs, useCursorQueryStatus } from "@/hooks"
import {
  AUDIT_ACTION_OPTIONS,
  getAuditActionMeta,
} from "@/lib/admin-audit-meta"
import { mapApiAuditLogToAdmin } from "@/lib/api/mappers"
import { chipColor } from "@/lib/chip-color"

type DateRangeFilter = "7d" | "30d" | "all"

const SEARCH_DEBOUNCE_MS = 250

const DATE_RANGE_OPTIONS: { value: DateRangeFilter; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
]

function resolveFromIso(range: DateRangeFilter): string | undefined {
  if (range === "all") return undefined
  const days = range === "7d" ? 7 : 30
  const date = new Date(Date.now() - days * 86_400_000)
  date.setUTCHours(0, 0, 0, 0)
  return date.toISOString()
}

function AdminAuditLogsContent() {
  const searchParams = useSearchParams()
  const initialQuery = searchParams.get("q") ?? ""
  const { principalId, adminRole, impersonation, stores } = useAdmin()

  const [queryInput, setQueryInput] = React.useState(initialQuery)
  const [debouncedQuery, setDebouncedQuery] = React.useState(
    initialQuery.trim()
  )
  const [actionFilter, setActionFilter] = React.useState("")
  const [storeFilter, setStoreFilter] = React.useState("")
  const [dateRange, setDateRange] = React.useState<DateRangeFilter>("30d")

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim())
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [queryInput])

  const fromIso = React.useMemo(() => resolveFromIso(dateRange), [dateRange])

  const auditLogsQuery = useAuditLogs({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
    q: debouncedQuery || undefined,
    action: actionFilter || undefined,
    storeId: storeFilter || undefined,
    from: fromIso,
    limit: 100,
  })
  const auditLogsStatus = useCursorQueryStatus(auditLogsQuery)

  const storeNameMap = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const store of stores) {
      map.set(store.id, store.name)
    }
    return map
  }, [stores])

  const entries = React.useMemo(
    () =>
      auditLogsQuery.items.map((entry) =>
        mapApiAuditLogToAdmin(entry, storeNameMap, adminRole)
      ),
    [adminRole, auditLogsQuery.items, storeNameMap]
  )

  const [expandedState, setExpandedState] = React.useState<{
    userToggled: boolean
    id: string | null
  }>(() => ({ userToggled: false, id: null }))

  const autoMatchedId =
    debouncedQuery && entries.length === 1 && entries[0] ? entries[0].id : null
  const expandedId = expandedState.userToggled
    ? expandedState.id
    : (autoMatchedId ?? expandedState.id)

  const activeActionLabel = actionFilter
    ? getAuditActionMeta(actionFilter).label
    : "All actions"
  const activeStoreLabel = storeFilter
    ? (storeNameMap.get(storeFilter) ?? storeFilter.slice(0, 8))
    : "All stores"
  const activeDateLabel =
    DATE_RANGE_OPTIONS.find((item) => item.value === dateRange)?.label ??
    "All time"

  const hasActiveFilters = Boolean(
    debouncedQuery || actionFilter || storeFilter || dateRange !== "30d"
  )

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title-1-medium text-text-primary">
          Immutable audit log
        </h1>
        <LoadingButton
          variant="secondary"
          size="small"
          leadingIcon={RiRefreshLine}
          isLoading={
            auditLogsStatus.refreshing && !auditLogsQuery.isPlaceholderData
          }
          type="button"
          onClick={() => void auditLogsQuery.refresh()}
        >
          Refresh
        </LoadingButton>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="w-full lg:max-w-sm">
          <SearchField
            value={queryInput}
            onChange={setQueryInput}
            placeholder="Search actor, action, target, or request ID"
            aria-label="Search audit logs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={`${activeActionLabel} — filter by action`}
            className="max-w-52 min-w-36"
            selectedKey={actionFilter}
            onSelectionChange={(key) => setActionFilter(String(key))}
          >
            <SelectItem id="">All actions</SelectItem>
            {AUDIT_ACTION_OPTIONS.map((action) => (
              <SelectItem id={action} key={action}>
                <span className="truncate font-mono text-body-2-regular">
                  {action}
                </span>
              </SelectItem>
            ))}
          </Select>

          <Select
            aria-label={`${activeStoreLabel} — filter by store`}
            className="max-w-44 min-w-32"
            selectedKey={storeFilter}
            onSelectionChange={(key) => setStoreFilter(String(key))}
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
            aria-label={`${activeDateLabel} — date range`}
            className="min-w-28"
            selectedKey={dateRange}
            onSelectionChange={(key) => {
              const next = String(key)
              setDateRange(next as DateRangeFilter)
            }}
          >
            {DATE_RANGE_OPTIONS.map((option) => (
              <SelectItem
                id={option.value}
                key={option.value}
                textValue={option.label}
              >
                {option.label}
              </SelectItem>
            ))}
          </Select>

          {hasActiveFilters ? (
            <Button
              variant="secondary"
              size="small"
              type="button"
              onClick={() => {
                setQueryInput("")
                setDebouncedQuery("")
                setActionFilter("")
                setStoreFilter("")
                setDateRange("30d")
              }}
            >
              Reset
            </Button>
          ) : null}
        </div>
      </div>

      {auditLogsStatus.loading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading audit logs"
          className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex flex-col gap-1.5">
                <Skeleton style={{ width: "220px", height: "16px" }} />
                <Skeleton style={{ width: "260px", height: "12px" }} />
              </div>
              <Skeleton style={{ width: "16px", height: "16px" }} />
            </div>
          ))}
        </div>
      ) : auditLogsStatus.error && entries.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-status-rose-background px-4 py-3">
          <span className="text-body-regular text-text-error-primary">
            {auditLogsStatus.error}
          </span>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={auditLogsStatus.refreshing}
            type="button"
            onClick={() => void auditLogsStatus.retry()}
          >
            Retry
          </LoadingButton>
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          figure="no-usage"
          size="page"
          title="No matching audit events"
          description="Try another filter, date range, or search query."
        />
      ) : (
        <div
          aria-busy={auditLogsQuery.isPlaceholderData}
          className={cx(
            "flex flex-col gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            auditLogsQuery.isPlaceholderData && "opacity-60"
          )}
        >
          <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full">
            {entries.map((entry) => {
              const isExpanded = expandedId === entry.id
              const meta = getAuditActionMeta(entry.action)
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
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-start transition-none hover:bg-background-secondary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip variant="caption" color={chipColor(meta.type)}>
                          {meta.label}
                        </Chip>
                        <span className="truncate text-body-medium text-text-primary">
                          {entry.storeName}
                        </span>
                        <span className="hidden font-mono text-body-2-regular text-text-tertiary sm:inline">
                          {entry.requestId}
                        </span>
                      </div>
                      <span className="truncate text-body-2-regular text-text-secondary">
                        {entry.actorEmail} ({entry.actorRole}) ·{" "}
                        {entry.createdAt}
                      </span>
                    </div>

                    <RiArrowDownSLine
                      aria-hidden="true"
                      className={cx(
                        "size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out motion-reduce:transition-none",
                        isExpanded && "rotate-180"
                      )}
                    />
                  </button>

                  {isExpanded ? (
                    <div className="px-4 pb-4 transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none starting:opacity-0 starting:blur-xs">
                      <pre
                        tabIndex={0}
                        role="region"
                        aria-label="Audit log payload"
                        className="overflow-x-auto rounded-lg bg-background-secondary-default p-3 font-mono text-body-2-regular text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-transparent bg-status-rose-background px-3.5 py-2.5">
              <span className="text-body-2-regular text-text-error-primary">
                {auditLogsStatus.error}
              </span>
              <LoadingButton
                variant="secondary"
                size="xs"
                leadingIcon={RiRefreshLine}
                isLoading={auditLogsStatus.refreshing}
                type="button"
                onClick={() => void auditLogsStatus.retry()}
              >
                Retry
              </LoadingButton>
            </div>
          ) : null}

          {auditLogsStatus.hasMore ? (
            <div className="flex justify-center">
              <LoadingButton
                variant="secondary"
                size="small"
                leadingIcon={RiRefreshLine}
                isLoading={auditLogsStatus.loadingMore}
                type="button"
                onClick={() => void auditLogsStatus.loadMore()}
              >
                Load more events
              </LoadingButton>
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
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading audit logs"
          className="flex flex-1 flex-col gap-5"
        >
          <Skeleton style={{ width: "180px", height: "24px" }} />
          <Skeleton
            className="rounded-xl"
            style={{ width: "100%", height: "240px" }}
          />
        </div>
      }
    >
      <AdminAuditLogsContent />
    </React.Suspense>
  )
}
