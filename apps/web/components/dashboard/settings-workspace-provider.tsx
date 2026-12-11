"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Input } from "@workspace/ui/components/ui/input"
import { toast } from "@workspace/ui/components/ui/toast"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { runServerAction, useUploadProductImage } from "@/hooks"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { deleteStore } from "@/lib/api/stores"
import {
  hasStorePermission,
  type Currency,
  type PaymentMode,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import type { StructuredLocationInputDto } from "@hangbong/contracts"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import {
  areLocationDetailsEqual,
  normalizeLocationDetail,
} from "@/lib/settings-autosave"
import type { SettingsAccess } from "@/lib/settings-navigation"
import { uploadValidatedImages } from "@/lib/upload-image"

const BOTFATHER_DEEPLINK = "https://t.me/BotFather"
const STORE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const TELEGRAM_CHANNEL_ID_RE =
  /^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{5,20})$/

export function parseStoreSlug(raw: string): string | null {
  const normalized = raw.trim().toLowerCase()
  if (normalized.length < 2 || normalized.length > 48) return null
  return STORE_SLUG_RE.test(normalized) ? normalized : null
}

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
  const trimmedSlug = store.slug.trim()
  return {
    name: store.name.trim(),
    slug: parseStoreSlug(trimmedSlug) ?? trimmedSlug,
    location: (store.location ?? "").trim(),
    currency: store.currency,
    supportHandle: store.supportHandle.trim().replace(/^@/, ""),
    telegramChannelId: (store.telegramChannelId ?? "").trim(),
    paymentMode: store.paymentMode,
    bakongAccountId: store.bakongAccountId.trim(),
    accountInformation: (store.accountInformation ?? "").trim(),
    acquiringBank: (store.acquiringBank ?? "").trim(),
    staticQrImageUrl: (store.staticQrImageUrl ?? "").trim(),
  }
}

export interface SettingsWorkspaceContextValue {
  activeStore: StoreWorkspace
  locale: "en" | "km"
  storeStatus: ReturnType<typeof useHangBong>["storeStatus"]
  aiAutoReplyConfig: ReturnType<typeof useHangBong>["aiAutoReplyConfig"]
  updateStoreAiAutoReplyConfig: ReturnType<
    typeof useHangBong
  >["updateStoreAiAutoReplyConfig"]
  impersonation: ReturnType<typeof useImpersonationSession>
  canManageBot: boolean
  canManageStore: boolean
  canManageChannels: boolean
  canManageDelivery: boolean
  canManageSettings: boolean
  sectionAccess: SettingsAccess
  botHealthy: boolean
  storeUnavailable: boolean
  settingsBusy: boolean
  pendingAction: "reconnect" | "disconnect" | null
  botConnecting: boolean
  saveStatus: "idle" | "saving" | "saved"
  name: string
  setName: (next: string) => void
  nameError: string | null
  setNameError: (err: string | null) => void
  slug: string
  setSlug: (next: string) => void
  slugError: string | null
  setSlugError: (err: string | null) => void
  location: string
  setLocation: (next: string) => void
  locationDetail: StructuredLocationInputDto | null
  setLocationDetail: (next: StructuredLocationInputDto | null) => void
  locationError: string | null
  setLocationError: (err: string | null) => void
  storeCurrency: Currency
  setStoreCurrency: (next: Currency) => void
  supportHandle: string
  setSupportHandle: (next: string) => void
  supportHandleError: string | null
  setSupportHandleError: (err: string | null) => void
  telegramChannelId: string
  setTelegramChannelId: (next: string) => void
  telegramChannelError: string | null
  setTelegramChannelError: (err: string | null) => void
  paymentMode: PaymentMode
  setPaymentMode: (next: PaymentMode) => void
  bakongAccountId: string
  setBakongAccountId: (next: string) => void
  bakongError: string | null
  setBakongError: (err: string | null) => void
  accountInformation: string
  setAccountInformation: (next: string) => void
  accountInfoError: string | null
  setAccountInfoError: (err: string | null) => void
  acquiringBank: string
  setAcquiringBank: (next: string) => void
  acquiringBankError: string | null
  setAcquiringBankError: (err: string | null) => void
  staticQrImageUrl: string
  setStaticQrImageUrl: (next: string) => void
  uploadingQr: boolean
  qrFileInputRef: React.RefObject<HTMLInputElement | null>
  handleStaticQrUpload: (
    event: React.ChangeEvent<HTMLInputElement>
  ) => Promise<void>
  scheduleStoreSave: (overrides?: Partial<StoreSettingsDraft>) => void
  flushStoreSave: (
    overrides?: Partial<StoreSettingsDraft> & {
      locationDetail?: StructuredLocationInputDto | null
    },
    showErrors?: boolean
  ) => void
  handleFieldKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  openConnectBotModal: () => void
  openDeleteStoreModal: () => void
  runSettingsAction: (
    action: "reconnect" | "disconnect",
    patch: Parameters<
      ReturnType<typeof useHangBong>["updateStoreSettings"]
    >[0]
  ) => Promise<void>
}

