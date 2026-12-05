"use client"

import * as React from "react"
import type {
  ChannelConnectionDto,
  ChannelProvider,
  ConversationStatus,
  InboxConversationItem,
} from "@hangbong/contracts"
import { QrCodeIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import {
  containsKhmer,
  formatCustomerName,
  formatInboxRelativeTime,
  safeCustomerAvatar,
} from "@/components/inbox/inbox-utils"
import type { Locale } from "@/lib/hangbong-types"
import { formatChannelProviderLabel } from "@/lib/inbox-state"
import { cn } from "@/lib/utils"

export type ConversationStatusFilter = "all" | ConversationStatus
export type ConversationChannelFilter = {
  provider: "all" | ChannelProvider
  connectionId: "all" | string
}

interface ConversationListProps {
  conversations: readonly InboxConversationItem[]
  connections?: readonly ChannelConnectionDto[]
  selectedId: string | null
  statusFilter: ConversationStatusFilter
  channelFilter?: ConversationChannelFilter
  search: string
  unreadTotal: number
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  error: string | null
  locale: Locale
  onStatusFilterChange: (next: ConversationStatusFilter) => void
  onChannelFilterChange?: (next: ConversationChannelFilter) => void
  onSearchChange: (next: string) => void
  onSelectConversation: (conversationId: string) => void
  onLoadMore: () => void
  onRetry: () => void
  onOpenEntryKit: () => void
}

const STATUS_TABS: readonly {
  id: ConversationStatusFilter
  label: string
  labelKm: string
}[] = [
  { id: "all", label: "All", labelKm: "ទាំងអស់" },
  { id: "open", label: "Open", labelKm: "បើក" },
  { id: "pending", label: "Pending", labelKm: "រង់ចាំ" },
  { id: "resolved", label: "Resolved", labelKm: "ដោះស្រាយ" },
]

export function ConversationList({
  conversations,
  connections = [],
  selectedId,
  statusFilter,
  channelFilter = { provider: "all", connectionId: "all" },
  search,
  unreadTotal,
  loading,
  loadingMore,
  hasMore,
  error,
  locale,
  onStatusFilterChange,
  onChannelFilterChange,
  onSearchChange,
  onSelectConversation,
  onLoadMore,
  onRetry,
  onOpenEntryKit,
}: ConversationListProps) {
  const [nowMs, setNowMs] = React.useState<number | null>(null)
  const itemRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map())

  const channelFilterValue =
    channelFilter.connectionId !== "all"
      ? `conn:${channelFilter.connectionId}`
      : channelFilter.provider !== "all"
        ? `prov:${channelFilter.provider}`
        : "all"

  const channelFilterLabel = React.useMemo(() => {
    if (channelFilter.connectionId !== "all") {
      const matched = connections.find(
        (conn) => conn.id === channelFilter.connectionId
      )
      if (matched) {
        return matched.displayName || matched.handle || formatChannelProviderLabel(matched.provider, locale)
      }
    }
    if (channelFilter.provider !== "all") {
      return formatChannelProviderLabel(channelFilter.provider, locale)
    }
    return locale === "km" ? "គ្រប់ប៉ុស្តិ៍" : "All channels"
  }, [channelFilter.connectionId, channelFilter.provider, connections, locale])

  const handleChannelRadioChange = (value: string) => {
    if (!onChannelFilterChange) return
    if (value === "all") {
      onChannelFilterChange({ provider: "all", connectionId: "all" })
      return
    }
    if (value.startsWith("prov:")) {
      onChannelFilterChange({
        provider: value.slice(5) as ChannelProvider,
        connectionId: "all",
      })
      return
    }
    if (value.startsWith("conn:")) {
      const connId = value.slice(5)
      const conn = connections.find((item) => item.id === connId)
      onChannelFilterChange({
        provider: conn?.provider ?? "all",
        connectionId: connId,
      })
    }
  }

  const activeProviders = React.useMemo(() => {
    const set = new Set<ChannelProvider>()
    for (const conn of connections) {
      if (conn.status !== "disconnected") set.add(conn.provider)
    }
    for (const conv of conversations) set.add(conv.channel)
    return Array.from(set)
  }, [connections, conversations])

  React.useEffect(() => {
    const initial = window.setTimeout(() => setNowMs(Date.now()), 0)
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(timer)
    }
  }, [])

  const stepConversation = (
    direction: 1 | -1,
    focusRow: boolean
  ) => {
    if (conversations.length === 0) return
    const currentIdx = selectedId
      ? conversations.findIndex((c) => c.id === selectedId)
      : -1
    const nextIdx =
      currentIdx === -1
        ? direction === 1
          ? 0
          : conversations.length - 1
        : (currentIdx + direction + conversations.length) % conversations.length
    const nextConv = conversations[nextIdx]
    if (!nextConv) return
    onSelectConversation(nextConv.id)
    if (focusRow) {
      window.requestAnimationFrame(() => {
        itemRefs.current.get(nextConv.id)?.focus()
      })
    }
  }

  const handleListKeyDown = (
    event: React.KeyboardEvent<HTMLElement>,
    focusRow: boolean
  ) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      stepConversation(1, focusRow)
      return
    }
    if (event.key === "ArrowUp") {
      event.preventDefault()
      stepConversation(-1, focusRow)
    }
  }

  return (
    <section
      aria-label="Conversations"
      className="flex h-full min-h-0 flex-col bg-bg-primary"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <h1
            className={cn(
              "truncate text-body-regular-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ប្រអប់សារ" : "Inbox"}
          </h1>
          {unreadTotal > 0 ? (
            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-blue-muted-fill px-1.5 py-0.5 text-body-micro-medium text-blue-emphasis tabular-nums">
              {unreadTotal > 99 ? "99+" : unreadTotal}
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          mode="secondary"
          size="small"
          iconStart={<QrCodeIcon aria-hidden="true" />}
          onClick={onOpenEntryKit}
          className={cn(locale === "km" && "leading-relaxed")}
        >
          {locale === "km" ? "តំណហាង" : "Entry kit"}
        </Button>
      </div>

      <div
        className="flex shrink-0 items-center gap-2 px-3 pb-2"
        onKeyDown={(event) => handleListKeyDown(event, false)}
      >
        <SearchField
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          size="small"
          className="min-w-0 flex-1"
          placeholder={
            locale === "km"
              ? "ស្វែងរកអតិថិជន ឬសារ..."
              : "Search customer or message"
          }
          clearLabel="Clear inbox search"
        />
        {onChannelFilterChange ? (
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              size="small"
              aria-label="Filter by channel"
              className="w-28 shrink-0 justify-between"
            >
              <span className="truncate">{channelFilterLabel}</span>
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={220}>
              <Dropdown.RadioGroup
                value={channelFilterValue}
                onValueChange={handleChannelRadioChange}
              >
                <Dropdown.RadioItem value="all" className="transition-none">
                  {locale === "km" ? "គ្រប់ប៉ុស្តិ៍" : "All channels"}
                </Dropdown.RadioItem>
                {(activeProviders.length > 0
                  ? activeProviders
                  : (["telegram", "messenger"] as ChannelProvider[])
                ).map((provider) => (
                  <Dropdown.RadioItem
                    key={provider}
                    value={`prov:${provider}`}
                    className="transition-none"
                  >
                    {formatChannelProviderLabel(provider, locale)}
                  </Dropdown.RadioItem>
                ))}
                {connections.length > 1 ? (
                  <>
                    <Dropdown.Separator />
                    {connections.map((conn) => (
                      <Dropdown.RadioItem
                        key={conn.id}
                        value={`conn:${conn.id}`}
                        className="transition-none"
                      >
                        <span className="truncate">
                          {conn.displayName || conn.handle || formatChannelProviderLabel(conn.provider, locale)}
                        </span>
                      </Dropdown.RadioItem>
                    ))}
                  </>
                ) : null}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        ) : null}
      </div>

      <Tabs.Root
        value={statusFilter}
        onValueChange={(next) =>
          onStatusFilterChange(next as ConversationStatusFilter)
        }
        className="w-full shrink-0"
      >
        <Tabs.List
          aria-label="Conversation status filters"
          className="w-full gap-0 border-b border-border-gray pb-px"
        >
          {STATUS_TABS.map((tab) => (
            <Tabs.Trigger
              key={tab.id}
              value={tab.id}
              className={cn(
                "h-10 min-w-0 flex-1 px-1 text-body-mini-medium",
                locale === "km" && "leading-relaxed"
              )}
            >
              <span className="truncate">
                {locale === "km" ? tab.labelKm : tab.label}
              </span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs.Root>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onKeyDown={(event) => handleListKeyDown(event, true)}
      >
        {loading && conversations.length === 0 ? (
          <div className="flex flex-col gap-0.5 px-2 py-1.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 rounded-lg px-2.5 py-2.5">
                <Skeleton className="size-10 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <SkeletonText variant="text-body-small-medium" width="55%" />
                  <SkeletonText variant="text-body-mini-regular" width="80%" />
                </div>
              </div>
            ))}
          </div>
        ) : error && conversations.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="section"
              icon="warning"
              title="Could not load conversations"
              description={error}
              action={
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart="refresh"
                  onClick={onRetry}
                >
                  Retry
                </Button>
              }
            />
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-4">
            <EmptyState
              size="section"
              icon="inbox"
              title={
                search.trim()
                  ? locale === "km"
                    ? "មិនមានការសន្ទនាត្រូវគ្នា"
                    : "No matching chats"
                  : statusFilter === "all"
                    ? locale === "km"
                      ? "មិនទាន់មានការសន្ទនា"
                      : "No conversations yet"
                    : locale === "km"
                      ? "មិនមានការសន្ទនាក្នុងផ្នែកនេះ"
                      : `No ${statusFilter} chats`
              }
              description={
                search.trim()
                  ? locale === "km"
                    ? "សាកល្បងស្វែងរកតាមឈ្មោះ @username ឬលេខទូរស័ព្ទផ្សេង។"
                    : "Try another customer name, @username, or phone number."
                  : locale === "km"
                    ? "ចែករំលែកតំណប៉ុស្តិ៍ភ្ជាប់របស់អ្នក ដើម្បីឱ្យអតិថិជនអាចផ្ញើសារមកទីនេះ។"
                    : "Share your connected channel link so customers can message your store."
              }
              action={
                !search.trim() && statusFilter === "all" ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={<QrCodeIcon aria-hidden="true" />}
                    onClick={onOpenEntryKit}
                  >
                    {locale === "km" ? "បើកតំណហាង" : "Open entry kit"}
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-0.5 px-2 py-1.5">
            {conversations.map((conv) => {
              const isSelected = conv.id === selectedId
              const name = formatCustomerName(conv.customer)
              const relTime = formatInboxRelativeTime(
                conv.lastMessageAt ?? conv.createdAt,
                nowMs
              )
              const preview = conv.lastMessagePreview?.trim() || "Started chat"
              const isPaused = conv.automationPausedAt !== null
              const hasUnread = conv.unreadCount > 0

              return (
                <button
                  key={conv.id}
                  ref={(node) => {
                    if (node) itemRefs.current.set(conv.id, node)
                    else itemRefs.current.delete(conv.id)
                  }}
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  aria-current={isSelected ? "true" : undefined}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isSelected
                      ? "bg-control-selected"
                      : "hover:bg-control-hover/60"
                  )}
                >
                  <Avatar
                    src={safeCustomerAvatar(
                      conv.customer.avatarUrl,
                      conv.customer.externalUserId ??
                        conv.customer.telegramUserId ??
                        name
                    )}
                    fallbackText={name}
                    imageAlt={name}
                    size={42}
                    textSize="small"
                    className="shrink-0 rounded-full"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "truncate text-body-small-medium text-text-primary",
                          containsKhmer(name) && "leading-relaxed"
                        )}
                      >
                        {name}
                      </span>
                      <span className="shrink-0 text-body-micro-regular text-text-tertiary tabular-nums">
                        {relTime}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-body-mini-regular",
                          hasUnread
                            ? "font-medium text-text-primary"
                            : "text-text-secondary",
                          containsKhmer(preview) && "leading-relaxed"
                        )}
                      >
                        {preview}
                      </span>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge
                          title={
                            conv.channel === "telegram"
                              ? "TG"
                              : conv.channel === "messenger"
                                ? "FB"
                                : formatChannelProviderLabel(conv.channel, locale)
                          }
                          type={conv.channel === "messenger" ? "cyan" : "blue"}
                          size="micro"
                        />
                        {isPaused ? (
                          <span className="text-body-micro-medium text-amber-emphasis">
                            {locale === "km" ? "ផ្អាក" : "Paused"}
                          </span>
                        ) : conv.status !== "open" ? (
                          <span className="text-body-micro-medium text-text-tertiary">
                            {conv.status === "pending"
                              ? locale === "km"
                                ? "រង់ចាំ"
                                : "Pending"
                              : locale === "km"
                                ? "ដោះស្រាយ"
                                : "Resolved"}
                          </span>
                        ) : null}

                        {hasUnread ? (
                          <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-blue-muted-fill px-1.5 py-0.5 text-body-micro-medium text-blue-emphasis tabular-nums">
                            {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}

            {hasMore ? (
              <div className="flex justify-center p-2">
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  iconStart="refresh"
                  loading={{ isLoading: loadingMore }}
                  onClick={onLoadMore}
                >
                  {locale === "km" ? "ផ្ទុកបន្ថែម" : "Load more chats"}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  )
}
