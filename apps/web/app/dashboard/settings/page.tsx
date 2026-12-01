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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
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

const PAYMENT_MODES: PaymentMode[] = [
  "static_qr",
  "emvco_khqr",
  "dynamic_khqr_pro",
]

export default function SettingsPage() {
  const { activeStore, storeStatus } = useHangBong()
  if (storeStatus.loading) {
    return <DashboardCardsSkeleton label="Loading store settings" />
  }
  if (storeStatus.error && !activeStore.id) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col p-4 md:p-6">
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

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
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
              "text-title-mini-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km"
              ? "ការកំណត់ហាង Bot និង KHQR"
              : "Store, Telegram bot & KHQR settings"}
          </h1>
          <Button
            mode="primary"
            size="small"
            type="submit"
            disabled={settingsBusy && pendingAction !== "save"}
            loading={{ isLoading: pendingAction === "save" }}
          >
            Save settings
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Store basics
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-3">
              <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                <Input
                  label="Store name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
                <Input
                  label="Storefront slug"
                  value={slug}
                  hint={`shop.hangbong.app/${slug || "your-store"}`}
                  onChange={(event) => setSlug(event.target.value)}
                  required
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                <Input
                  label="Support Telegram handle"
                  value={supportHandle}
                  hint="Opened when shoppers tap Chat with store"
                  onChange={(event) => setSupportHandle(event.target.value)}
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Primary currency
                  </span>
                  <Tabs.Root
                    value={storeCurrency}
                    onValueChange={(next) =>
                      setStoreCurrency(next as Currency)
                    }
                  >
                    <Tabs.List
                      aria-label="Primary currency"
                      className="w-fit border-b border-fill-quaternary"
                    >
                      <Tabs.Trigger value="USD" className="h-9">
                        USD ($)
                      </Tabs.Trigger>
                      <Tabs.Trigger value="KHR" className="h-9">
                        KHR (៛)
                      </Tabs.Trigger>
                    </Tabs.List>
                  </Tabs.Root>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Telegram bot connection
              </CardTitle>
              <CardDescription className="text-body-mini-regular text-text-secondary">
                Bot token is encrypted at rest and never exposed in the
                dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 pt-3">
              <Separator />
              <Input
                label="Telegram channel"
                placeholder="@yourshopchannel or -1001234567890"
                value={telegramChannelId}
                hint={
                  activeStore.botUsername
                    ? `Add ${activeStore.botUsername} as a channel admin with Post Messages permission to publish product cards and sync sold-out status.`
                    : "Connect your Telegram bot, add it as a channel admin, then enter @channelusername or -100... channel ID."
                }
                onChange={(event) => setTelegramChannelId(event.target.value)}
              />
              <Separator />
              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-body-small-medium text-text-primary">
                    {activeStore.botUsername}
                  </span>
                  <Badge
                    title={
                      activeStore.botConnected && activeStore.webhookHealthy
                        ? "Webhook healthy"
                        : "Disconnected"
                    }
                    type={
                      activeStore.botConnected && activeStore.webhookHealthy
                        ? "green"
                        : "red"
                    }
                    size="small"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    mode="secondary"
                    size="small"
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
                      mode="ghost"
                      size="small"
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
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-7">
            <Card
              padding="md"
              className="border border-border-gray bg-bg-primary shadow-none"
            >
              <CardHeader>
                <CardTitle className="text-body-regular-medium text-text-primary">
                  KHQR & payment mode
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-3">
                <div
                  role="radiogroup"
                  aria-label="KHQR payment mode"
                  className="divide-y divide-border-gray"
                >
                  {PAYMENT_MODES.map((mode) => {
                    const active = paymentMode === mode
                    const info = PAYMENT_MODE_LABELS[mode]
                    return (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPaymentMode(mode)}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active
                            ? "bg-blue-muted-fill"
                            : "hover:bg-control-hover"
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                            active
                              ? "border-blue-base bg-blue-base"
                              : "border-border-gray bg-bg-primary"
                          )}
                        >
                          {active ? (
                            <span className="size-1.5 rounded-full bg-text-white" />
                          ) : null}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex w-full items-center justify-between gap-2">
                            <span
                              className={cn(
                                "text-body-small-medium",
                                active
                                  ? "text-blue-emphasis"
                                  : "text-text-primary"
                              )}
                            >
                              {info.title}
                            </span>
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
                        </div>
                      </button>
                    )
                  })}
                </div>

                <Separator />

                {paymentMode === "static_qr" ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-body-small-medium text-text-primary">
                        Your bank QR image
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        Sent directly to customers on checkout without
                        modifying the QR or pre-filling an amount.
                      </span>
                    </div>
                    <input
                      ref={qrFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                      className="hidden"
                      onChange={(event) => void handleStaticQrUpload(event)}
                    />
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
                        {staticQrImageUrl ? "Replace QR image" : "Upload QR image"}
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
                ) : (
                  <>
                    <Input
                      label="Bakong account ID"
                      placeholder="yourshop@aclb or khqr@aclb"
                      value={bakongAccountId}
                      hint="Used to generate exact-amount EMVCo KHQR codes for each order."
                      onChange={(event) => setBakongAccountId(event.target.value)}
                    />
                    <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                      <Input
                        label="Account information (optional)"
                        placeholder="0964104230"
                        value={accountInformation}
                        hint="Required by banks like ACLEDA that use a shared ID (khqr@aclb)."
                        onChange={(event) =>
                          setAccountInformation(event.target.value)
                        }
                      />
                      <Input
                        label="Acquiring bank (optional)"
                        placeholder="ACLEDA"
                        value={acquiringBank}
                        hint="Bank name encoded in your KHQR (e.g. ACLEDA, ABA)."
                        onChange={(event) => setAcquiringBank(event.target.value)}
                      />
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-col items-center gap-3 lg:col-span-5 lg:sticky lg:top-6">
            <div className="flex w-full max-w-xs flex-col">
              <span className="text-body-small-medium text-text-primary">
                Live KHQR checkout preview
              </span>
            </div>
            {paymentMode === "static_qr" ? (
              toSafeMediaUrl(staticQrImageUrl) ? (
                <div className="w-full max-w-xs overflow-hidden rounded-xl border border-border-gray bg-text-white p-2">
                  <LightboxImage
                    src={toSafeMediaUrl(staticQrImageUrl) ?? ""}
                    alt="Uploaded store payment QR"
                    fill
                    surface="light"
                    buttonClassName="aspect-[3/4] w-full rounded-lg"
                    className="object-contain"
                  />
                </div>
              ) : (
                <div className="flex w-full max-w-xs flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-gray bg-bg-secondary px-6 py-12 text-center">
                  <QrCodeIcon
                    aria-hidden="true"
                    className="size-6 text-text-tertiary"
                  />
                  <span className="text-body-small-medium text-text-primary">
                    No static QR uploaded yet
                  </span>
                  <span className="text-body-mini-regular text-text-secondary">
                    Upload your bank QR image on the left to preview how shoppers see it at checkout.
                  </span>
                </div>
              )
            ) : (
              <KhqrCard
                merchantName={name || activeStore.name}
                bakongAccountId={bakongAccountId || activeStore.bakongAccountId}
                amountMinorUsd={650}
                currency={storeCurrency}
                orderNumber="HB-1042"
              />
            )}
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
                type="password"
                autoFocus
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
