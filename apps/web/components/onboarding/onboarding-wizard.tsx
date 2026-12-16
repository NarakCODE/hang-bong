"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BUSINESS_TYPE_LIST,
  getBusinessPreset,
  type BusinessType,
  type StructuredLocationInputDto,
} from "@hangbong/contracts"
import { getProvinceByCode } from "@hangbong/location"
import {
  CalendarCheckIcon,
  ChevronDownIcon,
  CoffeeIcon,
  GemIcon,
  KeyRoundIcon,
  LaptopIcon,
  ShirtIcon,
  SparklesIcon,
  StoreIcon,
  UploadIcon,
} from "lucide-react"

import { REGEXP_ONLY_DIGITS } from "input-otp"

import { ActiveBar } from "@workspace/ui/components/ui/active-bar"
import { Button } from "@workspace/ui/components/ui/button"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { Kbd } from "@workspace/ui/components/ui/kbd"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { getPasswordStrength } from "@/components/auth/password-strength"
import { LocationPicker } from "@/components/location/location-picker"
import { ONBOARDING_COPY } from "@/components/onboarding/onboarding-copy"
import { OnboardingShell } from "@/components/onboarding/onboarding-shell"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  useConnectStoreBot,
  useCreateOwnerTelegramLink,
  useCreateStore,
  useUpdatePaymentConfig,
  useUpdateStoreBasics,
  useUploadStoreImage,
} from "@/hooks"
import { buildPaymentConfigPatch, normalizeHandle } from "@/lib/api/mappers"
import {
  resendBindEmailAction,
  setupInitialPasswordAction,
  startBindEmailAction,
  verifyBindEmailAction,
} from "@/lib/auth/actions"
import {
  PAYMENT_MODE_LABELS,
  type Currency,
  type Locale,
  type OnboardingStepId,
  type PaymentMode,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon } from "@hugeicons/core-free-icons";

const STORE_STEPS: OnboardingStepId[] = ["business_type", "basics", "connect"]
const PAYMENT_MODES: PaymentMode[] = ["static_qr", "emvco_khqr"]

const BUSINESS_TYPE_ICONS: Record<
  BusinessType,
  React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  clothing_fashion: ShirtIcon,
  electronics_gadgets: LaptopIcon,
  accessories_jewelry: GemIcon,
  food_beverage: CoffeeIcon,
  beauty_skincare: SparklesIcon,
  digital_goods: KeyRoundIcon,
  services_bookings: CalendarCheckIcon,
  general_retail: StoreIcon,
}

function setActiveStoreCookie(storeId: string): void {
  document.cookie = `hb_active_store=${encodeURIComponent(storeId)}; Path=/; Max-Age=31536000; SameSite=Lax`
}

function slugifyStoreName(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "")
  return cleaned.length >= 2 ? cleaned : "store"
}

function isValidSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(value.trim())
}

function isValidBotToken(token: string): boolean {
  return /^\d{6,12}:[A-Za-z0-9_-]{18,}$/.test(token.trim())
}

function resolveRequestedStep(raw: string | null): OnboardingStepId | null {
  if (!raw) return null
  if (raw === "bot" || raw === "khqr" || raw === "connect") return "connect"
  if (raw === "business_type" || raw === "basics" || raw === "password") {
    return raw
  }
  return null
}

export interface OnboardingInitialUser {
  email: string | null
  displayName: string
  hasPassword: boolean
  linkedProviders: string[]
}

