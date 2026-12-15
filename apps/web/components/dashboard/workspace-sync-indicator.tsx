"use client"

import * as React from "react"
import {
  RotateCcwIcon,
  WifiOffIcon
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@workspace/ui/components/ui/popover"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { Separator } from "@workspace/ui/components/ui/separator"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, RepeatIcon, Cancel01Icon } from "@hugeicons/core-free-icons";

function formatSyncedTime(timestamp: number | null): string {
  if (!timestamp) return "Not synced yet"
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function formatRetryCountdown(nextRetryAt: number | null, nowMs: number): string | null {
  if (nextRetryAt === null || !Number.isFinite(nextRetryAt)) return null
  const seconds = Math.max(0, Math.ceil((nextRetryAt - nowMs) / 1000))
  return seconds === 0 ? "Due now" : `In ${seconds}s`
}

export function WorkspaceSyncIndicator({
  compact = false,
  className,
}: {
  compact?: boolean
  className?: string
}) {
  const { activeStore, sync } = useHangBong()
  const [open, setOpen] = React.useState(false)
  const [nowMs, setNowMs] = React.useState(() => Date.now())

  React.useEffect(() => {
    if (!open || sync.nextRetryAt === null) return
    const initTimer = window.setTimeout(() => {
      setNowMs(Date.now())
    }, 0)
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1_000)
    return () => {
      window.clearTimeout(initTimer)
      window.clearInterval(timer)
    }
  }, [open, sync.nextRetryAt])

  if (!sync.visible && !open) {
    return null
  }

  const totalPending = sync.pendingCount
  const totalIssues = sync.conflictCount + sync.failedCount
  const retryCountdown = formatRetryCountdown(sync.nextRetryAt, nowMs)

  const triggerToneClass =
    sync.status === "offline" || sync.status === "delayed" || sync.status === "attention"
      ? "border-amber-border bg-amber-muted-fill text-amber-emphasis hover:bg-amber-muted-fill"
      : sync.status === "error"
        ? "border-red-border bg-red-muted-fill text-red-emphasis hover:bg-red-muted-fill"
        : "border-border-gray bg-bg-secondary text-text-secondary hover:bg-control-hover hover:text-text-primary"

  const triggerLabel =
    sync.status === "offline"
      ? totalPending > 0
        ? `Offline (${totalPending})`
        : "Offline"
      : sync.conflictCount > 0
        ? `Conflict (${sync.conflictCount})`
        : sync.failedCount > 0
          ? `Failed (${sync.failedCount})`
          : sync.status === "delayed"
            ? "Delayed"
            : totalPending > 0
              ? `Syncing (${totalPending})`
              : "Sync issue"

  const statusBadge =
    sync.status === "offline"
      ? { title: "Offline", type: "warning" as const }
      : sync.status === "error"
        ? {
            title: sync.conflictCount > 0 ? "Conflict" : "Sync failed",
            type: "red" as const,
          }
        : sync.status === "delayed" || sync.status === "attention"
          ? { title: "Delayed", type: "warning" as const }
          : sync.status === "syncing"
            ? { title: "Syncing", type: "blue" as const }
            : { title: "Synced", type: "green" as const }

  const streamLabel = !sync.isOnline || sync.connectionState === "offline"
    ? "Offline — pending changes stored locally"
    : sync.connectionState === "connected"
      ? "Connected (SSE)"
      : sync.reconnectAttempt > 0
        ? `Reconnecting (attempt ${sync.reconnectAttempt})`
        : "Connecting (SSE)"

  const renderIcon = () => {
    if (sync.status === "offline") {
      return <WifiOffIcon aria-hidden="true" className="size-3 shrink-0" />
    }
    if (sync.status === "error" || sync.status === "attention") {
      return <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
    }
    return <HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Sync status: ${triggerLabel}`}
          title={`Sync status: ${triggerLabel}`}
          className={cn(
            "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 text-body-micro-medium tabular-nums transition-colors duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
            triggerToneClass,
            className
          )}
        >
          {renderIcon()}
          {!compact || totalPending > 0 || totalIssues > 0 ? (
            <span className="truncate">{triggerLabel}</span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-80 max-w-[calc(100vw-1.5rem)] p-3">
        <PopoverHeader className="gap-1">
          <div className="flex items-center justify-between gap-2">
            <PopoverTitle>{activeStore.name}</PopoverTitle>
            <Badge
              title={statusBadge.title}
              type={statusBadge.type}
              size="micro"
            />
          </div>
          <PopoverDescription>{streamLabel}</PopoverDescription>
        </PopoverHeader>

        <div className="flex flex-col gap-1.5 rounded-lg bg-bg-secondary p-2.5 text-body-mini-regular text-text-secondary">
          <div className="flex items-center justify-between gap-2">
            <span>Last synced</span>
            <span className="font-medium text-text-primary tabular-nums">
              {formatSyncedTime(sync.lastSyncedAt)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Delta cursors</span>
            <span className="font-mono text-body-micro-regular text-text-primary tabular-nums">
              notif #{sync.lastNotificationSeq} · inbox #{sync.lastInboxSeq}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Pending queue</span>
            <span className="text-text-primary tabular-nums">
              {totalPending} queued
              {totalIssues > 0 ? ` · ${totalIssues} need review` : ""}
            </span>
          </div>
          {retryCountdown ? (
            <div className="flex items-center justify-between gap-2">
              <span>Next backoff retry</span>
              <span className="text-text-primary tabular-nums">
                {retryCountdown}
              </span>
            </div>
          ) : null}
          {sync.lastError ? (
            <p className="pt-1 text-body-micro-regular text-red-emphasis">
              {sync.lastError}
            </p>
          ) : null}
        </div>

        {sync.items.length > 0 ? (
          <>
            <Separator />
            <ScrollArea viewportClassName="max-h-48">
              <div className="flex flex-col divide-y divide-border-gray">
              {sync.items.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-body-mini-medium text-text-primary">
                      {item.label}
                    </span>
                    <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                      {item.status === "conflict"
                        ? item.lastError?.message ??
                          "Server data changed — review before retrying."
                        : item.status === "failed"
                          ? item.lastError?.message ?? "Request failed."
                          : item.status === "syncing"
                            ? "Sending to server..."
                            : item.attempts > 0
                              ? `Retry attempt ${item.attempts}${item.lastError?.message ? ` · ${item.lastError.message}` : ""}`
                              : "Waiting to sync"}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.status === "failed" ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="icon-xs"
                        aria-label={`Retry ${item.label}`}
                        disabled={!sync.isOnline}
                        onClick={() => sync.retryItem(item.id)}
                      >
                        <RotateCcwIcon aria-hidden="true" className="size-3" />
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      mode="ghost"
                      size="icon-xs"
                      aria-label={`Discard ${item.label}`}
                      onClick={() => sync.dismissItem(item.id)}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                    </Button>
                  </div>
                </div>
              ))}
              {sync.items.length > 6 ? (
                <span className="pt-1.5 text-body-micro-regular text-text-tertiary tabular-nums">
                  +{sync.items.length - 6} more queued
                </span>
              ) : null}
              </div>
            </ScrollArea>
          </>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-0.5">
          <Button
            type="button"
            mode="secondary"
            iconStart="refresh"
            loading={{ isLoading: sync.isSyncing }}
            disabled={!sync.isOnline}
            onClick={() => void sync.syncNow()}
          >
            Retry now
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
