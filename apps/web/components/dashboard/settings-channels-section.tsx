"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type {
  ChannelConnectionDto,
  ChannelProvider,
  ConnectionStatus,
  InstagramAccountOption,
  MessengerPageOption,
} from "@hangbong/contracts"
import {
  RiBankCardLine,
  RiBox3Line,
  RiChat3Line,
  RiCheckLine,
  RiCloseLine,
  RiGroupLine,
  RiInboxArchiveLine,
  RiInboxLine,
  RiMegaphoneLine,
  RiMessage3Line,
  RiPulseLine,
  RiQrCodeLine,
  RiRefreshLine,
  RiShieldCheckLine,
  RiShoppingBag3Line,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { toast } from "@/lib/toast"
import { SettingsGroup } from "@/components/dashboard/settings-group"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  runServerAction,
  useInstagramSelectableAccounts,
  useMessengerSelectablePages,
  useStoreChannels,
} from "@/hooks"
import {
  disconnectChannelConnection,
  selectInstagramAccount,
  selectMessengerPage,
  startInstagramConnect,
  startMessengerConnect,
} from "@/lib/api/channels"
import type { Locale, StoreWorkspace } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { useAppQueryClient, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { PersonAvatar } from "@/components/ui/person-avatar"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

export type ChannelDirectoryCategory = "all" | "messaging" | "social"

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
}

