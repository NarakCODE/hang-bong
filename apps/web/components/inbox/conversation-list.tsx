"use client"

import * as React from "react"
import type {
  ChannelConnectionDto,
  ChannelProvider,
  ConversationStatus,
  InboxConversationItem,
} from "@hangbong/contracts"
import { RiQrCodeLine, RiRefreshLine } from "@remixicon/react"

import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { SelectSection } from "@workspace/ui/components/base/select/select-section"
import { Tab, TabList, Tabs } from "@workspace/ui/components/base/tabs/tabs"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { ChannelBadge } from "@/components/inbox/channel-badge"
import {
  containsKhmer,
  formatCustomerName,
  formatInboxRelativeTime,
  safeCustomerAvatar,
} from "@/components/inbox/inbox-utils"
import type { Locale } from "@/lib/hangbong-types"
import { formatChannelProviderLabel } from "@/lib/inbox-state"
import { PersonAvatar } from "@/components/ui/person-avatar"

export type ConversationStatusFilter = "all" | ConversationStatus | "archived"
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
  { id: "archived", label: "Archived", labelKm: "រក្សាទុក" },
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
        return (
          matched.displayName ||
          matched.handle ||
          formatChannelProviderLabel(matched.provider, locale)
        )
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

  const stepConversation = (direction: 1 | -1, focusRow: boolean) => {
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
      className="flex h-full min-h-0 flex-col bg-background-full"
    >
      <div
        className="flex h-13 shrink-0 items-center gap-2 px-3"
        onKeyDown={(event) => handleListKeyDown(event, false)}
      >
        <SearchField
          value={search}
          className="min-w-0 flex-1"
          size="small"
          aria-label={
            locale === "km"
              ? "ស្វែងរកអតិថិជន ឬសារ..."
              : "Search customer or message"
          }
          placeholder={locale === "km" ? "ស្វែងរក" : "Search"}
          clearLabel="Clear inbox search"
          onChange={(value) => onSearchChange(value)}
        />
        {onChannelFilterChange ? (
          <Select
            aria-label="Filter by channel"
            size="sm"
            className="w-34 shrink-0"
            selectedKey={channelFilterValue}
            onSelectionChange={(key) => handleChannelRadioChange(String(key))}
          >
            <SelectItem
              id="all"
              textValue={locale === "km" ? "គ្រប់ប៉ុស្តិ៍" : "All channels"}
            >
              {locale === "km" ? "គ្រប់ប៉ុស្តិ៍" : "All channels"}
            </SelectItem>
            {(activeProviders.length > 0
              ? activeProviders
              : (["telegram", "messenger"] as ChannelProvider[])
            ).map((provider) => (
              <SelectItem
                id={`prov:${provider}`}
                key={provider}
                textValue={formatChannelProviderLabel(provider, locale)}
              >
                {formatChannelProviderLabel(provider, locale)}
              </SelectItem>
            ))}
            {connections.length > 1 ? (
              <SelectSection title={locale === "km" ? "គណនី" : "Accounts"}>
                {connections.map((conn) => (
                  <SelectItem id={`conn:${conn.id}`} key={conn.id}>
                    <span className="truncate">
                      {conn.displayName ||
                        conn.handle ||
                        formatChannelProviderLabel(conn.provider, locale)}
                    </span>
                  </SelectItem>
                ))}
              </SelectSection>
            ) : null}
          </Select>
        ) : null}
      </div>

      <Tabs
        selectedKey={statusFilter}
        className="w-full shrink-0 gap-0"
        onSelectionChange={(next) =>
          onStatusFilterChange(next as ConversationStatusFilter)
        }
      >
        <TabList
          aria-label="Conversation status filters"
          className="gap-0 px-1"
        >
          {STATUS_TABS.map((tab) => (
            <Tab key={tab.id} id={tab.id} className="px-2">
              {locale === "km" ? tab.labelKm : tab.label}
            </Tab>
          ))}
        </TabList>
      </Tabs>

      <div
        onKeyDown={(event) => handleListKeyDown(event, true)}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {loading && conversations.length === 0 ? (
          <div className="flex flex-col gap-0.5 px-2 py-1.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 rounded-lg px-2.5 py-2.5"
              >
                <Skeleton className="size-10 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "55%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "80%" }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : error && conversations.length === 0 ? (
          <div className="p-4">
            <EmptyState
              figure="no-results"
              size="section"
              title="Could not load conversations"
              description={error}
              actions={
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  type="button"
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
                    ? statusFilter === "archived"
                      ? "ការសន្ទនាដែលបានរក្សាទុកនឹងបង្ហាញនៅទីនេះ។ សារថ្មីពីអតិថិជននឹងបើកវាឡើងវិញដោយស្វ័យប្រវត្តិ។"
                      : "ចែករំលែកតំណប៉ុស្តិ៍ភ្ជាប់របស់អ្នក ដើម្បីឱ្យអតិថិជនអាចផ្ញើសារមកទីនេះ។"
                    : statusFilter === "archived"
                      ? "Archived conversations appear here. New customer messages automatically move them back to the active inbox."
                      : "Share your connected channel link so customers can message your store."
              }
              actions={
                !search.trim() && statusFilter === "all" ? (
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiQrCodeLine}
                    type="button"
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
                  className={cx(
                    "flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-none outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset",
                    isSelected
                      ? "bg-background-tertiary-default"
                      : "hover:bg-background-secondary-default"
                  )}
                >
                  <div className="relative shrink-0">
                    <PersonAvatar
                      name={name}
                      src={safeCustomerAvatar(
                        conv.customer.avatarUrl,
                        conv.customer.externalUserId ??
                          conv.customer.telegramUserId ??
                          name
                      )}
                      size="lg"
                      className="size-10.5"
                    />
                    <span className="pointer-events-none absolute -right-0.5 -bottom-0.5 inline-flex overflow-hidden rounded-full bg-background-full ring-2 ring-background-primary-default">
                      <ChannelBadge
                        channel={conv.channel}
                        locale={locale}
                        iconOnly
                        className="size-4"
                      />
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cx(
                          "truncate text-body-medium text-text-primary",
                          containsKhmer(name) && "leading-relaxed"
                        )}
                      >
                        {name}
                      </span>
                      <span className="shrink-0 text-caption-1-regular text-text-tertiary tabular-nums">
                        {relTime}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cx(
                          "min-w-0 flex-1 truncate text-body-2-regular",
                          hasUnread
                            ? "font-medium text-text-primary"
                            : "text-text-secondary",
                          containsKhmer(preview) && "leading-relaxed"
                        )}
                      >
                        {preview}
                      </span>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {conv.archivedAt ? (
                          <Chip variant="caption" color="soft">
                            {locale === "km" ? "រក្សាទុក" : "Archived"}
                          </Chip>
                        ) : isPaused ? (
                          <Chip variant="caption" color="yellow">
                            {locale === "km" ? "ផ្អាក" : "Paused"}
                          </Chip>
                        ) : conv.status === "pending" ? (
                          <Chip variant="caption" color="yellow">
                            {locale === "km" ? "រង់ចាំ" : "Pending"}
                          </Chip>
                        ) : conv.status === "resolved" ? (
                          <Chip variant="caption" color="soft">
                            {locale === "km" ? "ដោះស្រាយ" : "Resolved"}
                          </Chip>
                        ) : null}

                        {hasUnread ? (
                          <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-status-blue-background px-1.5 py-0.5 text-caption-1-medium text-accent-600 tabular-nums">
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
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={loadingMore}
                  type="button"
                  onClick={onLoadMore}
                >
                  {locale === "km" ? "ផ្ទុកបន្ថែម" : "Load more chats"}
                </LoadingButton>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  )
}
