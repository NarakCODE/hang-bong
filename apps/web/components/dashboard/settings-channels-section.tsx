"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type {
  ChannelConnectionDto,
  ConnectionStatus,
  MessengerPageOption,
} from "@hangbong/contracts"
import { HugeiconsIcon } from "@hugeicons/react";
import { LinkSquare02Icon, RepeatIcon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { EllipsisIcon } from "lucide-react"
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
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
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
  fieldClass,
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
  const [connectingMessenger, setConnectingMessenger] = React.useState(false)
  const connectingRef = React.useRef(false)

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

  const handleStartMessengerOAuth = async () => {
    if (readOnly || connectingRef.current || !storeId) return
    connectingRef.current = true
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
      connectingRef.current = false
      setConnectingMessenger(false)
    }
  }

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
          heading: "Could not disconnect channel",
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
  const messengerActiveCount =
    overview?.entitlements.activeCountsByProvider?.messenger ??
    messengerConnections.filter((conn) => conn.status !== "disconnected").length
  const messengerQuotaReached = messengerActiveCount >= maxPerProvider

  const showOAuthErrorBanner =
    messengerParam === "error" && !dismissedOAuthError

  return (
    <div className="flex flex-col gap-8">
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
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {loadError ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-border bg-amber-muted-fill px-3.5 py-2.5 text-amber-emphasis">
          <span className="text-body-mini-regular">{loadError}</span>
          <Button
            type="button"
            mode="ghost"
            size="micro"
            iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
            onClick={() => void channelsQuery.refresh()}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <SettingsGroup title="Telegram">
        <SettingsRow
          title={isKm ? "ការតភ្ជាប់បូត" : "Bot connection"}
          description={
            activeStore.botUsername
              ? `Token stays encrypted. Add ${activeStore.botUsername} as a channel admin to publish product cards.`
              : "Token stays encrypted. Connect the bot from @BotFather, then add it as a channel admin."
          }
          action={
            activeStore.botConnected ? (
              <>
                <Badge
                  title={
                    botHealthy
                      ? isKm
                        ? "ដំណើរការ"
                        : "Webhook healthy"
                      : isKm
                        ? "បានផ្តាច់"
                        : "Disconnected"
                  }
                  type={botHealthy ? "green" : "red"}
                  size="small"
                />
                {!readOnly ? (
                  <Dropdown.Root>
                    <Dropdown.Trigger asChild>
                      <Button
                        type="button"
                        mode="ghost"
                        size="icon-sm"
                        loading={{ isLoading: pendingAction !== null }}
                        disabled={settingsBusy || botConnecting}
                        aria-label="Bot connection actions"
                        className="text-text-secondary transition-[background-color,color] duration-150 ease-out hover:text-text-primary data-[state=open]:bg-control-selected data-[state=open]:text-text-primary motion-reduce:transition-none"
                      >
                        <EllipsisIcon aria-hidden="true" className="size-4" />
                      </Button>
                    </Dropdown.Trigger>
                    <Dropdown.Content
                      align="end"
                      sideOffset={6}
                      size={180}
                      className="border border-border-gray"
                    >
                      <Dropdown.Item
                        start="refresh"
                        disabled={settingsBusy || botConnecting}
                        onSelect={onReconnectBot}
                      >
                        {isKm ? "ភ្ជាប់ឡើងវិញ" : "Reconnect"}
                      </Dropdown.Item>
                      <Dropdown.Item
                        start="x"
                        destructive
                        disabled={settingsBusy}
                        onSelect={onDisconnectBot}
                      >
                        {isKm ? "ផ្តាច់បូត" : "Disconnect"}
                      </Dropdown.Item>
                    </Dropdown.Content>
                  </Dropdown.Root>
                ) : null}
              </>
            ) : readOnly ? (
              <Badge
                title={isKm ? "មិនទាន់ភ្ជាប់" : "Not connected"}
                type="gray"
                size="small"
              />
            ) : (
              <Button
                type="button"
                mode="secondary"
                iconStart="refresh"
                disabled={
                  (settingsBusy && pendingAction !== "reconnect") ||
                  botConnecting
                }
                loading={{ isLoading: pendingAction === "reconnect" }}
                onClick={onOpenBotConnect}
              >
                {isKm ? "ភ្ជាប់បូត" : "Connect bot"}
              </Button>
            )
          }
        />

        <SettingsRow
          title={isKm ? "ប៉ុស្តិ៍ Telegram" : "Telegram channel"}
          htmlFor="settings-telegram-channel"
          description="@channelusername or a -100… channel ID."
          action={
            <Input
              id="settings-telegram-channel"
              aria-label="Telegram channel"
              placeholder="@yourshopchannel or -100..."
              value={telegramChannelId}
              onChange={(event) => onTelegramChannelIdChange(event.target.value)}
              onBlur={onTelegramChannelBlur}
              onKeyDown={onTelegramChannelKeyDown}
              disabled={readOnly}
              inputClassName="font-mono"
              className={fieldClass}
              error={Boolean(telegramChannelError)}
              errorMessage={telegramChannelError ?? undefined}
            />
          }
        />

        {extraTelegramConnections.length > 1
          ? extraTelegramConnections.map((conn) => {
              const badge = CONNECTION_STATUS_BADGE[conn.status]
              const webhookLabel = formatWebhookTimestamp(conn.lastWebhookAt)
              return (
                <SettingsRow
                  key={conn.id}
                  title={conn.displayName || conn.handle || "Telegram bot"}
                  description={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                      <span>{conn.handle || conn.externalAccountId}</span>
                      {webhookLabel ? <span>· Last webhook {webhookLabel}</span> : null}
                    </span>
                  }
                  action={
                    <Badge
                      title={isKm ? badge.labelKm : badge.label}
                      type={badge.type}
                      size="small"
                    />
                  }
                />
              )
            })
          : null}
      </SettingsGroup>

      <SettingsGroup
        title="Facebook Messenger"
        action={
          messengerEnabled && !readOnly && !(loading && !overview) ? (
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={<HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" />}
              loading={{ isLoading: connectingMessenger }}
              disabled={connectingMessenger || messengerQuotaReached}
              onClick={() => void handleStartMessengerOAuth()}
            >
              {isKm ? "ភ្ជាប់ Page" : "Connect Facebook Page"}
            </Button>
          ) : undefined
        }
        footer={
          messengerEnabled
            ? `${messengerActiveCount} / ${maxPerProvider} Messenger ${maxPerProvider === 1 ? "connection" : "connections"} used on ${activeStore.plan} plan.`
            : undefined
        }
      >
        {loading && !overview ? (
          <SkeletonGroup
            label="Loading Messenger connections"
            className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <SkeletonText variant="text-body-small-medium" width="136px" />
              <SkeletonText variant="text-body-mini-regular" width="240px" />
            </div>
            <Skeleton width="84px" height="22px" className="shrink-0 rounded-full" />
          </SkeletonGroup>
        ) : !messengerEnabled ? (
          <SettingsRow
            title="Facebook Page"
            description={
              isKm
                ? "មិនទាន់បើកដំណើរការនៅក្នុងបរិស្ថាននេះទេ។"
                : "Facebook Messenger is not enabled for this environment."
            }
            action={
              <Badge
                title={isKm ? "មិនទាន់មាន" : "Unavailable"}
                type="gray"
                size="small"
              />
            }
          />
        ) : messengerConnections.length === 0 ? (
          <SettingsRow
            title={isKm ? "មិនទាន់មាន Page ភ្ជាប់" : "Facebook Page"}
            description={
              isKm
                ? "ភ្ជាប់ Facebook Page របស់អ្នកដើម្បីចាប់ផ្តើមទទួលសារ។"
                : "Authorize an eligible Facebook Page to connect it to this store."
            }
            action={
              <Badge
                title={isKm ? "មិនទាន់ភ្ជាប់" : "Not connected"}
                type="gray"
                size="small"
              />
            }
          />
        ) : (
          messengerConnections.map((conn) => {
            const badge = CONNECTION_STATUS_BADGE[conn.status]
            const webhookLabel = formatWebhookTimestamp(conn.lastWebhookAt)
            const needsReauth =
              conn.status === "reauth_required" ||
              conn.status === "disconnected"
            return (
              <SettingsRow
                key={conn.id}
                title={conn.displayName || "Facebook Page"}
                description={
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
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
                }
                action={
                  <>
                    <Badge
                      title={isKm ? badge.labelKm : badge.label}
                      type={badge.type}
                      size="small"
                    />
                    {needsReauth ? (
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
                        loading={{ isLoading: connectingMessenger }}
                        disabled={readOnly || connectingMessenger}
                        onClick={() => void handleStartMessengerOAuth()}
                      >
                        Reconnect
                      </Button>
                    ) : null}
                    {conn.status !== "disconnected" ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        iconStart={<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />}
                        disabled={readOnly || disconnecting}
                        onClick={() => setDisconnectTarget(conn)}
                      >
                        Disconnect
                      </Button>
                    ) : null}
                  </>
                }
              />
            )
          })
        )}
      </SettingsGroup>

      <SettingsGroup title={isKm ? "ប៉ុស្តិ៍ផ្សេងទៀត" : "Future channels"}>
        <SettingsRow
          title="Instagram"
          description={
            isKm
              ? "មិនទាន់អាចភ្ជាប់បានទេក្នុងកំណែនេះ។"
              : "Not available in this release."
          }
          action={
            <Badge
              title={isKm ? "មិនទាន់មាន" : "Unavailable"}
              type="gray"
              size="small"
            />
          }
        />
        <SettingsRow
          title="WhatsApp"
          description={
            isKm
              ? "មិនទាន់អាចភ្ជាប់បានទេក្នុងកំណែនេះ។"
              : "Not available in this release."
          }
          action={
            <Badge
              title={isKm ? "មិនទាន់មាន" : "Unavailable"}
              type="gray"
              size="small"
            />
          }
        />
      </SettingsGroup>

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
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle className={isKm ? "leading-relaxed" : undefined}>
                {isKm ? "ជ្រើសរើស Facebook Page" : "Select a Facebook Page"}
              </DialogTitle>
              <DialogCloseButton disabled={selectingPageId !== null} />
            </div>
            <DialogDescription className={isKm ? "leading-relaxed" : undefined}>
              {isKm
                ? "ជ្រើសរើស Page ដែលអ្នកចង់ភ្ជាប់ជាមួយប្រអប់សារហាងនេះ។"
                : "Choose the authorized Page to connect to this store's inbox."}
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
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
                          <div className="flex items-center gap-2">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {page.name}
                            </span>
                            {isAlready ? (
                              <Badge
                                title="Connected"
                                type="green"
                                size="micro"
                              />
                            ) : null}
                          </div>
                          <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                            {page.category
                              ? `${page.category} · ${page.pageId}`
                              : page.pageId}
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
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={disconnectTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !disconnectingRef.current) {
            setDisconnectTarget(null)
          }
        }}
        variant="destructive"
        isLoading={disconnecting}
        title={`Disconnect ${disconnectTarget?.displayName || "channel"}?`}
        description="Outbound replies for this Page will pause until you reconnect. Existing conversations, orders, and payment links remain preserved."
        confirmText="Disconnect"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmDisconnect()}
      />
    </div>
  )
}