export interface ChannelFeatureItem {
  title: string
  description: string
  icon: RemixiconComponentType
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

type IntegrationGroup = "in-use" | "available" | "not-available"

const INTEGRATION_GROUPS: readonly {
  id: IntegrationGroup
  labelEn: string
  labelKm: string
}[] = [
  { id: "in-use", labelEn: "In use", labelKm: "កំពុងប្រើ" },
  { id: "available", labelEn: "Available", labelKm: "អាចភ្ជាប់បាន" },
  {
    id: "not-available",
    labelEn: "Not available yet",
    labelKm: "មិនទាន់មាននៅឡើយ",
  },
]

interface DirectoryAppItem extends ChannelDetailsDialogItem {
  id: "telegram" | "messenger" | "instagram" | "whatsapp"
  category: Exclude<ChannelDirectoryCategory, "all">
  keywords: string
  group: IntegrationGroup
  statusBadge?: React.ReactNode
  description: React.ReactNode
  /** The row's button, or a short note for an app that can't be used yet. */
  action?: React.ReactNode
}

function ChannelIconTile({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-slot="channel-icon-tile"
      className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-button-default bg-background-full dark:bg-background-tertiary-default"
    >
      {children}
    </div>
  )
}

/** What stands in for the button of an app that can't be connected yet. */
function UnavailableNote({ children }: { children: React.ReactNode }) {
  return (
    <span className="px-1 text-body-2-regular leading-relaxed whitespace-nowrap text-text-tertiary">
      {children}
    </span>
  )
}

/**
 * One app in the list. Pressing the row opens its details, and the button at
 * the end connects or manages it.
 */
function IntegrationRow({
  item,
  isKm,
  onOpenDetails,
}: {
  item: DirectoryAppItem
  isKm: boolean
  onOpenDetails: () => void
}) {
  const descriptionId = React.useId()

  return (
    <div className="relative flex min-h-16 items-center justify-between gap-3 py-3 pe-2.5 sm:gap-6">
      {/* Reaches over the card's start padding, so the fill spans the card. */}
      <button
        type="button"
        data-slot="integration-row-trigger"
        aria-label={
          isKm ? `${item.name} — មើលព័ត៌មានលម្អិត` : `${item.name} — view details`
        }
        aria-describedby={descriptionId}
        onClick={onOpenDetails}
        className="absolute inset-y-0 -start-3 end-0 cursor-pointer transition-colors duration-150 ease-out outline-none hover:bg-background-secondary-hover/60 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset active:bg-background-secondary-hover motion-reduce:transition-none"
      />
      <div className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-3">
        {item.icon}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={cx(
                "text-body-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {item.name}
            </span>
            {item.statusBadge}
          </div>
          <div
            id={descriptionId}
            className={cx(
              "text-body-2-regular wrap-anywhere text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {item.description}
          </div>
        </div>
      </div>
      {item.action ? (
        <div className="relative shrink-0">{item.action}</div>
      ) : null}
    </div>
  )
}

export function ChannelDetailsDialog({
  item,
  isKm,
  onClose,
}: {
  item: ChannelDetailsDialogItem | null
  isKm: boolean
  onClose: () => void
}) {
  return (
    <Modal
      isOpen={item !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      {item ? (
        <ChannelDetails item={item} isKm={isKm} onClose={onClose} />
      ) : null}
    </Modal>
  )
}

export function ChannelDetails({
  item,
  isKm,
  onClose,
}: {
  item: ChannelDetailsDialogItem
  isKm: boolean
  onClose: () => void
}) {
  return (
    <>
      <ModalHeader
        title={
          <span className={isKm ? "leading-relaxed" : undefined}>
            {item.name}
          </span>
        }
        description={
          <span className={isKm ? "leading-relaxed" : undefined}>
            {item.details.summary}
          </span>
        }
        closeLabel={
          isKm ? `បិទព័ត៌មានលម្អិត ${item.name}` : `Close ${item.name} details`
        }
      />

      <ModalBody>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1 rounded-xl bg-background-secondary-default px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={cx(
                  "text-body-2-medium text-text-secondary",
                  isKm && "leading-relaxed"
                )}
              >
                {item.details.categoryLabel}
              </span>
              <span
                className={cx(
                  "text-body-2-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {item.details.statusLabel}
              </span>
            </div>
            <p
              className={cx(
                "text-body-regular text-text-secondary",
                isKm && "leading-relaxed"
              )}
            >
              {item.details.statusSummary}
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <h3
              className={cx(
                "text-body-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "មុខងារសំខាន់ៗ" : "Channel features"}
            </h3>
            <ul className="flex flex-col gap-2.5">
              {item.details.features.map((feature) => (
                <li key={feature.title} className="flex items-start gap-2.5">
                  <feature.icon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-text-secondary"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={cx(
                        "text-body-medium text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {feature.title}
                    </span>
                    <span
                      className={cx(
                        "text-body-2-regular text-text-secondary",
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
      </ModalBody>

      <ModalFooter className="flex-wrap gap-2">
        {item.details.primaryActionLabel && item.details.onPrimaryAction ? (
          <>
            <Button variant="secondary" type="button" onClick={onClose}>
              {isKm ? "បិទ" : "Close"}
            </Button>
            <LoadingButton
              isLoading={item.details.primaryActionLoading}
              type="button"
              disabled={item.details.primaryActionDisabled}
              onClick={() => {
                item.details.onPrimaryAction?.()
              }}
            >
              {item.details.primaryActionLabel}
            </LoadingButton>
          </>
        ) : (
          <Button type="button" onClick={onClose}>
            {isKm ? "បិទ" : "Close"}
          </Button>
        )}
      </ModalFooter>
    </>
  )
}

const CONNECTION_STATUS_BADGE: Record<
  ConnectionStatus,
  { label: string; labelKm: string; type: ChipTone }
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

const CATEGORY_OPTIONS: readonly {
  id: ChannelDirectoryCategory
  labelEn: string
  labelKm: string
}[] = [
  { id: "all", labelEn: "All types", labelKm: "គ្រប់ប្រភេទ" },
  { id: "messaging", labelEn: "Messaging", labelKm: "សារ" },
  { id: "social", labelEn: "Social", labelKm: "បណ្តាញសង្គម" },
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

function formatInstagramOAuthError(
  reason: string | null,
  locale: Locale
): string {
  switch (reason) {
    case "denied":
      return locale === "km"
        ? "ការអនុញ្ញាត Instagram ត្រូវបានបដិសេធ។ សូមសាកល្បងភ្ជាប់ម្តងទៀត ហើយអនុញ្ញាតសិទ្ធិ Instagram និង Page។"
        : "Instagram authorization was cancelled or denied. Try connecting again and grant Instagram and Page permissions."
    case "no_accounts":
      return locale === "km"
        ? "រកមិនឃើញគណនី Instagram Business ឬ Creator ដែលភ្ជាប់ជាមួយ Facebook Page របស់អ្នកទេ។"
        : "No Instagram Professional account linked to your Facebook Pages was found. Link your Instagram Business or Creator account to a Facebook Page and try again."
    case "state_expired":
    case "state_invalid":
      return locale === "km"
        ? "សម័យភ្ជាប់ Instagram បានផុតកំណត់។ សូមសាកល្បងម្តងទៀត។"
        : "Instagram connection session expired. Start the connection flow again."
    case "unsupported":
      return locale === "km"
        ? "ការភ្ជាប់ Instagram មិនទាន់បានបើកដំណើរការទេ។"
        : "Instagram onboarding is not enabled in this environment."
    case "exchange_failed":
    default:
      return locale === "km"
        ? "មិនអាចភ្ជាប់គណនី Instagram បានទេ។ សូមសាកល្បងម្តងទៀត។"
        : "Could not complete Instagram authorization. Please try again."
  }
}

const pendingMessengerOAuthStores = new Set<string>()
const pendingInstagramOAuthStores = new Set<string>()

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
}: SettingsChannelsSectionProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isKm = locale === "km"

  const messengerParam = searchParams.get("messenger")
  const instagramParam = searchParams.get("instagram")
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

  const [searchQuery, setSearchQuery] = React.useState("")
  const [activeCategory, setActiveCategory] =
    React.useState<ChannelDirectoryCategory>("all")

  const [detailsItemId, setDetailsItemId] = React.useState<
    DirectoryAppItem["id"] | null
  >(null)
  const [telegramDialogOpen, setTelegramDialogOpen] = React.useState(false)
  const [confirmDisconnectBot, setConfirmDisconnectBot] = React.useState(false)
  const [messengerDialogOpen, setMessengerDialogOpen] = React.useState(false)
  const [instagramDialogOpen, setInstagramDialogOpen] = React.useState(false)

  const [connectingMessenger, setConnectingMessenger] = React.useState(false)
  const [connectingInstagram, setConnectingInstagram] = React.useState(false)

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

  const [igAccountsDismissed, setIgAccountsDismissed] = React.useState(false)
  const igAccountsOpen =
    instagramParam === "select" &&
    Boolean(selectionTokenParam) &&
    !readOnly &&
    !igAccountsDismissed
  const selectableIgAccountsQuery = useInstagramSelectableAccounts(
    storeId,
    igAccountsOpen ? selectionTokenParam : null,
    { impersonationSessionId }
  )
  const [selectIgError, setSelectIgError] = React.useState<string | null>(null)
  const igAccountsLoading = selectableIgAccountsQuery.loading
  const igAccountsError =
    selectIgError ?? selectableIgAccountsQuery.error?.message ?? null
  const igAccountOptions = selectableIgAccountsQuery.data ?? []
  const [selectingIgAccountId, setSelectingIgAccountId] = React.useState<
    string | null
  >(null)
  const selectingIgRef = React.useRef(false)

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
        toast.error(
          isKm
            ? "មិនអាចចាប់ផ្តើមភ្ជាប់ Messenger បានទេ"
            : "Could not start Messenger connection",
          {
            description: res.message,
          }
        )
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
      toast.success(
        isKm ? `បានភ្ជាប់ Page ${page.name}` : `Connected ${page.name}`
      )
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

  const handleStartInstagramOAuth = React.useCallback(async () => {
    if (readOnly || !storeId || pendingInstagramOAuthStores.has(storeId)) return
    pendingInstagramOAuthStores.add(storeId)
    setConnectingInstagram(true)
    try {
      const res = await runServerAction(() =>
        startInstagramConnect(storeId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.error(
          isKm
            ? "មិនអាចចាប់ផ្តើមភ្ជាប់ Instagram បានទេ"
            : "Could not start Instagram connection",
          {
            description: res.message,
          }
        )
        return
      }
      window.location.assign(res.data.authorizationUrl)
    } finally {
      pendingInstagramOAuthStores.delete(storeId)
      setConnectingInstagram(false)
    }
  }, [impersonationSessionId, isKm, readOnly, storeId])

  const handleSelectInstagramAccount = async (
    account: InstagramAccountOption
  ) => {
    if (!selectionTokenParam || selectingIgRef.current || readOnly) return
    selectingIgRef.current = true
    setSelectingIgAccountId(account.instagramAccountId)
    try {
      const res = await runServerAction(() =>
        selectInstagramAccount(
          storeId,
          {
            selectionToken: selectionTokenParam,
            instagramAccountId: account.instagramAccountId,
          },
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        setSelectIgError(res.message)
        return
      }
      setSelectIgError(null)
      setIgAccountsDismissed(true)
      clearMessengerQueryParams()
      const accountLabel = account.username
        ? `@${account.username.replace(/^@+/, "")}`
        : account.name
      toast.success(
        isKm
          ? `បានភ្ជាប់គណនី ${accountLabel}`
          : `Connected ${accountLabel}`
      )
      await queryClient.invalidateQueries({
        queryKey: queryKeys.channels(merchantScope),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversationsRoot(merchantScope),
      })
    } finally {
      selectingIgRef.current = false
      setSelectingIgAccountId(null)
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
        toast.error(
          isKm ? "មិនអាចផ្តាច់ប៉ុស្តិ៍បានទេ" : "Could not disconnect channel",
          {
            description: res.message,
          }
        )
        return
      }
      setDisconnectTarget(null)
      toast.warning(isKm ? "បានផ្តាច់ប៉ុស្តិ៍" : "Channel disconnected")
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
  const instagramConnections = (overview?.connections ?? []).filter(
    (conn) => conn.provider === "instagram"
  )
  const extraTelegramConnections = (overview?.connections ?? []).filter(
    (conn) => conn.provider === "telegram"
  )
  const messengerEnabled = Boolean(overview?.flags.messengerEnabled)
  const instagramEnabled = Boolean(overview?.flags.instagramEnabled)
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

  const messengerGroup: IntegrationGroup =
    messengerActiveConnections.length > 0
      ? "in-use"
      : messengerConnections.length > 0 || messengerEnabled
        ? "available"
        : "not-available"

  const instagramActiveConnections = instagramConnections.filter(
    (conn) => conn.status !== "disconnected"
  )
  const instagramActiveCount =
    overview?.entitlements.activeCountsByProvider?.instagram ??
    instagramActiveConnections.length
  const instagramQuotaReached = instagramActiveCount >= maxPerProvider
  const primaryInstagram =
    instagramActiveConnections[0] ?? instagramConnections[0] ?? null
  const instagramNeedsReauth = instagramConnections.some(
    (conn) => conn.status === "reauth_required"
  )

  const instagramGroup: IntegrationGroup =
    instagramActiveConnections.length > 0
      ? "in-use"
      : instagramConnections.length > 0 || instagramEnabled
        ? "available"
        : "not-available"

  const oauthErrorProvider: "messenger" | "instagram" | null =
    instagramParam === "error"
      ? "instagram"
      : messengerParam === "error"
        ? "messenger"
        : null
  const showOAuthErrorBanner =
    oauthErrorProvider !== null && !dismissedOAuthError

  const normalizedSearch = searchQuery.trim().toLowerCase()
  const isFiltered = normalizedSearch.length > 0 || activeCategory !== "all"

  const directoryItems: DirectoryAppItem[] = [
    {
      id: "telegram",
      name: "Telegram",
      category: "messaging",
      keywords: "telegram bot botfather channel webhook broadcast store",
      group: activeStore.botConnected ? "in-use" : "available",
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="telegram" className="size-6" />
        </ChannelIconTile>
      ),
      statusBadge: activeStore.botConnected ? (
        <Chip variant="caption" color={botHealthy ? "lime" : "rose"}>
          {botHealthy
            ? isKm
              ? "ដំណើរការ"
              : "Connected"
            : isKm
              ? "មានបញ្ហា"
              : "Disconnected"}
        </Chip>
      ) : undefined,
      description: activeStore.botConnected ? (
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {activeStore.botUsername ? (
            <span className="font-mono">
              @{activeStore.botUsername.replace(/^@+/, "")}
            </span>
          ) : (
            <span>{isKm ? "បានភ្ជាប់បូត" : "Bot connected"}</span>
          )}
          {telegramChannelId.trim() ? (
            <span className="font-mono">· {telegramChannelId.trim()}</span>
          ) : null}
          {telegramChannelError ? (
            <span className="text-text-error-primary">
              · {telegramChannelError}
            </span>
          ) : null}
        </span>
      ) : isKm ? (
        "ឆ្លើយតបអតិថិជន និងបង្ហោះផលិតផលតាមបូត Telegram។"
      ) : (
        "Bot replies and channel product publishing."
      ),
      action: activeStore.botConnected ? (
        <Button
          variant="secondary"
          size="small"
          type="button"
          aria-label={isKm ? "គ្រប់គ្រង Telegram" : "Manage Telegram"}
          onClick={() => setTelegramDialogOpen(true)}
        >
          {isKm ? "គ្រប់គ្រង" : "Manage"}
        </Button>
      ) : readOnly ? null : (
        <LoadingButton
          variant="secondary"
          size="small"
          isLoading={pendingAction === "reconnect"}
          type="button"
          aria-label={isKm ? "ភ្ជាប់ Telegram" : "Connect Telegram"}
          disabled={
            (settingsBusy && pendingAction !== "reconnect") || botConnecting
          }
          onClick={onOpenBotConnect}
        >
          {isKm ? "ភ្ជាប់" : "Connect"}
        </LoadingButton>
      ),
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
            title: isKm
              ? "ហាងក្នុង Telegram Mini App"
              : "In-chat Mini App storefront",
            description: isKm
              ? "អតិថិជនអាចមើលផលិតផល និងបញ្ជាទិញដោយផ្ទាល់ក្នុង Telegram។"
              : "Customers browse catalog items and check out inside Telegram.",
            icon: RiShoppingBag3Line,
          },
          {
            title: isKm
              ? "ជូនដំណឹងការបញ្ជាទិញ និង KHQR"
              : "Order & KHQR notifications",
            description: isKm
              ? "ផ្ញើវិក្កយបត្រ និងស្ថានភាពការបញ្ជាទិញដោយស្វ័យប្រវត្តិតាមបូត។"
              : "Send payment receipts and order status updates directly via bot chat.",
            icon: RiQrCodeLine,
          },
          {
            title: isKm ? "បង្ហោះផលិតផលទៅប៉ុស្តិ៍" : "Channel product broadcasting",
            description: isKm
              ? "ចែករំលែកផលិតផល និងការប្រកាសទៅប៉ុស្តិ៍ Telegram របស់ហាង។"
              : "Publish products and announcements straight to your Telegram channel.",
            icon: RiMegaphoneLine,
          },
          {
            title: isKm
              ? "សុវត្ថិភាព Token និង Webhook"
              : "Encrypted token & webhook sync",
            description: isKm
              ? "Token ត្រូវបានអ៊ិនគ្រីប ហើយអាចភ្ជាប់ Webhook ឡើងវិញបានភ្លាមៗ។"
              : "Credentials stay encrypted with one-click webhook reconnection.",
            icon: RiShieldCheckLine,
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
      group: messengerGroup,
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="messenger" className="size-6" />
        </ChannelIconTile>
      ),
      statusBadge:
        messengerConnections.length > 0 ? (
          <Chip
            variant="caption"
            color={chipColor(
              messengerNeedsReauth
                ? "red"
                : CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                    .type
            )}
          >
            {messengerNeedsReauth
              ? isKm
                ? "ត្រូវភ្ជាប់ឡើងវិញ"
                : "Reconnect required"
              : isKm
                ? CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                    .labelKm
                : CONNECTION_STATUS_BADGE[primaryMessenger?.status ?? "active"]
                    .label}
          </Chip>
        ) : undefined,
      description:
        messengerConnections.length > 0 ? (
          <span>
            {primaryMessenger?.displayName || "Facebook Page"}
            {messengerConnections.length > 1
              ? ` (+${messengerConnections.length - 1})`
              : ""}
          </span>
        ) : isKm ? (
          "ទទួល និងឆ្លើយតបសារ Facebook Page ក្នុងប្រអប់សារ។"
        ) : (
          "Reply to Facebook Page messages from your inbox."
        ),
      action:
        messengerConnections.length > 0 ? (
          <Button
            variant="secondary"
            size="small"
            type="button"
            aria-label={isKm ? "គ្រប់គ្រង Messenger" : "Manage Messenger"}
            onClick={() => setMessengerDialogOpen(true)}
          >
            {isKm ? "គ្រប់គ្រង" : "Manage"}
          </Button>
        ) : !messengerEnabled ? (
          <UnavailableNote>{isKm ? "មិនទាន់មាន" : "Unavailable"}</UnavailableNote>
        ) : readOnly ? null : (
          <LoadingButton
            variant="secondary"
            size="small"
            isLoading={connectingMessenger}
            type="button"
            aria-label={isKm ? "ភ្ជាប់ Messenger" : "Connect Messenger"}
            disabled={connectingMessenger || messengerQuotaReached}
            onClick={() => void handleStartMessengerOAuth()}
          >
            {isKm ? "ភ្ជាប់" : "Connect"}
          </LoadingButton>
        ),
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
                  ? CONNECTION_STATUS_BADGE[
                      primaryMessenger?.status ?? "active"
                    ].labelKm
                  : CONNECTION_STATUS_BADGE[
                      primaryMessenger?.status ?? "active"
                    ].label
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
            icon: RiInboxLine,
          },
          {
            title: isKm ? "ផ្ញើផលិតផល និងតំណទូទាត់" : "Catalog & checkout links",
            description: isKm
              ? "ចែករំលែកផលិតផល និងតំណបង់ប្រាក់ភ្លាមៗក្នុងការជជែក។"
              : "Share product cards and payment links directly inside conversations.",
            icon: RiBankCardLine,
          },
          {
            title: isKm ? "តាមដានសុខភាពការតភ្ជាប់" : "Connection health tracking",
            description: isKm
              ? "តាមដាន Webhook និងជូនដំណឹងពេលត្រូវអនុញ្ញាតសិទ្ធិ Page ឡើងវិញ។"
              : "Track last webhook activity and re-authorize expired Pages cleanly.",
            icon: RiPulseLine,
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
      keywords: "instagram ig dm stories comments social meta",
      group: instagramGroup,
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="instagram" className="size-6" />
        </ChannelIconTile>
      ),
      statusBadge:
        instagramConnections.length > 0 ? (
          <Chip
            variant="caption"
            color={chipColor(
              instagramNeedsReauth
                ? "red"
                : CONNECTION_STATUS_BADGE[primaryInstagram?.status ?? "active"]
                    .type
            )}
          >
            {instagramNeedsReauth
              ? isKm
                ? "ត្រូវភ្ជាប់ឡើងវិញ"
                : "Reconnect required"
              : isKm
                ? CONNECTION_STATUS_BADGE[primaryInstagram?.status ?? "active"]
                    .labelKm
                : CONNECTION_STATUS_BADGE[primaryInstagram?.status ?? "active"]
                    .label}
          </Chip>
        ) : undefined,
      description:
        instagramConnections.length > 0 ? (
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {primaryInstagram?.handle ? (
              <span className="font-mono">{primaryInstagram.handle}</span>
            ) : (
              <span>{primaryInstagram?.displayName || "Instagram"}</span>
            )}
            {instagramConnections.length > 1 ? (
              <span>(+{instagramConnections.length - 1})</span>
            ) : null}
          </span>
        ) : isKm ? (
          "ឆ្លើយតបសារ Instagram DM មតិ និង Story ពីប្រអប់សារ។"
        ) : (
          "Reply to Instagram DMs, story replies, and comments from your inbox."
        ),
      action:
        instagramConnections.length > 0 ? (
          <Button
            variant="secondary"
            size="small"
            type="button"
            aria-label={isKm ? "គ្រប់គ្រង Instagram" : "Manage Instagram"}
            onClick={() => setInstagramDialogOpen(true)}
          >
            {isKm ? "គ្រប់គ្រង" : "Manage"}
          </Button>
        ) : !instagramEnabled ? (
          <UnavailableNote>{isKm ? "មិនទាន់មាន" : "Unavailable"}</UnavailableNote>
        ) : readOnly ? null : (
          <LoadingButton
            variant="secondary"
            size="small"
            isLoading={connectingInstagram}
            type="button"
            aria-label={isKm ? "ភ្ជាប់ Instagram" : "Connect Instagram"}
            disabled={connectingInstagram || instagramQuotaReached}
            onClick={() => void handleStartInstagramOAuth()}
          >
            {isKm ? "ភ្ជាប់" : "Connect"}
          </LoadingButton>
        ),
      details: {
        categoryLabel: isKm ? "បណ្តាញសង្គម" : "Social",
        summary: isKm
          ? "ភ្ជាប់គណនី Instagram Professional (ដែលភ្ជាប់ជាមួយ Facebook Page) ដើម្បីឆ្លើយតបសារ DM, Story និងមតិពីប្រអប់សារតែមួយ។"
          : "Connect an Instagram Professional account linked to a Facebook Page to handle DMs, story replies, and comment triggers from one inbox.",
        statusLabel:
          loading && !overview
            ? isKm
              ? "កំពុងផ្ទុក…"
              : "Checking"
            : instagramConnections.length > 0
              ? instagramNeedsReauth
                ? isKm
                  ? "ត្រូវភ្ជាប់ឡើងវិញ"
                  : "Reconnect required"
                : isKm
                  ? CONNECTION_STATUS_BADGE[
                      primaryInstagram?.status ?? "active"
                    ].labelKm
                  : CONNECTION_STATUS_BADGE[
                      primaryInstagram?.status ?? "active"
                    ].label
              : !instagramEnabled
                ? isKm
                  ? "មិនទាន់មាន"
                  : "Unavailable"
                : isKm
                  ? "មិនទាន់ភ្ជាប់"
                  : "Not connected",
        statusSummary:
          instagramConnections.length > 0
            ? isKm
              ? `បានភ្ជាប់ ${instagramActiveCount} / ${maxPerProvider} គណនី (${primaryInstagram?.handle || primaryInstagram?.displayName || "Instagram"})`
              : `${instagramActiveCount} / ${maxPerProvider} account connected (${primaryInstagram?.handle || primaryInstagram?.displayName || "Instagram"})`
            : !instagramEnabled
              ? isKm
                ? "មិនទាន់បើកដំណើរការនៅក្នុងបរិស្ថាននេះទេ។"
                : "Instagram onboarding is not enabled in this environment."
              : isKm
                ? `អាចភ្ជាប់បានរហូតដល់ ${maxPerProvider} គណនីលើគម្រោង ${activeStore.plan}។`
                : `Connect up to ${maxPerProvider} ${maxPerProvider === 1 ? "account" : "accounts"} on the ${activeStore.plan} plan.`,
        features: [
          {
            title: isKm ? "បញ្ជូនសារ DM និង Story" : "DM & story-reply routing",
            description: isKm
              ? "ប្រមូលសារ DM និងការឆ្លើយតប Story ចូលប្រអប់សារតែមួយ។"
              : "Route incoming DMs, story replies, and mentions into your store inbox.",
            icon: RiChat3Line,
          },
          {
            title: isKm ? "ឆ្លើយតបមតិស្វ័យប្រវត្តិ" : "Comment auto-replies & DM triggers",
            description: isKm
              ? "ឆ្លើយមតិលើការបង្ហោះ និងផ្ញើតំណទូទាត់តាមសារឯកជនដោយស្វ័យប្រវត្តិ។"
              : "Capture live order codes or keyword comments and send private DM links.",
            icon: RiMessage3Line,
          },
          {
            title: isKm ? "ផ្ញើផលិតផល និងតំណទូទាត់" : "In-thread catalog & checkout links",
            description: isKm
              ? "ភ្ជាប់ផលិតផល និងតំណទូទាត់ទៅអតិថិជនដោយផ្ទាល់ក្នុងសារ DM។"
              : "Send product cards and checkout links directly inside Instagram DMs.",
            icon: RiShoppingBag3Line,
          },
          {
            title: isKm ? "តាមដានសុខភាពការតភ្ជាប់" : "Connection health tracking",
            description: isKm
              ? "តាមដាន Webhook និងជូនដំណឹងពេលត្រូវភ្ជាប់គណនីឡើងវិញ។"
              : "Track last webhook activity and re-authorize expired accounts cleanly.",
            icon: RiPulseLine,
          },
        ],
        primaryActionLabel:
          !(loading && !overview) && instagramConnections.length > 0
            ? isKm
              ? "កំណត់"
              : "Configure"
            : !(loading && !overview) &&
                instagramEnabled &&
                !readOnly &&
                !instagramQuotaReached
              ? isKm
                ? "ភ្ជាប់"
                : "Connect"
              : undefined,
        primaryActionLoading:
          instagramConnections.length === 0 && connectingInstagram,
        primaryActionDisabled:
          instagramConnections.length === 0 &&
          (connectingInstagram || instagramQuotaReached),
        onPrimaryAction:
          !(loading && !overview) && instagramConnections.length > 0
            ? () => {
                setDetailsItemId(null)
                setInstagramDialogOpen(true)
              }
            : !(loading && !overview) &&
                instagramEnabled &&
                !readOnly &&
                !instagramQuotaReached
              ? () => {
                  setDetailsItemId(null)
                  void handleStartInstagramOAuth()
                }
              : undefined,
      },
    },
    {
      id: "whatsapp",
      name: "WhatsApp",
      category: "messaging",
      keywords: "whatsapp business messaging phone chat",
      group: "not-available",
      icon: (
        <ChannelIconTile>
          <ChannelProviderIcon provider="whatsapp" className="size-6" />
        </ChannelIconTile>
      ),
      description: isKm
        ? "ជជែក និងផ្ញើព័ត៌មានការបញ្ជាទិញតាម WhatsApp។"
        : "Customer chats and order updates on WhatsApp.",
      action: (
        <UnavailableNote>{isKm ? "ឆាប់ៗនេះ" : "Coming soon"}</UnavailableNote>
      ),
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
            icon: RiMessage3Line,
          },
          {
            title: isKm
              ? "ជូនដំណឹងការបញ្ជាទិញ និងដឹកជញ្ជូន"
              : "Order & delivery updates",
            description: isKm
              ? "ជូនដំណឹងពេលការបញ្ជាទិញត្រូវបានបង់ប្រាក់ រៀបចំ និងដឹកជញ្ជូន។"
              : "Notify buyers automatically when orders are paid, packed, or dispatched.",
            icon: RiInboxArchiveLine,
          },
          {
            title: isKm ? "គ្រប់គ្រងរួមគ្នាជាក្រុម" : "Shared team visibility",
            description: isKm
              ? "បែងចែកការជជែក និងតាមដានការឆ្លើយតបក្នុងក្រុមការងារ។"
              : "Assign conversations and coordinate replies across your store team.",
            icon: RiGroupLine,
          },
        ],
      },
    },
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

  const groups = INTEGRATION_GROUPS.map((group) => ({
    ...group,
    items: filteredItems.filter((item) => item.group === group.id),
  })).filter((group) => group.items.length > 0)

  const resetFilters = () => {
    setSearchQuery("")
    setActiveCategory("all")
  }

  const integrationsList =
    loading && !overview ? (
      <div
        role="status"
        aria-busy="true"
        aria-label={isKm ? "កំពុងផ្ទុកកម្មវិធី" : "Loading apps"}
      >
        <SettingsGroup title={isKm ? "កម្មវិធី" : "Apps"}>
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="flex min-h-16 items-center justify-between gap-4 py-3 pe-2.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Skeleton className="size-10 shrink-0 rounded-xl" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "96px" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5 max-w-full"
                    style={{ width: "220px" }}
                  />
                </div>
              </div>
              <Skeleton
                className="shrink-0 rounded-md"
                style={{ width: "72px", height: "32px" }}
              />
            </div>
          ))}
        </SettingsGroup>
      </div>
    ) : groups.length === 0 ? (
      <div className="rounded-2xl bg-background-secondary-default p-6">
        <EmptyState
          figure="no-results"
          size="section"
          title={isKm ? "រកមិនឃើញកម្មវិធីដែលត្រូវគ្នាទេ" : "No matching apps"}
          description={
            isKm
              ? "សូមសម្អាតពាក្យស្វែងរក ឬប្តូរប្រភេទកម្មវិធី។"
              : "Try another search or category."
          }
          actions={
            <Button
              variant="secondary"
              size="small"
              type="button"
              onClick={resetFilters}
            >
              {isKm ? "សម្អាតតម្រង" : "Clear filters"}
            </Button>
          }
        />
      </div>
    ) : (
      groups.map((group) => (
        <SettingsGroup
          key={group.id}
          title={isKm ? group.labelKm : group.labelEn}
        >
          {group.items.map((item) => (
            <IntegrationRow
              key={item.id}
              item={item}
              isKm={isKm}
              onOpenDetails={() => setDetailsItemId(item.id)}
            />
          ))}
        </SettingsGroup>
      ))
    )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        {showOAuthErrorBanner ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-transparent bg-status-rose-background px-3.5 py-2.5 text-text-error-primary"
          >
            <p
              className={cx(
                "max-w-prose text-body-regular",
                isKm && "leading-relaxed"
              )}
            >
              {oauthErrorProvider === "instagram"
                ? formatInstagramOAuthError(errorReasonParam, locale)
                : formatMessengerOAuthError(errorReasonParam, locale)}
            </p>
            <IconButton
              size="xs"
              icon={RiCloseLine}
              type="button"
              aria-label={
                oauthErrorProvider === "instagram"
                  ? "Dismiss Instagram error"
                  : "Dismiss Facebook error"
              }
              onClick={() => {
                setDismissedOAuthError(true)
                clearMessengerQueryParams()
              }}
            />
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-transparent bg-status-yellow-background px-3.5 py-2.5 text-status-yellow-text"
          >
            <span className="text-body-2-regular">{loadError}</span>
            <Button
              variant="secondary"
              size="xs"
              leadingIcon={RiRefreshLine}
              type="button"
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

        <div className="flex items-center gap-2">
          <SearchField
            shape="rounded"
            className="min-w-0 flex-1"
            value={searchQuery}
            placeholder={isKm ? "ស្វែងរកកម្មវិធី" : "Search apps"}
            aria-label={isKm ? "ស្វែងរកកម្មវិធី" : "Search apps"}
            clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear app search"}
            onChange={(value) => setSearchQuery(value)}
          />
          <Select
            aria-label={isKm ? "ប្រភេទកម្មវិធី" : "App category"}
            className="shrink-0"
            selectedKey={activeCategory}
            onSelectionChange={(key) =>
              setActiveCategory(String(key) as ChannelDirectoryCategory)
            }
          >
            {CATEGORY_OPTIONS.map((option) => {
              const label = isKm ? option.labelKm : option.labelEn
              return (
                <SelectItem key={option.id} id={option.id} textValue={label}>
                  {label}
                </SelectItem>
              )
            })}
          </Select>
        </div>

        {integrationsList}
      </div>

      {/* Channel details overview dialog */}
      <ChannelDetailsDialog
        item={activeDetailsItem}
        isKm={isKm}
        onClose={() => setDetailsItemId(null)}
      />

      {/* Telegram configuration dialog */}
      <Modal isOpen={telegramDialogOpen} onOpenChange={setTelegramDialogOpen}>
        <ModalHeader
          title={
            <span className={isKm ? "leading-relaxed" : undefined}>
              {isKm ? "ការកំណត់ Telegram" : "Telegram settings"}
            </span>
          }
          description={
            <span className={isKm ? "leading-relaxed" : undefined}>
              {isKm
                ? "គ្រប់គ្រងបូត Webhook និងប៉ុស្តិ៍សម្រាប់បង្ហោះផលិតផល។"
                : "Manage your store bot webhook and product broadcast channel."}
            </span>
          }
          closeLabel={isKm ? "បិទការកំណត់ Telegram" : "Close Telegram settings"}
        />
        <ModalBody>
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background-secondary-default px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <ChannelIconTile>
                  <ChannelProviderIcon provider="telegram" className="size-6" />
                </ChannelIconTile>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate font-mono text-body-medium text-text-primary">
                    {activeStore.botUsername
                      ? `@${activeStore.botUsername.replace(/^@+/, "")}`
                      : isKm
                        ? "បូត Telegram"
                        : "Telegram bot"}
                  </span>
                  <span className="text-body-2-regular text-text-secondary">
                    {isKm
                      ? "Token ត្រូវបានអ៊ិនគ្រីបដោយសុវត្ថិភាព"
                      : "Token stays encrypted"}
                  </span>
                </div>
              </div>
              {activeStore.botConnected && botHealthy ? (
                <span className="shrink-0 text-body-2-medium text-status-lime-text">
                  {isKm ? "ដំណើរការ" : "Webhook healthy"}
                </span>
              ) : (
                <Chip
                  variant="caption"
                  color={activeStore.botConnected ? "rose" : "soft"}
                >
                  {activeStore.botConnected
                    ? isKm
                      ? "បានផ្តាច់"
                      : "Disconnected"
                    : isKm
                      ? "មិនទាន់ភ្ជាប់"
                      : "Not connected"}
                </Chip>
              )}
            </div>

            <Input
              id="settings-telegram-channel"
              label={isKm ? "ប៉ុស្តិ៍ Telegram" : "Telegram channel"}
              hint={
                isKm
                  ? "បន្ថែមបូតជាអ្នកគ្រប់គ្រងប៉ុស្តិ៍ រួចបញ្ចូល @channelusername ឬលេខសម្គាល់ -100…។"
                  : "Add your bot as channel admin, then enter @channelusername or a -100… ID."
              }
              placeholder="@yourshopchannel or -100..."
              value={telegramChannelId}
              onBlur={onTelegramChannelBlur}
              onKeyDown={onTelegramChannelKeyDown}
              isDisabled={readOnly}
              errorMessage={telegramChannelError ?? undefined}
              onChange={(value) => onTelegramChannelIdChange(value)}
              isInvalid={Boolean(telegramChannelError)}
              validationBehavior="aria"
              inputClassName="font-mono"
            />

            {extraTelegramConnections.length > 1 ? (
              <div className="flex flex-col gap-2">
                <span className="text-body-2-medium text-text-secondary">
                  {isKm ? "ការតភ្ជាប់បន្ថែម" : "Additional connections"}
                </span>
                <div className="divide-y divide-separator-border rounded-2xl bg-background-secondary-default ps-3">
                  {extraTelegramConnections.map((conn) => {
                    const badge = CONNECTION_STATUS_BADGE[conn.status]
                    const webhookLabel = formatWebhookTimestamp(
                      conn.lastWebhookAt
                    )
                    return (
                      <div
                        key={conn.id}
                        className="flex items-center justify-between gap-3 py-2.5 pe-2.5"
                      >
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-body-medium text-text-primary">
                            {conn.displayName || conn.handle || "Telegram bot"}
                          </span>
                          <span className="truncate font-mono text-body-2-regular text-text-tertiary tabular-nums">
                            {conn.handle || conn.externalAccountId}
                            {webhookLabel
                              ? ` · Last webhook ${webhookLabel}`
                              : ""}
                          </span>
                        </div>
                        {conn.status === "active" ? (
                          <span className="shrink-0 text-body-2-regular text-text-secondary">
                            {isKm ? badge.labelKm : badge.label}
                          </span>
                        ) : (
                          <Chip variant="caption" color={chipColor(badge.type)}>
                            {isKm ? badge.labelKm : badge.label}
                          </Chip>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </ModalBody>
        <ModalFooter className="flex-wrap justify-between gap-2">
          {activeStore.botConnected && !readOnly ? (
            <Button
              variant="secondary"
              type="button"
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
              <LoadingButton
                variant="secondary"
                leadingIcon={RiRefreshLine}
                isLoading={pendingAction === "reconnect"}
                type="button"
                disabled={settingsBusy || botConnecting}
                onClick={onReconnectBot}
              >
                {isKm ? "ភ្ជាប់ឡើងវិញ" : "Reconnect"}
              </LoadingButton>
            ) : null}
            <Button
              type="button"
              onClick={() => {
                onTelegramChannelBlur?.()
                setTelegramDialogOpen(false)
              }}
            >
              {isKm ? "រួចរាល់" : "Done"}
            </Button>
          </div>
        </ModalFooter>
      </Modal>

      {/* Facebook Messenger management dialog */}
      <Modal isOpen={messengerDialogOpen} onOpenChange={setMessengerDialogOpen}>
        <ModalHeader
          title={
            <span className={isKm ? "leading-relaxed" : undefined}>
              Messenger
            </span>
          }
          description={
            <span className={cx("tabular-nums", isKm && "leading-relaxed")}>
              {isKm
                ? `${messengerActiveCount} / ${maxPerProvider} ការតភ្ជាប់ Messenger បានប្រើលើគម្រោង ${activeStore.plan}។`
                : `${messengerActiveCount} / ${maxPerProvider} Messenger ${maxPerProvider === 1 ? "connection" : "connections"} used on ${activeStore.plan} plan.`}
            </span>
          }
          closeLabel={isKm ? "បិទការកំណត់ Messenger" : "Close Messenger settings"}
        />
        <ModalBody>
          {messengerConnections.length === 0 ? (
            <EmptyState
              figure="no-files"
              size="section"
              title={
                isKm ? "មិនទាន់មាន Page ភ្ជាប់ទេ" : "No Facebook Pages connected"
              }
              description={
                isKm
                  ? "ភ្ជាប់ Facebook Page របស់អ្នកដើម្បីចាប់ផ្តើមទទួលសារ។"
                  : "Authorize an eligible Facebook Page to connect it to this store."
              }
            />
          ) : (
            <div className="divide-y divide-separator-border rounded-2xl bg-background-secondary-default ps-3">
              {messengerConnections.map((conn) => {
                const badge = CONNECTION_STATUS_BADGE[conn.status]
                const webhookLabel = formatWebhookTimestamp(conn.lastWebhookAt)
                const needsReauth =
                  conn.status === "reauth_required" ||
                  conn.status === "disconnected"
                return (
                  <div
                    key={conn.id}
                    className="flex flex-col gap-3 py-3 pe-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-body-medium text-text-primary">
                          {conn.displayName || "Facebook Page"}
                        </span>
                        {conn.status !== "active" ? (
                          <Chip variant="caption" color={chipColor(badge.type)}>
                            {isKm ? badge.labelKm : badge.label}
                          </Chip>
                        ) : null}
                      </div>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-2-regular text-text-secondary tabular-nums">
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
                          <span className="text-text-error-primary">
                            · Authorization expired
                          </span>
                        ) : null}
                      </span>
                    </div>

                    {!readOnly ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {needsReauth ? (
                          <LoadingButton
                            variant="secondary"
                            size="small"
                            isLoading={connectingMessenger}
                            type="button"
                            disabled={connectingMessenger}
                            onClick={() => void handleStartMessengerOAuth()}
                          >
                            {isKm ? "ភ្ជាប់ឡើងវិញ" : "Reconnect"}
                          </LoadingButton>
                        ) : null}
                        {conn.status !== "disconnected" ? (
                          <Button
                            variant="secondary"
                            size="small"
                            type="button"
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
        </ModalBody>
        <ModalFooter className="flex-wrap">
          <Button
            variant="secondary"
            type="button"
            onClick={() => setMessengerDialogOpen(false)}
          >
            {isKm ? "បិទ" : "Close"}
          </Button>
          {messengerEnabled && !readOnly && !messengerQuotaReached ? (
            <LoadingButton
              isLoading={connectingMessenger}
              type="button"
              disabled={connectingMessenger}
              onClick={() => void handleStartMessengerOAuth()}
            >
              {isKm ? "ភ្ជាប់ Page" : "Connect Facebook Page"}
            </LoadingButton>
          ) : null}
        </ModalFooter>
      </Modal>

      {/* OAuth callback page picker dialog */}
      <Modal
        isOpen={pagesOpen}
        onOpenChange={(nextOpen) => {
          if (selectingRef.current && !nextOpen) return
          if (!nextOpen) {
            setPagesDismissed(true)
            setSelectPageError(null)
            clearMessengerQueryParams()
          }
        }}
      >
        <ModalHeader
          title={
            <span className={isKm ? "leading-relaxed" : undefined}>
              {isKm ? "ជ្រើសរើស Facebook Page" : "Select a Facebook Page"}
            </span>
          }
          description={
            <span className={isKm ? "leading-relaxed" : undefined}>
              {isKm
                ? "ជ្រើសរើស Page ដែលអ្នកចង់ភ្ជាប់ជាមួយប្រអប់សារហាងនេះ។"
                : "Choose the authorized Page to connect to this store's inbox."}
            </span>
          }
        />
        <ModalBody>
          {pagesLoading ? (
            <div className="flex flex-col divide-y divide-separator-border">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3 py-3">
                  <Skeleton className="size-10 shrink-0 rounded-full" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "50%" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "35%" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : pagesError ? (
            <EmptyState
              figure="no-results"
              size="section"
              title="Could not load Facebook Pages"
              description={pagesError}
            />
          ) : pageOptions.length === 0 ? (
            <EmptyState
              figure="no-files"
              size="section"
              title="No Pages available"
              description="Grant access to at least one Facebook Page and try again."
            />
          ) : (
            <div className="flex flex-col divide-y divide-separator-border">
              {pageOptions.map((page) => {
                const isAlready = page.alreadyConnectedToStoreId === storeId
                const isConnectingThis = selectingPageId === page.pageId
                return (
                  <div
                    key={page.pageId}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <PersonAvatar
                        name={page.name}
                        src={toSafeMediaUrl(page.pictureUrl) ?? undefined}
                        size="lg"
                        className="size-10"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-body-medium text-text-primary">
                          {page.name}
                        </span>
                        <span className="truncate font-mono text-body-2-regular text-text-tertiary">
                          {page.category
                            ? `${page.category} · ${page.pageId}`
                            : page.pageId}
                          {isAlready ? " · Connected" : ""}
                        </span>
                      </div>
                    </div>

                    <LoadingButton
                      variant={isAlready ? "secondary" : "primary"}
                      size="small"
                      leadingIcon={RiCheckLine}
                      isLoading={isConnectingThis}
                      type="button"
                      disabled={selectingPageId !== null}
                      onClick={() => void handleSelectPage(page)}
                    >
                      {isAlready ? "Reconnect" : "Connect"}
                    </LoadingButton>
                  </div>
                )
              })}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button
            variant="secondary"
            type="button"
            disabled={selectingPageId !== null}
            onClick={() => {
              setPagesDismissed(true)
              setSelectPageError(null)
              clearMessengerQueryParams()
            }}
          >
            {isKm ? "បោះបង់" : "Cancel"}
          </Button>
        </ModalFooter>
      </Modal>

      {/* Instagram management dialog */}
      <Modal isOpen={instagramDialogOpen} onOpenChange={setInstagramDialogOpen}>
        <ModalHeader
          title={
            <span className={isKm ? "leading-relaxed" : undefined}>
              Instagram
            </span>
          }
          description={
            <span className={cx("tabular-nums", isKm && "leading-relaxed")}>
              {isKm
                ? `${instagramActiveCount} / ${maxPerProvider} ការតភ្ជាប់ Instagram បានប្រើលើគម្រោង ${activeStore.plan}។`
                : `${instagramActiveCount} / ${maxPerProvider} Instagram ${maxPerProvider === 1 ? "connection" : "connections"} used on ${activeStore.plan} plan.`}
            </span>
          }
          closeLabel={isKm ? "បិទការកំណត់ Instagram" : "Close Instagram settings"}
        />
        <ModalBody>
          {instagramConnections.length === 0 ? (
            <EmptyState
              figure="no-files"
              size="section"
              title={
                isKm
                  ? "មិនទាន់មានគណនី Instagram ភ្ជាប់ទេ"
                  : "No Instagram accounts connected"
              }
              description={
                isKm
                  ? "ភ្ជាប់គណនី Instagram Business ឬ Creator ដែលភ្ជាប់ជាមួយ Facebook Page របស់អ្នក។"
                  : "Authorize an Instagram Professional account linked to a Facebook Page to connect it to this store."
              }
            />
          ) : (
            <div className="divide-y divide-separator-border rounded-2xl bg-background-secondary-default ps-3">
              {instagramConnections.map((conn) => {
                const badge = CONNECTION_STATUS_BADGE[conn.status]
                const webhookLabel = formatWebhookTimestamp(conn.lastWebhookAt)
                const linkedPageName =
                  typeof conn.metadata.linkedPageName === "string"
                    ? conn.metadata.linkedPageName
                    : null
                const needsReauth =
                  conn.status === "reauth_required" ||
                  conn.status === "disconnected"
                return (
                  <div
                    key={conn.id}
                    className="flex flex-col gap-3 py-3 pe-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-body-medium text-text-primary">
                          {conn.displayName || conn.handle || "Instagram"}
                        </span>
                        {conn.handle ? (
                          <span className="truncate font-mono text-body-2-regular text-text-secondary">
                            {conn.handle}
                          </span>
                        ) : null}
                        {conn.status !== "active" ? (
                          <Chip variant="caption" color={chipColor(badge.type)}>
                            {isKm ? badge.labelKm : badge.label}
                          </Chip>
                        ) : null}
                      </div>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-2-regular text-text-secondary tabular-nums">
                        {conn.status === "active" ? (
                          <span>{isKm ? badge.labelKm : badge.label} ·</span>
                        ) : null}
                        {linkedPageName ? (
                          <span>{linkedPageName} ·</span>
                        ) : null}
                        <span className="font-mono">
                          IG {conn.externalAccountId}
                        </span>
                        {webhookLabel ? (
                          <span>· Last webhook {webhookLabel}</span>
                        ) : null}
                        {conn.status === "reauth_required" ? (
                          <span className="text-text-error-primary">
                            · Authorization expired
                          </span>
                        ) : null}
                      </span>
                    </div>

                    {!readOnly ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {needsReauth ? (
                          <LoadingButton
                            variant="secondary"
                            size="small"
                            isLoading={connectingInstagram}
                            type="button"
                            disabled={connectingInstagram}
                            onClick={() => void handleStartInstagramOAuth()}
                          >
                            {isKm ? "ភ្ជាប់ឡើងវិញ" : "Reconnect"}
                          </LoadingButton>
                        ) : null}
                        {conn.status !== "disconnected" ? (
                          <Button
                            variant="secondary"
                            size="small"
                            type="button"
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
        </ModalBody>
        <ModalFooter className="flex-wrap">
          <Button
            variant="secondary"
            type="button"
            onClick={() => setInstagramDialogOpen(false)}
          >
            {isKm ? "បិទ" : "Close"}
          </Button>
          {instagramEnabled && !readOnly && !instagramQuotaReached ? (
            <LoadingButton
              isLoading={connectingInstagram}
              type="button"
              disabled={connectingInstagram}
              onClick={() => void handleStartInstagramOAuth()}
            >
              {isKm ? "ភ្ជាប់គណនី Instagram" : "Connect Instagram account"}
            </LoadingButton>
          ) : null}
        </ModalFooter>
      </Modal>

      {/* Instagram OAuth callback account picker dialog */}
      <Modal
        isOpen={igAccountsOpen}
        onOpenChange={(nextOpen) => {
          if (selectingIgRef.current && !nextOpen) return
          if (!nextOpen) {
            setIgAccountsDismissed(true)
            setSelectIgError(null)
            clearMessengerQueryParams()
          }
        }}
      >
        <ModalHeader
          title={
            <span className={isKm ? "leading-relaxed" : undefined}>
              {isKm
                ? "ជ្រើសរើសគណនី Instagram"
                : "Select an Instagram account"}
            </span>
          }
          description={
            <span className={isKm ? "leading-relaxed" : undefined}>
              {isKm
                ? "ជ្រើសរើសគណនី Instagram Professional ដែលអ្នកចង់ភ្ជាប់ជាមួយប្រអប់សារហាងនេះ។"
                : "Choose the linked Instagram Professional account to connect to this store's inbox."}
            </span>
          }
        />
        <ModalBody>
          {igAccountsLoading ? (
            <div className="flex flex-col divide-y divide-separator-border">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3 py-3">
                  <Skeleton className="size-10 shrink-0 rounded-full" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "50%" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "35%" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : igAccountsError ? (
            <EmptyState
              figure="no-results"
              size="section"
              title="Could not load Instagram accounts"
              description={igAccountsError}
            />
          ) : igAccountOptions.length === 0 ? (
            <EmptyState
              figure="no-files"
              size="section"
              title="No Instagram accounts available"
              description="Link an Instagram Business or Creator account to one of your Facebook Pages and try again."
            />
          ) : (
            <div className="flex flex-col divide-y divide-separator-border">
              {igAccountOptions.map((account) => {
                const isAlready = account.alreadyConnectedToStoreId === storeId
                const isConnectingThis =
                  selectingIgAccountId === account.instagramAccountId
                const handleLabel = account.username
                  ? `@${account.username.replace(/^@+/, "")}`
                  : null
                return (
                  <div
                    key={account.instagramAccountId}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <PersonAvatar
                        name={account.name}
                        src={toSafeMediaUrl(account.pictureUrl) ?? undefined}
                        size="lg"
                        className="size-10"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-body-medium text-text-primary">
                          {account.name}
                        </span>
                        <span className="truncate font-mono text-body-2-regular text-text-tertiary">
                          {handleLabel
                            ? `${handleLabel} · ${account.linkedPageName}`
                            : `${account.linkedPageName} · ${account.instagramAccountId}`}
                          {isAlready ? " · Connected" : ""}
                        </span>
                      </div>
                    </div>

                    <LoadingButton
                      variant={isAlready ? "secondary" : "primary"}
                      size="small"
                      leadingIcon={RiCheckLine}
                      isLoading={isConnectingThis}
                      type="button"
                      disabled={selectingIgAccountId !== null}
                      onClick={() => void handleSelectInstagramAccount(account)}
                    >
                      {isAlready ? "Reconnect" : "Connect"}
                    </LoadingButton>
                  </div>
                )
              })}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button
            variant="secondary"
            type="button"
            disabled={selectingIgAccountId !== null}
            onClick={() => {
              setIgAccountsDismissed(true)
              setSelectIgError(null)
              clearMessengerQueryParams()
            }}
          >
            {isKm ? "បោះបង់" : "Cancel"}
          </Button>
        </ModalFooter>
      </Modal>

      <ConfirmModal
        variant="danger"
        isOpen={confirmDisconnectBot}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && pendingAction !== "disconnect") {
            setConfirmDisconnectBot(false)
          }
        }}
        isLoading={pendingAction === "disconnect"}
        title={isKm ? "ផ្តាច់បូត Telegram?" : "Disconnect Telegram bot?"}
        description={
          isKm
            ? "ការឆ្លើយតបបូត និងការផ្ញើសារជាក្រុមនឹងផ្អាករហូតដល់អ្នកភ្ជាប់ឡើងវិញ។"
            : "Bot replies, webhook updates, and broadcasts will pause until you reconnect."
        }
        confirmLabel={isKm ? "ផ្តាច់បូត" : "Disconnect bot"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        onConfirm={() => {
          setConfirmDisconnectBot(false)
          setTelegramDialogOpen(false)
          onDisconnectBot()
        }}
      />

      <ConfirmModal
        variant="danger"
        isOpen={disconnectTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !disconnectingRef.current) {
            setDisconnectTarget(null)
          }
        }}
        isLoading={disconnecting}
        title={`Disconnect ${disconnectTarget?.displayName || disconnectTarget?.handle || "channel"}?`}
        description={
          disconnectTarget?.provider === "instagram"
            ? "Outbound replies for this Instagram account will pause until you reconnect. Existing conversations, orders, and payment links remain preserved."
            : "Outbound replies for this Page will pause until you reconnect. Existing conversations, orders, and payment links remain preserved."
        }
        confirmLabel="Disconnect"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmDisconnect()}
      />
    </div>
  )
}
