"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  RiArchiveLine,
  RiBankCardLine,
  RiBankLine,
  RiChat3Line,
  RiCheckLine,
  RiFileList3Line,
  RiGroupLine,
  RiMegaphoneLine,
  RiStore2Line,
  type RemixiconComponentType,
} from "@remixicon/react"
import type {
  NotificationItem,
  NotificationSeverity,
} from "@hangbong/contracts"

import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { cx } from "@workspace/ui/utils/cx"
import { useAccess } from "@/components/auth/access-provider"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { useNotifications } from "@/components/notifications/notifications-provider"
import {
  formatNotificationTime,
  notificationCategory,
  resolveNotificationHref,
  type NotificationCategory,
} from "@/lib/notifications"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"

const CATEGORY_ICON: Record<NotificationCategory, RemixiconComponentType> = {
  order: RiFileList3Line,
  payment: RiBankLine,
  stock: RiArchiveLine,
  message: RiChat3Line,
  team: RiGroupLine,
  billing: RiBankCardLine,
  store: RiStore2Line,
  system: RiMegaphoneLine,
}

const SEVERITY_CLASS: Record<NotificationSeverity, string> = {
  info: "bg-background-tertiary-default text-text-secondary",
  success:
    "bg-notification-success-background text-notification-success-foreground",
  warning: "bg-status-yellow-background text-status-yellow-text",
  critical:
    "bg-notification-error-background text-notification-error-foreground",
}

const MINUTE_MS = 60_000

function subscribeToMinute(onChange: () => void) {
  const id = window.setInterval(onChange, MINUTE_MS / 4)
  return () => window.clearInterval(id)
}

/** Current time to the minute; null while hydrating, when time zones differ. */
export function useMinuteNow(): number | null {
  return React.useSyncExternalStore(
    subscribeToMinute,
    () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS,
    () => null
  )
}

/** Marks a notification read, switches to its store if needed, and opens it. */
export function useOpenNotification() {
  const router = useRouter()
  const access = useAccess()
  const { markRead } = useNotifications()

  return (item: NotificationItem) => {
    if (item.readAt === null) void markRead(item.id)
    const href = resolveNotificationHref(item)
    if (!href) return
    requestGuardedNavigation(href, () => {
      if (item.storeId) access?.setActiveStoreId(item.storeId)
      notifyNavigationStart(href)
      router.push(href)
    })
  }
}

