"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowDown01Icon, RepeatIcon } from "@hugeicons/core-free-icons"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { useAdmin } from "@/components/admin/admin-provider"
import { useAuditLogs, useCursorQueryStatus } from "@/hooks"
import {
  AUDIT_ACTION_OPTIONS,
  getAuditActionMeta,
} from "@/lib/admin-audit-meta"
import { mapApiAuditLogToAdmin } from "@/lib/api/mappers"
import { cn } from "@/lib/utils"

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-mini-medium text-text-primary">
          Immutable audit log
        </h1>
        <Button
          type="button"
          mode="ghost"
          size="small"
          iconStart={
            <HugeiconsIcon
              icon={RepeatIcon}
              strokeWidth={2}
              aria-hidden="true"
            />
          }
          loading={{
            isLoading:
              auditLogsStatus.refreshing && !auditLogsQuery.isPlaceholderData,
          }}
          onClick={() => void auditLogsQuery.refresh()}
        >
          Refresh
        </Button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="w-full lg:max-w-sm">
          <SearchField
            value={queryInput}
            onValueChange={setQueryInput}
            placeholder="Search actor, action, target, or request ID"
            aria-label="Search audit logs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Dropdown.Root>
            <Dropdown.Trigger
              mode="secondary"
              buttonWithChevron
              aria-label={`${activeActionLabel} — filter by action`}
              className="max-w-52 min-w-36"
            >
              <span className="truncate">{activeActionLabel}</span>
            </Dropdown.Trigger>
            <Dropdown.Content
              align="end"
              className="max-h-72 w-64 overflow-y-auto"
            >
              <Dropdown.RadioGroup
                value={actionFilter}
                onValueChange={setActionFilter}
              >
                <Dropdown.RadioItem value="" className="transition-none">
                  All actions
                </Dropdown.RadioItem>
                {AUDIT_ACTION_OPTIONS.map((action) => (
                  <Dropdown.RadioItem
                    key={action}
                    value={action}
                    className="transition-none"
                  >
                    <span className="truncate font-mono text-body-mini-regular">
                      {action}
                    </span>
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>

          <Dropdown.Root>
            <Dropdown.Trigger
              mode="secondary"
              buttonWithChevron
              aria-label={`${activeStoreLabel} — filter by store`}
              className="max-w-44 min-w-32"
            >
              <span className="truncate">{activeStoreLabel}</span>
            </Dropdown.Trigger>
            <Dropdown.Content
              align="end"
              className="max-h-64 w-56 overflow-y-auto"
            >
              <Dropdown.RadioGroup
                value={storeFilter}
                onValueChange={setStoreFilter}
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
              aria-label={`${activeDateLabel} — date range`}
              className="min-w-28"
            >
              {activeDateLabel}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" className="min-w-36">
              <Dropdown.RadioGroup
                value={dateRange}
                onValueChange={(next) => setDateRange(next as DateRangeFilter)}
              >
                {DATE_RANGE_OPTIONS.map((option) => (
                  <Dropdown.RadioItem
                    key={option.value}
                    value={option.value}
                    className="transition-none"
                  >
                    {option.label}
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>

          {hasActiveFilters ? (
            <Button
              type="button"
              mode="ghost"
              size="small"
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
      ) : auditLogsStatus.error && entries.length === 0 ? (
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
      ) : entries.length === 0 ? (
        <EmptyState
          size="page"
          icon="timeline"
          title="No matching audit events"
          description="Try another filter, date range, or search query."
        />
      ) : (
        <div
          aria-busy={auditLogsQuery.isPlaceholderData}
          className={cn(
            "flex flex-col gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            auditLogsQuery.isPlaceholderData && "opacity-60"
          )}
        >
          <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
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
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-start transition-none hover:bg-brand-tint-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          title={meta.label}
                          type={meta.type}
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

                    <HugeiconsIcon
                      icon={ArrowDown01Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                      className={cn(
                        "size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out motion-reduce:transition-none",
                        isExpanded && "rotate-180"
                      )}
                    />
                  </button>

                  {isExpanded ? (
                    <div className="px-4 pb-4 starting:opacity-0 starting:blur-xs transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none">
                      <pre
                        tabIndex={0}
                        role="region"
                        aria-label="Audit log payload"
                        className="overflow-x-auto rounded-lg bg-bg-secondary p-3 font-mono text-body-mini-regular text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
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