/** Multi-step HangBong store onboarding wizard. */
export function OnboardingWizard({
  initialStores = [],
  initialUser,
  requiresPasswordSetup = false,
}: {
  initialStores?: StoreWorkspace[]
  initialUser?: OnboardingInitialUser
  requiresPasswordSetup?: boolean
} = {}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const locale = "en" as Locale
  const stores = initialStores
  const storeParam = searchParams.get("store")
  const stepParam = resolveRequestedStep(searchParams.get("step"))

  const existingStore = React.useMemo(
    () => (storeParam ? stores.find((s) => s.id === storeParam) : undefined),
    [storeParam, stores]
  )

  const [createdStoreId, setCreatedStoreId] = React.useState<string | null>(
    existingStore?.id ?? null
  )

  // Track whether password setup was required on arrival so the sidebar step stays visible
  const [includePasswordStep] = React.useState(
    () => requiresPasswordSetup && !existingStore
  )
  const [passwordReady, setPasswordReady] = React.useState(
    () => !requiresPasswordSetup || Boolean(existingStore)
  )

  const steps = React.useMemo<OnboardingStepId[]>(
    () =>
      includePasswordStep
        ? ["password", ...STORE_STEPS]
        : STORE_STEPS,
    [includePasswordStep]
  )

  const createStoreMutation = useCreateStore()
  const updateStoreBasicsMutation = useUpdateStoreBasics()
  const connectBotMutation = useConnectStoreBot()
  const ownerLinkMutation = useCreateOwnerTelegramLink()
  const updatePaymentMutation = useUpdatePaymentConfig()
  const uploadQrMutation = useUploadStoreImage()

  const initialStepIndex = React.useMemo(() => {
    if (includePasswordStep && !passwordReady) {
      return 0
    }
    if (stepParam) {
      const idx = steps.indexOf(stepParam)
      if (idx >= 0) return idx
    }
    if (existingStore) {
      return steps.indexOf("connect")
    }
    return 0
  }, [existingStore, includePasswordStep, passwordReady, stepParam, steps])

  const [stepIndex, setStepIndex] = React.useState<number>(initialStepIndex)
  const [direction, setDirection] = React.useState<1 | -1>(1)
  const [stepInputMode, setStepInputMode] = React.useState<"pointer" | "keyboard">(
    "pointer"
  )
  const [activeStepLayout, setActiveStepLayout] = React.useState<{
    top: number
    height: number
  } | null>(null)
  const stepListRef = React.useRef<HTMLOListElement | null>(null)
  const stepButtonRefs = React.useRef<Array<HTMLButtonElement | null>>([])
  const [completedSteps, setCompletedSteps] = React.useState<
    Set<OnboardingStepId>
  >(() => {
    const initial = new Set<OnboardingStepId>()
    if (existingStore) {
      initial.add("business_type")
      initial.add("basics")
      if (existingStore.onboarding.botDone && existingStore.onboarding.khqrDone) {
        initial.add("connect")
      }
    }
    return initial
  })

  // Step 0: Password setup (OAuth-only new users)
  const [accountEmail, setAccountEmail] = React.useState(
    initialUser?.email ?? ""
  )
  const [emailBound, setEmailBound] = React.useState(
    Boolean(initialUser?.email)
  )
  const [bindToken, setBindToken] = React.useState<string | null>(null)
  const [bindCode, setBindCode] = React.useState("")
  const [bindCooldown, setBindCooldown] = React.useState(0)
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)

  // Step 1: Business Type
  const [businessType, setBusinessType] = React.useState<BusinessType>(
    existingStore?.businessType ?? "clothing_fashion"
  )

  // Step 2: Store basics + starter categories
  const [storeName, setStoreName] = React.useState(existingStore?.name ?? "")
  const [slug, setSlug] = React.useState(existingStore?.slug ?? "")
  const [slugEdited, setSlugEdited] = React.useState(Boolean(existingStore))
  const [showSlugEditor, setShowSlugEditor] = React.useState(false)
  const [location, setLocation] = React.useState(
    existingStore?.location || "Phnom Penh"
  )
  const [locationDetail, setLocationDetail] =
    React.useState<StructuredLocationInputDto | null>(() =>
      existingStore?.locationDetail
        ? {
            provinceCode: existingStore.locationDetail.provinceCode,
            districtCode: existingStore.locationDetail.districtCode,
            communeCode: existingStore.locationDetail.communeCode,
            street: existingStore.locationDetail.street,
            landmark: existingStore.locationDetail.landmark,
            coordinates: existingStore.locationDetail.coordinates,
          }
        : { provinceCode: "12" }
    )
  const [currency, setCurrency] = React.useState<Currency>(
    existingStore?.currency ?? "USD"
  )
  const [selectedCategories, setSelectedCategories] = React.useState<string[]>(
    () =>
      getBusinessPreset(
        existingStore?.businessType ?? "clothing_fashion"
      ).starterCategories.map((c) => c.name)
  )

  // Step 3: Optional Go-Live (Telegram Bot + KHQR)
  const [botToken, setBotToken] = React.useState("")
  const [showToken, setShowToken] = React.useState(false)
  const [botVerifying, setBotVerifying] = React.useState(false)
  const [botConnected, setBotConnected] = React.useState(
    existingStore?.botConnected ?? false
  )
  const [botUsername, setBotUsername] = React.useState(
    existingStore?.botUsername ?? ""
  )
  const [linkingTelegram, setLinkingTelegram] = React.useState(false)
  const [ownerTelegramLinked, setOwnerTelegramLinked] = React.useState(false)
  const [ownerTelegramHandle, setOwnerTelegramHandle] = React.useState("")
  const [receiveOrderAlerts, setReceiveOrderAlerts] = React.useState(true)
  const [paymentMode, setPaymentMode] = React.useState<PaymentMode>(
    existingStore?.paymentMode === "dynamic_khqr_pro"
      ? "emvco_khqr"
      : (existingStore?.paymentMode ?? "emvco_khqr")
  )
  const [bakongAccountId, setBakongAccountId] = React.useState(
    existingStore?.bakongAccountId ?? ""
  )
  const [bakongEdited, setBakongEdited] = React.useState(Boolean(existingStore))
  const [staticQrImageUrl, setStaticQrImageUrl] = React.useState(
    existingStore?.staticQrImageUrl ?? ""
  )
  const [uploadingQr, setUploadingQr] = React.useState(false)
  const [showBotGuide, setShowBotGuide] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [errors, setErrors] = React.useState<Record<string, string>>({})

  const submittingRef = React.useRef(false)
  const botVerifyingRef = React.useRef(false)
  const linkingTelegramRef = React.useRef(false)
  const uploadingQrRef = React.useRef(false)
  const qrFileInputRef = React.useRef<HTMLInputElement | null>(null)
  const primaryFieldRef = React.useRef<HTMLInputElement | null>(null)
  const mobileStepButtonRefs = React.useRef<Array<HTMLButtonElement | null>>([])
  const hasMountedStepRef = React.useRef(false)
  const stepInputModeRef = React.useRef<"pointer" | "keyboard">("pointer")
  const isBusy = submitting || botVerifying || uploadingQr

  const activeStep = steps[stepIndex] ?? steps[0]!
  const copy = ONBOARDING_COPY[locale]
  const stageMeta = copy.stages[activeStep]
  const activePreset = getBusinessPreset(businessType)
  const passwordStrength = getPasswordStrength(password)

  React.useEffect(() => {
    if (bindCooldown <= 0) return
    const timer = window.setInterval(() => {
      setBindCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [bindCooldown])

  React.useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return
    const raf = window.requestAnimationFrame(() => {
      primaryFieldRef.current?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [activeStep, emailBound, bindToken])

  React.useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    const behavior: ScrollBehavior =
      prefersReduced || stepInputModeRef.current === "keyboard"
        ? "auto"
        : "smooth"
    mobileStepButtonRefs.current[stepIndex]?.scrollIntoView({
      behavior,
      block: "nearest",
      inline: "center",
    })
    if (hasMountedStepRef.current) {
      window.scrollTo({ top: 0, behavior })
    } else {
      hasMountedStepRef.current = true
    }
  }, [stepIndex])

  const focusAndReveal = (el: HTMLElement | null) => {
    if (!el) return
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    el.focus({ preventScroll: true })
    el.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    })
  }

  React.useLayoutEffect(() => {
    const activeButton = stepButtonRefs.current[stepIndex]
    const listEl = stepListRef.current
    if (!activeButton || !listEl) return
    const listRect = listEl.getBoundingClientRect()
    const buttonRect = activeButton.getBoundingClientRect()
    const nextTop = Math.round(buttonRect.top - listRect.top)
    const nextHeight = Math.round(buttonRect.height)
    setActiveStepLayout((prev) =>
      prev && prev.top === nextTop && prev.height === nextHeight
        ? prev
        : { top: nextTop, height: nextHeight }
    )
  }, [stepIndex, steps.length, completedSteps, storeName, currency, botUsername, botConnected])

  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const goToIndex = (
    nextIdx: number,
    inputMode?: "pointer" | "keyboard"
  ) => {
    if (submittingRef.current || botVerifyingRef.current) return
    const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx))
    if (inputMode) {
      stepInputModeRef.current = inputMode
      setStepInputMode(inputMode)
    }
    setDirection(clamped >= stepIndex ? 1 : -1)
    setStepIndex(clamped)
    setErrors({})
  }

  const handleSelectBusinessType = (nextType: BusinessType) => {
    setBusinessType(nextType)
    if (!createdStoreId) {
      setSelectedCategories(
        getBusinessPreset(nextType).starterCategories.map((c) => c.name)
      )
    }
  }

  const toggleStarterCategory = (categoryName: string) => {
    setSelectedCategories((prev) =>
      prev.includes(categoryName)
        ? prev.filter((item) => item !== categoryName)
        : [...prev, categoryName]
    )
  }

  const handleStoreNameChange = (value: string) => {
    setStoreName(value)
    clearError("storeName")
    if (!slugEdited) {
      const derived = value.trim() ? slugifyStoreName(value) : ""
      setSlug(derived)
      if (isValidSlug(derived)) clearError("slug")
      if (!bakongEdited) {
        setBakongAccountId(
          derived ? `${derived.replace(/-/g, "")}@aclb` : ""
        )
      }
      if (!existingStore && derived) {
        setBotUsername(`@${derived.replace(/-/g, "_").slice(0, 24)}_bot`)
      }
    }
  }

  const handleSlugChange = (value: string) => {
    const sanitized = value.toLowerCase().replace(/[^a-z0-9-]/g, "")
    setSlug(sanitized)
    setSlugEdited(sanitized.length > 0)
    clearError("slug")
    if (!bakongEdited) {
      setBakongAccountId(
        sanitized ? `${sanitized.replace(/-/g, "")}@aclb` : ""
      )
    }
    if (!existingStore && sanitized) {
      setBotUsername(`@${sanitized.replace(/-/g, "_").slice(0, 24)}_bot`)
    }
  }

  const handleSendBindEmailCode = async () => {
    if (submittingRef.current) return
    const trimmed = accountEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrors((prev) => ({
        ...prev,
        email: copy.password.errors.emailInvalid,
      }))
      focusAndReveal(primaryFieldRef.current)
      return
    }
    clearError("email")
    submittingRef.current = true
    setSubmitting(true)
    try {
      const res = await startBindEmailAction({ email: trimmed })
      if (!res.ok) {
        setErrors((prev) => ({ ...prev, email: res.message }))
        return
      }
      setBindToken(res.verificationToken)
      setAccountEmail(res.email)
      setBindCode("")
      setBindCooldown(res.resendCooldownSeconds)
      toast.success({ heading: "Verification code sent" })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleResendBindCode = async () => {
    if (!bindToken || bindCooldown > 0 || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    try {
      const res = await resendBindEmailAction({ verificationToken: bindToken })
      if (!res.ok) {
        setErrors((prev) => ({ ...prev, bindCode: res.message }))
        return
      }
      setBindCooldown(res.resendCooldownSeconds)
      toast.success({ heading: "New code sent" })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleVerifyBindCode = async () => {
    if (!bindToken || submittingRef.current) return
    if (!/^\d{6}$/.test(bindCode.trim())) {
      setErrors((prev) => ({
        ...prev,
        bindCode: copy.password.errors.codeInvalid,
      }))
      focusAndReveal(primaryFieldRef.current)
      return
    }
    clearError("bindCode")
    submittingRef.current = true
    setSubmitting(true)
    try {
      const res = await verifyBindEmailAction({
        verificationToken: bindToken,
        code: bindCode.trim(),
      })
      if (!res.ok) {
        setErrors((prev) => ({ ...prev, bindCode: res.message }))
        return
      }
      setEmailBound(true)
      setBindToken(null)
      if (res.email) setAccountEmail(res.email)
      toast.success({ heading: "Email verified" })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handlePasswordSubmit = async () => {
    if (submittingRef.current) return
    if (!emailBound) {
      if (bindToken) {
        await handleVerifyBindCode()
      } else {
        await handleSendBindEmailCode()
      }
      return
    }
    const nextErrors: Record<string, string> = {}
    if (password.length < 10) {
      nextErrors.password = copy.password.errors.passwordShort
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = copy.password.errors.passwordMismatch
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      if (nextErrors.password) focusAndReveal(primaryFieldRef.current)
      return
    }
    clearError("password")
    clearError("confirmPassword")
    submittingRef.current = true
    setSubmitting(true)
    try {
      const res = await setupInitialPasswordAction({ password })
      if (!res.ok) {
        setErrors((prev) => ({ ...prev, form: res.message }))
        toast.warning({ heading: res.message })
        return
      }
      setPasswordReady(true)
      setCompletedSteps((prev) => new Set(prev).add("password"))
      toast.success({ heading: "Password saved" })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
    goToIndex(stepIndex + 1)
  }

  const handleVerifyBotToken = async () => {
    if (botVerifyingRef.current || submittingRef.current) return false
    const candidate = botToken.trim()
    if (!isValidBotToken(candidate)) {
      setErrors((prev) => ({ ...prev, botToken: copy.bot.errors.tokenInvalid }))
      primaryFieldRef.current?.focus()
      return false
    }
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) {
      toast.warning({ heading: "Create your store first" })
      return false
    }
    clearError("botToken")
    botVerifyingRef.current = true
    setBotVerifying(true)
    try {
      const result = await connectBotMutation.mutate({
        storeId: targetStoreId,
        botToken: candidate,
      })
      if (!result.ok) {
        setErrors((prev) => ({ ...prev, botToken: result.message }))
        toast.error({
          heading: "Could not connect Telegram bot",
          description: result.message,
        })
        return false
      }
      const resolvedBot = normalizeHandle(result.data.botUsername) || botUsername
      setBotUsername(resolvedBot)
      setBotConnected(true)
      toast.success({
        heading: `Connected ${resolvedBot || "Telegram bot"}`,
        description: "Webhook registered and Mini App menu configured.",
      })
      return true
    } finally {
      botVerifyingRef.current = false
      setBotVerifying(false)
    }
  }

  const handleLinkOwnerTelegram = async () => {
    if (linkingTelegramRef.current) return
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) return
    linkingTelegramRef.current = true
    setLinkingTelegram(true)
    try {
      const result = await ownerLinkMutation.mutate(targetStoreId)
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      window.open(result.data.url, "_blank", "noopener,noreferrer")
      setOwnerTelegramLinked(true)
      setReceiveOrderAlerts(true)
      toast.success({
        heading: "Telegram link opened",
        description: "Tap Start in Telegram to receive instant payment alerts.",
      })
    } finally {
      linkingTelegramRef.current = false
      setLinkingTelegram(false)
    }
  }

  const handleStaticQrUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || uploadingQrRef.current || submittingRef.current) return
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) return
    uploadingQrRef.current = true
    setUploadingQr(true)
    try {
      const uploaded = await uploadValidatedImages({
        files: [file],
        maxRemaining: 1,
        maxReachedMessage: "Select one QR image",
        upload: (payload) =>
          uploadQrMutation.mutate({ storeId: targetStoreId, ...payload }),
      })
      const url = uploaded[0]
      if (url) {
        setStaticQrImageUrl(url)
        clearError("form")
        toast.success({ heading: copy.khqr.qrUploadedSummary })
      }
    } finally {
      uploadingQrRef.current = false
      setUploadingQr(false)
    }
  }

  const finishToDashboard = (skipNote = false) => {
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (targetStoreId) {
      setActiveStoreCookie(targetStoreId)
    }
    toast.success({
      heading: `${storeName.trim() || "Store"} is ready`,
      description: skipNote
        ? "Finish connecting your bot or KHQR anytime from the dashboard."
        : botConnected
          ? `Connected to ${botUsername || "your Telegram bot"}`
          : "Payment settings saved.",
    })
    router.push("/dashboard")
    router.refresh()
  }

  const handleSkipToDashboard = async () => {
    if (isBusy) return
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (targetStoreId) {
      await updateStoreBasicsMutation.mutate({
        storeId: targetStoreId,
        patch: {
          onboardingMeta: {
            skippedSteps: ["connect"],
          },
        },
      })
    }
    finishToDashboard(true)
  }

  const handleCompleteConnect = async () => {
    if (submittingRef.current || uploadingQrRef.current) return
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) return

    if (botToken.trim() && !botConnected) {
      const connected = await handleVerifyBotToken()
      if (!connected) return
    }

    const hasPaymentValue =
      paymentMode === "static_qr"
        ? staticQrImageUrl.trim().length > 0
        : bakongAccountId.trim().length > 0

    if (!hasPaymentValue && !botConnected && !botToken.trim()) {
      await handleSkipToDashboard()
      return
    }

    clearError("form")
    submittingRef.current = true
    setSubmitting(true)
    let succeeded = false
    try {
      if (hasPaymentValue) {
        const paymentConfig = buildPaymentConfigPatch(undefined, {
          merchantName: storeName.trim() || "HangBong Store",
          currency,
          paymentMode,
          bakongAccountId:
            paymentMode === "static_qr" ? "" : bakongAccountId.trim(),
          staticQrImageUrl:
            paymentMode === "static_qr" ? staticQrImageUrl.trim() : "",
        })
        const result = await updatePaymentMutation.mutate({
          storeId: targetStoreId,
          config: paymentConfig,
        })
        if (!result.ok) {
          setErrors((prev) => ({ ...prev, form: result.message }))
          toast.warning({ heading: result.message })
          return
        }
      }
      succeeded = true
      finishToDashboard(false)
    } finally {
      if (!succeeded) {
        submittingRef.current = false
        setSubmitting(false)
      }
    }
  }

  const handleNext = async () => {
    if (submittingRef.current || botVerifyingRef.current) return

    if (activeStep === "password") {
      await handlePasswordSubmit()
      return
    }

    if (activeStep === "business_type") {
      setCompletedSteps((prev) => new Set(prev).add("business_type"))
      if (createdStoreId) {
        await updateStoreBasicsMutation.mutate({
          storeId: createdStoreId,
          patch: { businessType },
        })
      }
      goToIndex(stepIndex + 1)
      return
    }

    if (activeStep === "basics") {
      const nextErrors: Record<string, string> = {}
      if (!storeName.trim()) {
        nextErrors.storeName = copy.basics.errors.storeNameRequired
      }
      if (showSlugEditor && slug.trim() && !isValidSlug(slug)) {
        nextErrors.slug = copy.basics.errors.slugInvalid
      }
      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors)
        if (nextErrors.storeName) focusAndReveal(primaryFieldRef.current)
        return
      }

      if (!createdStoreId) {
        submittingRef.current = true
        setSubmitting(true)
        try {
          const created = await createStoreMutation.mutate({
            name: storeName.trim(),
            slug: slugEdited && isValidSlug(slug) ? slug.trim() : undefined,
            location:
              location.trim() ||
              (locationDetail
                ? getProvinceByCode(locationDetail.provinceCode)?.nameEn
                : undefined) ||
              undefined,
            locationDetail: locationDetail ?? undefined,
            currency,
            businessType,
            seedCategories: selectedCategories.length > 0,
            starterCategories: selectedCategories,
          })
          if (!created.ok) {
            setErrors((prev) => ({
              ...prev,
              [showSlugEditor ? "slug" : "form"]: created.message,
            }))
            toast.warning({ heading: created.message })
            return
          }
          setCreatedStoreId(created.data.id)
          setSlug(created.data.slug)
          document.cookie = `hb_active_store=${encodeURIComponent(created.data.id)}; Path=/; Max-Age=31536000; SameSite=Lax`
          setCompletedSteps((prev) => new Set(prev).add("basics"))
        } finally {
          submittingRef.current = false
          setSubmitting(false)
        }
      } else {
        setCompletedSteps((prev) => new Set(prev).add("basics"))
      }

      goToIndex(stepIndex + 1)
      return
    }

    if (activeStep === "connect") {
      await handleCompleteConnect()
    }
  }

  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      setStepInputMode("keyboard")
      void handleNext()
    }
  }

  const derivedBakongPlaceholder = slug.trim()
    ? `${slug.trim().replace(/-/g, "")}@aclb`
    : copy.khqr.bakongIdPlaceholder

  const getStepSummary = (stepId: OnboardingStepId): string | null => {
    if (stepId === "password") {
      return passwordReady ? "Password saved" : null
    }
    if (stepId === "business_type") {
      return activePreset.label
    }
    if (stepId === "basics") {
      if (!storeName.trim()) return null
      return `${storeName.trim()} · ${currency}`
    }
    if (stepId === "connect") {
      return botConnected && botUsername ? botUsername : null
    }
    return null
  }

  const displaySlug =
    slug.trim() || (storeName.trim() ? slugifyStoreName(storeName) : "your-store")

  const desktopSidebar = (
    <>
      <div className="flex items-center justify-between gap-2 px-2">
        <span className="text-body-mini-medium text-text-secondary">
          Setup steps
        </span>
        <Tag className="min-w-10 justify-center border border-blue-border bg-blue-muted-fill text-body-micro-medium text-blue-emphasis tabular-nums">
          {stepIndex + 1} / {steps.length}
        </Tag>
      </div>

      <nav aria-label="Onboarding steps">
        <ol
          ref={stepListRef}
          style={
            {
              "--item-height": `${activeStepLayout?.height ?? 32}px`,
            } as React.CSSProperties
          }
          className="relative flex flex-col"
        >
          {activeStepLayout !== null ? (
            <>
              <ActiveBar
                top={activeStepLayout.top}
                leftOffset={28}
                className={cn(
                  "z-0",
                  stepInputMode === "keyboard"
                    ? "transition-none"
                    : "ease-(--ease-out)"
                )}
              />
              <span
                aria-hidden="true"
                style={{
                  transform: `translateY(${activeStepLayout.top}px)`,
                  transitionTimingFunction: "var(--ease-out)",
                }}
                className={cn(
                  "pointer-events-none absolute top-0 left-0 z-10 flex h-6 w-4 items-center justify-center motion-reduce:transition-none",
                  stepInputMode === "keyboard"
                    ? "transition-none"
                    : "transition-transform duration-200"
                )}
              >
                <span className="size-2.5 rounded-full bg-blue-base ring-4 ring-blue-muted-fill" />
              </span>
            </>
          ) : null}

          {steps.map((stepId, idx) => {
            const isCurrent = idx === stepIndex
            const isDone = completedSteps.has(stepId) && !isCurrent
            const blockedByPassword =
              includePasswordStep && !passwordReady && stepId !== "password"
            const lockedCompletedPassword =
              stepId === "password" && passwordReady
            const canJump =
              !blockedByPassword &&
              !lockedCompletedPassword &&
              (isDone || idx < stepIndex)
            const isLast = idx === steps.length - 1
            const summary = isDone ? getStepSummary(stepId) : null

            return (
              <li
                key={stepId}
                className={cn(
                  "relative flex items-stretch gap-3",
                  !isLast && "pb-3.5"
                )}
              >
                <div className="flex w-4 shrink-0 flex-col items-center">
                  <span className="relative z-10 flex h-6 items-center justify-center">
                    {isDone ? (
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        style={{ transitionTimingFunction: "var(--ease-out)" }}
                        className={cn(
                          "size-3.5 text-green-emphasis starting:opacity-0 starting:scale-90 motion-reduce:transition-none",
                          stepInputMode === "keyboard"
                            ? "transition-none"
                            : "transition-[opacity,transform] duration-150"
                        )}
                      />
                    ) : activeStepLayout === null && isCurrent ? (
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full bg-blue-base ring-4 ring-blue-muted-fill"
                      />
                    ) : isCurrent ? (
                      <span aria-hidden="true" className="size-2.5 opacity-0" />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-text-quaternary"
                      />
                    )}
                  </span>
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className="my-0.5 min-h-4 w-px flex-1 overflow-hidden bg-border-gray"
                    >
                      <span
                        style={{
                          transform: isDone ? "scaleY(1)" : "scaleY(0)",
                          transitionTimingFunction: "var(--ease-out)",
                        }}
                        className={cn(
                          "block size-full origin-top bg-green-border motion-reduce:transition-none",
                          stepInputMode === "keyboard"
                            ? "transition-none"
                            : "transition-transform duration-200"
                        )}
                      />
                    </span>
                  ) : null}
                </div>

                <button
                  ref={(el) => {
                    stepButtonRefs.current[idx] = el
                  }}
                  type="button"
                  disabled={!canJump || isBusy}
                  aria-current={isCurrent ? "step" : undefined}
                  onPointerDown={() => setStepInputMode("pointer")}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      setStepInputMode("keyboard")
                      return
                    }
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      const delta = event.key === "ArrowDown" ? 1 : -1
                      let next = idx + delta
                      while (next >= 0 && next < steps.length) {
                        const btn = stepButtonRefs.current[next]
                        if (btn && !btn.disabled) {
                          event.preventDefault()
                          setStepInputMode("keyboard")
                          btn.focus()
                          return
                        }
                        next += delta
                      }
                    }
                  }}
                  onClick={() => {
                    if (canJump && !isBusy) goToIndex(idx, stepInputMode)
                  }}
                  className={cn(
                    "relative z-10 flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-2.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    canJump && !isBusy
                      ? cn(
                          "cursor-pointer hover:text-blue-emphasis",
                          !isCurrent && "hover:bg-control-hover",
                          stepInputMode === "keyboard"
                            ? "transition-none"
                            : "transition-colors duration-150 motion-reduce:transition-none"
                        )
                      : "cursor-default"
                  )}
                >
                  <span
                    className={cn(
                      "text-body-small-medium transition-colors duration-150 motion-reduce:transition-none",
                      isCurrent
                        ? "text-text-primary"
                        : isDone
                          ? "text-text-primary"
                          : "text-text-tertiary",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {copy.stages[stepId].pill}
                  </span>
                  {summary ? (
                    <span className="w-full truncate text-body-mini-regular text-text-tertiary">
                      {summary}
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
    </>
  )

  const mobileStepStrip = (
    <div className="flex items-center justify-between gap-3">
      <nav
        aria-label="Onboarding steps"
        className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overflow-y-hidden pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {steps.map((stepId, idx) => {
          const isCurrent = idx === stepIndex
          const isDone = completedSteps.has(stepId) && !isCurrent
          const blockedByPassword =
            includePasswordStep && !passwordReady && stepId !== "password"
          const lockedCompletedPassword =
            stepId === "password" && passwordReady
          const canJump =
            !blockedByPassword &&
            !lockedCompletedPassword &&
            (isDone || idx < stepIndex)

          return (
            <button
              key={stepId}
              ref={(el) => {
                mobileStepButtonRefs.current[idx] = el
              }}
              type="button"
              disabled={!canJump || isBusy}
              aria-current={isCurrent ? "step" : undefined}
              onPointerDown={() => {
                stepInputModeRef.current = "pointer"
                setStepInputMode("pointer")
              }}
              onClick={() => {
                if (canJump && !isBusy) goToIndex(idx, "pointer")
              }}
              className={cn(
                "inline-flex h-7 shrink-0 touch-manipulation items-center gap-1.5 rounded-full border px-2.5 text-body-mini-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
                isCurrent
                  ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                  : isDone
                    ? "border-border-gray bg-bg-primary text-text-primary hover:bg-control-hover"
                    : "border-transparent bg-transparent text-text-tertiary",
                !canJump && "cursor-default"
              )}
            >
              {isDone ? (
                <HugeiconsIcon
                  icon={Tick02Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="size-3 text-green-emphasis"
                />
              ) : (
                <span className="tabular-nums">{idx + 1}.</span>
              )}
              <span>{copy.stages[stepId].pill}</span>
            </button>
          )
        })}
      </nav>
      <Tag className="min-w-10 shrink-0 justify-center border border-blue-border bg-blue-muted-fill text-body-micro-medium text-blue-emphasis tabular-nums">
        {stepIndex + 1} / {steps.length}
      </Tag>
    </div>
  )

  const isBindEmailStep = activeStep === "password" && !emailBound
  const showBackButton =
    stepIndex > 0 && !(includePasswordStep && stepIndex === 1 && passwordReady)
  const showResendBindButton = isBindEmailStep && Boolean(bindToken)
  const showSkipButton = activeStep === "connect"
  const hasStackedMobileSecondary = showSkipButton || showResendBindButton
  const primaryLabel =
    isBindEmailStep && !bindToken
      ? copy.password.sendCodeAction
      : isBindEmailStep
        ? copy.password.verifyCodeAction
        : activeStep === "password"
          ? copy.password.saveAction
          : activeStep === "basics" && !createdStoreId
            ? copy.actions.createStore
            : stepIndex < steps.length - 1
              ? copy.actions.next
              : existingStore
                ? copy.actions.saveAndReturn
                : copy.actions.launchStore
  const primaryIconStart =
    isBindEmailStep && bindToken ? (
      <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />
    ) : undefined
  const primaryIconEnd =
    isBindEmailStep && bindToken ? undefined : isBindEmailStep ||
      stepIndex < steps.length - 1 ? (
      "arrow-right"
    ) : (
      <span className="hidden sm:inline-flex">
        <Kbd keys={["mod", "Enter"]} variant="dark" />
      </span>
    )

  return (
    <OnboardingShell
      mainLabel="Store setup"
      backHref={stores.length > 0 ? "/dashboard" : undefined}
      backLabel={copy.header.backToDashboard}
      logoutLabel={copy.header.logout}
      accountLabel={accountEmail || initialUser?.displayName || null}
      progress={(stepIndex + 1) / steps.length}
      instantMotion={stepInputMode === "keyboard"}
      sidebar={desktopSidebar}
      mobileNav={mobileStepStrip}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void handleNext()
        }}
        onKeyDown={handleFormKeyDown}
        className="flex min-w-0 flex-1 flex-col bg-bg-base md:flex-none md:rounded-xl md:border md:border-border-gray md:bg-bg-primary"
      >
        <div
          key={activeStep}
          style={{ transitionTimingFunction: "var(--ease-out)" }}
          className={cn(
            "flex flex-1 flex-col gap-5 px-4 pt-5 pb-6 sm:px-6 sm:pt-6 md:flex-none md:gap-6 md:p-7",
            stepInputMode === "keyboard"
              ? "transition-none"
              : cn(
                  "starting:opacity-0 transition-[opacity,transform] duration-200 motion-reduce:duration-150 motion-reduce:starting:translate-y-0",
                  direction >= 0
                    ? "starting:translate-y-2"
                    : "starting:-translate-y-2"
                )
          )}
        >
          <div className="flex flex-col gap-1.5">
            <h1
              className={cn(
                "wrap-anywhere text-title-small-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {stageMeta.title}
            </h1>
            <p
              className={cn(
                "max-w-prose text-body-small-regular text-text-secondary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {stageMeta.description}
            </p>
          </div>

          {activeStep === "password" ? (
            <div className="flex flex-col gap-4">
              {!emailBound ? (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <Input
                        ref={!bindToken ? primaryFieldRef : undefined}
                        label={copy.password.emailInputLabel}
                        type="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        enterKeyHint="send"
                        placeholder={copy.password.emailInputPlaceholder}
                        value={accountEmail}
                        disabled={Boolean(bindToken)}
                        reserveFeedbackSpace
                        error={Boolean(errors.email)}
                        errorMessage={errors.email}
                        onChange={(event) => {
                          setAccountEmail(event.target.value)
                          clearError("email")
                        }}
                      />
                    </div>
                    {bindToken ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="regular"
                        className="self-start shrink-0 touch-manipulation sm:mt-6"
                        onClick={() => {
                          setBindToken(null)
                          setBindCode("")
                          setBindCooldown(0)
                          clearError("bindCode")
                        }}
                      >
                        {copy.password.changeEmailAction}
                      </Button>
                    ) : null}
                  </div>

                  {bindToken ? (
                    <div className="flex items-center justify-center">
                      <Field
                        data-invalid={Boolean(errors.bindCode) || undefined}
                        className="items-center"
                      >
                        <FieldLabel htmlFor="onboarding-bind-code">
                          {copy.password.codeLabel}
                        </FieldLabel>
                        <InputOTP
                          ref={primaryFieldRef}
                          id="onboarding-bind-code"
                          maxLength={6}
                          pattern={REGEXP_ONLY_DIGITS}
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          value={bindCode}
                          aria-invalid={Boolean(errors.bindCode) || undefined}
                          onChange={(next) => {
                            setBindCode(next)
                            clearError("bindCode")
                          }}
                          onComplete={() => {
                            void handleVerifyBindCode()
                          }}
                        >
                          <InputOTPGroup>
                            <InputOTPSlot index={0} />
                            <InputOTPSlot index={1} />
                            <InputOTPSlot index={2} />
                            <InputOTPSlot index={3} />
                            <InputOTPSlot index={4} />
                            <InputOTPSlot index={5} />
                          </InputOTPGroup>
                        </InputOTP>
                        <FieldError className="text-center">
                          {errors.bindCode}
                        </FieldError>
                      </Field>
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border-gray bg-bg-secondary px-3 py-2.5">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-body-mini-regular text-text-tertiary">
                        {copy.password.accountEmailLabel}
                      </span>
                      <span className="truncate text-body-small-medium text-text-primary">
                        {accountEmail}
                      </span>
                    </div>
                    <Tag className="shrink-0 gap-1 border border-green-border bg-green-muted-fill text-body-micro-medium text-green-emphasis">
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="size-2.5 text-green-base"
                      />
                      <span>{copy.password.emailVerifiedBadge}</span>
                    </Tag>
                  </div>

                  <div className="flex flex-col gap-2">
                    <Input
                      ref={primaryFieldRef}
                      label={copy.password.passwordLabel}
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      enterKeyHint="next"
                      placeholder="At least 10 characters"
                      hint={copy.password.passwordHint}
                      value={password}
                      reserveFeedbackSpace
                      iconEnd={showPassword ? "eye-slash" : "eye"}
                      endIconLabel={
                        showPassword ? "Hide password" : "Show password"
                      }
                      onEndIconClick={() => setShowPassword((prev) => !prev)}
                      error={Boolean(errors.password)}
                      errorMessage={errors.password}
                      onChange={(event) => {
                        setPassword(event.target.value)
                        clearError("password")
                      }}
                    />

                    {password.length > 0 ? (
                      <div className="flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-bg-secondary">
                          <div
                            className={cn(
                              "h-full origin-left transition-transform duration-150 ease-out motion-reduce:transition-none",
                              passwordStrength.level === "strong"
                                ? "bg-green-base"
                                : passwordStrength.level === "fair"
                                  ? "bg-amber-base"
                                  : "bg-red-base"
                            )}
                            style={{
                              transform: `scaleX(${passwordStrength.scale})`,
                            }}
                          />
                        </div>
                        <span className="text-body-mini-medium text-text-secondary tabular-nums">
                          {passwordStrength.label}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <Input
                    label={copy.password.confirmPasswordLabel}
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    enterKeyHint="done"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    reserveFeedbackSpace
                    iconEnd={showConfirmPassword ? "eye-slash" : "eye"}
                    endIconLabel={
                      showConfirmPassword ? "Hide password" : "Show password"
                    }
                    onEndIconClick={() =>
                      setShowConfirmPassword((prev) => !prev)
                    }
                    error={Boolean(errors.confirmPassword)}
                    errorMessage={errors.confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value)
                      clearError("confirmPassword")
                    }}
                  />
                </>
              )}
            </div>
          ) : null}

          {activeStep === "business_type" ? (
            <RadioGroup
              aria-label="Business type"
              value={businessType}
              onValueChange={(next) =>
                handleSelectBusinessType(next as BusinessType)
              }
              className="grid grid-cols-2 gap-2.5"
            >
              {BUSINESS_TYPE_LIST.map((preset) => {
                const selected = businessType === preset.id
                const Icon = BUSINESS_TYPE_ICONS[preset.id]

                return (
                  <RadioGroupItem
                    key={preset.id}
                    value={preset.id}
                    disablePadding
                    disableHover
                    radioClassName="sr-only"
                    childrenWrapperClassName="w-full flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5"
                    className={cn(
                      "flex h-auto w-full min-w-0 cursor-pointer touch-manipulation select-none items-start rounded-lg border p-3 text-left transition-colors duration-150 ease-out has-[[data-state]:focus-visible]:ring-2 has-[[data-state]:focus-visible]:ring-ring motion-reduce:transition-none sm:items-center sm:px-3.5 sm:py-3",
                      selected
                        ? "border-fill-secondary bg-control-selected text-text-primary"
                        : "border-border-gray bg-bg-primary text-text-primary hover:bg-control-hover"
                    )}
                  >
                    <div className="flex w-full items-center justify-between sm:contents">
                      <Icon
                        aria-hidden={true}
                        className={cn(
                          "size-4 shrink-0 sm:order-1",
                          selected ? "text-text-primary" : "text-text-secondary"
                        )}
                      />
                      {selected ? (
                        <HugeiconsIcon
                          icon={Tick02Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-text-primary sm:order-3"
                        />
                      ) : null}
                    </div>
                    <span className="text-body-small-medium leading-snug sm:order-2 sm:flex-1">
                      {preset.label}
                    </span>
                  </RadioGroupItem>
                )
              })}
            </RadioGroup>
          ) : null}

          {activeStep === "basics" ? (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-1">
                <Input
                  ref={primaryFieldRef}
                  label={copy.basics.storeNameLabel}
                  placeholder={copy.basics.storeNamePlaceholder}
                  enterKeyHint="next"
                  value={storeName}
                  reserveFeedbackSpace
                  error={Boolean(errors.storeName)}
                  errorMessage={errors.storeName}
                  onChange={(event) => handleStoreNameChange(event.target.value)}
                />

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg bg-bg-secondary px-3 py-2 sm:px-3.5">
                    <div className="min-w-0 flex-1 truncate font-mono text-body-mini-regular text-text-secondary">
                      <span className="text-text-tertiary">
                        {copy.basics.slugPrefix}
                      </span>
                      <span className="font-medium text-text-primary">
                        {displaySlug}
                      </span>
                    </div>
                    <Button
                      type="button"
                      mode="ghost"
                      className="shrink-0 touch-manipulation"
                      onClick={() => setShowSlugEditor((prev) => !prev)}
                    >
                      {showSlugEditor
                        ? copy.basics.hideLinkAction
                        : copy.basics.editLinkAction}
                    </Button>
                  </div>

                  {showSlugEditor ? (
                    <Input
                      label={copy.basics.slugLabel}
                      endLabel={
                        isValidSlug(slug) ? (
                          <Tag className="border border-green-border bg-green-muted-fill text-body-micro-medium text-green-emphasis">
                            {copy.basics.slugAvailable}
                          </Tag>
                        ) : null
                      }
                      preInputNode={
                        <span className="max-w-36 shrink-0 truncate px-1.5 font-mono text-body-mini-regular text-text-tertiary select-none sm:max-w-none">
                          {copy.basics.slugPrefix}
                        </span>
                      }
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="done"
                      placeholder="roastco"
                      hint={copy.basics.slugHint}
                      value={slug}
                      reserveFeedbackSpace
                      error={Boolean(errors.slug)}
                      errorMessage={errors.slug}
                      onChange={(event) => handleSlugChange(event.target.value)}
                    />
                  ) : null}
                </div>
              </div>

              <LocationPicker
                idPrefix="onboarding-location"
                value={locationDetail}
                onChange={(next) => {
                  setLocationDetail(next)
                  if (next) {
                    const prov = getProvinceByCode(next.provinceCode)
                    if (prov) setLocation(prov.nameEn)
                  }
                }}
                locale={locale}
                showDistrict
                showCommune={false}
              />

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  {copy.basics.currencyLabel}
                </span>

                <RadioGroup
                  aria-label={copy.basics.currencyLabel}
                  orientation="horizontal"
                  value={currency}
                  onValueChange={(next) => setCurrency(next as Currency)}
                  className="flex flex-wrap items-center gap-4"
                >
                  <RadioGroupItem value="USD" className="touch-manipulation">
                    USD ($)
                  </RadioGroupItem>
                  <RadioGroupItem value="KHR" className="touch-manipulation">
                    KHR (៛)
                  </RadioGroupItem>
                </RadioGroup>
              </div>

              {!createdStoreId ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      {copy.basics.starterCategoriesLabel}
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {selectedCategories.length} selected
                    </span>
                  </div>
                  <p className="text-body-mini-regular text-text-secondary">
                    {copy.basics.starterCategoriesHint}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {activePreset.starterCategories.map((cat) => {
                      const active = selectedCategories.includes(cat.name)
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleStarterCategory(cat.name)}
                          className="cursor-pointer touch-manipulation select-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Tag
                            className={cn(
                              "px-3 py-1.5 text-body-mini-medium transition-colors duration-150 ease-out motion-reduce:transition-none",
                              active
                                ? "border border-transparent bg-fill-primary text-text-inverse hover:bg-fill-primary-hover"
                                : "border border-border-gray bg-control-bg text-text-secondary hover:bg-control-hover hover:text-text-primary"
                            )}
                          >
                            {cat.name}
                          </Tag>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeStep === "connect" ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2 rounded-lg bg-bg-secondary px-4 py-3">
                <button
                  type="button"
                  aria-expanded={showBotGuide}
                  onClick={() => setShowBotGuide((prev) => !prev)}
                  className="flex w-full cursor-pointer touch-manipulation items-center justify-between gap-2 text-left text-body-small-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
                >
                  <span>{copy.bot.guideTitle}</span>
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-text-tertiary transition-transform duration-150 ease-out motion-reduce:transition-none",
                      showBotGuide && "rotate-180"
                    )}
                  />
                </button>
                <span className="hidden text-body-small-medium text-text-primary md:block">
                  {copy.bot.guideTitle}
                </span>
                <ul
                  className={cn(
                    "flex-col gap-1.5 text-body-mini-regular text-text-secondary",
                    showBotGuide ? "flex" : "hidden md:flex"
                  )}
                >
                  {copy.bot.guideItems.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 size-1.5 shrink-0 rounded-full bg-text-tertiary"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col gap-2">
                <Input
                  ref={primaryFieldRef}
                  label={copy.bot.tokenLabel}
                  type={showToken ? "text" : "password"}
                  iconStart="key"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  placeholder={copy.bot.tokenPlaceholder}
                  hint={copy.bot.tokenHint}
                  value={botToken}
                  reserveFeedbackSpace
                  iconEnd={showToken ? "eye-slash" : "eye"}
                  endIconLabel={showToken ? "Hide token" : "Show token"}
                  onEndIconClick={() => setShowToken((prev) => !prev)}
                  error={Boolean(errors.botToken)}
                  errorMessage={errors.botToken}
                  onChange={(event) => {
                    setBotToken(event.target.value)
                    clearError("botToken")
                    if (botConnected) setBotConnected(false)
                  }}
                />
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  {botConnected ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-body-small-medium text-text-primary">
                        {botUsername}
                      </span>
                      <Tag className="shrink-0 gap-1 border border-green-border bg-green-muted-fill text-body-mini-medium text-green-emphasis">
                        <HugeiconsIcon
                          icon={Tick02Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3 text-green-base"
                        />
                        <span>{copy.bot.webhookStatus}</span>
                      </Tag>
                    </div>
                  ) : (
                    <span className="hidden sm:inline" />
                  )}
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    disabled={isBusy}
                    iconStart={<KeyRoundIcon aria-hidden="true" />}
                    loading={{ isLoading: botVerifying }}
                    onClick={() => void handleVerifyBotToken()}
                    className="w-full touch-manipulation sm:w-auto"
                  >
                    {botConnected
                      ? copy.bot.reconnectAction
                      : copy.bot.connectAction}
                  </Button>
                </div>
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-body-small-medium text-text-primary">
                        {copy.khqr.telegramCardTitle}
                      </span>
                      {ownerTelegramLinked ? (
                        <Tag className="shrink-0 gap-1 border border-green-border bg-green-muted-fill text-body-micro-medium text-green-emphasis">
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="size-2.5 text-green-base"
                          />
                          <span>{copy.khqr.linkedBadge}</span>
                        </Tag>
                      ) : null}
                    </div>
                    <p className="text-body-mini-regular text-text-secondary">
                      {copy.khqr.telegramCardDescription}
                    </p>
                  </div>

                  {!ownerTelegramLinked ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      iconStart="arrow-up-right"
                      loading={{ isLoading: linkingTelegram }}
                      onClick={() => void handleLinkOwnerTelegram()}
                      className="w-full shrink-0 touch-manipulation sm:w-auto"
                    >
                      {copy.khqr.linkTelegramAction}
                    </Button>
                  ) : (
                    <span className="shrink-0 font-mono text-body-mini-medium text-text-primary">
                      {ownerTelegramHandle}
                    </span>
                  )}
                </div>

                {ownerTelegramLinked ? (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-body-small-regular text-text-primary">
                      {copy.khqr.alertsToggleLabel}
                    </span>
                    <Switch
                      color="green"
                      checked={receiveOrderAlerts}
                      onCheckedChange={setReceiveOrderAlerts}
                      aria-label={copy.khqr.alertsToggleLabel}
                    />
                  </div>
                ) : null}
              </div>

              <Separator />

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  {copy.khqr.paymentModeLabel}
                </span>

                <RadioGroup
                  aria-label={copy.khqr.paymentModeLabel}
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
                        <span>{info.title}</span>
                        <span className="text-body-mini-regular text-text-secondary leading-relaxed">
                          {info.description}
                        </span>
                      </RadioGroupItem>
                    )
                  })}
                </RadioGroup>
              </div>

              {paymentMode === "static_qr" ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-body-small-medium text-text-primary">
                      {copy.khqr.staticQrTitle}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {copy.khqr.staticQrDescription}
                    </span>
                  </div>
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(event) => void handleStaticQrUpload(event)}
                  />
                  {toSafeMediaUrl(staticQrImageUrl) ? (
                    <div className="w-44 overflow-hidden rounded-lg bg-text-white p-2 ring-1 ring-inset ring-border">
                      <LightboxImage
                        src={toSafeMediaUrl(staticQrImageUrl) ?? ""}
                        alt="Uploaded store payment QR"
                        fill
                        surface="light"
                        buttonClassName="aspect-[3/4] w-full rounded-md"
                        className="object-contain"
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      disabled={submitting}
                      iconStart={<UploadIcon aria-hidden="true" />}
                      loading={{ isLoading: uploadingQr }}
                      onClick={() => qrFileInputRef.current?.click()}
                      className="w-full touch-manipulation sm:w-auto"
                    >
                      {staticQrImageUrl
                        ? copy.khqr.replaceQrAction
                        : copy.khqr.uploadQrAction}
                    </Button>
                    {staticQrImageUrl ? (
                      <Button
                        type="button"
                        mode="ghost"
                        disabled={isBusy}
                        iconStart="trash"
                        onClick={() => setStaticQrImageUrl("")}
                        className="touch-manipulation"
                      >
                        {copy.khqr.removeQrAction}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <Input
                  label={copy.khqr.bakongIdLabel}
                  iconStart="at-sign"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  placeholder={derivedBakongPlaceholder}
                  hint={copy.khqr.bakongIdHint}
                  value={bakongAccountId}
                  reserveFeedbackSpace
                  onChange={(event) => {
                    const next = event.target.value
                    setBakongAccountId(next)
                    setBakongEdited(next.trim().length > 0)
                    clearError("form")
                  }}
                />
              )}
            </div>
          ) : null}

          {errors.form ? (
            <p
              role="alert"
              className="rounded-lg bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
            >
              {errors.form}
            </p>
          ) : null}
        </div>

        <div
          className={cn(
            "sticky bottom-0 z-20 mt-auto flex gap-2 border-t border-border-gray bg-bg-primary px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 md:static md:mt-0 md:flex-row md:items-center md:justify-between md:gap-3 md:bg-transparent md:px-7 md:py-4",
            hasStackedMobileSecondary ? "flex-col" : "flex-row items-center"
          )}
        >
          {hasStackedMobileSecondary ? (
            <>
              <div className="order-2 flex items-center gap-2 md:order-1 md:contents">
                {showBackButton ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="regular"
                    disabled={isBusy}
                    iconStart="arrow-left"
                    onPointerDown={() => setStepInputMode("pointer")}
                    onClick={() => goToIndex(stepIndex - 1, stepInputMode)}
                    className="shrink-0 touch-manipulation md:order-1"
                  >
                    {copy.actions.back}
                  </Button>
                ) : null}

                {showResendBindButton ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="regular"
                    disabled={bindCooldown > 0 || isBusy}
                    onClick={() => void handleResendBindCode()}
                    className="w-full touch-manipulation tabular-nums md:order-1 md:w-auto"
                  >
                    {bindCooldown > 0
                      ? `${copy.password.resendCodeAction} (${bindCooldown}s)`
                      : copy.password.resendCodeAction}
                  </Button>
                ) : null}

                {showSkipButton ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="regular"
                    disabled={isBusy}
                    onClick={() => void handleSkipToDashboard()}
                    className="ml-auto shrink-0 touch-manipulation md:order-2 md:ml-auto"
                  >
                    {copy.actions.skipToDashboard}
                  </Button>
                ) : null}
              </div>

              <Button
                type="submit"
                mode="primary"
                size="regular"
                loading={{ isLoading: isBusy }}
                onPointerDown={() => setStepInputMode("pointer")}
                iconStart={primaryIconStart}
                iconEnd={primaryIconEnd}
                className="order-1 w-full touch-manipulation md:order-3 md:w-auto"
              >
                {primaryLabel}
              </Button>
            </>
          ) : (
            <>
              {showBackButton ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="regular"
                  disabled={isBusy}
                  iconStart="arrow-left"
                  onPointerDown={() => setStepInputMode("pointer")}
                  onClick={() => goToIndex(stepIndex - 1, stepInputMode)}
                  className="shrink-0 touch-manipulation"
                >
                  {copy.actions.back}
                </Button>
              ) : null}

              <Button
                type="submit"
                mode="primary"
                size="regular"
                loading={{ isLoading: isBusy }}
                onPointerDown={() => setStepInputMode("pointer")}
                iconStart={primaryIconStart}
                iconEnd={primaryIconEnd}
                className="flex-1 touch-manipulation md:ml-auto md:flex-none"
              >
                {primaryLabel}
              </Button>
            </>
          )}
        </div>
      </form>
    </OnboardingShell>
  )
}
