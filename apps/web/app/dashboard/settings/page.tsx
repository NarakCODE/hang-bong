"use client"

import * as React from "react"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  QrCodeIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { toast } from "@workspace/ui/components/ui/toast"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  DashboardCardsSkeleton,
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import { useUploadProductImage } from "@/hooks"
import {
  hasStorePermission,
  PAYMENT_MODE_LABELS,
  type Currency,
  type PaymentMode,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"

const BOTFATHER_DEEPLINK = "https://t.me/BotFather"

const PAYMENT_MODES: PaymentMode[] = [
  "static_qr",
  "emvco_khqr",
  "dynamic_khqr_pro",
]

function SettingsGroup({
  title,
  footer,
  children,
  className,
}: {
  title?: string
  footer?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      {title ? (
        <h2 className="px-3 text-body-mini-medium text-text-secondary">
          {title}
        </h2>
      ) : null}
      <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
        {children}
      </div>
      {footer ? (
        <p className="max-w-prose px-3 text-body-mini-regular text-text-tertiary">
          {footer}
        </p>
      ) : null}
    </section>
  )
}

export default function SettingsPage() {
  const { activeStore, storeStatus } = useHangBong()
  if (storeStatus.loading) {
    return <DashboardCardsSkeleton label="Loading store settings" />
  }
  if (storeStatus.error && !activeStore.id) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col p-4 md:p-6">
        <DashboardQueryError
          title="Could not load store settings"
          message={storeStatus.error}
          onRetry={() => void storeStatus.retry()}
          retrying={storeStatus.refreshing}
        />
      </div>
    )
  }
  return <SettingsPageInner key={activeStore.id} />
}

