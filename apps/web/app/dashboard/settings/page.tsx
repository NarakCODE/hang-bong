"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { Trash2Icon, UploadIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { useAccess } from "@/components/auth/access-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  DashboardCardsSkeleton,
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import { SettingsChannelsSection } from "@/components/dashboard/settings-channels-section"
import { SettingsDeliveryZonesSection } from "@/components/dashboard/settings-delivery-zones-section"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { SettingsPaywaySection } from "@/components/dashboard/settings-payway-section"
import { SettingsProfileSection } from "@/components/dashboard/settings-profile-section"
import {
  runServerAction,
  useUploadProductImage,
} from "@/hooks"
import { deleteStore } from "@/lib/api/stores"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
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

type SettingsTab = "store" | "channels" | "payments" | "delivery" | "profile"

const OWNER_TABS: ReadonlyArray<readonly [SettingsTab, string]> = [
  ["store", "Store"],
  ["channels", "Channels"],
  ["payments", "Payments"],
  ["delivery", "Delivery"],
  ["profile", "Profile"],
]

const STAFF_TABS: ReadonlyArray<readonly [SettingsTab, string]> = [
  ["profile", "Profile"],
]

function resolveSettingsTab(
  requested: string | null,
  canManageSettings: boolean
): SettingsTab {
  if (requested === "profile" || !canManageSettings) return "profile"
  if (requested === "telegram" || requested === "channels") {
    return "channels"
  }
  if (
    requested === "store" ||
    requested === "payments" ||
    requested === "delivery"
  ) {
    return requested
  }
  return "store"
}

export default function SettingsPage() {
  return (
    <React.Suspense fallback={<DashboardCardsSkeleton label="Loading settings" />}>
      <SettingsPageRoute />
    </React.Suspense>
  )
}

function SettingsPageRoute() {
  const searchParams = useSearchParams()
  const requestedTab = searchParams.get("tab")
  const { activeStore, storeStatus, role } = useHangBong()
  const canManageSettings = hasStorePermission(role, "settings:payment")

  if (storeStatus.loading) {
    return <DashboardCardsSkeleton label="Loading settings" />
  }
  if (
    storeStatus.error &&
    !activeStore.id &&
    canManageSettings &&
    requestedTab !== "profile"
  ) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-4 md:p-6">
        <DashboardQueryError
          title="Could not load store settings"
          message={storeStatus.error}
          onRetry={() => void storeStatus.retry()}
          retrying={storeStatus.refreshing}
        />
      </div>
    )
  }
  return (
    <SettingsPageInner
      key={activeStore.id || "profile"}
      requestedTab={requestedTab}
    />
  )
}

