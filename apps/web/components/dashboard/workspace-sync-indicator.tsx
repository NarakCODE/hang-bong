"use client"

import * as React from "react"
import {
  RiCloseLine,
  RiErrorWarningLine,
  RiLoopLeftLine,
  RiRestartLine,
  RiWifiOffLine,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Popover,
  PopoverFooter,
  PopoverHeader,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { chipColor } from "@/lib/chip-color"

function formatSyncedTime(timestamp: number | null): string {
  if (!timestamp) return "Not synced yet"
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function formatRetryCountdown(
  nextRetryAt: number | null,
  nowMs: number
): string | null {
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
    sync.status === "offline" ||
    sync.status === "delayed" ||
    sync.status === "attention"
      ? "bg-status-yellow-background text-status-yellow-text"
      : sync.status === "error"
        ? "bg-status-rose-background text-status-rose-text"
        : "bg-background-secondary-default text-text-secondary hover:bg-background-secondary-hover"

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

  const streamLabel =
    !sync.isOnline || sync.connectionState === "offline"
      ? "Offline — pending changes stored locally"
      : sync.connectionState === "connected"
        ? "Connected (SSE)"
        : sync.reconnectAttempt > 0
          ? `Reconnecting (attempt ${sync.reconnectAttempt})`
          : "Connecting (SSE)"

  const renderIcon = () => {
    const Icon =
      sync.status === "offline"
        ? RiWifiOffLine
        : sync.status === "error" || sync.status === "attention"
          ? RiErrorWarningLine
          : RiLoopLeftLine
    return <Icon aria-hidden="true" className="size-3.5 shrink-0" />
  }

  return (
    <PopoverTrigger isOpen={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-label={`Sync status: ${triggerLabel}`}
        title={`Sync status: ${triggerLabel}`}
        className={cx(
          "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 text-caption-1-medium tabular-nums transition-colors duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          triggerToneClass,
          className
        )}
      >
        {renderIcon()}
        {!compact || totalPending > 0 || totalIssues > 0 ? (
          <span className="truncate">{triggerLabel}</span>
        ) : null}
      </button>
      <Popover placement="bottom start">
        <PopoverHeader
          title={
            <span className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{activeStore.name}</span>
              <Chip
                variant="caption"
                color={chipColor(statusBadge.type)}
                className="shrink-0 py-0.5"
              >
                {statusBadge.title}
              </Chip>
            </span>
          }
          description={streamLabel}
        />

        <div className="flex flex-col gap-1.5 rounded-xl bg-background-secondary-default p-2.5 text-body-2-regular text-text-secondary">
          <div className="flex items-center justify-between gap-2">
            <span>Last synced</span>
            <span className="font-medium text-text-primary tabular-nums">
              {formatSyncedTime(sync.lastSyncedAt)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Delta cursors</span>
            <span className="font-mono text-caption-1-medium text-text-primary tabular-nums">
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
            <p className="pt-1 text-caption-1-medium text-text-error-primary">
              {sync.lastError}
            </p>
          ) : null}
        </div>

        {sync.items.length > 0 ? (
          <div className="flex max-h-48 flex-col divide-y divide-separator-border overflow-y-auto border-t border-separator-border pt-1">
            {sync.items.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-body-2-medium text-text-primary">
                    {item.label}
                  </span>
                  <span className="text-caption-1-medium text-text-tertiary tabular-nums">
                    {item.status === "conflict"
                      ? (item.lastError?.message ??
                        "Server data changed — review before retrying.")
                      : item.status === "failed"
                        ? (item.lastError?.message ?? "Request failed.")
                        : item.status === "syncing"
                          ? "Sending to server..."
                          : item.attempts > 0
                            ? `Retry attempt ${item.attempts}${item.lastError?.message ? ` · ${item.lastError.message}` : ""}`
                            : "Waiting to sync"}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {item.status === "failed" ? (
                    <IconButton
                      icon={RiRestartLine}
                      size="xs"
                      aria-label={`Retry ${item.label}`}
                      disabled={!sync.isOnline}
                      onClick={() => sync.retryItem(item.id)}
                    />
                  ) : null}
                  <IconButton
                    icon={RiCloseLine}
                    size="xs"
                    aria-label={`Discard ${item.label}`}
                    onClick={() => sync.dismissItem(item.id)}
                  />
                </div>
              </div>
            ))}
            {sync.items.length > 6 ? (
              <span className="pt-1.5 text-caption-1-medium text-text-tertiary tabular-nums">
                +{sync.items.length - 6} more queued
              </span>
            ) : null}
          </div>
        ) : null}

        <PopoverFooter>
          <LoadingButton
            type="button"
            variant="secondary"
            size="small"
            leadingIcon={RiLoopLeftLine}
            isLoading={sync.isSyncing}
            disabled={!sync.isOnline}
            onClick={() => void sync.syncNow()}
          >
            Retry now
          </LoadingButton>
        </PopoverFooter>
      </Popover>
    </PopoverTrigger>
  )
}
