"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BUSINESS_TYPE_LIST,
  buildPresetBotUiConfig,
  getBusinessPreset,
  type BusinessType,
  type StructuredLocationInputDto,
  type StructuredLocationSnapshotDto,
} from "@hangbong/contracts"
import { getDistrictByCode, getProvinceByCode } from "@hangbong/location"
import { REGEXP_ONLY_DIGITS } from "input-otp"
import {
  ArrowLeftIcon,
  CalendarIcon,
  DownloadIcon,
  ExternalLinkIcon,
  GemIcon,
  GlobeIcon,
  LayoutGridIcon,
  ShirtIcon,
  SmartphoneIcon,
  SparklesIcon,
  StoreIcon,
  UtensilsIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  BOTFATHER_DEEPLINK,
  BotFatherDeeplinkPanel,
} from "@/components/dashboard/connect-telegram-bot-dialog"
import { LocationPicker } from "@/components/location/location-picker"
import {
  BUSINESS_TYPE_KM_LABELS,
  ONBOARDING_COPY,
  type BusinessChoiceId,
} from "@/components/onboarding/onboarding-copy"
import { OnboardingIllustration } from "@/components/onboarding/onboarding-illustrations"
import {
  useConnectStoreBot,
  useCreateStore,
  useUpdateStoreBasics,
} from "@/hooks"
import { normalizeHandle } from "@/lib/api/mappers"
import { updateBotUi } from "@/lib/api/stores"
import {
  logoutAction,
  resendBindEmailAction,
  setupInitialPasswordAction,
  startBindEmailAction,
  verifyBindEmailAction,
} from "@/lib/auth/actions"
import {
  type Currency,
  type Locale,
  type OnboardingStepId,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { cn } from "@/lib/utils"

type FlowStepId = Exclude<OnboardingStepId, "password">

const ONBOARDING_STEPS: readonly FlowStepId[] = [
  "store",
  "business_type",
  "bot",
]

const BUSINESS_TYPE_ICONS: Record<
  BusinessChoiceId,
  React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  clothing_fashion: ShirtIcon,
  electronics_gadgets: SmartphoneIcon,
  accessories_jewelry: GemIcon,
  food_beverage: UtensilsIcon,
  beauty_skincare: SparklesIcon,
  digital_goods: DownloadIcon,
  services_bookings: CalendarIcon,
  general_retail: StoreIcon,
  other: LayoutGridIcon,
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

function isValidBotToken(token: string): boolean {
  return /^\d{6,12}:[A-Za-z0-9_-]{18,}$/.test(token.trim())
}

function resolveRequestedStep(raw: string | null): OnboardingStepId | null {
  if (!raw) return null
  if (
    raw === "password" ||
    raw === "store" ||
    raw === "business_type" ||
    raw === "bot"
  ) {
    return raw
  }
  if (raw === "platform" || raw === "basics") return "store"
  if (raw === "connect" || raw === "khqr" || raw === "plans") return "bot"
  return null
}

function snapshotToLocationInput(
  snapshot: StructuredLocationSnapshotDto | null | undefined
): StructuredLocationInputDto | null {
  if (!snapshot?.provinceCode) return null
  return {
    provinceCode: snapshot.provinceCode,
    districtCode: snapshot.districtCode ?? null,
    communeCode: snapshot.communeCode ?? null,
    street: snapshot.street ?? null,
    landmark: snapshot.landmark ?? null,
    coordinates: snapshot.coordinates ?? null,
    datasetVersion: snapshot.datasetVersion ?? null,
  }
}

function formatLocationText(
  locationValue: StructuredLocationInputDto | null,
  fallback?: string
): string {
  if (locationValue?.provinceCode) {
    const province = getProvinceByCode(locationValue.provinceCode)
    const district = locationValue.districtCode
      ? getDistrictByCode(locationValue.districtCode)
      : undefined
    const joined = [district?.nameEn, province?.nameEn]
      .filter(Boolean)
      .join(", ")
    if (joined) return joined
  }
  return fallback?.trim() || "Phnom Penh"
}

export interface OnboardingInitialUser {
  email: string | null
  displayName: string
  hasPassword: boolean
  linkedProviders: string[]
}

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
  const storeParam = searchParams.get("store")
  const stepParam = resolveRequestedStep(searchParams.get("step"))

  const existingStore = React.useMemo(
    () =>
      storeParam ? initialStores.find((s) => s.id === storeParam) : undefined,
    [initialStores, storeParam]
  )

  const [locale, setLocale] = React.useState<Locale>("en")
  const [createdStoreId, setCreatedStoreId] = React.useState<string | null>(
    existingStore?.id ?? null
  )
  const [passwordRequired, setPasswordRequired] = React.useState(
    () => requiresPasswordSetup && !existingStore
  )

  const initialStep: OnboardingStepId = React.useMemo(() => {
    if (requiresPasswordSetup && !existingStore) return "password"
    if (stepParam && stepParam !== "password") return stepParam
    if (existingStore) return "bot"
    return "store"
  }, [existingStore, requiresPasswordSetup, stepParam])

  const [activeStep, setActiveStep] =
    React.useState<OnboardingStepId>(initialStep)
  const [completed, setCompleted] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [loggingOut, setLoggingOut] = React.useState(false)
  const [errors, setErrors] = React.useState<Record<string, string>>({})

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

  const [storeName, setStoreName] = React.useState(existingStore?.name ?? "")
  const [currency, setCurrency] = React.useState<Currency>(
    existingStore?.currency ?? "USD"
  )
  const [locationValue, setLocationValue] =
    React.useState<StructuredLocationInputDto | null>(() =>
      snapshotToLocationInput(existingStore?.locationDetail)
    )

  const [businessChoice, setBusinessChoice] = React.useState<BusinessChoiceId>(
    existingStore?.businessType ?? "clothing_fashion"
  )

  const [botToken, setBotToken] = React.useState("")
  const [botConnected, setBotConnected] = React.useState(
    existingStore?.botConnected ?? false
  )
  const [botUsername, setBotUsername] = React.useState(
    existingStore?.botUsername ?? ""
  )
  const [botVerifying, setBotVerifying] = React.useState(false)

  const createStoreMutation = useCreateStore()
  const updateStoreBasicsMutation = useUpdateStoreBasics()
  const connectBotMutation = useConnectStoreBot()

  const copy = ONBOARDING_COPY[locale]
  const isKm = locale === "km"
  const isBusy = submitting || botVerifying

  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" })
  }, [activeStep, completed])

  React.useEffect(() => {
    if (!completed) return
    const timer = window.setTimeout(() => {
      if (createdStoreId) {
        setActiveStoreCookie(createdStoreId)
      }
      router.push("/dashboard")
      router.refresh()
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [completed, createdStoreId, router])

  React.useEffect(() => {
    if (bindCooldown <= 0) return
    const timer = window.setInterval(() => {
      setBindCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [bindCooldown])

  const clearError = React.useCallback((field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }, [])

  const businessOptions = React.useMemo(
    () => [
      ...BUSINESS_TYPE_LIST.map((preset) => ({
        id: preset.id as BusinessChoiceId,
        label: isKm ? BUSINESS_TYPE_KM_LABELS[preset.id] : preset.label,
      })),
      {
        id: "other" as BusinessChoiceId,
        label: copy.businessType.otherLabel,
      },
    ],
    [copy.businessType.otherLabel, isKm]
  )

  const selectedBusinessLabel =
    businessOptions.find((item) => item.id === businessChoice)?.label ??
    copy.businessType.otherLabel

  const resolvedBusinessType: BusinessType =
    businessChoice === "other" ? "general_retail" : businessChoice

  const previewSlug = existingStore?.slug
    ? existingStore.slug
    : storeName.trim()
      ? slugifyStoreName(storeName)
      : ""

  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      resetPrivateQueries(getBrowserQueryClient())
      await logoutAction()
    } finally {
      setLoggingOut(false)
    }
  }

  const ensureStoreCreated = async (
    overrideBusinessType?: BusinessType
  ): Promise<string | null> => {
    if (createdStoreId) return createdStoreId
    const chosenType = overrideBusinessType ?? resolvedBusinessType
    const preset = getBusinessPreset(chosenType)
    const cleanName = storeName.trim() || "My store"
    setSubmitting(true)
    try {
      const created = await createStoreMutation.mutate({
        name: cleanName,
        location: formatLocationText(locationValue, existingStore?.location),
        locationDetail: locationValue ?? undefined,
        currency,
        businessType: chosenType,
        seedCategories: true,
        starterCategories: preset.starterCategories.map((c) => c.name),
      })
      if (!created.ok) {
        setErrors((prev) => ({ ...prev, form: created.message }))
        toast.warning({ heading: created.message })
        return null
      }
      setCreatedStoreId(created.data.id)
      setActiveStoreCookie(created.data.id)
      return created.data.id
    } finally {
      setSubmitting(false)
    }
  }

  const handlePasswordSubmit = async () => {
    if (submitting) return
    if (!emailBound) {
      if (bindToken) {
        if (!/^\d{6}$/.test(bindCode.trim())) {
          setErrors({ bindCode: copy.password.errors.codeInvalid })
          return
        }
        setSubmitting(true)
        try {
          const res = await verifyBindEmailAction({
            verificationToken: bindToken,
            code: bindCode.trim(),
          })
          if (!res.ok) {
            setErrors({ bindCode: res.message })
            return
          }
          setEmailBound(true)
          setBindToken(null)
          if (res.email) setAccountEmail(res.email)
          setErrors({})
          toast.success({ heading: "Email verified" })
        } finally {
          setSubmitting(false)
        }
        return
      }
      const trimmed = accountEmail.trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        setErrors({ email: copy.password.errors.emailInvalid })
        return
      }
      setSubmitting(true)
      try {
        const res = await startBindEmailAction({ email: trimmed })
        if (!res.ok) {
          setErrors({ email: res.message })
          return
        }
        setBindToken(res.verificationToken)
        setAccountEmail(res.email)
        setBindCode("")
        setBindCooldown(res.resendCooldownSeconds)
        setErrors({})
        toast.success({ heading: "Verification code sent" })
      } finally {
        setSubmitting(false)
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
      return
    }
    setSubmitting(true)
    try {
      const res = await setupInitialPasswordAction({ password })
      if (!res.ok) {
        setErrors({ form: res.message })
        toast.warning({ heading: res.message })
        return
      }
      setPasswordRequired(false)
      setErrors({})
      setActiveStep("store")
      toast.success({ heading: "Password saved" })
    } finally {
      setSubmitting(false)
    }
  }

  const handleStoreContinue = () => {
    if (!storeName.trim()) {
      setErrors({ storeName: copy.store.errors.storeNameRequired })
      return
    }
    setErrors({})
    setActiveStep("business_type")
  }

  const handleBusinessTypeProceed = async (skipped: boolean) => {
    if (isBusy) return
    const nextType: BusinessType = skipped
      ? "general_retail"
      : resolvedBusinessType
    const hadStore = Boolean(createdStoreId)
    const storeId = await ensureStoreCreated(nextType)
    if (!storeId) return
    if (hadStore) {
      setSubmitting(true)
      try {
        const res = await updateStoreBasicsMutation.mutate({
          storeId,
          patch: {
            name: storeName.trim() || undefined,
            currency,
            location: formatLocationText(
              locationValue,
              existingStore?.location
            ),
            locationDetail: locationValue ?? undefined,
            businessType: nextType,
          },
        })
        if (!res.ok) {
          toast.warning({ heading: res.message })
          return
        }
      } finally {
        setSubmitting(false)
      }
    }
    setErrors({})
    setActiveStep("bot")
  }

  const handleConnectBotToken = async (): Promise<boolean> => {
    const candidate = botToken.trim()
    if (!isValidBotToken(candidate)) {
      setErrors((prev) => ({ ...prev, botToken: copy.bot.errors.tokenInvalid }))
      return false
    }
    const storeId = await ensureStoreCreated()
    if (!storeId) return false
    setBotVerifying(true)
    try {
      const res = await connectBotMutation.mutate({
        storeId,
        botToken: candidate,
      })
      if (!res.ok) {
        setErrors((prev) => ({ ...prev, botToken: res.message }))
        toast.error({
          heading: "Could not connect Telegram bot",
          description: res.message,
        })
        return false
      }
      const resolved = normalizeHandle(res.data.botUsername) || botUsername
      setBotUsername(resolved)
      setBotConnected(true)
      clearError("botToken")
      toast.success({ heading: `Connected ${resolved || "Telegram bot"}` })
      return true
    } finally {
      setBotVerifying(false)
    }
  }

  const handleBotFinish = async (skipped: boolean) => {
    if (isBusy) return
    const storeId = await ensureStoreCreated()
    if (!storeId) return

    if (!skipped) {
      if (botToken.trim() && !botConnected) {
        const connected = await handleConnectBotToken()
        if (!connected) return
      }
      setSubmitting(true)
      try {
        await updateBotUi(
          storeId,
          buildPresetBotUiConfig(
            storeName.trim() || "My store",
            resolvedBusinessType
          )
        )
      } finally {
        setSubmitting(false)
      }
    } else {
      setSubmitting(true)
      try {
        await updateStoreBasicsMutation.mutate({
          storeId,
          patch: { onboardingMeta: { skippedSteps: ["bot"] } },
        })
      } finally {
        setSubmitting(false)
      }
    }

    setActiveStoreCookie(storeId)
    setErrors({})
    setCompleted(true)
  }

  const stepIndex =
    activeStep === "password" ? -1 : ONBOARDING_STEPS.indexOf(activeStep)
  const totalSteps = ONBOARDING_STEPS.length
  const progressValue = Math.max(1, stepIndex + 1)

  const goBack = () => {
    if (isBusy || stepIndex <= 0) return
    const prev = ONBOARDING_STEPS[stepIndex - 1]
    if (prev) setActiveStep(prev)
  }

  const handleStepSelect = (target: FlowStepId) => {
    if (isBusy || passwordRequired) return
    const targetIdx = ONBOARDING_STEPS.indexOf(target)
    if (targetIdx <= stepIndex) {
      setActiveStep(target)
      return
    }
    if (activeStep === "store" && targetIdx > 0) {
      if (!storeName.trim()) {
        setErrors({ storeName: copy.store.errors.storeNameRequired })
        return
      }
      if (target === "business_type") {
        setErrors({})
        setActiveStep("business_type")
      }
    }
  }

  const primaryLabel =
    activeStep === "password"
      ? !emailBound
        ? bindToken
          ? copy.password.verifyEmail
          : copy.password.sendCode
        : copy.password.saveAction
      : activeStep === "bot"
        ? botToken.trim() && !botConnected
          ? copy.bot.connectAndFinish
          : copy.bot.enterWorkspace
        : copy.common.continue

  const handlePrimaryAction = () => {
    if (activeStep === "password") {
      void handlePasswordSubmit()
      return
    }
    if (activeStep === "store") {
      handleStoreContinue()
      return
    }
    if (activeStep === "business_type") {
      void handleBusinessTypeProceed(false)
      return
    }
    void handleBotFinish(false)
  }

  const handleSkipAction = () => {
    if (activeStep === "business_type") {
      void handleBusinessTypeProceed(true)
      return
    }
    if (activeStep === "bot") {
      void handleBotFinish(true)
    }
  }

  const canSkip =
    activeStep === "business_type" || activeStep === "bot"

  const stepLabels: Record<FlowStepId, string> = {
    store: copy.store.stepLabel,
    business_type: copy.businessType.stepLabel,
    bot: copy.bot.stepLabel,
  }

  if (completed) {
    return (
      <div className="flex min-h-dvh flex-col bg-bg-canvas text-text-primary">
        <main
          aria-label="Store onboarding"
          className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 py-8 text-center sm:py-12"
        >
          <div className="animate-in fade-in slide-in-from-bottom-1 flex w-full flex-col items-center gap-3 duration-200 motion-reduce:animate-none sm:gap-4">
            <OnboardingIllustration
              kind="ready"
              className="size-32 sm:size-40"
            />
            <h1
              className={cn(
                "text-3xl font-medium tracking-tight text-text-primary sm:text-4xl",
                isKm && "leading-relaxed"
              )}
            >
              {copy.ready.title}
            </h1>
            <p
              className={cn(
                "max-w-full wrap-anywhere text-body-small-regular text-text-secondary",
                isKm && "leading-relaxed"
              )}
            >
              {storeName.trim() || copy.store.storeNamePlaceholder} ·{" "}
              {selectedBusinessLabel} · {currency}
            </p>
            <div className="mt-1 inline-flex items-center gap-2 text-body-small-regular text-text-tertiary">
              <Spinner className="size-4 shrink-0 text-text-secondary" />
              <span>{copy.ready.redirecting}</span>
            </div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg-canvas text-text-primary">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 pt-6 pb-2 sm:px-8 lg:pt-8">
        <div className="flex min-w-0 items-center gap-2">
          {stepIndex > 0 ? (
            <Button
              type="button"
              mode="ghost"
              size="small"
              disabled={isBusy}
              className="lg:hidden"
              iconStart={
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
              }
              onClick={goBack}
            >
              {copy.common.back}
            </Button>
          ) : null}
          {initialStores.length > 0 ? (
            <Button
              mode="ghost"
              size="small"
              href="/dashboard"
              className={cn(stepIndex > 0 && "hidden lg:inline-flex")}
              iconStart={
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
              }
            >
              {copy.common.backToDashboard}
            </Button>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {initialStores.length === 0 ? (
            <Button
              type="button"
              mode="ghost"
              size="small"
              loading={{ isLoading: loggingOut }}
              onClick={() => void handleLogout()}
              className="text-text-tertiary"
            >
              {copy.common.logout}
            </Button>
          ) : null}
          <Dropdown.Root>
            <Dropdown.Trigger asChild>
              <Button
                type="button"
                mode="ghost"
                size="icon"
                aria-label="Language"
              >
                <GlobeIcon aria-hidden="true" className="size-4" />
              </Button>
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={160}>
              <Dropdown.RadioGroup
                value={locale}
                onValueChange={(v) => setLocale(v as Locale)}
              >
                <Dropdown.RadioItem value="en">English</Dropdown.RadioItem>
                <Dropdown.RadioItem value="km">ភាសាខ្មែរ</Dropdown.RadioItem>
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>
      </header>

      <main
        aria-label="Store onboarding"
        className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-start px-5 pt-4 pb-24 sm:px-8 lg:max-w-4xl lg:justify-center lg:py-12"
      >
        <div
          key={activeStep}
          className="animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none"
        >
          {activeStep === "password" && passwordRequired ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void handlePasswordSubmit()
              }}
              className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16"
            >
              <div className="relative flex min-h-32 items-center lg:min-h-0 lg:flex-col lg:items-start lg:gap-6">
                <h1
                  className={cn(
                    "relative z-10 min-w-0 max-w-xs text-3xl font-medium tracking-tight text-text-primary sm:text-4xl",
                    isKm && "leading-relaxed"
                  )}
                >
                  {copy.password.headingLine1}
                  <br />
                  <span className="text-text-secondary">
                    {copy.password.headingLine2}
                  </span>
                </h1>
                <OnboardingIllustration
                  kind="password"
                  className="pointer-events-none absolute top-1/2 right-0 z-0 size-36 -translate-y-1/2 opacity-100 sm:size-44 lg:static lg:size-56 lg:translate-y-0"
                />
              </div>

              <div className="flex flex-col gap-5">
                {!emailBound ? (
                  !bindToken ? (
                    <Input
                      label={copy.password.emailLabel}
                      size="large"
                      type="email"
                      placeholder={copy.password.emailPlaceholder}
                      value={accountEmail}
                      error={Boolean(errors.email)}
                      errorMessage={errors.email}
                      reserveFeedbackSpace
                      onChange={(e) => {
                        setAccountEmail(e.target.value)
                        clearError("email")
                      }}
                    />
                  ) : (
                    <div className="flex flex-col gap-4">
                      <Field>
                        <FieldLabel>{copy.password.codeLabel}</FieldLabel>
                        <InputOTP
                          maxLength={6}
                          pattern={REGEXP_ONLY_DIGITS}
                          value={bindCode}
                          onChange={(val) => {
                            setBindCode(val)
                            clearError("bindCode")
                          }}
                        >
                          <InputOTPGroup>
                            {[0, 1, 2, 3, 4, 5].map((slot) => (
                              <InputOTPSlot key={slot} index={slot} />
                            ))}
                          </InputOTPGroup>
                        </InputOTP>
                        {errors.bindCode ? (
                          <FieldError>{errors.bindCode}</FieldError>
                        ) : null}
                      </Field>
                      <div className="flex items-center gap-3">
                        <Button
                          type="button"
                          mode="ghost"
                          disabled={bindCooldown > 0 || submitting}
                          onClick={async () => {
                            if (!bindToken) return
                            const res = await resendBindEmailAction({
                              verificationToken: bindToken,
                            })
                            if (res.ok) {
                              setBindCooldown(res.resendCooldownSeconds)
                              toast.success({ heading: "New code sent" })
                            }
                          }}
                        >
                          {bindCooldown > 0
                            ? `${copy.password.resendCode} (${bindCooldown}s)`
                            : copy.password.resendCode}
                        </Button>
                        <Button
                          type="button"
                          mode="ghost"
                          onClick={() => {
                            setBindToken(null)
                            setBindCode("")
                          }}
                        >
                          {copy.password.changeEmail}
                        </Button>
                      </div>
                    </div>
                  )
                ) : (
                  <>
                    <Input
                      label={copy.password.passwordLabel}
                      size="large"
                      type="password"
                      value={password}
                      hint={copy.password.passwordHint}
                      error={Boolean(errors.password)}
                      errorMessage={errors.password}
                      reserveFeedbackSpace
                      onChange={(e) => {
                        setPassword(e.target.value)
                        clearError("password")
                      }}
                    />
                    <Input
                      label={copy.password.confirmPasswordLabel}
                      size="large"
                      type="password"
                      value={confirmPassword}
                      error={Boolean(errors.confirmPassword)}
                      errorMessage={errors.confirmPassword}
                      reserveFeedbackSpace
                      onChange={(e) => {
                        setConfirmPassword(e.target.value)
                        clearError("confirmPassword")
                      }}
                    />
                  </>
                )}
              </div>
            </form>
          ) : null}

          {activeStep === "store" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleStoreContinue()
              }}
              className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16"
            >
              <div className="relative flex min-h-32 items-center lg:min-h-0 lg:flex-col lg:items-start lg:gap-6">
                <h1
                  className={cn(
                    "relative z-10 min-w-0 max-w-xs text-3xl font-medium tracking-tight text-text-primary sm:text-4xl",
                    isKm && "leading-relaxed"
                  )}
                >
                  {copy.store.headingLine1}
                  <br />
                  <span className="text-text-secondary">
                    {copy.store.headingLine2}
                  </span>
                </h1>
                <OnboardingIllustration
                  kind="store"
                  className="pointer-events-none absolute top-1/2 right-0 z-0 size-36 -translate-y-1/2 opacity-100 sm:size-44 lg:static lg:size-56 lg:translate-y-0"
                />
              </div>

              <div className="flex flex-col gap-5">
                <Input
                  label={copy.store.storeNameLabel}
                  size="large"
                  placeholder={copy.store.storeNamePlaceholder}
                  maxLength={80}
                  value={storeName}
                  hint={`${copy.store.slugPrefix}${previewSlug || "my-store"}`}
                  error={Boolean(errors.storeName)}
                  errorMessage={errors.storeName}
                  inputClassName={isKm ? "leading-relaxed" : undefined}
                  reserveFeedbackSpace
                  onChange={(e) => {
                    setStoreName(e.target.value)
                    clearError("storeName")
                  }}
                />

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    {copy.store.currencyLabel}
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      mode="secondary"
                      className="w-full justify-between"
                    >
                      {currency === "USD" ? "USD ($)" : "KHR (៛)"}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" size={200}>
                      <Dropdown.RadioGroup
                        value={currency}
                        onValueChange={(v) => setCurrency(v as Currency)}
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

                <LocationPicker
                  idPrefix="onboarding-location"
                  value={locationValue}
                  onChange={setLocationValue}
                  locale={locale}
                  showDistrict
                  showCommune={false}
                  showStreet={false}
                  showCoordinates={false}
                />
              </div>
            </form>
          ) : null}

          {activeStep === "business_type" ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
              <div className="relative flex min-h-32 items-center lg:min-h-0 lg:flex-col lg:items-start lg:gap-6">
                <h1
                  className={cn(
                    "relative z-10 min-w-0 max-w-xs text-3xl font-medium tracking-tight text-text-primary sm:text-4xl",
                    isKm && "leading-relaxed"
                  )}
                >
                  {copy.businessType.headingLine1}
                  <br />
                  {copy.businessType.headingLine2}
                </h1>
                <OnboardingIllustration
                  kind="business_type"
                  className="pointer-events-none absolute top-1/2 right-0 z-0 size-36 -translate-y-1/2 opacity-100 sm:size-44 lg:static lg:size-56 lg:translate-y-0"
                />
              </div>

              <div className="flex flex-col gap-4">
                <div
                  role="radiogroup"
                  aria-label={copy.businessType.selectOne}
                  className="grid grid-cols-2 gap-2.5"
                >
                  {businessOptions.map((opt) => {
                    const selected = businessChoice === opt.id
                    const Icon = BUSINESS_TYPE_ICONS[opt.id]
                    const isOther = opt.id === "other"
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setBusinessChoice(opt.id)}
                        className={cn(
                          "flex min-w-0 w-full cursor-pointer touch-manipulation select-none flex-col items-start gap-2.5 rounded-lg border p-3.5 text-start text-body-small-medium transition-colors duration-150 ease-out motion-reduce:transition-none",
                          isOther && "col-span-2",
                          selected
                            ? "border-fill-secondary bg-control-selected text-text-primary"
                            : "border-border-gray bg-bg-canvas text-text-primary hover:bg-control-hover"
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <Icon
                            aria-hidden={true}
                            className={cn(
                              "size-4 shrink-0",
                              selected
                                ? "text-text-primary"
                                : "text-text-secondary"
                            )}
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-4 shrink-0 items-center justify-center rounded-full border",
                              selected
                                ? "border-fill-secondary bg-fill-secondary"
                                : "border-border-control bg-bg-canvas"
                            )}
                          >
                            {selected ? (
                              <span className="size-1.5 rounded-full bg-text-inverse" />
                            ) : null}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "line-clamp-2 w-full",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {opt.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {activeStep === "bot" ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
              <div className="relative flex min-h-32 items-center lg:min-h-0 lg:flex-col lg:items-start lg:gap-6">
                <h1
                  className={cn(
                    "relative z-10 min-w-0 max-w-xs text-3xl font-medium tracking-tight text-text-primary sm:text-4xl",
                    isKm && "leading-relaxed"
                  )}
                >
                  {copy.bot.headingLine1}
                  <br />
                  <span className="text-text-secondary">
                    {copy.bot.headingLine2}
                  </span>
                </h1>
                <OnboardingIllustration
                  kind="bot"
                  className="pointer-events-none absolute top-1/2 right-0 z-0 size-36 -translate-y-1/2 opacity-100 sm:size-44 lg:static lg:size-56 lg:translate-y-0"
                />
              </div>

              <div className="flex flex-col gap-5">
                <Input
                  label={copy.bot.tokenLabel}
                  size="large"
                  endLabel={
                    botConnected ? (
                      <Tag
                        title={botUsername || copy.bot.connectedBadge}
                        className="max-w-44 truncate border border-green-border bg-green-muted-fill text-green-emphasis"
                      >
                        {botUsername || copy.bot.connectedBadge}
                      </Tag>
                    ) : (
                      <a
                        href={BOTFATHER_DEEPLINK}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-6 items-center gap-1 rounded-sm px-1 text-body-mini-regular text-text-secondary underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                      >
                        <span>@BotFather</span>
                        <ExternalLinkIcon
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                        <span className="sr-only">
                          {copy.bot.opensInNewTab}
                        </span>
                      </a>
                    )
                  }
                  type="password"
                  maxLength={256}
                  placeholder={copy.bot.tokenPlaceholder}
                  value={botToken}
                  error={Boolean(errors.botToken)}
                  errorMessage={errors.botToken}
                  reserveFeedbackSpace
                  onChange={(e) => {
                    setBotToken(e.target.value)
                    setBotConnected(false)
                    setBotUsername("")
                    clearError("botToken")
                  }}
                />

                {botToken.trim() && !botConnected ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="lg"
                    className="w-full"
                    loading={{ isLoading: botVerifying }}
                    onClick={() => void handleConnectBotToken()}
                  >
                    {copy.bot.connectAction}
                  </Button>
                ) : null}

                <div className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4">
                  <BotFatherDeeplinkPanel
                    isKm={isKm}
                    variant="embedded"
                    showCommandHint={false}
                  />
                  <Separator />
                  <div className="flex flex-col gap-2">
                    <span
                      className={cn(
                        "text-body-small-medium text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {copy.bot.guideTitle}
                    </span>
                    <ol
                      className={cn(
                        "list-decimal space-y-1.5 pl-4 text-body-small-regular text-text-secondary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      <li>
                        {copy.bot.guideOpenPrefix}
                        <a
                          href={BOTFATHER_DEEPLINK}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-body-small-medium text-text-primary underline underline-offset-4 hover:text-brand-text"
                        >
                          @BotFather
                        </a>
                        {copy.bot.guideOpenSuffix}
                      </li>
                      <li>
                        {isKm ? (
                          <>
                            ផ្ញើ{" "}
                            <code className="rounded-sm bg-bg-tertiary px-1 py-0.5 text-body-mini-medium text-text-primary">
                              /newbot
                            </code>{" "}
                            ឬ{" "}
                            <code className="rounded-sm bg-bg-tertiary px-1 py-0.5 text-body-mini-medium text-text-primary">
                              /mybots
                            </code>{" "}
                            រួចជ្រើសរើសបូតរបស់អ្នក។
                          </>
                        ) : (
                          <>
                            Send{" "}
                            <code className="rounded-sm bg-bg-tertiary px-1 py-0.5 text-body-mini-medium text-text-primary">
                              /newbot
                            </code>{" "}
                            (or{" "}
                            <code className="rounded-sm bg-bg-tertiary px-1 py-0.5 text-body-mini-medium text-text-primary">
                              /mybots
                            </code>
                            ) and pick your bot.
                          </>
                        )}
                      </li>
                      <li>{copy.bot.guideCopyStep}</li>
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div
          role="progressbar"
          aria-label="Onboarding steps"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={progressValue}
          className="mt-8 flex items-center justify-center gap-2 md:mt-10"
        >
          {ONBOARDING_STEPS.map((stepId, idx) => {
            const isActive =
              activeStep === "password" ? idx === 0 : idx === stepIndex
            const isDone = activeStep !== "password" && idx < stepIndex
            const clickable =
              !passwordRequired &&
              (idx <= stepIndex || (activeStep === "store" && idx === 1))
            return (
              <button
                key={stepId}
                type="button"
                disabled={!clickable || isBusy}
                aria-label={stepLabels[stepId]}
                onClick={() => handleStepSelect(stepId)}
                className={cn(
                  "flex h-5 touch-manipulation select-none items-center",
                  clickable && !isBusy ? "cursor-pointer" : "cursor-default"
                )}
              >
                <span
                  className={cn(
                    "h-1 w-12 rounded-full transition-colors duration-150 ease-out sm:w-16 motion-reduce:transition-none",
                    isActive
                      ? "bg-text-primary"
                      : isDone
                        ? "bg-text-tertiary"
                        : "bg-border-gray"
                  )}
                />
              </button>
            )
          })}
        </div>

        <div className="mt-6 hidden lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-16">
          <div className="flex items-center justify-start">
            {stepIndex > 0 ? (
              <Button
                type="button"
                mode="ghost"
                size="icon"
                disabled={isBusy}
                aria-label={copy.common.back}
                onClick={goBack}
              >
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
              </Button>
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-3">
            {canSkip ? (
              <Button
                type="button"
                mode="ghost"
                disabled={isBusy}
                className="text-text-secondary"
                onClick={handleSkipAction}
              >
                {copy.common.skip}
              </Button>
            ) : null}
            <Button
              type="button"
              mode="primary"
              size="lg"
              loading={{ isLoading: isBusy }}
              onClick={handlePrimaryAction}
            >
              {primaryLabel}
            </Button>
          </div>
        </div>
      </main>

      <footer className="sticky bottom-0 z-10 bg-bg-canvas px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 lg:hidden">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-1.5">
          <Button
            type="button"
            mode="primary"
            size="lg"
            className="w-full"
            loading={{ isLoading: isBusy }}
            onClick={handlePrimaryAction}
          >
            {primaryLabel}
          </Button>
          {canSkip ? (
            <Button
              type="button"
              mode="ghost"
              disabled={isBusy}
              className="w-full text-text-secondary"
              onClick={handleSkipAction}
            >
              {copy.common.skip}
            </Button>
          ) : null}
        </div>
      </footer>
    </div>
  )
}