function SettingsPageInner({ requestedTab }: { requestedTab: string | null }) {
  const router = useRouter()
  const access = useAccess()
  const impersonation = useImpersonationSession()
  const {
    stores,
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
  const [location, setLocation] = React.useState(activeStore.location ?? "")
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
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const deletingRef = React.useRef(false)
  const [pendingAction, setPendingAction] = React.useState<
    "save" | "reconnect" | "disconnect" | null
  >(null)
  const pendingActionRef = React.useRef<
    "save" | "reconnect" | "disconnect" | null
  >(null)
  const settingsBusy =
    pendingAction !== null || isActionPending("store:settings")

  const canManageSettings =
    hasStorePermission(role, "settings:payment") ||
    hasStorePermission(role, "settings:channels")
  const [activeTab, setActiveTab] = React.useState<SettingsTab>(() =>
    resolveSettingsTab(requestedTab, canManageSettings)
  )

  React.useEffect(() => {
    if (requestedTab === "profile") {
      setActiveTab("profile")
      return
    }
    if (
      canManageSettings &&
      (requestedTab === "store" ||
        requestedTab === "telegram" ||
        requestedTab === "channels" ||
        requestedTab === "payments" ||
        requestedTab === "delivery")
    ) {
      setActiveTab(
        requestedTab === "telegram" ? "channels" : requestedTab
      )
    }
  }, [requestedTab, canManageSettings])

  const currentTab: SettingsTab = canManageSettings ? activeTab : "profile"
  const availableTabs = canManageSettings ? OWNER_TABS : STAFF_TABS

  const handleTabChange = (nextValue: string) => {
    const nextTab = resolveSettingsTab(nextValue, canManageSettings)
    setActiveTab(nextTab)
    if (requestedTab && nextTab !== requestedTab) {
      router.replace(
        nextTab === "store"
          ? "/dashboard/settings"
          : `/dashboard/settings?tab=${nextTab}`,
        { scroll: false }
      )
    }
  }

  const isDirty =
    name !== activeStore.name ||
    slug !== activeStore.slug ||
    location !== (activeStore.location ?? "") ||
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
    setLocation(activeStore.location ?? "")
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
      location: location.trim(),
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

  const handleConfirmDeleteStore = async () => {
    if (deletingRef.current || !activeStore.id) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const result = await runServerAction(() => deleteStore(activeStore.id))
      if (!result.ok) {
        toast.error({
          heading: "Could not delete store",
          description: result.message,
        })
        return
      }
      const remainingStores = stores.filter(
        (store) => store.id !== activeStore.id
      )
      document.cookie = "hb_active_store=; Path=/; Max-Age=0; SameSite=Lax"
      access?.removeStore(activeStore.id)
      resetPrivateQueries(getBrowserQueryClient())
      setDeleteOpen(false)
      toast.success({ heading: `Deleted ${activeStore.name}` })
      router.push(remainingStores.length > 0 ? "/dashboard" : "/onboarding")
      router.refresh()
    } finally {
      deletingRef.current = false
      setDeleting(false)
    }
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

  const botHealthy = activeStore.botConnected && activeStore.webhookHealthy

  const fieldClass = "w-full sm:w-72"
  const showStoreSaveActions =
    canManageSettings && currentTab !== "profile"

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 md:p-6">
      {storeStatus.error && canManageSettings && currentTab !== "profile" ? (
        <DashboardInlineError
          message={storeStatus.error}
          onRetry={() => void storeStatus.retry()}
          retrying={storeStatus.refreshing}
        />
      ) : null}

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1">
            <h1
              className={cn(
                "text-title-small-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ការកំណត់" : "Settings"}
            </h1>
            <p
              className={cn(
                "text-body-small-regular text-text-secondary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {currentTab === "profile"
                ? "Account profile, photo, and connected sign-in methods."
                : locale === "km"
                  ? "ហាង ប៉ុស្តិ៍ភ្ជាប់ និងការទូទាត់។"
                  : "Store, messaging channels, and checkout."}
            </p>
          </div>
          {showStoreSaveActions ? (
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
                form="store-settings-form"
                iconStart="check"
                disabled={settingsBusy && pendingAction !== "save"}
                loading={{ isLoading: pendingAction === "save" }}
              >
                Save settings
              </Button>
            </div>
          ) : null}
        </div>

        <Tabs value={currentTab} onValueChange={handleTabChange}>
          <TabsList variant="default">
            {availableTabs.map(([value, label]) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>

          {canManageSettings ? (
            <form id="store-settings-form" onSubmit={handleSave}>

          <TabsContent value="store" className="pt-2">
            <SettingsGroup>
              <div className="flex items-center gap-3 py-4">
                <StoreLogo
                  src={activeStore.logoUrl}
                  name={name || activeStore.name}
                  size="lg"
                />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-body-small-medium text-text-primary">
                    {name || activeStore.name}
                  </span>
                  <span className="truncate font-mono text-body-mini-regular text-text-secondary">
                    {`shop.hangbong.app/${slug || "your-store"}`}
                  </span>
                </div>
              </div>
              <SettingsRow
                title="Store name"
                htmlFor="settings-store-name"
                description="Shown on receipts and in the Mini App."
                action={
                  <Input
                    id="settings-store-name"
                    aria-label="Store name"
                    placeholder="Roast & Co. Coffee"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    className={fieldClass}
                  />
                }
              />
              <SettingsRow
                title="Storefront slug"
                htmlFor="settings-store-slug"
                description="The public link under shop.hangbong.app."
                action={
                  <Input
                    id="settings-store-slug"
                    aria-label="Storefront slug"
                    placeholder="your-store"
                    value={slug}
                    onChange={(event) => setSlug(event.target.value)}
                    inputClassName="font-mono"
                    required
                    className={fieldClass}
                  />
                }
              />
              <SettingsRow
                title="Location"
                htmlFor="settings-store-location"
                description="City shoppers see on the storefront."
                action={
                  <Input
                    id="settings-store-location"
                    aria-label="Location"
                    placeholder="Phnom Penh, Cambodia"
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                    className={fieldClass}
                  />
                }
              />
              <SettingsRow
                title="Support handle"
                htmlFor="settings-support-handle"
                description="Appears in order messages when a shopper needs help."
                action={
                  <Input
                    id="settings-support-handle"
                    aria-label="Support handle"
                    placeholder="@yourstore"
                    value={supportHandle}
                    onChange={(event) => setSupportHandle(event.target.value)}
                    inputClassName="font-mono"
                    className={fieldClass}
                  />
                }
              />
              <SettingsRow
                title="Primary currency"
                description="Prices and receipts use this currency."
                action={
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="Primary currency"
                      className="w-full min-w-28 justify-between sm:w-40"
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
                }
              />
              {canManageSettings && !impersonation ? (
                <SettingsRow
                  title="Delete store"
                  destructive
                  description="Disconnects the Telegram bot, removes storefront access, and frees the storefront slug."
                  action={
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      iconStart={<Trash2Icon aria-hidden="true" />}
                      onClick={() => setDeleteOpen(true)}
                      className="text-red-emphasis"
                    >
                      Delete store
                    </Button>
                  }
                />
              ) : null}
            </SettingsGroup>
          </TabsContent>

          <TabsContent value="channels" className="pt-2">
            <SettingsChannelsSection
              storeId={activeStore.id}
              activeStore={activeStore}
              locale={locale}
              impersonationSessionId={impersonation?.id}
              readOnly={!canManageSettings || Boolean(impersonation)}
              botHealthy={botHealthy}
              telegramChannelId={telegramChannelId}
              onTelegramChannelIdChange={setTelegramChannelId}
              settingsBusy={settingsBusy}
              pendingAction={pendingAction}
              botConnecting={botConnecting}
              onOpenBotConnect={() => {
                setBotError(null)
                setConnectOpen(true)
              }}
              onReconnectBot={() =>
                void runSettingsAction("reconnect", {
                  botConnected: true,
                  webhookHealthy: true,
                })
              }
              onDisconnectBot={() =>
                void runSettingsAction("disconnect", {
                  botConnected: false,
                  webhookHealthy: false,
                })
              }
              fieldClass={fieldClass}
            />
          </TabsContent>

          <TabsContent value="payments" className="flex flex-col gap-2 pt-2">
            <SettingsGroup>
              <SettingsRow
                title="KHQR payment mode"
                description={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {PAYMENT_MODE_LABELS[paymentMode].description}
                    {paymentMode === "dynamic_khqr_pro" ? (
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
                  </span>
                }
                action={
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="KHQR payment mode"
                      className="w-full justify-between sm:w-64"
                    >
                      {PAYMENT_MODE_LABELS[paymentMode].title}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="end" size={280}>
                      <Dropdown.RadioGroup
                        value={paymentMode}
                        onValueChange={(next) =>
                          setPaymentMode(next as PaymentMode)
                        }
                      >
                        {PAYMENT_MODES.map((mode) => (
                          <Dropdown.RadioItem key={mode} value={mode}>
                            {PAYMENT_MODE_LABELS[mode].title}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                }
              />
            </SettingsGroup>

            <div
              key={paymentMode === "static_qr" ? "static-qr" : "bakong-account"}
              className="starting:translate-y-1 starting:opacity-0 starting:blur-xs transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0"
            >
              {paymentMode === "static_qr" ? (
                <SettingsGroup>
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(event) => void handleStaticQrUpload(event)}
                  />
                  <SettingsRow
                    title="Bank QR image"
                    description="Sent as-is at checkout, without an amount filled in."
                    action={
                      <>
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
                      </>
                    }
                  />
                  <div className="flex justify-center py-4">
                    {toSafeMediaUrl(staticQrImageUrl) ? (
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
                      <EmptyState
                        size="inline"
                        title="No static QR uploaded yet"
                        description="Upload a bank QR image to preview what shoppers see at checkout."
                      />
                    )}
                  </div>
                </SettingsGroup>
              ) : (
                <SettingsGroup footer="Account info is required by banks like ACLEDA that share one Bakong ID.">
                  <SettingsRow
                    title="Bakong account ID"
                    htmlFor="settings-bakong-id"
                    description="Each order gets an exact-amount KHQR from this account."
                    action={
                      <Input
                        id="settings-bakong-id"
                        aria-label="Bakong account ID"
                        placeholder="yourshop@aclb"
                        value={bakongAccountId}
                        onChange={(event) =>
                          setBakongAccountId(event.target.value)
                        }
                        inputClassName="font-mono"
                        className={fieldClass}
                      />
                    }
                  />
                  <SettingsRow
                    title="Account info"
                    htmlFor="settings-account-info"
                    description="Optional. Phone or account number the bank expects."
                    action={
                      <Input
                        id="settings-account-info"
                        aria-label="Account info"
                        placeholder="0964104230"
                        value={accountInformation}
                        onChange={(event) =>
                          setAccountInformation(event.target.value)
                        }
                        inputClassName="font-mono"
                        className={fieldClass}
                      />
                    }
                  />
                  <SettingsRow
                    title="Acquiring bank"
                    htmlFor="settings-acquiring-bank"
                    description="Optional. The bank name printed with the KHQR."
                    action={
                      <Input
                        id="settings-acquiring-bank"
                        aria-label="Acquiring bank"
                        placeholder="ACLEDA"
                        value={acquiringBank}
                        onChange={(event) =>
                          setAcquiringBank(event.target.value)
                        }
                        className={fieldClass}
                      />
                    }
                  />
                  <div className="flex justify-center py-4">
                    <KhqrCard
                      merchantName={name || activeStore.name}
                      bakongAccountId={
                        bakongAccountId || activeStore.bakongAccountId
                      }
                      amountMinorUsd={650}
                      currency={storeCurrency}
                      orderNumber="HB-1042"
                    />
                  </div>
                </SettingsGroup>
              )}
            </div>

            <SettingsPaywaySection
              storeId={activeStore.id}
              impersonationSessionId={impersonation?.id}
              readOnly={!canManageSettings || Boolean(impersonation)}
            />
          </TabsContent>
            </form>
          ) : null}

          {canManageSettings ? (
            <TabsContent value="delivery" className="pt-2">
              <SettingsDeliveryZonesSection
                storeId={activeStore.id}
                currency={storeCurrency}
                impersonationSessionId={impersonation?.id}
                readOnly={!canManageSettings || Boolean(impersonation)}
              />
            </TabsContent>
          ) : null}

          <TabsContent value="profile" className="pt-2">
            <SettingsProfileSection readOnly={Boolean(impersonation)} />
          </TabsContent>
        </Tabs>
      </div>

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

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(nextOpen) => {
          if (!deletingRef.current) setDeleteOpen(nextOpen)
        }}
        variant="destructive"
        isLoading={deleting}
        title={`Delete ${activeStore.name}?`}
        description="This disconnects the Telegram bot, removes storefront access, and frees your storefront slug for reuse."
        confirmText="Delete store"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmDeleteStore()}
      />
    </div>
  )
}