export function NotificationRow({
  item,
  nowMs,
  isKm,
  storeName,
  onOpen,
  onMarkRead,
  variant = "row",
  className,
}: {
  item: NotificationItem
  nowMs: number | null
  isKm: boolean
  /** Shown when the reader belongs to more than one store. */
  storeName?: string
  onOpen: (item: NotificationItem) => void
  /** Turns the unread dot into a "Mark as read" button. */
  onMarkRead?: (item: NotificationItem) => void
  variant?: "row" | "card"
  className?: string
}) {
  const unread = item.readAt === null
  const isCard = variant === "card"
  const href = resolveNotificationHref(item)
  const CategoryIcon = CATEGORY_ICON[notificationCategory(item.type)]
  const time = formatNotificationTime(item.createdAt, nowMs, isKm)
  const severityLabel =
    item.severity === "critical"
      ? isKm
        ? "បន្ទាន់"
        : "Critical"
      : item.severity === "warning"
        ? isKm
          ? "ព្រមាន"
          : "Warning"
        : null

  const title = (
    <>
      {unread ? (
        <span className="sr-only">{isKm ? "មិនទាន់អាន៖ " : "Unread: "}</span>
      ) : null}
      {severityLabel ? (
        <span className="sr-only">{severityLabel}: </span>
      ) : null}
      {item.title}
    </>
  )
  const titleClass = cx(
    "line-clamp-2 min-w-0 text-left wrap-anywhere",
    isCard || unread
      ? "text-body-medium text-text-primary"
      : "text-body-regular text-text-secondary",
    containsKhmer(item.title) && "leading-relaxed"
  )
  // The title's hit area covers the row, so the whole row opens it.
  const coverClass = cx(
    "outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-border-focus-ring focus-visible:after:ring-inset",
    isCard && "after:rounded-notification-card"
  )

  return (
    <div
      className={cx(
        "group/row relative flex items-start gap-3",
        isCard
          ? cx(
              "rounded-notification-card bg-background-primary-default px-3 py-3",
              (href || unread) && "hover:bg-background-primary-hover"
            )
          : cx(
              "px-4 py-3",
              (href || unread) && "hover:bg-background-secondary-default"
            ),
        className
      )}
    >
      <span
        className={cx(
          "flex shrink-0 items-center justify-center rounded-full",
          isCard ? "size-10" : "size-8",
          SEVERITY_CLASS[item.severity]
        )}
      >
        <CategoryIcon
          aria-hidden="true"
          className={isCard ? "size-5" : "size-4"}
        />
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-start justify-between gap-3">
          {href ? (
            <Link
              href={href}
              prefetch={false}
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return
                }
                event.preventDefault()
                onOpen(item)
              }}
              className={cx(titleClass, coverClass)}
            >
              {title}
            </Link>
          ) : unread ? (
            <button
              type="button"
              onClick={() => onOpen(item)}
              className={cx(titleClass, coverClass, "cursor-pointer")}
            >
              {title}
            </button>
          ) : (
            <span className={titleClass}>{title}</span>
          )}
          {isCard ? (
            <div className="flex shrink-0 items-center gap-2 pt-0.5">
              <time
                dateTime={item.createdAt}
                title={
                  nowMs === null
                    ? undefined
                    : new Date(item.createdAt).toLocaleString(
                        isKm ? "km-KH" : "en-US",
                        { dateStyle: "medium", timeStyle: "short" }
                      )
                }
                className="relative text-caption-1-medium whitespace-nowrap text-text-tertiary tabular-nums"
              >
                {time}
              </time>
              {unread ? (
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-accent-500"
                />
              ) : null}
            </div>
          ) : (
            <time
              dateTime={item.createdAt}
              title={
                nowMs === null
                  ? undefined
                  : new Date(item.createdAt).toLocaleString(
                      isKm ? "km-KH" : "en-US",
                      { dateStyle: "medium", timeStyle: "short" }
                    )
              }
              className="relative shrink-0 text-body-2-regular text-text-tertiary tabular-nums"
            >
              {time}
            </time>
          )}
        </div>
        <p
          className={cx(
            "line-clamp-2 wrap-anywhere text-text-secondary",
            isCard ? "text-body-regular" : "text-body-2-regular",
            containsKhmer(item.body) && "leading-relaxed"
          )}
        >
          {item.body}
        </p>
        {storeName ? (
          <span className="truncate text-body-2-regular text-text-tertiary">
            {storeName}
          </span>
        ) : null}
      </div>

      {/* Keeps its width once read, so nothing shifts. */}
      {!isCard ? (
        <span
          className={cx(
            "-my-1.5 -mr-1.5 flex h-8 shrink-0 items-center justify-center",
            onMarkRead ? "w-8" : "w-4"
          )}
        >
          {unread && onMarkRead ? (
            <IconButton
              aria-label={
                isKm
                  ? `សម្គាល់ថាបានអាន៖ ${item.title}`
                  : `Mark as read: ${item.title}`
              }
              title={isKm ? "សម្គាល់ថាបានអាន" : "Mark as read"}
              onClick={() => onMarkRead(item)}
              className="group/read relative z-10"
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-accent-500 group-hover/row:hidden group-focus-visible/read:hidden"
              />
              <RiCheckLine
                aria-hidden="true"
                className="hidden group-hover/row:block group-focus-visible/read:block"
              />
            </IconButton>
          ) : unread ? (
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-accent-500"
            />
          ) : null}
        </span>
      ) : null}
    </div>
  )
}
