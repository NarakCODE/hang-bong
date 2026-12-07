"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { UploadIcon } from "lucide-react"

const STORE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const TELEGRAM_CHANNEL_ID_RE = /^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{5,20})$/

function parseStoreSlug(raw: string): string | null {
  const normalized = raw.trim().toLowerCase()
  if (normalized.length < 2 || normalized.length > 48) return null
  return STORE_SLUG_RE.test(normalized) ? normalized : null
}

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
import { SettingsAiAutoReplySection } from "@/components/dashboard/settings-ai-auto-reply-section"
import { SettingsAppearanceSection } from "@/components/dashboard/settings-appearance-section"
import { SettingsChannelsSection } from "@/components/dashboard/settings-channels-section"
import { SettingsDeliverySection } from "@/components/dashboard/settings-delivery-section"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { SettingsPaywaySection } from "@/components/dashboard/settings-payway-section"
import { SettingsQrAccountsSection } from "@/components/dashboard/settings-qr-accounts-section"
import { SettingsProfileSection } from "@/components/dashboard/settings-profile-section"
import {
  runServerAction,
  useUploadProductImage,
} from "@/hooks"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { deleteStore } from "@/lib/api/stores"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import {
  hasStorePermission,
  PAYMENT_MODE_LABELS,
  type Currency,
  type PaymentMode,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";

const BOTFATHER_DEEPLINK = "https://t.me/BotFather"

const PAYMENT_MODES: PaymentMode[] = [
  "static_qr",
  "emvco_khqr",
  "dynamic_khqr_pro",
]

interface StoreSettingsDraft {
  name: string
  slug: string
  location: string
  currency: Currency
  supportHandle: string
  telegramChannelId: string
  paymentMode: PaymentMode
  bakongAccountId: string
  accountInformation: string
  acquiringBank: string
  staticQrImageUrl: string
}

function storeToSettingsDraft(store: StoreWorkspace): StoreSettingsDraft {
  return {
    name: store.name,
    slug: store.slug,
    location: store.location ?? "",
    currency: store.currency,
    supportHandle: store.supportHandle.trim().replace(/^@/, ""),
    telegramChannelId: store.telegramChannelId ?? "",
    paymentMode: store.paymentMode,
    bakongAccountId: store.bakongAccountId,
    accountInformation: store.accountInformation ?? "",
    acquiringBank: store.acquiringBank ?? "",
    staticQrImageUrl: store.staticQrImageUrl ?? "",
  }
}

type SettingsTab =
  | "store"
  | "channels"
  | "payments"
  | "delivery"
  | "appearance"
  | "profile"

const OWNER_TABS: ReadonlyArray<readonly [SettingsTab, string]> = [
  ["store", "General"],
  ["channels", "Channels"],
  ["payments", "Payments"],
  ["delivery", "Delivery"],
  ["appearance", "Appearance"],
  ["profile", "Account"],
]

function resolveSettingsTab(
  requested: string | null,
  access: {
    store: boolean
    channels: boolean
    delivery: boolean
  }
): SettingsTab {
  if (requested === "account" || requested === "profile") return "profile"
  if (requested === "appearance") return "appearance"
  if ((requested === "general" || requested === "store") && access.store) {
    return "store"
  }
  if (
    (requested === "telegram" ||
      requested === "channels" ||
      requested === "ai") &&
    access.channels
  ) {
    return "channels"
  }
  if (requested === "payments" && access.store) return "payments"
  if (requested === "delivery" && access.delivery) return "delivery"
  if (access.store) return "store"
  if (access.delivery) return "delivery"
  if (access.channels) return "channels"
  return "profile"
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
  const canManageSettings =
    hasStorePermission(role, "settings:payment") ||
    hasStorePermission(role, "settings:delivery") ||
    hasStorePermission(role, "settings:channels") ||
    hasStorePermission(role, "settings:bot")

  if (storeStatus.loading) {
    return <DashboardCardsSkeleton label="Loading settings" />
  }
  if (
    storeStatus.error &&
    !activeStore.id &&
    canManageSettings &&
    requestedTab !== "profile" &&
    requestedTab !== "account" &&
    requestedTab !== "appearance"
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
    aiAutoReplyConfig,
    updateStoreAiAutoReplyConfig,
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
    "reconnect" | "disconnect" | null
  >(null)
  const pendingActionRef = React.useRef<"reconnect" | "disconnect" | null>(null)
  const [nameError, setNameError] = React.useState<string | null>(null)
  const [slugError, setSlugError] = React.useState<string | null>(null)
  const [locationError, setLocationError] = React.useState<string | null>(null)
  const [supportHandleError, setSupportHandleError] = React.useState<string | null>(
    null
  )
  const [telegramChannelError, setTelegramChannelError] = React.useState<
    string | null
  >(null)
  const [bakongError, setBakongError] = React.useState<string | null>(null)
  const [accountInfoError, setAccountInfoError] = React.useState<string | null>(
    null
  )
  const [acquiringBankError, setAcquiringBankError] = React.useState<
    string | null
  >(null)
  const [saveStatus, setSaveStatus] = React.useState<"idle" | "saving" | "saved">(
    "idle"
  )
  const saveResetTimerRef = React.useRef<number | null>(null)
  React.useEffect(() => {
    return () => {
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current)
      }
    }
  }, [])
  const prevStoreRef = React.useRef(activeStore)
  const lastAttemptedRef = React.useRef<StoreSettingsDraft>(
    storeToSettingsDraft(activeStore)
  )
  const autoSave = useSerializedAutoSave(550)
  const settingsBusy =
    pendingAction !== null || isActionPending("store:bot")

  const canManageBot = hasStorePermission(role, "settings:bot")
  const canManageStore = hasStorePermission(role, "settings:payment")
  const canManageChannels =
    hasStorePermission(role, "settings:channels") || canManageBot
  const canManageDelivery = hasStorePermission(role, "settings:delivery")
  const canManageSettings =
    canManageStore || canManageChannels || canManageDelivery

  React.useEffect(() => {
    const prevStore = prevStoreRef.current
    if (prevStore === activeStore) return
    prevStoreRef.current = activeStore
    const prevNormalized = storeToSettingsDraft(prevStore)
    const nextNormalized = storeToSettingsDraft(activeStore)
    setName((cur) => (cur === prevStore.name ? activeStore.name : cur))
    setSlug((cur) => (cur === prevStore.slug ? activeStore.slug : cur))
    setLocation((cur) =>
      cur === (prevStore.location ?? "") ? (activeStore.location ?? "") : cur
    )
    setStoreCurrency((cur) =>
      cur === prevStore.currency ? activeStore.currency : cur
    )
    setSupportHandle((cur) =>
      cur === prevStore.supportHandle ? activeStore.supportHandle : cur
    )
    setTelegramChannelId((cur) =>
      cur === (prevStore.telegramChannelId ?? "")
        ? (activeStore.telegramChannelId ?? "")
        : cur
    )
    setPaymentMode((cur) =>
      cur === prevStore.paymentMode ? activeStore.paymentMode : cur
    )
    setBakongAccountId((cur) =>
      cur === prevStore.bakongAccountId ? activeStore.bakongAccountId : cur
    )
    setAccountInformation((cur) =>
      cur === (prevStore.accountInformation ?? "")
        ? (activeStore.accountInformation ?? "")
        : cur
    )
    setAcquiringBank((cur) =>
      cur === (prevStore.acquiringBank ?? "")
        ? (activeStore.acquiringBank ?? "")
        : cur
    )
    setStaticQrImageUrl((cur) =>
      cur === (prevStore.staticQrImageUrl ?? "")
        ? (activeStore.staticQrImageUrl ?? "")
        : cur
    )
    const attempted = lastAttemptedRef.current
    lastAttemptedRef.current = {
      name:
        attempted.name === prevNormalized.name
          ? nextNormalized.name
          : attempted.name,
      slug:
        attempted.slug === prevNormalized.slug
          ? nextNormalized.slug
          : attempted.slug,
      location:
        attempted.location === prevNormalized.location
          ? nextNormalized.location
          : attempted.location,
      currency:
        attempted.currency === prevNormalized.currency
          ? nextNormalized.currency
          : attempted.currency,
      supportHandle:
        attempted.supportHandle === prevNormalized.supportHandle
          ? nextNormalized.supportHandle
          : attempted.supportHandle,
      telegramChannelId:
        attempted.telegramChannelId === prevNormalized.telegramChannelId
          ? nextNormalized.telegramChannelId
          : attempted.telegramChannelId,
      paymentMode:
        attempted.paymentMode === prevNormalized.paymentMode
          ? nextNormalized.paymentMode
          : attempted.paymentMode,
      bakongAccountId:
        attempted.bakongAccountId === prevNormalized.bakongAccountId
          ? nextNormalized.bakongAccountId
          : attempted.bakongAccountId,
      accountInformation:
        attempted.accountInformation === prevNormalized.accountInformation
          ? nextNormalized.accountInformation
          : attempted.accountInformation,
      acquiringBank:
        attempted.acquiringBank === prevNormalized.acquiringBank
          ? nextNormalized.acquiringBank
          : attempted.acquiringBank,
      staticQrImageUrl:
        attempted.staticQrImageUrl === prevNormalized.staticQrImageUrl
          ? nextNormalized.staticQrImageUrl
          : attempted.staticQrImageUrl,
    }
  }, [activeStore])
  const tabAccess = React.useMemo(
    () => ({
      store: canManageStore,
      channels: canManageChannels,
      delivery: canManageDelivery,
    }),
    [canManageStore, canManageChannels, canManageDelivery]
  )
  const [activeTab, setActiveTab] = React.useState<SettingsTab>(() =>
    resolveSettingsTab(requestedTab, tabAccess)
  )

  React.useEffect(() => {
    if (!requestedTab) return
    setActiveTab(resolveSettingsTab(requestedTab, tabAccess))
  }, [requestedTab, tabAccess])

  const availableTabs = React.useMemo(
    () =>
      OWNER_TABS.filter(([tab]) => {
        if (tab === "store" || tab === "payments") return canManageStore
        if (tab === "channels") return canManageChannels
        if (tab === "delivery") return canManageDelivery
        return true
      }),
    [canManageStore, canManageChannels, canManageDelivery]
  )
  const allowedTabSet = React.useMemo(
    () => new Set<SettingsTab>(availableTabs.map(([tab]) => tab)),
    [availableTabs]
  )
  const currentTab: SettingsTab = allowedTabSet.has(activeTab)
    ? activeTab
    : resolveSettingsTab(null, tabAccess)

  const handleTabChange = (nextValue: string) => {
    const nextTab = resolveSettingsTab(nextValue, tabAccess)
    setActiveTab(nextTab)
    const defaultTab = resolveSettingsTab(null, tabAccess)
    if (requestedTab && nextTab !== requestedTab) {
      router.replace(
        nextTab === defaultTab
          ? "/dashboard/settings"
          : `/dashboard/settings?tab=${nextTab}`,
        { scroll: false }
      )
    }
  }

  const buildCurrentDraft = (
    overrides?: Partial<StoreSettingsDraft>
  ): StoreSettingsDraft => ({
    name: overrides?.name ?? name,
    slug: overrides?.slug ?? slug,
    location: overrides?.location ?? location,
    currency: overrides?.currency ?? storeCurrency,
    supportHandle: overrides?.supportHandle ?? supportHandle,
    telegramChannelId: overrides?.telegramChannelId ?? telegramChannelId,
    paymentMode: overrides?.paymentMode ?? paymentMode,
    bakongAccountId: overrides?.bakongAccountId ?? bakongAccountId,
    accountInformation: overrides?.accountInformation ?? accountInformation,
    acquiringBank: overrides?.acquiringBank ?? acquiringBank,
    staticQrImageUrl: overrides?.staticQrImageUrl ?? staticQrImageUrl,
  })

  const commitStoreDraft = async (
    rawDraft: StoreSettingsDraft,
    showErrors = false
  ) => {
    if (!canManageStore || impersonation) return
    const prevAttempted = lastAttemptedRef.current
    const patch: Parameters<typeof updateStoreSettings>[0] = {}
    const nextAttempted: StoreSettingsDraft = { ...prevAttempted }

    const trimmedName = rawDraft.name.trim()
    const nameValid = trimmedName.length >= 1 && trimmedName.length <= 80
    if (nameValid) {
      setNameError(null)
      if (trimmedName !== prevAttempted.name) {
        patch.name = trimmedName
        nextAttempted.name = trimmedName
      }
    } else if (showErrors) {
      setNameError("Enter a store name (1–80 characters).")
    }

    const normalizedSlug = parseStoreSlug(rawDraft.slug)
    if (normalizedSlug) {
      setSlugError(null)
      if (normalizedSlug !== prevAttempted.slug) {
        patch.slug = normalizedSlug
        nextAttempted.slug = normalizedSlug
      }
    } else if (showErrors) {
      setSlugError("Use 2–48 lowercase letters, numbers, or hyphens.")
    }

    const trimmedLocation = rawDraft.location.trim()
    if (trimmedLocation.length <= 120) {
      setLocationError(null)
      if (trimmedLocation !== prevAttempted.location) {
        patch.location = trimmedLocation
        nextAttempted.location = trimmedLocation
      }
    } else if (showErrors) {
      setLocationError("Use 120 characters or fewer.")
    }

    const normalizedHandle = rawDraft.supportHandle.trim().replace(/^@/, "")
    if (normalizedHandle.length <= 64) {
      setSupportHandleError(null)
      if (normalizedHandle !== prevAttempted.supportHandle) {
        patch.supportHandle = normalizedHandle
        nextAttempted.supportHandle = normalizedHandle
      }
    } else if (showErrors) {
      setSupportHandleError("Use 64 characters or fewer.")
    }

    const trimmedChannel = rawDraft.telegramChannelId.trim()
    const channelValid =
      trimmedChannel === "" || TELEGRAM_CHANNEL_ID_RE.test(trimmedChannel)
    if (channelValid) {
      setTelegramChannelError(null)
      if (trimmedChannel !== prevAttempted.telegramChannelId) {
        patch.telegramChannelId = trimmedChannel
        nextAttempted.telegramChannelId = trimmedChannel
      }
    } else if (showErrors) {
      setTelegramChannelError("Use @channelusername or numeric channel ID (-100...).")
    }

    if (rawDraft.currency !== prevAttempted.currency) {
      patch.currency = rawDraft.currency
      nextAttempted.currency = rawDraft.currency
    }

    const trimmedBakong = rawDraft.bakongAccountId.trim()
    const bakongValid = trimmedBakong.length <= 32
    if (bakongValid) {
      setBakongError(null)
    } else if (showErrors) {
      setBakongError("Use 32 characters or fewer.")
    }

    const trimmedAccountInfo = rawDraft.accountInformation.trim()
    const accountInfoValid = trimmedAccountInfo.length <= 32
    if (accountInfoValid) {
      setAccountInfoError(null)
    } else if (showErrors) {
      setAccountInfoError("Use 32 characters or fewer.")
    }

    const trimmedAcquiring = rawDraft.acquiringBank.trim()
    const acquiringValid = trimmedAcquiring.length <= 32
    if (acquiringValid) {
      setAcquiringBankError(null)
    } else if (showErrors) {
      setAcquiringBankError("Use 32 characters or fewer.")
    }

    const trimmedStaticQr = rawDraft.staticQrImageUrl.trim()
    const paymentChanged =
      rawDraft.paymentMode !== prevAttempted.paymentMode ||
      rawDraft.currency !== prevAttempted.currency ||
      (bakongValid && trimmedBakong !== prevAttempted.bakongAccountId) ||
      (accountInfoValid && trimmedAccountInfo !== prevAttempted.accountInformation) ||
      (acquiringValid && trimmedAcquiring !== prevAttempted.acquiringBank) ||
      trimmedStaticQr !== prevAttempted.staticQrImageUrl

    if (paymentChanged) {
      patch.currency = rawDraft.currency
      patch.paymentMode = rawDraft.paymentMode
      patch.staticQrImageUrl = trimmedStaticQr
      nextAttempted.currency = rawDraft.currency
      nextAttempted.paymentMode = rawDraft.paymentMode
      nextAttempted.staticQrImageUrl = trimmedStaticQr
      if (bakongValid) {
        patch.bakongAccountId = trimmedBakong
        nextAttempted.bakongAccountId = trimmedBakong
      }
      if (accountInfoValid) {
        patch.accountInformation = trimmedAccountInfo
        nextAttempted.accountInformation = trimmedAccountInfo
      }
      if (acquiringValid) {
        patch.acquiringBank = trimmedAcquiring
        nextAttempted.acquiringBank = trimmedAcquiring
      }
    }

    if (Object.keys(patch).length === 0) return

    lastAttemptedRef.current = nextAttempted
    if (saveResetTimerRef.current !== null) {
      window.clearTimeout(saveResetTimerRef.current)
      saveResetTimerRef.current = null
    }
    setSaveStatus("saving")
    try {
      const ok = await updateStoreSettings(patch, { quiet: true })
      if (ok !== false) {
        setSaveStatus("saved")
        saveResetTimerRef.current = window.setTimeout(() => {
          setSaveStatus("idle")
        }, 2500)
      } else {
        setSaveStatus("idle")
      }
    } catch {
      setSaveStatus("idle")
    }
  }

  const scheduleStoreSave = (overrides?: Partial<StoreSettingsDraft>) => {
    const draft = buildCurrentDraft(overrides)
    autoSave.schedule(() => commitStoreDraft(draft, true))
  }

  const flushStoreSave = (
    overrides?: Partial<StoreSettingsDraft>,
    showErrors = true
  ) => {
    const draft = buildCurrentDraft(overrides)
    autoSave.flush(() => commitStoreDraft(draft, showErrors))
  }

  const handleFieldKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault()
      flushStoreSave()
    }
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
    action: "reconnect" | "disconnect",
    patch: Parameters<typeof updateStoreSettings>[0]
  ) => {
    if (pendingActionRef.current || isActionPending("store:bot")) return
    pendingActionRef.current = action
    setPendingAction(action)
    try {
      await updateStoreSettings(patch)
    } finally {
      pendingActionRef.current = null
      setPendingAction(null)
    }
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
        setPaymentMode("static_qr")
        setStaticQrImageUrl(url)
        flushStoreSave({ paymentMode: "static_qr", staticQrImageUrl: url }, false)
      }
    } finally {
      uploadingQrRef.current = false
      setUploadingQr(false)
    }
  }

  const botHealthy = activeStore.botConnected && activeStore.webhookHealthy

  const fieldClass = "w-full sm:w-72"

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 md:p-6">
      {storeStatus.error &&
      canManageSettings &&
      currentTab !== "profile" &&
      currentTab !== "appearance" ? (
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
              {currentTab === "appearance"
                ? locale === "km"
                  ? "រូបរាង និងបែបផែនកញ្ចក់។"
                  : "Theme mode and glass effects interface."
                : currentTab === "profile"
                  ? "Account profile, photo, and connected sign-in methods."
                  : locale === "km"
                    ? "ហាង ប៉ុស្តិ៍ភ្ជាប់ និងការទូទាត់។"
                    : "Store, messaging channels, and checkout."}
            </p>
          </div>
          {saveStatus !== "idle" ? (
            <span
              role="status"
              aria-live="polite"
              className="self-start text-body-mini-medium text-text-secondary sm:self-center"
            >
              {saveStatus === "saving"
                ? locale === "km"
                  ? "កំពុងរក្សាទុក..."
                  : "Saving…"
                : locale === "km"
                  ? "បានរក្សាទុក"
                  : "All changes saved"}
            </span>
          ) : null}
        </div>

        <Tabs value={currentTab} onValueChange={handleTabChange}>
          <div className="w-full overflow-x-auto pb-1">
            <TabsList variant="default">
              {availableTabs.map(([value, label]) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {canManageStore ? (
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
                    onChange={(event) => {
                      const nextName = event.target.value
                      if (nameError && nextName.trim().length > 0 && nextName.trim().length <= 80) {
                        setNameError(null)
                      }
                      setName(nextName)
                      scheduleStoreSave({ name: nextName })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    required
                    error={Boolean(nameError)}
                    errorMessage={nameError ?? undefined}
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
                    onChange={(event) => {
                      const nextSlug = event.target.value
                      if (slugError && parseStoreSlug(nextSlug)) {
                        setSlugError(null)
                      }
                      setSlug(nextSlug)
                      scheduleStoreSave({ slug: nextSlug })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    inputClassName="font-mono"
                    required
                    error={Boolean(slugError)}
                    errorMessage={slugError ?? undefined}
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
                    onChange={(event) => {
                      const nextLocation = event.target.value
                      if (locationError && nextLocation.trim().length <= 120) {
                        setLocationError(null)
                      }
                      setLocation(nextLocation)
                      scheduleStoreSave({ location: nextLocation })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    error={Boolean(locationError)}
                    errorMessage={locationError ?? undefined}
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
                    onChange={(event) => {
                      const nextHandle = event.target.value
                      if (
                        supportHandleError &&
                        nextHandle.trim().replace(/^@/, "").length <= 64
                      ) {
                        setSupportHandleError(null)
                      }
                      setSupportHandle(nextHandle)
                      scheduleStoreSave({ supportHandle: nextHandle })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    inputClassName="font-mono"
                    error={Boolean(supportHandleError)}
                    errorMessage={supportHandleError ?? undefined}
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
                        onValueChange={(next) => {
                          const nextCurrency = next as Currency
                          setStoreCurrency(nextCurrency)
                          flushStoreSave({ currency: nextCurrency }, false)
                        }}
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
                      iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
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
          ) : null}

          {canManageChannels ? (
          <TabsContent value="channels" className="flex flex-col gap-2 pt-2">
            <SettingsChannelsSection
              storeId={activeStore.id}
              activeStore={activeStore}
              locale={locale}
              impersonationSessionId={impersonation?.id}
              readOnly={!canManageChannels || Boolean(impersonation)}
              botHealthy={botHealthy}
              telegramChannelId={telegramChannelId}
              telegramChannelError={telegramChannelError}
              onTelegramChannelIdChange={(nextChannel) => {
                if (
                  telegramChannelError &&
                  (nextChannel.trim() === "" ||
                    TELEGRAM_CHANNEL_ID_RE.test(nextChannel.trim()))
                ) {
                  setTelegramChannelError(null)
                }
                setTelegramChannelId(nextChannel)
                scheduleStoreSave({ telegramChannelId: nextChannel })
              }}
              onTelegramChannelBlur={() => flushStoreSave()}
              onTelegramChannelKeyDown={handleFieldKeyDown}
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
            <SettingsAiAutoReplySection
              key={activeStore.id}
              config={aiAutoReplyConfig}
              locale={locale}
              readOnly={!canManageBot || Boolean(impersonation)}
              onSave={updateStoreAiAutoReplyConfig}
            />
          </TabsContent>
          ) : null}

          {canManageStore ? (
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
                        onValueChange={(next) => {
                          const nextMode = next as PaymentMode
                          setPaymentMode(nextMode)
                          flushStoreSave({ paymentMode: nextMode }, false)
                        }}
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
                            iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
                            onClick={() => {
                              setStaticQrImageUrl("")
                              flushStoreSave({ staticQrImageUrl: "" }, false)
                            }}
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
                        onChange={(event) => {
                          const nextBakong = event.target.value
                          if (bakongError && nextBakong.trim().length <= 32) {
                            setBakongError(null)
                          }
                          setBakongAccountId(nextBakong)
                          scheduleStoreSave({ bakongAccountId: nextBakong })
                        }}
                        onBlur={() => flushStoreSave()}
                        onKeyDown={handleFieldKeyDown}
                        inputClassName="font-mono"
                        error={Boolean(bakongError)}
                        errorMessage={bakongError ?? undefined}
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
                        onChange={(event) => {
                          const nextInfo = event.target.value
                          if (accountInfoError && nextInfo.trim().length <= 32) {
                            setAccountInfoError(null)
                          }
                          setAccountInformation(nextInfo)
                          scheduleStoreSave({ accountInformation: nextInfo })
                        }}
                        onBlur={() => flushStoreSave()}
                        onKeyDown={handleFieldKeyDown}
                        inputClassName="font-mono"
                        error={Boolean(accountInfoError)}
                        errorMessage={accountInfoError ?? undefined}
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
                        onChange={(event) => {
                          const nextBank = event.target.value
                          if (acquiringBankError && nextBank.trim().length <= 32) {
                            setAcquiringBankError(null)
                          }
                          setAcquiringBank(nextBank)
                          scheduleStoreSave({ acquiringBank: nextBank })
                        }}
                        onBlur={() => flushStoreSave()}
                        onKeyDown={handleFieldKeyDown}
                        error={Boolean(acquiringBankError)}
                        errorMessage={acquiringBankError ?? undefined}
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

            <SettingsQrAccountsSection
              storeId={activeStore.id}
              defaultCurrency={storeCurrency}
              impersonationSessionId={impersonation?.id}
              readOnly={!canManageStore || Boolean(impersonation)}
            />

            <SettingsPaywaySection
              storeId={activeStore.id}
              impersonationSessionId={impersonation?.id}
              readOnly={!canManageStore || Boolean(impersonation)}
            />
          </TabsContent>
          ) : null}

          {canManageDelivery ? (
            <TabsContent value="delivery" className="pt-2">
              <SettingsDeliverySection
                storeId={activeStore.id}
                currency={storeCurrency}
                impersonationSessionId={impersonation?.id}
                readOnly={!canManageDelivery || Boolean(impersonation)}
              />
            </TabsContent>
          ) : null}

          <TabsContent value="appearance" className="pt-2">
            <SettingsAppearanceSection locale={locale} />
          </TabsContent>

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
