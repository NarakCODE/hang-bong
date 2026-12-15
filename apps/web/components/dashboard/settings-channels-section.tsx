"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type {
  AiAutoReplyConfig,
  ChannelConnectionDto,
  ChannelProvider,
  ConnectionStatus,
  MessengerPageOption,
} from "@hangbong/contracts"
import {
  Activity01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  Clock01Icon,
  CreditCardLinkIcon,
  DeliveryBox01Icon,
  File01Icon,
  InboxIcon,
  Megaphone01Icon,
  Message01Icon,
  MessageNotification01Icon,
  Package01Icon,
  QrCodeIcon,
  RepeatIcon,
  Shield01Icon,
  ShoppingBag01Icon,
  ShoppingBag02Icon,
  SparklesIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { AiBotAvatar } from "@/components/brand/ai-bot-avatar"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  runServerAction,
  useMessengerSelectablePages,
  useStoreChannels,
} from "@/hooks"
import {
  disconnectChannelConnection,
  selectMessengerPage,
  startMessengerConnect,
} from "@/lib/api/channels"
import type { Locale, StoreWorkspace } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { useAppQueryClient, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { cn } from "@/lib/utils"

export type ChannelDirectoryCategory =
  | "all"
  | "messaging"
  | "social"
  | "automation"

interface SettingsChannelsSectionProps {
  storeId: string
  activeStore: StoreWorkspace
  locale: Locale
  impersonationSessionId?: string
  readOnly?: boolean
  botHealthy: boolean
  telegramChannelId: string
  telegramChannelError?: string | null
  onTelegramChannelIdChange: (next: string) => void
  onTelegramChannelBlur?: () => void
  onTelegramChannelKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
  settingsBusy: boolean
  pendingAction: "reconnect" | "disconnect" | null
  botConnecting: boolean
  onOpenBotConnect: () => void
  onReconnectBot: () => void
  onDisconnectBot: () => void
  fieldClass: string
  aiAutoReplyConfig?: AiAutoReplyConfig
  canManageAutomation?: boolean
  onBeforeCloseAutomation?: () => Promise<boolean> | void
  automationSection?: React.ReactNode
}

export interface ChannelFeatureItem {
  title: string
  description: string
  icon: React.ComponentProps<typeof HugeiconsIcon>["icon"]
}

export interface ChannelDetailSpec {
  categoryLabel: string
  summary: string
  statusLabel: string
  statusSummary: string
  features: ChannelFeatureItem[]
  primaryActionLabel?: string
  primaryActionLoading?: boolean
  primaryActionDisabled?: boolean
  onPrimaryAction?: () => void
}

export interface ChannelDetailsDialogItem {
  id: string
  name: string
  icon: React.ReactNode
  details: ChannelDetailSpec
}

interface DirectoryAppItem extends ChannelDetailsDialogItem {
  id: "telegram" | "messenger" | "instagram" | "whatsapp" | "ai-auto-reply"
  category: Exclude<ChannelDirectoryCategory, "all">
  keywords: string
  recommended: boolean
  comingSoon?: boolean
  statusBadge?: React.ReactNode
  description: React.ReactNode
  action?: React.ReactNode
  onDirectActivate?: () => void
  directActionLabel?: string
}

function ChannelIconTile({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-slot="channel-icon-tile"
      className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-gray bg-bg-primary dark:bg-bg-tertiary"
    >
      {children}
    </div>
  )
}

export function ChannelDetailsDialog({
  item,
  isKm,
  disablePortal = false,
  onBeforePrimaryAction,
  onClose,
  onCloseAutoFocus,
}: {
  item: ChannelDetailsDialogItem | null
  isKm: boolean
  disablePortal?: boolean
  onBeforePrimaryAction?: () => void
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      {item ? (
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
          disablePortal={disablePortal}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader
            divider
            className="flex-row items-start justify-between gap-3"
          >
            <div className="flex min-w-0 items-start gap-3">
              <div className="mt-0.5 shrink-0" aria-hidden="true">
                {item.icon}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <DialogTitle>
                  <span className={isKm ? "leading-relaxed" : undefined}>
                    {item.name}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  <span className={isKm ? "leading-relaxed" : undefined}>
                    {item.details.summary}
                  </span>
                </DialogDescription>
              </div>
            </div>
            <DialogCloseButton
              aria-label={
                isKm
                  ? `បិទព័ត៌មានលម្អិត ${item.name}`
                  : `Close ${item.name} details`
              }
            />
          </DialogHeader>

          <DialogBody>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1 rounded-xl bg-bg-secondary px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-body-mini-medium text-text-secondary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {item.details.categoryLabel}
                  </span>
                  <span
                    className={cn(
                      "text-body-mini-medium text-text-primary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {item.details.statusLabel}
                  </span>
                </div>
                <p
                  className={cn(
                    "text-body-small-regular text-text-secondary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {item.details.statusSummary}
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <h3
                  className={cn(
                    "text-body-small-medium text-text-primary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {isKm ? "មុខងារសំខាន់ៗ" : "Channel features"}
                </h3>
                <ul className="flex flex-col gap-2.5">
                  {item.details.features.map((feature) => (
                    <li key={feature.title} className="flex items-start gap-2.5">
                      <HugeiconsIcon
                        icon={feature.icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-text-secondary"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span
                          className={cn(
                            "text-body-small-medium text-text-primary",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {feature.title}
                        </span>
                        <span
                          className={cn(
                            "text-body-mini-regular text-text-secondary",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {feature.description}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </DialogBody>

          <DialogFooter divider className="flex-wrap gap-2">
            {item.details.primaryActionLabel && item.details.onPrimaryAction ? (
              <>
                <Button type="button" mode="ghost" onClick={onClose}>
                  {isKm ? "បិទ" : "Close"}
                </Button>
                <Button
                  type="button"
                  mode="primary"
                  loading={
                    item.details.primaryActionLoading
                      ? { isLoading: true }
                      : undefined
                  }
                  disabled={item.details.primaryActionDisabled}
                  onClick={() => {
                    onBeforePrimaryAction?.()
                    item.details.onPrimaryAction?.()
                  }}
                >
                  {item.details.primaryActionLabel}
                </Button>
              </>
            ) : (
              <Button type="button" mode="primary" onClick={onClose}>
                {isKm ? "បិទ" : "Close"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}

const CONNECTION_STATUS_BADGE: Record<
  ConnectionStatus,
  { label: string; labelKm: string; type: BadgeType }
> = {
  active: { label: "Active", labelKm: "ដំណើរការ", type: "green" },
  pending: { label: "Pending", labelKm: "រង់ចាំ", type: "amber" },
  degraded: { label: "Degraded", labelKm: "មានបញ្ហាតិចតួច", type: "amber" },
  reauth_required: {
    label: "Reconnect required",
    labelKm: "ត្រូវភ្ជាប់ឡើងវិញ",
    type: "red",
  },
  disconnected: {
    label: "Disconnected",
    labelKm: "បានផ្តាច់",
    type: "gray",
  },
}

const CATEGORY_TABS: readonly {
  id: ChannelDirectoryCategory
  labelEn: string
  labelKm: string
}[] = [
  { id: "all", labelEn: "All", labelKm: "ទាំងអស់" },
  { id: "messaging", labelEn: "Messaging", labelKm: "សារ" },
  { id: "social", labelEn: "Social", labelKm: "បណ្តាញសង្គម" },
  { id: "automation", labelEn: "Automation", labelKm: "ស្វ័យប្រវត្តិ" },
]

function formatWebhookTimestamp(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatMessengerOAuthError(
  reason: string | null,
  locale: Locale
): string {
  switch (reason) {
    case "denied":
      return locale === "km"
        ? "ការអនុញ្ញាត Facebook ត្រូវបានបដិសេធ។ សូមសាកល្បងភ្ជាប់ម្តងទៀត ហើយអនុញ្ញាតសិទ្ធិ Page។"
        : "Facebook authorization was cancelled or denied. Try connecting again and grant Page permissions."
    case "no_pages":
      return locale === "km"
        ? "រកមិនឃើញ Facebook Page ដែលមានសិទ្ធិគ្រប់គ្រងទេ។"
        : "No eligible Facebook Pages were returned for this account."
    case "state_expired":
    case "state_invalid":
      return locale === "km"
        ? "សម័យភ្ជាប់ Facebook បានផុតកំណត់។ សូមសាកល្បងម្តងទៀត។"
        : "Facebook connection session expired. Start the connection flow again."
    case "unsupported":
      return locale === "km"
        ? "ការភ្ជាប់ Facebook Messenger មិនទាន់បានបើកដំណើរការទេ។"
        : "Facebook Messenger onboarding is not enabled in this environment."
    case "exchange_failed":
    default:
      return locale === "km"
        ? "មិនអាចភ្ជាប់ Facebook Page បានទេ។ សូមសាកល្បងម្តងទៀត។"
        : "Could not complete Facebook Page authorization. Please try again."
  }
}

function formatAiSummaryMode(
  config: AiAutoReplyConfig | undefined,
  isKm: boolean
): string {
  if (!config || !config.enabled) {
    return isKm ? "បិទ · On-demand តាម /support" : "Off · On-demand via /support"
  }
  switch (config.mode) {
    case "after_hours_only":
      return isKm
        ? `ក្រៅម៉ោង (${config.activeStartTime}–${config.activeEndTime})`
        : `After hours (${config.activeStartTime}–${config.activeEndTime})`
    case "always_when_unpaused":
      return isKm ? "ជានិច្ចពេលមិនផ្អាកបូត" : "Always when unpaused"
    default:
      return isKm ? "On-demand តាម /support" : "On-demand via /support"
  }
}

const pendingMessengerOAuthStores = new Set<string>()

export function SettingsChannelsSection({
  storeId,
  activeStore,
  locale,
  impersonationSessionId,
  readOnly = false,
  botHealthy,
  telegramChannelId,
  telegramChannelError,
  onTelegramChannelIdChange,
  onTelegramChannelBlur,
  onTelegramChannelKeyDown,
  settingsBusy,
  pendingAction,
  botConnecting,
  onOpenBotConnect,
  onReconnectBot,
  onDisconnectBot,
  aiAutoReplyConfig,
  canManageAutomation = true,
  onBeforeCloseAutomation,
  automationSection,
}: SettingsChannelsSectionProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isKm = locale === "km"

  const messengerParam = searchParams.get("messenger")
  const selectionTokenParam = searchParams.get("selectionToken")
  const errorReasonParam = searchParams.get("reason")

  const queryClient = useAppQueryClient()
  const { scope: merchantScope } = useMerchantQueryScope(storeId, {
    impersonationSessionId,
  })
  const channelsQuery = useStoreChannels(storeId, {
    enabled: Boolean(storeId),
    impersonationSessionId,
  })
  const overview = channelsQuery.data ?? null
  const loading = channelsQuery.loading
  const loadError = channelsQuery.error?.message ?? null

  const baseId = React.useId()
  const [searchQuery, setSearchQuery] = React.useState("")
  const [activeCategory, setActiveCategory] =
    React.useState<ChannelDirectoryCategory>("all")

  const [detailsItemId, setDetailsItemId] =
    React.useState<DirectoryAppItem["id"] | null>(null)
  const suppressDetailsCloseFocusRef = React.useRef(false)
  const [telegramDialogOpen, setTelegramDialogOpen] = React.useState(false)
  const [confirmDisconnectBot, setConfirmDisconnectBot] = React.useState(false)
  const [messengerDialogOpen, setMessengerDialogOpen] = React.useState(false)
  const [aiDialogOpen, setAiDialogOpen] = React.useState(false)

  const [connectingMessenger, setConnectingMessenger] = React.useState(false)

  const [disconnectTarget, setDisconnectTarget] =
    React.useState<ChannelConnectionDto | null>(null)
  const [disconnecting, setDisconnecting] = React.useState(false)
  const disconnectingRef = React.useRef(false)

  const [pagesDismissed, setPagesDismissed] = React.useState(false)
  const pagesOpen =
    messengerParam === "select" &&
    Boolean(selectionTokenParam) &&
    !readOnly &&
    !pagesDismissed
  const selectablePagesQuery = useMessengerSelectablePages(
    storeId,
    pagesOpen ? selectionTokenParam : null,
    { impersonationSessionId }
  )
  const [selectPageError, setSelectPageError] = React.useState<string | null>(
    null
  )
  const pagesLoading = selectablePagesQuery.loading
  const pagesError =
    selectPageError ?? selectablePagesQuery.error?.message ?? null
  const pageOptions = selectablePagesQuery.data ?? []
  const [selectingPageId, setSelectingPageId] = React.useState<string | null>(
    null
  )
  const selectingRef = React.useRef(false)
  const [dismissedOAuthError, setDismissedOAuthError] = React.useState(false)

  const clearMessengerQueryParams = React.useCallback(() => {
    router.replace("/settings/channels", { scroll: false })
  }, [router])

  const handleStartMessengerOAuth = React.useCallback(async () => {
    if (readOnly || !storeId || pendingMessengerOAuthStores.has(storeId)) return
    pendingMessengerOAuthStores.add(storeId)
    setConnectingMessenger(true)
    try {
      const res = await runServerAction(() =>
        startMessengerConnect(storeId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.error({
          heading: isKm
            ? "មិនអាចចាប់ផ្តើមភ្ជាប់ Messenger បានទេ"
            : "Could not start Messenger connection",
          description: res.message,
        })
        return
      }
      window.location.assign(res.data.authorizationUrl)
    } finally {
      pendingMessengerOAuthStores.delete(storeId)
      setConnectingMessenger(false)
    }
  }, [impersonationSessionId, isKm, readOnly, storeId])

  const handleSelectPage = async (page: MessengerPageOption) => {
    if (!selectionTokenParam || selectingRef.current || readOnly) return
    selectingRef.current = true
    setSelectingPageId(page.pageId)
    try {
      const res = await runServerAction(() =>
        selectMessengerPage(
          storeId,
          { selectionToken: selectionTokenParam, pageId: page.pageId },
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        setSelectPageError(res.message)
        return
      }
      setSelectPageError(null)
      setPagesDismissed(true)
      clearMessengerQueryParams()
      toast.success({
        heading: isKm
          ? `បានភ្ជាប់ Page ${page.name}`
          : `Connected ${page.name}`,
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.channels(merchantScope),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversationsRoot(merchantScope),
      })
    } finally {
      selectingRef.current = false
      setSelectingPageId(null)
    }
  }

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget || disconnectingRef.current || readOnly) return
    disconnectingRef.current = true
    setDisconnecting(true)
    try {
      const res = await runServerAction(() =>
        disconnectChannelConnection(
          storeId,
          disconnectTarget.id,
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        toast.error({
          heading: isKm
            ? "មិនអាចផ្តាច់ប៉ុស្តិ៍បានទេ"
            : "Could not disconnect channel",
          description: res.message,
        })
        return
      }
      setDisconnectTarget(null)
      toast.warning({
        heading: isKm ? "បានផ្តាច់ប៉ុស្តិ៍" : "Channel disconnected",
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.channels(merchantScope),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversationsRoot(merchantScope),
      })
    } finally {
      disconnectingRef.current = false
      setDisconnecting(false)
    }
  }

  const messengerConnections = (overview?.connections ?? []).filter(
    (conn) => conn.provider === "messenger"
  )
  const extraTelegramConnections = (overview?.connections ?? []).filter(
    (conn) => conn.provider === "telegram"
  )
  const messengerEnabled = Boolean(overview?.flags.messengerEnabled)
  const maxPerProvider = overview?.entitlements.maxConnectionsPerProvider ?? 1
  const messengerActiveConnections = messengerConnections.filter(
    (conn) => conn.status !== "disconnected"
  )
  const messengerActiveCount =
    overview?.entitlements.activeCountsByProvider?.messenger ??
    messengerActiveConnections.length
  const messengerQuotaReached = messengerActiveCount >= maxPerProvider
  const primaryMessenger =
    messengerActiveConnections[0] ?? messengerConnections[0] ?? null
  const messengerNeedsReauth = messengerConnections.some(
    (conn) => conn.status === "reauth_required"
  )

  const showOAuthErrorBanner =
    messengerParam === "error" && !dismissedOAuthError

  const handleDoneAiDialog = async () => {
    const ok = await onBeforeCloseAutomation?.()
    if (ok === false) return
    setAiDialogOpen(false)
  }

  const handleDismissAiDialog = () => {
    void onBeforeCloseAutomation?.()
    setAiDialogOpen(false)
  }

  const normalizedSearch = searchQuery.trim().toLowerCase()
  const isFiltered =
    normalizedSearch.length > 0 || activeCategory !== "all"

  const directoryItems: DirectoryAppItem[] = [
    {
      id: "telegram",
      name: "Telegram",
      category: "messaging",
      keywords: "telegram bot botfather channel webhook broadcast store",
      recommended: true,
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="telegram" className="size-6" />
        </ChannelIconTile>
      ),
      statusBadge: activeStore.botConnected ? (
        <Badge
          title={
            botHealthy
              ? isKm
                ? "ដំណើរការ"
                : "Connected"
              : isKm
                ? "មានបញ្ហា"
                : "Disconnected"
          }
          type={botHealthy ? "green" : "red"}
          size="micro"
        />
      ) : undefined,
      description: activeStore.botConnected ? (
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {activeStore.botUsername ? (
            <span className="font-mono">@{activeStore.botUsername.replace(/^@+/, "")}</span>
          ) : (
            <span>{isKm ? "បានភ្ជាប់បូត" : "Bot connected"}</span>
          )}
          {telegramChannelId.trim() ? (
            <span className="font-mono">· {telegramChannelId.trim()}</span>
          ) : null}
          {telegramChannelError ? (
            <span className="text-red-emphasis">· {telegramChannelError}</span>
          ) : null}
        </span>
      ) : isKm ? (
        "ឆ្លើយតបអតិថិជន និងបង្ហោះផលិតផលតាមបូត Telegram។"
      ) : (
        "Bot replies and channel product publishing."
      ),
      action: activeStore.botConnected ? undefined : readOnly ? null : (
        <Button
          type="button"
          mode="secondary"
          size="small"
          aria-label={isKm ? "ភ្ជាប់ Telegram" : "Connect Telegram"}
          disabled={
            (settingsBusy && pendingAction !== "reconnect") || botConnecting
          }
          loading={{ isLoading: pendingAction === "reconnect" }}
          onClick={onOpenBotConnect}
        >
          {isKm ? "ភ្ជាប់" : "Connect"}
        </Button>
      ),
      onDirectActivate: activeStore.botConnected
        ? () => setTelegramDialogOpen(true)
        : undefined,
      directActionLabel: activeStore.botConnected
        ? isKm
          ? "Telegram — កំណត់"
          : "Telegram — configure"
        : undefined,
      details: {
        categoryLabel: isKm ? "សារ" : "Messaging",
        summary: isKm
          ? "ភ្ជាប់បូត Telegram ដើម្បីបើកហាង Mini App ទទួលការបញ្ជាទិញ និងផ្សាយផលិតផលទៅប៉ុស្តិ៍។"
          : "Connect a store bot for Mini App shopping, automated order updates, and channel publishing.",
        statusLabel: activeStore.botConnected
          ? botHealthy
            ? isKm
              ? "ដំណើរការ"
              : "Connected"
            : isKm
              ? "បានផ្តាច់"
              : "Disconnected"
          : isKm
            ? "មិនទាន់ភ្ជាប់"
            : "Not connected",
        statusSummary: activeStore.botConnected
          ? activeStore.botUsername
            ? `@${activeStore.botUsername.replace(/^@+/, "")}${
                telegramChannelId.trim() ? ` · ${telegramChannelId.trim()}` : ""
              }`
            : isKm
              ? "បូត Telegram ត្រូវបានភ្ជាប់រួចរាល់"
              : "Bot token saved and encrypted"
          : isKm
            ? "មិនទាន់មានបូត Telegram ភ្ជាប់ជាមួយហាងនេះទេ។"
            : "No Telegram bot connected to this store yet.",
        features: [
          {
            title: isKm ? "ហាងក្នុង Telegram Mini App" : "In-chat Mini App storefront",
            description: isKm
              ? "អតិថិជនអាចមើលផលិតផល និងបញ្ជាទិញដោយផ្ទាល់ក្នុង Telegram។"
              : "Customers browse catalog items and check out inside Telegram.",
            icon: ShoppingBag01Icon,
          },
          {
            title: isKm ? "ជូនដំណឹងការបញ្ជាទិញ និង KHQR" : "Order & KHQR notifications",
            description: isKm
              ? "ផ្ញើវិក្កយបត្រ និងស្ថានភាពការបញ្ជាទិញដោយស្វ័យប្រវត្តិតាមបូត។"
              : "Send payment receipts and order status updates directly via bot chat.",
            icon: QrCodeIcon,
          },
          {
            title: isKm ? "បង្ហោះផលិតផលទៅប៉ុស្តិ៍" : "Channel product broadcasting",
            description: isKm
              ? "ចែករំលែកផលិតផល និងការប្រកាសទៅប៉ុស្តិ៍ Telegram របស់ហាង។"
              : "Publish products and announcements straight to your Telegram channel.",
            icon: Megaphone01Icon,
          },
          {
            title: isKm ? "សុវត្ថិភាព Token និង Webhook" : "Encrypted token & webhook sync",
            description: isKm
              ? "Token ត្រូវបានអ៊ិនគ្រីប ហើយអាចភ្ជាប់ Webhook ឡើងវិញបានភ្លាមៗ។"
              : "Credentials stay encrypted with one-click webhook reconnection.",
            icon: Shield01Icon,
          },
        ],
        primaryActionLabel: activeStore.botConnected
          ? isKm
            ? "កំណត់"
            : "Configure"
          : !readOnly
            ? isKm
              ? "ភ្ជាប់"
              : "Connect"
            : undefined,
        primaryActionLoading:
          !activeStore.botConnected && pendingAction === "reconnect",
        primaryActionDisabled: activeStore.botConnected
          ? settingsBusy || botConnecting
          : (settingsBusy && pendingAction !== "reconnect") || botConnecting,
        onPrimaryAction: activeStore.botConnected
          ? () => {
              setDetailsItemId(null)
              setTelegramDialogOpen(true)
            }
          : !readOnly
            ? () => {
                setDetailsItemId(null)
                onOpenBotConnect()
              }
            : undefined,
      },
    },
    {
      id: "messenger",
      name: "Messenger",
      category: "social",
      keywords: "facebook messenger meta page dm social inbox",
      recommended: true,
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="messenger" className="size-6" />
        </ChannelIconTile>
      ),
      statusBadge:
        messengerConnections.length > 0 ? (
          <Badge
            title={
              messengerNeedsReauth
                ? isKm
                  ? "ត្រូវភ្ជាប់ឡើងវិញ"
                  : "Reconnect required"
                : isKm
                  ? CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                      .labelKm
                  : CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                      .label
            }
            type={
              messengerNeedsReauth
                ? "red"
                : CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                    .type
            }
            size="micro"
          />
        ) : undefined,
      description:
        loading && !overview ? (
          isKm ? "កំពុងផ្ទុកស្ថានភាព…" : "Checking connection…"
        ) : messengerConnections.length > 0 ? (
          <span>
            {primaryMessenger?.displayName || "Facebook Page"}
            {messengerConnections.length > 1
              ? ` (+${messengerConnections.length - 1})`
              : ""}
          </span>
        ) : !messengerEnabled ? (
          isKm ? (
            "មិនទាន់បើកដំណើរការនៅក្នុងបរិស្ថាននេះទេ។"
          ) : (
            "Not enabled in this environment."
          )
        ) : isKm ? (
          "ទទួល និងឆ្លើយតបសារ Facebook Page ក្នុងប្រអប់សារ។"
        ) : (
          "Reply to Facebook Page messages from your inbox."
        ),
      action:
        loading && !overview ? (
          <Skeleton width="76px" height="28px" className="rounded-sm" />
        ) : messengerConnections.length > 0 || !messengerEnabled || readOnly ? null : (
          <Button
            type="button"
            mode="secondary"
            size="small"
            aria-label={isKm ? "ភ្ជាប់ Messenger" : "Connect Messenger"}
            loading={{ isLoading: connectingMessenger }}
            disabled={connectingMessenger || messengerQuotaReached}
            onClick={() => void handleStartMessengerOAuth()}
          >
            {isKm ? "ភ្ជាប់" : "Connect"}
          </Button>
        ),
      onDirectActivate:
        !(loading && !overview) && messengerConnections.length > 0
          ? () => setMessengerDialogOpen(true)
          : undefined,
      directActionLabel:
        !(loading && !overview) && messengerConnections.length > 0
          ? isKm
            ? "Messenger — កំណត់"
            : "Messenger — configure"
          : undefined,
      details: {
        categoryLabel: isKm ? "បណ្តាញសង្គម" : "Social",
        summary: isKm
          ? "ភ្ជាប់ Facebook Page ដើម្បីទទួល និងឆ្លើយតបសារអតិថិជនពីប្រអប់សារតែមួយ។"
          : "Connect a Facebook Page to reply to customer messages and manage orders from one inbox.",
        statusLabel:
          loading && !overview
            ? isKm
              ? "កំពុងផ្ទុក…"
              : "Checking"
            : messengerConnections.length > 0
              ? messengerNeedsReauth
                ? isKm
                  ? "ត្រូវភ្ជាប់ឡើងវិញ"
                  : "Reconnect required"
                : isKm
                  ? CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                      .labelKm
                  : CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                      .label
              : !messengerEnabled
                ? isKm
                  ? "មិនទាន់មាន"
                  : "Unavailable"
                : isKm
                  ? "មិនទាន់ភ្ជាប់"
                  : "Not connected",
        statusSummary:
          messengerConnections.length > 0
            ? isKm
              ? `បានភ្ជាប់ ${messengerActiveCount} / ${maxPerProvider} Page (${primaryMessenger?.displayName || "Facebook Page"})`
              : `${messengerActiveCount} / ${maxPerProvider} Page connected (${primaryMessenger?.displayName || "Facebook Page"})`
            : !messengerEnabled
              ? isKm
                ? "មិនទាន់បើកដំណើរការនៅក្នុងបរិស្ថាននេះទេ។"
                : "Messenger onboarding is not enabled in this environment."
              : isKm
                ? `អាចភ្ជាប់បានរហូតដល់ ${maxPerProvider} Page លើគម្រោង ${activeStore.plan}។`
                : `Connect up to ${maxPerProvider} ${maxPerProvider === 1 ? "Page" : "Pages"} on the ${activeStore.plan} plan.`,
        features: [
          {
            title: isKm ? "ឆ្លើយតបក្នុងប្រអប់សារតែមួយ" : "Unified inbox replies",
            description: isKm
              ? "ទទួល និងឆ្លើយតបសារ Facebook Page រួមជាមួយ Telegram។"
              : "Handle Facebook Page threads alongside Telegram chats in one inbox.",
            icon: InboxIcon,
          },
          {
            title: isKm ? "ផ្ញើផលិតផល និងតំណទូទាត់" : "Catalog & checkout links",
            description: isKm
              ? "ចែករំលែកផលិតផល និងតំណបង់ប្រាក់ភ្លាមៗក្នុងការជជែក។"
              : "Share product cards and payment links directly inside conversations.",
            icon: CreditCardLinkIcon,
          },
          {
            title: isKm ? "តាមដានសុខភាពការតភ្ជាប់" : "Connection health tracking",
            description: isKm
              ? "តាមដាន Webhook និងជូនដំណឹងពេលត្រូវអនុញ្ញាតសិទ្ធិ Page ឡើងវិញ។"
              : "Track last webhook activity and re-authorize expired Pages cleanly.",
            icon: Activity01Icon,
          },
        ],
        primaryActionLabel:
          !(loading && !overview) && messengerConnections.length > 0
            ? isKm
              ? "កំណត់"
              : "Configure"
            : !(loading && !overview) &&
                messengerEnabled &&
                !readOnly &&
                !messengerQuotaReached
              ? isKm
                ? "ភ្ជាប់"
                : "Connect"
              : undefined,
        primaryActionLoading:
          messengerConnections.length === 0 && connectingMessenger,
        primaryActionDisabled:
          messengerConnections.length === 0 &&
          (connectingMessenger || messengerQuotaReached),
        onPrimaryAction:
          !(loading && !overview) && messengerConnections.length > 0
            ? () => {
                setDetailsItemId(null)
                setMessengerDialogOpen(true)
              }
            : !(loading && !overview) &&
                messengerEnabled &&
                !readOnly &&
                !messengerQuotaReached
              ? () => {
                  setDetailsItemId(null)
                  void handleStartMessengerOAuth()
                }
              : undefined,
      },
    },
    {
      id: "instagram",
      name: "Instagram",
      category: "social",
      keywords: "instagram ig dm stories social meta",
      recommended: false,
      comingSoon: true,
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="instagram" className="size-6" />
        </ChannelIconTile>
      ),
      description: isFiltered
        ? isKm
          ? "ឆាប់ៗនេះ · ឆ្លើយតបសារ Instagram DM និង Story។"
          : "Coming soon · Instagram DMs and story replies."
        : isKm
          ? "ឆ្លើយតបសារ Instagram DM និង Story។"
          : "Instagram DMs and story replies.",
      details: {
        categoryLabel: isKm ? "បណ្តាញសង្គម" : "Social",
        summary: isKm
          ? "ឆ្លើយតបសារ Instagram DM និង Story របស់អតិថិជនពីប្រអប់សារតែមួយ។"
          : "Respond to customer Instagram DMs and story replies from your store inbox.",
        statusLabel: isKm ? "ឆាប់ៗនេះ" : "Coming soon",
        statusSummary: isKm
          ? "បណ្តាញនេះកំពុងរៀបចំ និងមិនទាន់បើកឱ្យភ្ជាប់នៅឡើយទេ។"
          : "Instagram channel onboarding is in development and not yet available to connect.",
        features: [
          {
            title: isKm ? "បញ្ជូនសារ DM និង Story" : "DM & story-reply routing",
            description: isKm
              ? "ប្រមូលសារ DM និងការឆ្លើយតប Story ចូលប្រអប់សារតែមួយ។"
              : "Route incoming DMs and story mentions into your team support queue.",
            icon: Message01Icon,
          },
          {
            title: isKm ? "ផ្ញើផលិតផលក្នុងសារ" : "In-thread catalog sharing",
            description: isKm
              ? "ភ្ជាប់តំណផលិតផល និងការទូទាត់ទៅអតិថិជនក្នុងការជជែក។"
              : "Send catalog items and checkout links directly in customer threads.",
            icon: ShoppingBag02Icon,
          },
          {
            title: isKm ? "ភ្ជាប់ប្រវត្តិអតិថិជន" : "Linked customer order context",
            description: isKm
              ? "តាមដានការបញ្ជាទិញ និងព័ត៌មានអតិថិជនជាមួយប្រអប់សារ។"
              : "Keep buyer inquiries connected with order status and store history.",
            icon: Package01Icon,
          },
        ],
      },
    },
    {
      id: "whatsapp",
      name: "WhatsApp",
      category: "messaging",
      keywords: "whatsapp business messaging phone chat",
      recommended: false,
      comingSoon: true,
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon
            provider={"whatsapp" as ChannelProvider}
            className="size-6"
          />
        </ChannelIconTile>
      ),
      description: isFiltered
        ? isKm
          ? "ឆាប់ៗនេះ · ជជែក និងផ្ញើព័ត៌មានការបញ្ជាទិញតាម WhatsApp។"
          : "Coming soon · Customer chats and order updates on WhatsApp."
        : isKm
          ? "ជជែក និងផ្ញើព័ត៌មានការបញ្ជាទិញតាម WhatsApp។"
          : "Customer chats and order updates on WhatsApp.",
      details: {
        categoryLabel: isKm ? "សារ" : "Messaging",
        summary: isKm
          ? "ជជែកគាំទ្រអតិថិជន និងផ្ញើការជូនដំណឹងការបញ្ជាទិញតាម WhatsApp Business។"
          : "Support customer conversations and share order updates via WhatsApp Business.",
        statusLabel: isKm ? "ឆាប់ៗនេះ" : "Coming soon",
        statusSummary: isKm
          ? "បណ្តាញនេះកំពុងរៀបចំ និងមិនទាន់បើកឱ្យភ្ជាប់នៅឡើយទេ។"
          : "WhatsApp Business integration is in development and not yet available to connect.",
        features: [
          {
            title: isKm ? "ជជែកគាំទ្រអតិថិជន" : "Direct customer support chat",
            description: isKm
              ? "ឆ្លើយតបសំណួរអតិថិជនតាម WhatsApp ពីប្រអប់សារហាងតែមួយ។"
              : "Respond to WhatsApp inquiries from the same unified store inbox.",
            icon: MessageNotification01Icon,
          },
          {
            title: isKm ? "ជូនដំណឹងការបញ្ជាទិញ និងដឹកជញ្ជូន" : "Order & delivery updates",
            description: isKm
              ? "ជូនដំណឹងពេលការបញ្ជាទិញត្រូវបានបង់ប្រាក់ រៀបចំ និងដឹកជញ្ជូន។"
              : "Notify buyers automatically when orders are paid, packed, or dispatched.",
            icon: DeliveryBox01Icon,
          },
          {
            title: isKm ? "គ្រប់គ្រងរួមគ្នាជាក្រុម" : "Shared team visibility",
            description: isKm
              ? "បែងចែកការជជែក និងតាមដានការឆ្លើយតបក្នុងក្រុមការងារ។"
              : "Assign conversations and coordinate replies across your store team.",
            icon: UserGroupIcon,
          },
        ],
      },
    },
    ...(canManageAutomation && aiAutoReplyConfig
      ? [
          {
            id: "ai-auto-reply" as const,
            name: isKm ? "AI ឆ្លើយតបស្វ័យប្រវត្តិ" : "AI auto-reply",
            category: "automation" as const,
            keywords: "ai auto reply assistant support faq schedule",
            recommended: false,
            icon: (
              <ChannelIconTile>
                <AiBotAvatar locale={locale} size={24} />
              </ChannelIconTile>
            ),
            statusBadge: aiAutoReplyConfig.enabled ? (
              <Badge
                title={isKm ? "បើក" : "Active"}
                type="green"
                size="micro"
              />
            ) : undefined,
            description: formatAiSummaryMode(aiAutoReplyConfig, isKm),
            onDirectActivate: () => setAiDialogOpen(true),
            directActionLabel: isKm
              ? "AI ឆ្លើយតបស្វ័យប្រវត្តិ — កំណត់"
              : "AI auto-reply — configure",
            details: {
              categoryLabel: isKm ? "ស្វ័យប្រវត្តិ" : "Automation",
              summary: isKm
                ? "ជំនួយការ AI ឆ្លើយសំណួរអតិថិជនដោយផ្អែកលើផលិតផល ម៉ោងធ្វើការ និងគោលការណ៍ហាង។"
                : "Automated assistant replies powered by your store catalog, active hours, and policies.",
              statusLabel: aiAutoReplyConfig.enabled
                ? isKm
                  ? "បើក"
                  : "Active"
                : isKm
                  ? "បិទ"
                  : "Off",
              statusSummary: `${formatAiSummaryMode(aiAutoReplyConfig, isKm)} · ${
                isKm
                  ? `ដែនកំណត់ ${aiAutoReplyConfig.dailyReplyCap}/ថ្ងៃ`
                  : `Daily cap ${aiAutoReplyConfig.dailyReplyCap}`
              }`,
              features: [
                {
                  title: isKm ? "ឆ្លើយសំណួរពីកាតាឡុក" : "Catalog & FAQ answers",
                  description: isKm
                    ? "ឆ្លើយតម្លៃ ស្តុក និងព័ត៌មានហាងដោយផ្អែកលើទិន្នន័យបច្ចុប្បន្ន។"
                    : "Answers product prices, stock, and store questions using current store data.",
                  icon: SparklesIcon,
                },
                {
                  title: isKm ? "កំណត់ម៉ោងឆ្លើយតប" : "Schedule controls",
                  description: isKm
                    ? "ជ្រើសរើស On-demand (/support) ក្រៅម៉ោង (ICT) ឬជានិច្ច។"
                    : "Run on-demand (/support), after hours (ICT), or always when unpaused.",
                  icon: Clock01Icon,
                },
                {
                  title: isKm ? "ដែនកំណត់ និងគោលការណ៍" : "Daily cap & policy note",
                  description: isKm
                    ? "កំណត់ចំនួនឆ្លើយតបប្រចាំថ្ងៃ និងបន្ថែមគោលការណ៍ជាក់លាក់របស់ហាង។"
                    : "Set a daily AI reply cap and provide store-specific handoff instructions.",
                  icon: File01Icon,
                },
              ],
              primaryActionLabel: automationSection
                ? isKm
                  ? "កំណត់"
                  : "Configure"
                : undefined,
              onPrimaryAction: automationSection
                ? () => {
                    setDetailsItemId(null)
                    setAiDialogOpen(true)
                  }
                : undefined,
            },
          },
        ]
      : []),
  ]

  const activeDetailsItem =
    detailsItemId !== null
      ? (directoryItems.find((item) => item.id === detailsItemId) ?? null)
      : null

  const filteredItems = directoryItems.filter((item) => {
    if (activeCategory !== "all" && item.category !== activeCategory) {
      return false
    }
    if (!normalizedSearch) return true
    const haystack = `${item.name} ${item.keywords}`.toLowerCase()
    return haystack.includes(normalizedSearch)
  })

  const recommendedItems = filteredItems.filter((item) => item.recommended)
  const messagingItems = filteredItems.filter(
    (item) => item.category === "messaging" && (!isFiltered ? !item.recommended : true)
  )
  const socialItems = filteredItems.filter(
    (item) => item.category === "social" && (!isFiltered ? !item.recommended : true)
  )
  const upcomingItems = filteredItems.filter((item) => item.comingSoon)
  const automationItems = filteredItems.filter(
    (item) => item.category === "automation"
  )

  const sections: {
    id: string
    title: string
    items: DirectoryAppItem[]
    action?: React.ReactNode
  }[] = isFiltered
    ? [
        ...(messagingItems.length > 0
          ? [
              {
                id: "messaging",
                title: isKm ? "កម្មវិធីផ្ញើសារ" : "Messaging",
                items: messagingItems,
              },
            ]
          : []),
        ...(socialItems.length > 0
          ? [
              {
                id: "social",
                title: isKm ? "បណ្តាញសង្គម" : "Social",
                items: socialItems,
              },
            ]
          : []),
        ...(automationItems.length > 0
          ? [
              {
                id: "automation",
                title: isKm ? "ស្វ័យប្រវត្តិ" : "Automation",
                items: automationItems,
              },
            ]
          : []),
      ]
    : [
        ...(recommendedItems.length > 0
          ? [
              {
                id: "recommended",
                title: isKm ? "ណែនាំសម្រាប់អ្នក" : "Recommended for you",
                items: recommendedItems,
              },
            ]
          : []),
        ...(upcomingItems.length > 0
          ? [
              {
                id: "coming-soon",
                title: isKm ? "ប៉ុស្តិ៍ឆាប់ៗនេះ" : "Coming soon",
                items: upcomingItems,
              },
            ]
          : []),
        ...(automationItems.length > 0
          ? [
              {
                id: "automation",
                title: isKm ? "ស្វ័យប្រវត្តិ" : "Automation",
                items: automationItems,
              },
            ]
          : []),
      ]

  const resetFilters = () => {
    setSearchQuery("")
    setActiveCategory("all")
  }

  const directoryPanel = loading && !overview ? (
    <SkeletonGroup
      label={isKm ? "កំពុងផ្ទុកបណ្តាញ" : "Loading channels"}
      className="-mx-3 grid grid-cols-1 gap-x-2 gap-y-1 sm:grid-cols-2"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="flex min-h-12 items-center justify-between gap-4 rounded-xl px-3 py-2.5"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <SkeletonText variant="text-body-small-medium" width="96px" />
              <SkeletonText variant="text-body-mini-regular" width="180px" />
            </div>
          </div>
          <Skeleton width="76px" height="28px" className="shrink-0 rounded-sm" />
        </div>
      ))}
    </SkeletonGroup>
  ) : sections.length === 0 ? (
    <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
      <EmptyState
        size="section"
        icon="search"
        title={
          isKm
            ? "រកមិនឃើញបណ្តាញដែលត្រូវគ្នាទេ"
            : "No matching channels"
        }
        description={
          isKm
            ? "សូមសម្អាតពាក្យស្វែងរក ឬប្តូរប្រភេទបណ្តាញ។"
            : "Try clearing your search or switching channel categories."
        }
        action={
          <Button type="button" mode="secondary" onClick={resetFilters}>
            {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
          </Button>
        }
      />
    </div>
  ) : (
    <div className="flex flex-col gap-8">
      {sections.map((section) => (
        <section key={section.id} className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              className={cn(
                "text-body-regular-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {section.title}
            </h2>
            {section.action}
          </div>

          <div className="-mx-3 grid grid-cols-1 gap-x-2 gap-y-1 sm:grid-cols-2">
            {section.items.map((item) => {
              const descId = `${baseId}-channel-desc-${item.id}`
              return (
                <div
                  key={item.id}
                  className={cn(
                    "relative flex min-h-12 min-w-0 items-center justify-between gap-4 rounded-xl px-3 py-2.5",
                    "transition-colors duration-150 ease-out motion-reduce:transition-none",
                    "hover:bg-bg-tertiary dark:hover:bg-bg-secondary",
                    "has-[>[data-slot=channel-item-trigger]:active]:bg-bg-quaternary dark:has-[>[data-slot=channel-item-trigger]:active]:bg-bg-tertiary"
                  )}
                >
                  <button
                    type="button"
                    data-slot="channel-item-trigger"
                    onClick={() => {
                      if (item.onDirectActivate) {
                        item.onDirectActivate()
                      } else {
                        setDetailsItemId(item.id)
                      }
                    }}
                    aria-label={
                      item.directActionLabel ??
                      (isKm
                        ? `${item.name} — មើលព័ត៌មានលម្អិត`
                        : `${item.name} — view details`)
                    }
                    aria-describedby={descId}
                    className="absolute inset-0 cursor-pointer rounded-xl bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
                  />
                  <div className="pointer-events-none relative z-10 flex min-w-0 flex-1 items-center gap-3">
                    <div className="shrink-0">{item.icon}</div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "text-body-small-medium text-text-primary",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {item.name}
                        </span>
                        {item.statusBadge}
                      </div>
                      <p
                        id={descId}
                        className={cn(
                          "wrap-anywhere text-body-mini-regular text-text-secondary",
                          isKm && "leading-relaxed"
                        )}
                      >
                        {item.description}
                      </p>
                    </div>
                  </div>
                  {item.action ? (
                    <div className="relative z-10 shrink-0">{item.action}</div>
                  ) : item.onDirectActivate ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none relative z-10 shrink-0 text-text-tertiary"
                    >
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        className="size-4 rtl:rotate-180"
                      />
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        {showOAuthErrorBanner ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-red-border bg-red-muted-fill px-3.5 py-2.5 text-red-emphasis"
          >
            <p
              className={cn(
                "max-w-prose text-body-small-regular",
                isKm && "leading-relaxed"
              )}
            >
              {formatMessengerOAuthError(errorReasonParam, locale)}
            </p>
            <Button
              type="button"
              mode="ghost"
              size="icon-xs"
              aria-label="Dismiss Facebook error"
              onClick={() => {
                setDismissedOAuthError(true)
                clearMessengerQueryParams()
              }}
            >
              <HugeiconsIcon
                icon={Cancel01Icon}
                strokeWidth={2}
                aria-hidden="true"
              />
            </Button>
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-amber-border bg-amber-muted-fill px-3.5 py-2.5 text-amber-emphasis"
          >
            <span className="text-body-mini-regular">{loadError}</span>
            <Button
              type="button"
              mode="ghost"
              size="micro"
              iconStart={
                <HugeiconsIcon
                  icon={RepeatIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={() => void channelsQuery.refresh()}
            >
              {isKm ? "សាកល្បងម្តងទៀត" : "Retry"}
            </Button>
          </div>
        ) : null}

        <div role="status" aria-live="polite" className="sr-only">
          {isFiltered && !loading
            ? filteredItems.length === 0
              ? isKm
                ? "រកមិនឃើញបណ្តាញដែលត្រូវគ្នាទេ"
                : "No matching channels"
              : isKm
                ? `រកឃើញបណ្តាញ ${filteredItems.length}`
                : `${filteredItems.length} ${filteredItems.length === 1 ? "channel" : "channels"} found`
            : ""}
        </div>

        <Tabs.Root
          value={activeCategory}
          onValueChange={(next) =>
            setActiveCategory(next as ChannelDirectoryCategory)
          }
          className="flex flex-col gap-6"
        >
          <div className="flex flex-col gap-3">
            <SearchField
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={isKm ? "ស្វែងរកបណ្តាញ" : "Search channels"}
              aria-label={isKm ? "ស្វែងរកបណ្តាញ" : "Search channels"}
              clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear channel search"}
              inputClassName="text-base sm:text-body-small-regular"
            />

            <Tabs.List
              variant="line"
              divider="bottom"
              size="small"
              aria-label={isKm ? "ប្រភេទបណ្តាញ" : "Channel categories"}
            >
              {CATEGORY_TABS.map((tab) => (
                <Tabs.Trigger key={tab.id} value={tab.id}>
                  <span className={isKm ? "leading-relaxed" : undefined}>
                    {isKm ? tab.labelKm : tab.labelEn}
                  </span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </div>

          {CATEGORY_TABS.map((tab) => (
            <Tabs.Content key={tab.id} value={tab.id}>
              {directoryPanel}
            </Tabs.Content>
          ))}
        </Tabs.Root>
      </div>

      {/* Channel details overview dialog */}
      <ChannelDetailsDialog
        item={activeDetailsItem}
        isKm={isKm}
        onBeforePrimaryAction={() => {
          suppressDetailsCloseFocusRef.current = true
        }}
        onClose={() => setDetailsItemId(null)}
        onCloseAutoFocus={(event) => {
          if (suppressDetailsCloseFocusRef.current) {
            suppressDetailsCloseFocusRef.current = false
            event.preventDefault()
          }
        }}
      />

      {/* Telegram configuration dialog */}
      <Dialog open={telegramDialogOpen} onOpenChange={setTelegramDialogOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider className="flex-row items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {isKm ? "ការកំណត់ Telegram" : "Telegram settings"}
                </span>
              </DialogTitle>
              <DialogDescription>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {isKm
                    ? "គ្រប់គ្រងបូត Webhook និងប៉ុស្តិ៍សម្រាប់បង្ហោះផលិតផល។"
                    : "Manage your store bot webhook and product broadcast channel."}
                </span>
              </DialogDescription>
            </div>
            <DialogCloseButton
              aria-label={isKm ? "បិទការកំណត់ Telegram" : "Close Telegram settings"}
            />
          </DialogHeader>

          <DialogBody>
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg-secondary px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <ChannelIconTile>
                    <ChannelProviderIcon provider="telegram" className="size-6" />
                  </ChannelIconTile>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate font-mono text-body-small-medium text-text-primary">
                      {activeStore.botUsername
                        ? `@${activeStore.botUsername.replace(/^@+/, "")}`
                        : isKm
                          ? "បូត Telegram"
                          : "Telegram bot"}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {isKm
                        ? "Token ត្រូវបានអ៊ិនគ្រីបដោយសុវត្ថិភាព"
                        : "Token stays encrypted"}
                    </span>
                  </div>
                </div>
                {activeStore.botConnected && botHealthy ? (
                  <span className="shrink-0 text-body-mini-medium text-green-emphasis">
                    {isKm ? "ដំណើរការ" : "Webhook healthy"}
                  </span>
                ) : (
                  <Badge
                    title={
                      activeStore.botConnected
                        ? isKm
                          ? "បានផ្តាច់"
                          : "Disconnected"
                        : isKm
                          ? "មិនទាន់ភ្ជាប់"
                          : "Not connected"
                    }
                    type={activeStore.botConnected ? "red" : "gray"}
                    size="small"
                  />
                )}
              </div>

              <Input
                id="settings-telegram-channel"
                label={isKm ? "ប៉ុស្តិ៍ Telegram" : "Telegram channel"}
                endLabel={isKm ? "ស្រេចចិត្ត" : "Optional"}
                hint={
                  isKm
                    ? "បន្ថែមបូតជាអ្នកគ្រប់គ្រងប៉ុស្តិ៍ រួចបញ្ចូល @channelusername ឬលេខសម្គាល់ -100…។"
                    : "Add your bot as channel admin, then enter @channelusername or a -100… ID."
                }
                placeholder="@yourshopchannel or -100..."
                value={telegramChannelId}
                onChange={(event) =>
                  onTelegramChannelIdChange(event.target.value)
                }
                onBlur={onTelegramChannelBlur}
                onKeyDown={onTelegramChannelKeyDown}
                disabled={readOnly}
                inputClassName="font-mono"
                reserveFeedbackSpace
                error={Boolean(telegramChannelError)}
                errorMessage={telegramChannelError ?? undefined}
              />

              {extraTelegramConnections.length > 1 ? (
                <div className="flex flex-col gap-2">
                  <span className="text-body-mini-medium text-text-secondary">
                    {isKm ? "ការតភ្ជាប់បន្ថែម" : "Additional connections"}
                  </span>
                  <div className="divide-y divide-border-gray rounded-xl border border-border-gray">
                    {extraTelegramConnections.map((conn) => {
                      const badge = CONNECTION_STATUS_BADGE[conn.status]
                      const webhookLabel = formatWebhookTimestamp(
                        conn.lastWebhookAt
                      )
                      return (
                        <div
                          key={conn.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {conn.displayName || conn.handle || "Telegram bot"}
                            </span>
                            <span className="truncate font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                              {conn.handle || conn.externalAccountId}
                              {webhookLabel
                                ? ` · Last webhook ${webhookLabel}`
                                : ""}
                            </span>
                          </div>
                          {conn.status === "active" ? (
                            <span className="shrink-0 text-body-mini-regular text-text-secondary">
                              {isKm ? badge.labelKm : badge.label}
                            </span>
                          ) : (
                            <Badge
                              title={isKm ? badge.labelKm : badge.label}
                              type={badge.type}
                              size="small"
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </DialogBody>

          <DialogFooter divider className="flex-wrap justify-between gap-2">
            {activeStore.botConnected && !readOnly ? (
              <Button
                type="button"
                mode="ghost"
                disabled={settingsBusy || botConnecting}
                onClick={() => setConfirmDisconnectBot(true)}
              >
                {isKm ? "ផ្តាច់បូត" : "Disconnect"}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {activeStore.botConnected && !readOnly ? (
                <Button
                  type="button"
                  mode="secondary"
                  iconStart="refresh"
                  loading={{ isLoading: pendingAction === "reconnect" }}
                  disabled={settingsBusy || botConnecting}
                  onClick={onReconnectBot}
                >
                  {isKm ? "ភ្ជាប់ឡើងវិញ" : "Reconnect"}
                </Button>
              ) : null}
              <Button
                type="button"
                mode="primary"
                onClick={() => {
                  onTelegramChannelBlur?.()
                  setTelegramDialogOpen(false)
                }}
              >
                {isKm ? "រួចរាល់" : "Done"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Facebook Messenger management dialog */}
      <Dialog open={messengerDialogOpen} onOpenChange={setMessengerDialogOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider className="flex-row items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  Messenger
                </span>
              </DialogTitle>
              <DialogDescription>
                <span className={cn("tabular-nums", isKm && "leading-relaxed")}>
                  {isKm
                    ? `${messengerActiveCount} / ${maxPerProvider} ការតភ្ជាប់ Messenger បានប្រើលើគម្រោង ${activeStore.plan}។`
                    : `${messengerActiveCount} / ${maxPerProvider} Messenger ${maxPerProvider === 1 ? "connection" : "connections"} used on ${activeStore.plan} plan.`}
                </span>
              </DialogDescription>
            </div>
            <DialogCloseButton
              aria-label={isKm ? "បិទការកំណត់ Messenger" : "Close Messenger settings"}
            />
          </DialogHeader>

          <DialogBody>
            {messengerConnections.length === 0 ? (
              <EmptyState
                size="section"
                icon="inbox"
                title={isKm ? "មិនទាន់មាន Page ភ្ជាប់ទេ" : "No Facebook Pages connected"}
                description={
                  isKm
                    ? "ភ្ជាប់ Facebook Page របស់អ្នកដើម្បីចាប់ផ្តើមទទួលសារ។"
                    : "Authorize an eligible Facebook Page to connect it to this store."
                }
              />
            ) : (
              <div className="divide-y divide-border-gray rounded-xl border border-border-gray">
                {messengerConnections.map((conn) => {
                  const badge = CONNECTION_STATUS_BADGE[conn.status]
                  const webhookLabel = formatWebhookTimestamp(conn.lastWebhookAt)
                  const needsReauth =
                    conn.status === "reauth_required" ||
                    conn.status === "disconnected"
                  return (
                    <div
                      key={conn.id}
                      className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {conn.displayName || "Facebook Page"}
                          </span>
                          {conn.status !== "active" ? (
                            <Badge
                              title={isKm ? badge.labelKm : badge.label}
                              type={badge.type}
                              size="micro"
                            />
                          ) : null}
                        </div>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-mini-regular text-text-secondary tabular-nums">
                          {conn.status === "active" ? (
                            <span>{isKm ? badge.labelKm : badge.label} ·</span>
                          ) : null}
                          <span className="font-mono">
                            Page {conn.externalAccountId}
                          </span>
                          {webhookLabel ? (
                            <span>· Last webhook {webhookLabel}</span>
                          ) : null}
                          {conn.status === "reauth_required" ? (
                            <span className="text-red-emphasis">
                              · Authorization expired
                            </span>
                          ) : null}
                        </span>
                      </div>

                      {!readOnly ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {needsReauth ? (
                            <Button
                              type="button"
                              mode="secondary"
                              size="small"
                              loading={{ isLoading: connectingMessenger }}
                              disabled={connectingMessenger}
                              onClick={() => void handleStartMessengerOAuth()}
                            >
                              {isKm ? "ភ្ជាប់ឡើងវិញ" : "Reconnect"}
                            </Button>
                          ) : null}
                          {conn.status !== "disconnected" ? (
                            <Button
                              type="button"
                              mode="ghost"
                              size="small"
                              disabled={disconnecting}
                              onClick={() => setDisconnectTarget(conn)}
                            >
                              {isKm ? "ផ្តាច់" : "Disconnect"}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </DialogBody>

          <DialogFooter divider className="flex-wrap">
            <Button
              type="button"
              mode="ghost"
              onClick={() => setMessengerDialogOpen(false)}
            >
              {isKm ? "បិទ" : "Close"}
            </Button>
            {messengerEnabled && !readOnly && !messengerQuotaReached ? (
              <Button
                type="button"
                mode="primary"
                loading={{ isLoading: connectingMessenger }}
                disabled={connectingMessenger}
                onClick={() => void handleStartMessengerOAuth()}
              >
                {isKm ? "ភ្ជាប់ Page" : "Connect Facebook Page"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* OAuth callback page picker dialog */}
      <Dialog
        open={pagesOpen}
        onOpenChange={(nextOpen) => {
          if (selectingRef.current && !nextOpen) return
          if (!nextOpen) {
            setPagesDismissed(true)
            setSelectPageError(null)
            clearMessengerQueryParams()
          }
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider className="flex-row items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {isKm ? "ជ្រើសរើស Facebook Page" : "Select a Facebook Page"}
                </span>
              </DialogTitle>
              <DialogDescription>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {isKm
                    ? "ជ្រើសរើស Page ដែលអ្នកចង់ភ្ជាប់ជាមួយប្រអប់សារហាងនេះ។"
                    : "Choose the authorized Page to connect to this store's inbox."}
                </span>
              </DialogDescription>
            </div>
            <DialogCloseButton disabled={selectingPageId !== null} />
          </DialogHeader>

          <DialogBody>
            {pagesLoading ? (
              <div className="flex flex-col divide-y divide-border-gray">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 py-3">
                    <Skeleton className="size-10 shrink-0 rounded-full" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <SkeletonText variant="text-body-small-medium" width="50%" />
                      <SkeletonText variant="text-body-mini-regular" width="35%" />
                    </div>
                  </div>
                ))}
              </div>
            ) : pagesError ? (
              <EmptyState
                size="section"
                icon="warning"
                title="Could not load Facebook Pages"
                description={pagesError}
              />
            ) : pageOptions.length === 0 ? (
              <EmptyState
                size="section"
                icon="inbox"
                title="No Pages available"
                description="Grant access to at least one Facebook Page and try again."
              />
            ) : (
              <div className="flex flex-col divide-y divide-border-gray">
                {pageOptions.map((page) => {
                  const isAlready = page.alreadyConnectedToStoreId === storeId
                  const isConnectingThis = selectingPageId === page.pageId
                  return (
                    <div
                      key={page.pageId}
                      className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Avatar
                          src={toSafeMediaUrl(page.pictureUrl) ?? undefined}
                          fallbackText={page.name}
                          imageAlt={page.name}
                          size={40}
                          className="shrink-0 rounded-full"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {page.name}
                          </span>
                          <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                            {page.category
                              ? `${page.category} · ${page.pageId}`
                              : page.pageId}
                            {isAlready ? " · Connected" : ""}
                          </span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        mode={isAlready ? "secondary" : "primary"}
                        size="small"
                        iconStart="check"
                        loading={{ isLoading: isConnectingThis }}
                        disabled={selectingPageId !== null}
                        onClick={() => void handleSelectPage(page)}
                      >
                        {isAlready ? "Reconnect" : "Connect"}
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="ghost"
              disabled={selectingPageId !== null}
              onClick={() => {
                setPagesDismissed(true)
                setSelectPageError(null)
                clearMessengerQueryParams()
              }}
            >
              {isKm ? "បោះបង់" : "Cancel"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDisconnectBot}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && pendingAction !== "disconnect") {
            setConfirmDisconnectBot(false)
          }
        }}
        overlayZIndex="drawer"
        variant="destructive"
        isLoading={pendingAction === "disconnect"}
        title={isKm ? "ផ្តាច់បូត Telegram?" : "Disconnect Telegram bot?"}
        description={
          isKm
            ? "ការឆ្លើយតបបូត និងការផ្ញើសារជាក្រុមនឹងផ្អាករហូតដល់អ្នកភ្ជាប់ឡើងវិញ។"
            : "Bot replies, webhook updates, and broadcasts will pause until you reconnect."
        }
        confirmText={isKm ? "ផ្តាច់បូត" : "Disconnect bot"}
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        onConfirm={() => {
          setConfirmDisconnectBot(false)
          setTelegramDialogOpen(false)
          onDisconnectBot()
        }}
      />

      <ConfirmDialog
        open={disconnectTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !disconnectingRef.current) {
            setDisconnectTarget(null)
          }
        }}
        overlayZIndex="drawer"
        variant="destructive"
        isLoading={disconnecting}
        title={`Disconnect ${disconnectTarget?.displayName || "channel"}?`}
        description="Outbound replies for this Page will pause until you reconnect. Existing conversations, orders, and payment links remain preserved."
        confirmText="Disconnect"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmDisconnect()}
      />

      {/* AI auto-reply configuration dialog */}
      {canManageAutomation && automationSection ? (
        <Dialog
          open={aiDialogOpen}
          onOpenChange={(nextOpen) => {
            if (nextOpen) {
              setAiDialogOpen(true)
            } else {
              handleDismissAiDialog()
            }
          }}
        >
          <DialogContent
            variant="structured"
            size="lg"
            contentPadding="regions"
            hasAccessibleTitle
            hasAccessibleDescription
          >
            <DialogHeader divider className="flex-row items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <DialogTitle>
                  <span className={isKm ? "leading-relaxed" : undefined}>
                    {isKm ? "ការឆ្លើយតបស្វ័យប្រវត្តិ AI" : "AI auto-reply"}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  <span className={isKm ? "leading-relaxed" : undefined}>
                    {isKm
                      ? "គ្រប់គ្រងម៉ោងធ្វើការ ដែនកំណត់ប្រចាំថ្ងៃ និងគោលការណ៍ហាងសម្រាប់ AI។"
                      : "Manage reply mode, ICT active hours, daily cap, and store policy note."}
                  </span>
                </DialogDescription>
              </div>
              <DialogCloseButton
                aria-label={isKm ? "បិទការកំណត់ AI" : "Close AI auto-reply settings"}
              />
            </DialogHeader>

            <DialogBody>{automationSection}</DialogBody>

            <DialogFooter divider>
              <Button
                type="button"
                mode="primary"
                onClick={() => void handleDoneAiDialog()}
              >
                {isKm ? "រួចរាល់" : "Done"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  )
}