const SettingsWorkspaceContext =
  React.createContext<SettingsWorkspaceContextValue | null>(null)

export function useSettingsWorkspace(): SettingsWorkspaceContextValue {
  const ctx = React.useContext(SettingsWorkspaceContext)
  if (!ctx) {
    throw new Error(
      "useSettingsWorkspace must be used inside SettingsWorkspaceProvider"
    )
  }
  return ctx
}

export function SettingsWorkspaceProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { activeStore } = useHangBong()
  return (
    <SettingsWorkspaceInner key={activeStore.id || "profile"}>
      {children}
    </SettingsWorkspaceInner>
  )
}

function SettingsWorkspaceInner({
  children,
}: {
  children: React.ReactNode
}) {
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
  const [locationDetail, setLocationDetail] =
    React.useState<StructuredLocationInputDto | null>(() =>
      activeStore.locationDetail
        ? {
            provinceCode: activeStore.locationDetail.provinceCode,
            districtCode: activeStore.locationDetail.districtCode,
            communeCode: activeStore.locationDetail.communeCode,
            street: activeStore.locationDetail.street,
            landmark: activeStore.locationDetail.landmark,
            coordinates: activeStore.locationDetail.coordinates,
          }
        : null
    )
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
  const [supportHandleError, setSupportHandleError] = React.useState<
    string | null
  >(null)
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
  const [saveStatus, setSaveStatus] = React.useState<
    "idle" | "saving" | "saved"
  >("idle")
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
  const lastAttemptedLocationDetailRef =
    React.useRef<StructuredLocationInputDto | null>(
      normalizeLocationDetail(activeStore.locationDetail)
    )
  const autoSave = useSerializedAutoSave(550)
  const settingsBusy =
    pendingAction !== null || isActionPending("store:bot")

  const canManageBot = hasStorePermission(role, "settings:bot")
  const canManageStore = hasStorePermission(role, "settings:payment")
  const canManageChannels =
    hasStorePermission(role, "settings:channels") || canManageBot
  const canManageDelivery = hasStorePermission(role, "settings:delivery")
  const canViewTeam = hasStorePermission(role, "team:view")
  const canViewBilling =
    hasStorePermission(role, "settings:billing") || canManageStore
  const canViewQuickReplies = hasStorePermission(role, "inbox:view")
  const canViewWebhooks =
    hasStorePermission(role, "webhooks:manage") ||
    hasStorePermission(role, "builder:edit")
  const canManageSettings =
    canManageStore || canManageChannels || canManageDelivery

  const sectionAccess = React.useMemo<SettingsAccess>(
    () => ({
      store: canManageStore,
      channels: canManageChannels,
      delivery: canManageDelivery,
      team: canViewTeam,
      billing: canViewBilling,
      quickReplies: canViewQuickReplies,
      webhooks: canViewWebhooks,
    }),
    [
      canManageStore,
      canManageChannels,
      canManageDelivery,
      canViewTeam,
      canViewBilling,
      canViewQuickReplies,
      canViewWebhooks,
    ]
  )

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
    const nextSyncedLocationDetail = normalizeLocationDetail(
      activeStore.locationDetail
    )
    if (
      !areLocationDetailsEqual(
        prevStore.locationDetail,
        activeStore.locationDetail
      )
    ) {
      lastAttemptedLocationDetailRef.current = nextSyncedLocationDetail
      setLocationDetail((cur) =>
        areLocationDetailsEqual(cur, prevStore.locationDetail)
          ? nextSyncedLocationDetail
          : cur
      )
    }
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
      setTelegramChannelError(
        "Use @channelusername or numeric channel ID (-100...)."
      )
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
      (accountInfoValid &&
        trimmedAccountInfo !== prevAttempted.accountInformation) ||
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
        lastAttemptedRef.current = prevAttempted
        setSaveStatus("idle")
      }
    } catch {
      lastAttemptedRef.current = prevAttempted
      setSaveStatus("idle")
    }
  }

  const scheduleStoreSave = (overrides?: Partial<StoreSettingsDraft>) => {
    const draft = buildCurrentDraft(overrides)
    autoSave.schedule(() => commitStoreDraft(draft, true))
  }

  const flushStoreSave = (
    overrides?: Partial<StoreSettingsDraft> & {
      locationDetail?: StructuredLocationInputDto | null
    },
    showErrors = true
  ) => {
    if (overrides && "locationDetail" in overrides) {
      const nextDetail = normalizeLocationDetail(overrides.locationDetail)
      if (
        areLocationDetailsEqual(
          nextDetail,
          lastAttemptedLocationDetailRef.current
        )
      ) {
        return
      }
      const prevDetail = lastAttemptedLocationDetailRef.current
      lastAttemptedLocationDetailRef.current = nextDetail
      void (async () => {
        if (!canManageStore || impersonation) {
          lastAttemptedLocationDetailRef.current = prevDetail
          return
        }
        setSaveStatus("saving")
        try {
          const ok = await updateStoreSettings(
            { locationDetail: nextDetail },
            { quiet: true }
          )
          if (ok !== false) {
            setSaveStatus("saved")
            if (saveResetTimerRef.current !== null) {
              window.clearTimeout(saveResetTimerRef.current)
            }
            saveResetTimerRef.current = window.setTimeout(() => {
              setSaveStatus("idle")
            }, 2500)
          } else {
            lastAttemptedLocationDetailRef.current = prevDetail
            setSaveStatus("idle")
          }
        } catch {
          lastAttemptedLocationDetailRef.current = prevDetail
          setSaveStatus("idle")
        }
      })()
      return
    }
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
  const storeUnavailable = Boolean(storeStatus.error && !activeStore.id)

  return (
    <SettingsWorkspaceContext.Provider
      value={{
        activeStore,
        locale,
        storeStatus,
        aiAutoReplyConfig,
        updateStoreAiAutoReplyConfig,
        impersonation,
        canManageBot,
        canManageStore,
        canManageChannels,
        canManageDelivery,
        canManageSettings,
        sectionAccess,
        botHealthy,
        storeUnavailable,
        settingsBusy,
        pendingAction,
        botConnecting,
        saveStatus,
        name,
        setName,
        nameError,
        setNameError,
        slug,
        setSlug,
        slugError,
        setSlugError,
        location,
        setLocation,
        locationDetail,
        setLocationDetail,
        locationError,
        setLocationError,
        storeCurrency,
        setStoreCurrency,
        supportHandle,
        setSupportHandle,
        supportHandleError,
        setSupportHandleError,
        telegramChannelId,
        setTelegramChannelId,
        telegramChannelError,
        setTelegramChannelError,
        paymentMode,
        setPaymentMode,
        bakongAccountId,
        setBakongAccountId,
        bakongError,
        setBakongError,
        accountInformation,
        setAccountInformation,
        accountInfoError,
        setAccountInfoError,
        acquiringBank,
        setAcquiringBank,
        acquiringBankError,
        setAcquiringBankError,
        staticQrImageUrl,
        setStaticQrImageUrl,
        uploadingQr,
        qrFileInputRef,
        handleStaticQrUpload,
        scheduleStoreSave,
        flushStoreSave,
        handleFieldKeyDown,
        openConnectBotModal: () => {
          setBotError(null)
          setConnectOpen(true)
        },
        openDeleteStoreModal: () => setDeleteOpen(true),
        runSettingsAction,
      }}
    >
      {children}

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
    </SettingsWorkspaceContext.Provider>
  )
}
