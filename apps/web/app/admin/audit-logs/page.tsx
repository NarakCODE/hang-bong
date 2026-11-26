"use client"

import * as React from "react"
import { ChevronDownIcon, ScrollTextIcon } from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { useAdmin } from "@/components/admin/admin-provider"
import type { PlatformAuditLogRecord } from "@/lib/admin-types"
import { cn } from "@/lib/utils"

type ActionFilter = "all" | "store" | "entitlement" | "impersonate" | "kyc"

const ACTION_BADGE_MAP: Record<
  PlatformAuditLogRecord["action"],
  { label: string; type: BadgeType }
> = {
  "store.suspend": { label: "store.suspend", type: "red" },
  "store.reactivate": { label: "store.reactivate", type: "green" },
  "store.entitlement": { label: "store.entitlement", type: "blue" },
  "store.impersonate": { label: "store.impersonate", type: "amber" },
  "store.webhook_resync": { label: "store.webhook_resync", type: "cyan" },
  "store.logo_sync": { label: "store.logo_sync", type: "cyan" },
  "kyc.approved": { label: "kyc.approved", type: "green" },
  "kyc.rejected": { label: "kyc.rejected", type: "red" },
}

export default function AdminAuditLogsPage() {
  const { auditLogs } = useAdmin()
  const [query, setQuery] = React.useState("")
  const [actionFilter, setActionFilter] = React.useState<ActionFilter>("all")
  const [expandedId, setExpandedId] = React.useState<string | null>(
    () => auditLogs[0]?.id ?? null
  )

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
        if (entry.action !== "store.entitlement") return false
      } else if (actionFilter === "impersonate") {
        if (entry.action !== "store.impersonate") return false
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

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-mini-medium text-text-primary">
          Immutable audit log
        </h1>
        <SegmentedToggleGroup
          value={actionFilter}
          onValueChange={(next) => setActionFilter(next as ActionFilter)}
          aria-label="Filter audit logs by action type"
        >
          <SegmentedToggleGroupItem value="all">All</SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="store">
            Lifecycle
          </SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="entitlement">
            Entitlements
          </SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="impersonate">
            Impersonation
          </SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="kyc">KYC</SegmentedToggleGroupItem>
        </SegmentedToggleGroup>
      </div>

      <div className="max-w-sm">
        <SearchField
          value={query}
          onValueChange={setQuery}
          placeholder="Search actor, store, action, or request ID"
          aria-label="Search audit logs"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          size="page"
          icon={<ScrollTextIcon aria-hidden="true" />}
          title="No matching audit events"
          description="Try another filter or search query."
        />
      ) : (
        <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
          {filtered.map((entry) => {
            const isExpanded = expandedId === entry.id
            const badge = ACTION_BADGE_MAP[entry.action]
            return (
              <div key={entry.id} className="flex flex-col">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedId((prev) =>
                      prev === entry.id ? null : entry.id
                    )
                  }
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-none hover:bg-control-hover/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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

                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out motion-reduce:transition-none",
                      isExpanded && "rotate-180"
                    )}
                  />
                </button>

                {isExpanded ? (
                  <div className="px-4 pb-4 starting:opacity-0 starting:blur-[2px] transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none">
                    <pre className="overflow-x-auto rounded-lg bg-bg-secondary p-3 font-mono text-body-mini-regular text-text-primary">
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
      )}
    </div>
  )
}