function SettingsPageInner() {
  const {
    activeStore,
    storeStatus,
    role,
    locale,
    updateStoreSettings,
    connectStoreBotToken,
    isActionPending,
  } = useHangBong()

  const [name, setName] = React.useState(activeStore.name)
  const [slug, setSlug] = React.useState(activeStore.slug)
  const [storeCurrency, setStoreCurrency] = React.useState<Currency>(
    activeStore.currency
  )
  const [supportHandle, setSupportHandle] = React.useState(
    activeStore.supportHandle
  )
  const [telegramChannelId, setTelegramChannelId] = React.useState(
    activeStore.telegramChannelId ?? ""
  )
  const [paymentMode, setPaymentMode] = React.useState<PaymentMode>(
    activeStore.paymentMode
  )
  const [bakongAccountId, setBakongAccountId] = React.useState(
    activeStore.bakongAccountId
  )
  const [accountInformation, setAccountInformation] = React.useState(
    activeStore.accountInformation ?? ""
  )
  const [acquiringBank, setAcquiringBank] = React.useState(
    activeStore.acquiringBank ?? ""
  )
  const [staticQrImageUrl, setStaticQrImageUrl] = React.useState(
    activeStore.staticQrImageUrl ?? ""
  )
  const [uploadingQr, setUploadingQr] = React.useState(false)
  const qrFileInputRef = React.useRef<HTMLInputElement | null>(null)
  const uploadingQrRef = React.useRef(false)
  const uploadMediaMutation = useUploadProductImage(activeStore.id)
  const [connectOpen, setConnectOpen] = React.useState(false)
  const [botToken, setBotToken] = React.useState("")
  const [botConnecting, setBotConnecting] = React.useState(false)
  const botConnectingRef = React.useRef(false)
  const [botError, setBotError] = React.useState<string | null>(null)
  const [pendingAction, setPendingAction] = React.useState<
    "save" | "reconnect" | "disconnect" | null
  >(null)
  const pendingActionRef = React.useRef<
    "save" | "reconnect" | "disconnect" | null
  >(null)
  const settingsBusy =
    pendingAction !== null || isActionPending("store:settings")

  const canManageSettings = hasStorePermission(role, "settings:payment")

  const isDirty =
    name !== activeStore.name ||
    slug !== activeStore.slug ||
    storeCurrency !== activeStore.currency ||
    supportHandle !== activeStore.supportHandle ||
    telegramChannelId !== (activeStore.telegramChannelId ?? "") ||
    paymentMode !== activeStore.paymentMode ||
    bakongAccountId !== activeStore.bakongAccountId ||
    accountInformation !== (activeStore.accountInformation ?? "") ||
    acquiringBank !== (activeStore.acquiringBank ?? "") ||
    staticQrImageUrl !== (activeStore.staticQrImageUrl ?? "")

  const handleDiscard = () => {
    setName(activeStore.name)
    setSlug(activeStore.slug)
    setStoreCurrency(activeStore.currency)
    setSupportHandle(activeStore.supportHandle)
    setTelegramChannelId(activeStore.telegramChannelId ?? "")
    setPaymentMode(activeStore.paymentMode)
    setBakongAccountId(activeStore.bakongAccountId)
    setAccountInformation(activeStore.accountInformation ?? "")
    setAcquiringBank(activeStore.acquiringBank ?? "")
    setStaticQrImageUrl(activeStore.staticQrImageUrl ?? "")
  }

  const handleConnectSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (botConnectingRef.current) return
    const trimmed = botToken.trim()
    if (!trimmed) {
      setBotError("Paste the bot token from @BotFather.")
      return
    }
    setBotError(null)
    botConnectingRef.current = true
    setBotConnecting(true)
    try {
      const result = await connectStoreBotToken(trimmed)
      if (!result.ok) {
        setBotError(result.message)
        toast.error({
          heading: "Could not connect Telegram bot",
          description: result.message,
        })
        return
      }
      setBotToken("")
      setConnectOpen(false)
      const handle = result.botUsername
        ? `@${result.botUsername.replace(/^@/, "")}`
        : null
      toast.success({
        heading: handle ? `Connected ${handle}` : "Telegram bot connected",
        description: "Webhook registered and Mini App menu button configured.",
      })
    } finally {
      botConnectingRef.current = false
      setBotConnecting(false)
    }
  }

  const runSettingsAction = async (
    action: "save" | "reconnect" | "disconnect",
    patch: Parameters<typeof updateStoreSettings>[0]
  ) => {
    if (pendingActionRef.current || isActionPending("store:settings")) return
    pendingActionRef.current = action
    setPendingAction(action)
    try {
      await updateStoreSettings(patch)
    } finally {
      pendingActionRef.current = null
      setPendingAction(null)
    }
  }

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    void runSettingsAction("save", {
      name: name.trim() || activeStore.name,
      slug: slug.trim() || activeStore.slug,
      currency: storeCurrency,
      supportHandle: supportHandle.trim().replace(/^@/, ""),
      telegramChannelId: telegramChannelId.trim(),
      paymentMode,
      bakongAccountId: bakongAccountId.trim(),
      accountInformation: accountInformation.trim(),
      acquiringBank: acquiringBank.trim(),
      staticQrImageUrl: staticQrImageUrl.trim(),
    })
  }

  const handleStaticQrUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || uploadingQrRef.current) return
    uploadingQrRef.current = true
    setUploadingQr(true)
    try {
      const uploaded = await uploadValidatedImages({
        files: [file],
        maxRemaining: 1,
        maxReachedMessage: "Select one QR image",
        upload: uploadMediaMutation.mutate,
      })
      const url = uploaded[0]
      if (url) {
        setStaticQrImageUrl(url)
        await updateStoreSettings({
          paymentMode: "static_qr",
          staticQrImageUrl: url,
        })
      }
    } finally {
      uploadingQrRef.current = false
      setUploadingQr(false)
    }
  }

  if (!canManageSettings) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Store settings are owner-only"
          description="Bot token connections, KHQR Bakong account IDs, and billing settings can only be changed by the store owner."
          action={
            <Button mode="primary" href="/dashboard/orders">
              Back to orders
            </Button>
          }
        />
      </div>
    )
  }

  const botHealthy = activeStore.botConnected && activeStore.webhookHealthy

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-4 md:p-6">
      {storeStatus.error ? (
        <DashboardInlineError
          message={storeStatus.error}
          onRetry={() => void storeStatus.retry()}
          retrying={storeStatus.refreshing}
        />
      ) : null}

      <form onSubmit={handleSave} className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1
            className={cn(
              "text-title-small-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ការកំណត់ហាង" : "Settings"}
          </h1>
          <div className="flex items-center gap-2">
            {isDirty ? (
              <Button
                type="button"
                mode="ghost"
                size="small"
                disabled={settingsBusy}
                onClick={handleDiscard}
              >
                Discard
              </Button>
            ) : null}
            <Button
              mode="primary"
              size="small"
              type="submit"
              iconStart="check"
              disabled={settingsBusy && pendingAction !== "save"}
              loading={{ isLoading: pendingAction === "save" }}
            >
              Save settings
            </Button>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <SettingsGroup>
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <StoreLogo
                    src={activeStore.logoUrl}
                    name={name || activeStore.name}
                    size="lg"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-body-regular-medium text-text-primary">
                      {name || activeStore.name}
                    </span>
                    <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                      {`shop.hangbong.app/${slug || "your-store"}`}
                    </span>
                  </div>
                </div>
                <Badge
                  title={botHealthy ? "Webhook healthy" : "Disconnected"}
                  type={botHealthy ? "green" : "red"}
                  size="small"
                />
              </div>
            </SettingsGroup>

            <SettingsGroup
              title="Store"
              footer="Your storefront link and support handle appear in your Telegram Mini App and order messages."
            >
              <div className="flex flex-col gap-4 px-4 py-4">
                <Input
                  id="settings-store-name"
                  label="Store name"
                  placeholder="Roast & Co. Coffee"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
                <Input
                  id="settings-store-slug"
                  label="Storefront slug"
                  placeholder="your-store"
                  value={slug}
                  onChange={(event) => setSlug(event.target.value)}
                  inputClassName="font-mono"
                  required
                />
                <Input
                  id="settings-support-handle"
                  label="Support handle"
                  placeholder="@yourstore"
                  value={supportHandle}
                  onChange={(event) => setSupportHandle(event.target.value)}
                  inputClassName="font-mono"
                />
              </div>
              <div className="flex min-h-11 items-center justify-between gap-4 px-4 py-2">
                <span className="text-body-small-medium text-text-primary">
                  Primary currency
                </span>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    buttonWithChevron
                    size="small"
                    aria-label="Primary currency"
                    className="min-w-28 justify-between"
                  >
                    {storeCurrency === "KHR" ? "KHR (៛)" : "USD ($)"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="end" size={160}>
                    <Dropdown.RadioGroup
                      value={storeCurrency}
                      onValueChange={(next) =>
                        setStoreCurrency(next as Currency)
                      }
                    >
                      <Dropdown.RadioItem value="USD">
                        USD ($)
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem value="KHR">
                        KHR (៛)
                      </Dropdown.RadioItem>
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>
            </SettingsGroup>

            <SettingsGroup
              title="Telegram bot"
              footer={
                activeStore.botUsername
                  ? `Bot token is encrypted at rest. Add ${activeStore.botUsername} as a channel admin with Post Messages permission to publish product cards and sync sold-out status.`
                  : "Bot token is encrypted at rest. Connect your Telegram bot, add it as a channel admin, then enter @channelusername or -100... channel ID."
              }
            >
              <div className="flex min-h-11 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Bot connection
                  </span>
                  <span className="truncate font-mono text-body-mini-regular text-text-secondary">
                    {activeStore.botUsername || "Not connected"}
                  </span>
                  <Badge
                    title={botHealthy ? "Webhook healthy" : "Disconnected"}
                    type={botHealthy ? "green" : "red"}
                    size="small"
                  />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart="refresh"
                    disabled={
                      (settingsBusy && pendingAction !== "reconnect") ||
                      botConnecting
                    }
                    loading={{ isLoading: pendingAction === "reconnect" }}
                    onClick={() => {
                      if (activeStore.botConnected) {
                        void runSettingsAction("reconnect", {
                          botConnected: true,
                          webhookHealthy: true,
                        })
                      } else {
                        setBotError(null)
                        setConnectOpen(true)
                      }
                    }}
                  >
                    {activeStore.botConnected ? "Reconnect" : "Connect bot"}
                  </Button>
                  {activeStore.botConnected ? (
                    <Button
                      type="button"
                      mode="ghost"
                      size="small"
                      iconStart="x"
                      disabled={settingsBusy && pendingAction !== "disconnect"}
                      loading={{ isLoading: pendingAction === "disconnect" }}
                      onClick={() =>
                        void runSettingsAction("disconnect", {
                          botConnected: false,
                          webhookHealthy: false,
                        })
                      }
                    >
                      Disconnect
                    </Button>
                  ) : null}
                </div>
              </div>
              <div className="px-4 py-4">
                <Input
                  id="settings-telegram-channel"
                  label="Telegram channel"
                  placeholder="@yourshopchannel or -100..."
                  value={telegramChannelId}
                  onChange={(event) => setTelegramChannelId(event.target.value)}
                  inputClassName="font-mono"
                />
              </div>
            </SettingsGroup>

            <SettingsGroup title="KHQR & payment mode">
              <div className="px-4 py-3">
                <RadioGroup
                  aria-label="KHQR payment mode"
                  value={paymentMode}
                  onValueChange={(next) => setPaymentMode(next as PaymentMode)}
                  className="gap-2.5"
                >
                  {PAYMENT_MODES.map((mode) => {
                    const info = PAYMENT_MODE_LABELS[mode]
                    return (
                      <RadioGroupItem
                        key={mode}
                        value={mode}
                        className="h-auto w-full items-start py-1.5"
                        childrenWrapperClassName="flex-col items-start gap-0.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{info.title}</span>
                          {mode === "dynamic_khqr_pro" ? (
                            <Badge
                              title={
                                activeStore.kycStatus === "verified"
                                  ? "KYC verified"
                                  : "KYC pending"
                              }
                              type={
                                activeStore.kycStatus === "verified"
                                  ? "green"
                                  : "amber"
                              }
                              size="micro"
                            />
                          ) : null}
                        </div>
                        <span className="text-body-mini-regular text-text-secondary leading-relaxed">
                          {info.description}
                        </span>
                      </RadioGroupItem>
                    )
                  })}
                </RadioGroup>
              </div>
            </SettingsGroup>

            <div
              key={paymentMode === "static_qr" ? "static-qr" : "bakong-account"}
              className="starting:translate-y-1 starting:opacity-0 starting:blur-xs transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0"
            >
              {paymentMode === "static_qr" ? (
                <SettingsGroup
                  title="Bank QR image"
                  footer="Sent directly to customers on checkout without modifying the QR or pre-filling an amount."
                >
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(event) => void handleStaticQrUpload(event)}
                  />
                  <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <span className="text-body-small-medium text-text-primary">
                      {staticQrImageUrl
                        ? "Bank QR ready"
                        : "No QR image uploaded"}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        disabled={settingsBusy}
                        iconStart={<UploadIcon aria-hidden="true" />}
                        loading={{ isLoading: uploadingQr }}
                        onClick={() => qrFileInputRef.current?.click()}
                      >
                        {staticQrImageUrl
                          ? "Replace QR image"
                          : "Upload QR image"}
                      </Button>
                      {staticQrImageUrl ? (
                        <Button
                          type="button"
                          mode="ghost"
                          size="small"
                          disabled={uploadingQr || settingsBusy}
                          iconStart={<Trash2Icon aria-hidden="true" />}
                          onClick={() => setStaticQrImageUrl("")}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </SettingsGroup>
              ) : (
                <SettingsGroup
                  title="Bakong account"
                  footer="Generates exact-amount EMVCo KHQR codes for each order. Account info is required by banks like ACLEDA that share a single ID (khqr@aclb)."
                >
                  <div className="flex flex-col gap-4 px-4 py-4">
                    <Input
                      id="settings-bakong-id"
                      label="Bakong account ID"
                      placeholder="yourshop@aclb"
                      value={bakongAccountId}
                      onChange={(event) =>
                        setBakongAccountId(event.target.value)
                      }
                      inputClassName="font-mono"
                    />
                    <Input
                      id="settings-account-info"
                      label="Account info"
                      endLabel="Optional"
                      placeholder="0964104230"
                      value={accountInformation}
                      onChange={(event) =>
                        setAccountInformation(event.target.value)
                      }
                      inputClassName="font-mono"
                    />
                    <Input
                      id="settings-acquiring-bank"
                      label="Acquiring bank"
                      endLabel="Optional"
                      placeholder="ACLEDA"
                      value={acquiringBank}
                      onChange={(event) => setAcquiringBank(event.target.value)}
                    />
                  </div>
                </SettingsGroup>
              )}
            </div>
          </div>

          <div className="lg:sticky lg:top-6 lg:col-span-5">
            <SettingsGroup
              title="Checkout preview"
              footer="Updates live as you edit your store name, currency, or Bakong account."
            >
              <div className="flex flex-col items-center justify-center p-5">
                {paymentMode === "static_qr" ? (
                  toSafeMediaUrl(staticQrImageUrl) ? (
                    <div className="w-full max-w-xs overflow-hidden rounded-lg bg-text-white p-2 ring-1 ring-inset ring-border">
                      <LightboxImage
                        src={toSafeMediaUrl(staticQrImageUrl) ?? ""}
                        alt="Uploaded store payment QR"
                        fill
                        surface="light"
                        buttonClassName="aspect-[3/4] w-full rounded-md"
                        className="object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex w-full max-w-xs flex-col items-center justify-center gap-2 rounded-lg bg-bg-secondary px-6 py-10 text-center">
                      <QrCodeIcon
                        aria-hidden="true"
                        className="size-6 text-text-tertiary"
                      />
                      <span className="text-body-small-medium text-text-primary">
                        No static QR uploaded yet
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        Upload your bank QR image on the left to preview how
                        shoppers see it at checkout.
                      </span>
                    </div>
                  )
                ) : (
                  <KhqrCard
                    merchantName={name || activeStore.name}
                    bakongAccountId={
                      bakongAccountId || activeStore.bakongAccountId
                    }
                    amountMinorUsd={650}
                    currency={storeCurrency}
                    orderNumber="HB-1042"
                  />
                )}
              </div>
            </SettingsGroup>
          </div>
        </div>
      </form>

      <Dialog
        open={connectOpen}
        onOpenChange={(nextOpen) => {
          if (botConnectingRef.current && !nextOpen) return
          setConnectOpen(nextOpen)
          if (!nextOpen) {
            setBotError(null)
          }
        }}
      >
        <Dialog.Content
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <Dialog.Header divider className="flex-row items-start justify-between">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="text-title-mini-medium text-text-primary">
                Connect Telegram bot
              </Dialog.Title>
              <Dialog.Description className="text-body-small-regular text-text-secondary">
                Paste the API token from @BotFather to register the webhook for
                this store.
              </Dialog.Description>
            </div>
            <Dialog.CloseButton />
          </Dialog.Header>

          <form id="connect-bot-form" onSubmit={handleConnectSubmit}>
            <Dialog.Body className="flex flex-col gap-3">
              <Input
                label="BotFather token"
                endLabel={
                  <a
                    href={BOTFATHER_DEEPLINK}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-body-mini-regular text-text-secondary underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                  >
                    @BotFather
                  </a>
                }
                type="password"
                autoFocus
                reserveFeedbackSpace
                placeholder="123456789:AAH..."
                value={botToken}
                onChange={(event) => {
                  setBotToken(event.target.value)
                  if (botError) setBotError(null)
                }}
                error={Boolean(botError)}
                errorMessage={botError ?? undefined}
              />
            </Dialog.Body>
          </form>

          <Dialog.Footer divider>
            <Button
              mode="ghost"
              type="button"
              disabled={botConnecting}
              onClick={() => setConnectOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="connect-bot-form"
              iconStart="check"
              loading={{ isLoading: botConnecting }}
            >
              Connect bot
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
    </div>
  )
}
