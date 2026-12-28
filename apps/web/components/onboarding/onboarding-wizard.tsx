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
import {
  RiArrowLeftLine,
  RiDownloadLine,
  RiExternalLinkLine,
  RiCalendarLine,
  RiLayoutGridLine,
  RiRestaurantLine,
  RiSmartphoneLine,
  RiSparklingLine,
  RiStore2Line,
  RiTShirtLine,
  RiVipDiamondLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Input } from "@workspace/ui/components/base/input/input"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LinkButton } from "@workspace/ui/components/base/buttons/link-button"
import { RadioCard } from "@workspace/ui/components/base/radio/radio-card"
import { RadioGroup } from "@workspace/ui/components/base/radio/radio"
import { cx } from "@workspace/ui/utils/cx"
import { AuthCodeField } from "@/components/auth/auth-code-field"
import { toast } from "@/lib/toast"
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
import { ButtonNextLink } from "@/components/ui/links"
import { StepSwap, type StepSwapDirection } from "@/components/ui/step-swap"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

type FlowStepId = Exclude<OnboardingStepId, "password">

const STEP_ORDER: Record<OnboardingStepId, number> = {
  password: 0,
  store: 1,
  business_type: 2,
  bot: 3,
}

const ONBOARDING_STEPS: readonly FlowStepId[] = [
  "store",
  "business_type",
  "bot",
]

const BUSINESS_TYPE_ICONS: Record<BusinessChoiceId, RemixiconComponentType> = {
  clothing_fashion: RiTShirtLine,
  electronics_gadgets: RiSmartphoneLine,
  accessories_jewelry: RiVipDiamondLine,
  food_beverage: RiRestaurantLine,
  beauty_skincare: RiSparklingLine,
  digital_goods: RiDownloadLine,
  services_bookings: RiCalendarLine,
  general_retail: RiStore2Line,
  other: RiLayoutGridLine,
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
  const [stepDirection, setStepDirection] =
    React.useState<StepSwapDirection>(1)
  const [passwordSubDirection, setPasswordSubDirection] =
    React.useState<StepSwapDirection>(1)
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

  const goToStep = React.useCallback(
    (next: OnboardingStepId, explicitDirection?: StepSwapDirection) => {
      setStepDirection(
        explicitDirection ??
          (STEP_ORDER[next] >= STEP_ORDER[activeStep] ? 1 : -1)
      )
      setActiveStep(next)
    },
    [activeStep]
  )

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
        toast.warning(created.message)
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
          setPasswordSubDirection(1)
          setEmailBound(true)
          setBindToken(null)
          if (res.email) setAccountEmail(res.email)
          setErrors({})
          toast.success("Email verified")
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
        setPasswordSubDirection(1)
        setBindToken(res.verificationToken)
        setAccountEmail(res.email)
        setBindCode("")
        setBindCooldown(res.resendCooldownSeconds)
        setErrors({})
        toast.success("Verification code sent")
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
        toast.warning(res.message)
        return
      }
      setPasswordRequired(false)
      setErrors({})
      goToStep("store", 1)
      toast.success("Password saved")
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
    goToStep("business_type", 1)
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
          toast.warning(res.message)
          return
        }
      } finally {
        setSubmitting(false)
      }
    }
    setErrors({})
    goToStep("bot", 1)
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
        toast.error("Could not connect Telegram bot", {
          description: res.message,
        })
        return false
      }
      const resolved = normalizeHandle(res.data.botUsername) || botUsername
      setBotUsername(resolved)
      setBotConnected(true)
      clearError("botToken")
      toast.success(`Connected ${resolved || "Telegram bot"}`)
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
    if (prev) goToStep(prev, -1)
  }

  const handleStepSelect = (target: FlowStepId) => {
    if (isBusy || passwordRequired) return
    const targetIdx = ONBOARDING_STEPS.indexOf(target)
    if (targetIdx <= stepIndex) {
      goToStep(target, targetIdx < stepIndex ? -1 : 1)
      return
    }
    if (activeStep === "store" && targetIdx > 0) {
      if (!storeName.trim()) {
        setErrors({ storeName: copy.store.errors.storeNameRequired })
        return
      }
      if (target === "business_type") {
        setErrors({})
        goToStep("business_type", 1)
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

  const canSkip = activeStep === "business_type" || activeStep === "bot"

  const stepLabels: Record<FlowStepId, string> = {
    store: copy.store.stepLabel,
    business_type: copy.businessType.stepLabel,
    bot: copy.bot.stepLabel,
  }

  if (completed) {
    return (
      <div className="flex min-h-dvh flex-col bg-background-full text-text-primary">
        <main
          aria-label="Store onboarding"
          className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 py-8 text-center sm:py-12"
        >
          <div className="page-fade-in flex w-full flex-col items-center gap-3 sm:gap-4">
            <OnboardingIllustration
              kind="ready"
              className="size-40 sm:size-48"
            />
            <h1
              className={cx(
                "text-display-4-medium text-text-primary sm:text-display-3-medium",
                isKm && "leading-relaxed sm:leading-relaxed"
              )}
            >
              {copy.ready.title}
            </h1>
            <p
              className={cx(
                "max-w-full text-body-regular wrap-anywhere text-text-secondary",
                isKm && "leading-relaxed"
              )}
            >
              {storeName.trim() || copy.store.storeNamePlaceholder} ·{" "}
              {selectedBusinessLabel} · {currency}
            </p>
            <div className="mt-1 inline-flex items-center gap-2 text-body-regular text-text-tertiary">
              <Spinner size="sm" />
              <span>{copy.ready.redirecting}</span>
            </div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background-full text-text-primary">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 pt-6 pb-2 sm:px-8 lg:pt-8">
        <div className="flex min-w-0 items-center gap-2">
          {stepIndex > 0 ? (
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiArrowLeftLine}
              type="button"
              disabled={isBusy}
              onClick={goBack}
              className="lg:hidden"
            >
              {copy.common.back}
            </Button>
          ) : null}
          {initialStores.length > 0 ? (
            <ButtonNextLink
              variant="secondary"
              size="small"
              leadingIcon={RiArrowLeftLine}
              href="/dashboard"
              className={cx(stepIndex > 0 && "hidden lg:inline-flex")}
            >
              {copy.common.backToDashboard}
            </ButtonNextLink>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {initialStores.length === 0 ? (
            <LoadingButton
              variant="secondary"
              size="small"
              isLoading={loggingOut}
              type="button"
              onClick={() => void handleLogout()}
            >
              {copy.common.logout}
            </LoadingButton>
          ) : null}
          <Select
            aria-label="Language"
            size="sm"
            selectedKey={locale}
            onSelectionChange={(key) => {
              const v = String(key)
              setLocale(v as Locale)
            }}
          >
            <SelectItem id="en">English</SelectItem>
            <SelectItem id="km">ភាសាខ្មែរ</SelectItem>
          </Select>
        </div>
      </header>

      <main
        aria-label="Store onboarding"
        className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-start overflow-x-clip px-5 pt-4 pb-24 sm:px-8 lg:max-w-4xl lg:justify-center lg:py-12"
      >
        <StepSwap
          activeKey={activeStep}
          direction={stepDirection}
          variant="step"
        >
          {activeStep === "password" && passwordRequired ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void handlePasswordSubmit()
              }}
              className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16"
            >
              {/* The visible button sits outside the form. This lets Enter submit. */}
              <input type="submit" hidden />
              <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-start lg:gap-8">
                <h1
                  className={cx(
                    "max-w-xs min-w-0 flex-1 text-display-4-medium text-text-primary sm:text-display-3-medium lg:flex-none",
                    isKm && "leading-relaxed sm:leading-relaxed"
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
                  className="size-24 sm:size-32 lg:size-56"
                />
              </div>

              <StepSwap
                activeKey={
                  !emailBound
                    ? bindToken
                      ? "verify"
                      : "email"
                    : "set-password"
                }
                direction={passwordSubDirection}
                variant="step"
                className="flex flex-col gap-5"
              >
                {!emailBound ? (
                  !bindToken ? (
                    <Input
                      label={copy.password.emailLabel}
                      type="email"
                      placeholder={copy.password.emailPlaceholder}
                      value={accountEmail}
                      errorMessage={errors.email}
                      onChange={(value) => {
                        setAccountEmail(value)
                        clearError("email")
                      }}
                      isInvalid={Boolean(errors.email)}
                      validationBehavior="aria"
                    />
                  ) : (
                    <div className="flex flex-col gap-4">
                      <AuthCodeField
                        label={copy.password.codeLabel}
                        value={bindCode}
                        onChange={(value) => {
                          setBindCode(value)
                          clearError("bindCode")
                        }}
                        errorMessage={errors.bindCode}
                        align="start"
                      />
                      <div className="flex items-center gap-3">
                        <Button
                          variant="secondary"
                          size="small"
                          type="button"
                          disabled={bindCooldown > 0 || submitting}
                          onClick={async () => {
                            if (!bindToken) return
                            const res = await resendBindEmailAction({
                              verificationToken: bindToken,
                            })
                            if (res.ok) {
                              setBindCooldown(res.resendCooldownSeconds)
                              toast.success("New code sent")
                            }
                          }}
                        >
                          {bindCooldown > 0
                            ? `${copy.password.resendCode} (${bindCooldown}s)`
                            : copy.password.resendCode}
                        </Button>
                        <Button
                          variant="secondary"
                          size="small"
                          type="button"
                          onClick={() => {
                            setPasswordSubDirection(-1)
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
                  <div className="flex flex-col gap-5">
                    <Input
                      label={copy.password.passwordLabel}
                      type="password"
                      value={password}
                      hint={copy.password.passwordHint}
                      errorMessage={errors.password}
                      onChange={(value) => {
                        setPassword(value)
                        clearError("password")
                      }}
                      isInvalid={Boolean(errors.password)}
                      validationBehavior="aria"
                    />
                    <Input
                      label={copy.password.confirmPasswordLabel}
                      type="password"
                      value={confirmPassword}
                      errorMessage={errors.confirmPassword}
                      onChange={(value) => {
                        setConfirmPassword(value)
                        clearError("confirmPassword")
                      }}
                      isInvalid={Boolean(errors.confirmPassword)}
                      validationBehavior="aria"
                    />
                  </div>
                )}
              </StepSwap>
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
              {/* The visible button sits outside the form. This lets Enter submit. */}
              <input type="submit" hidden />
              <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-start lg:gap-8">
                <h1
                  className={cx(
                    "max-w-xs min-w-0 flex-1 text-display-4-medium text-text-primary sm:text-display-3-medium lg:flex-none",
                    isKm && "leading-relaxed sm:leading-relaxed"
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
                  className="size-24 sm:size-32 lg:size-56"
                />
              </div>

              <div className="flex flex-col gap-5">
                <Input
                  label={copy.store.storeNameLabel}
                  placeholder={copy.store.storeNamePlaceholder}
                  maxLength={80}
                  value={storeName}
                  hint={`${copy.store.slugPrefix}${previewSlug || "my-store"}`}
                  errorMessage={errors.storeName}
                  onChange={(value) => {
                    setStoreName(value)
                    clearError("storeName")
                  }}
                  isInvalid={Boolean(errors.storeName)}
                  validationBehavior="aria"
                />

                <Select
                  label={copy.store.currencyLabel}
                  className="w-full"
                  selectedKey={currency}
                  onSelectionChange={(key) => {
                    const v = String(key)
                    setCurrency(v as Currency)
                  }}
                >
                  <SelectItem id="USD">USD ($)</SelectItem>
                  <SelectItem id="KHR">KHR (៛)</SelectItem>
                </Select>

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
              <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-start lg:gap-8">
                <h1
                  className={cx(
                    "max-w-xs min-w-0 flex-1 text-display-4-medium text-text-primary sm:text-display-3-medium lg:flex-none",
                    isKm && "leading-relaxed sm:leading-relaxed"
                  )}
                >
                  {copy.businessType.headingLine1}
                  <br />
                  {copy.businessType.headingLine2}
                </h1>
                <OnboardingIllustration
                  kind="business_type"
                  className="size-24 sm:size-32 lg:size-56"
                />
              </div>

              <RadioGroup
                aria-label={copy.businessType.selectOne}
                value={businessChoice}
                onChange={(value) =>
                  setBusinessChoice(value as BusinessChoiceId)
                }
                className="grid grid-cols-2 content-start gap-2.5"
              >
                {businessOptions.map((opt) => {
                  const Icon = BUSINESS_TYPE_ICONS[opt.id]
                  return (
                    <RadioCard
                      key={opt.id}
                      value={opt.id}
                      className={cx(
                        "items-start",
                        opt.id === "other" && "col-span-2"
                      )}
                      title={
                        <span className="flex flex-col gap-2 whitespace-normal">
                          <Icon
                            aria-hidden
                            className="size-5 text-text-secondary"
                          />
                          <span className={cx(isKm && "leading-relaxed")}>
                            {opt.label}
                          </span>
                        </span>
                      }
                    />
                  )
                })}
              </RadioGroup>
            </div>
          ) : null}

          {activeStep === "bot" ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
              <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-start lg:gap-8">
                <h1
                  className={cx(
                    "max-w-xs min-w-0 flex-1 text-display-4-medium text-text-primary sm:text-display-3-medium lg:flex-none",
                    isKm && "leading-relaxed sm:leading-relaxed"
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
                  className="size-24 sm:size-32 lg:size-56"
                />
              </div>

              <div className="flex flex-col gap-5">
                <Input
                  label={copy.bot.tokenLabel}
                  type="password"
                  maxLength={256}
                  placeholder={copy.bot.tokenPlaceholder}
                  value={botToken}
                  errorMessage={errors.botToken}
                  onChange={(value) => {
                    setBotToken(value)
                    setBotConnected(false)
                    setBotUsername("")
                    clearError("botToken")
                  }}
                  hint={
                    botConnected ? (
                      <Chip
                        variant="caption"
                        color="lime"
                        title={botUsername || copy.bot.connectedBadge}
                        className="max-w-44 truncate"
                      >
                        {botUsername || copy.bot.connectedBadge}
                      </Chip>
                    ) : (
                      <a
                        href={BOTFATHER_DEEPLINK}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-6 items-center gap-1 rounded-sm px-1 text-body-2-regular text-text-secondary underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none"
                      >
                        <span>@BotFather</span>
                        <RiExternalLinkLine
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                        <span className="sr-only">
                          {copy.bot.opensInNewTab}
                        </span>
                      </a>
                    )
                  }
                  isInvalid={Boolean(errors.botToken)}
                  validationBehavior="aria"
                />

                {botToken.trim() && !botConnected ? (
                  <LoadingButton
                    variant="secondary"
                    isLoading={botVerifying}
                    type="button"
                    onClick={() => void handleConnectBotToken()}
                    className="w-full"
                  >
                    {copy.bot.connectAction}
                  </LoadingButton>
                ) : null}

                <div className="flex flex-col gap-3 rounded-2xl bg-background-secondary-default p-4">
                  <BotFatherDeeplinkPanel
                    isKm={isKm}
                    variant="embedded"
                    showCommandHint={false}
                  />
                  <div
                    role="separator"
                    className="h-px w-full shrink-0 bg-separator-border"
                  />
                  <div className="flex flex-col gap-2">
                    <span
                      className={cx(
                        "text-body-medium text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {copy.bot.guideTitle}
                    </span>
                    <ol
                      className={cx(
                        "list-decimal space-y-1.5 pl-4 text-body-regular text-text-secondary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      <li>
                        {copy.bot.guideOpenPrefix}
                        <LinkButton
                          href={BOTFATHER_DEEPLINK}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          @BotFather
                        </LinkButton>
                        {copy.bot.guideOpenSuffix}
                      </li>
                      <li>
                        {isKm ? (
                          <>
                            ផ្ញើ{" "}
                            <code className="rounded-sm bg-background-tertiary-default px-1 py-0.5 text-body-2-medium text-text-primary">
                              /newbot
                            </code>{" "}
                            ឬ{" "}
                            <code className="rounded-sm bg-background-tertiary-default px-1 py-0.5 text-body-2-medium text-text-primary">
                              /mybots
                            </code>{" "}
                            រួចជ្រើសរើសបូតរបស់អ្នក។
                          </>
                        ) : (
                          <>
                            Send{" "}
                            <code className="rounded-sm bg-background-tertiary-default px-1 py-0.5 text-body-2-medium text-text-primary">
                              /newbot
                            </code>{" "}
                            (or{" "}
                            <code className="rounded-sm bg-background-tertiary-default px-1 py-0.5 text-body-2-medium text-text-primary">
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
        </StepSwap>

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
                className={cx(
                  "flex h-5 touch-manipulation items-center select-none",
                  clickable && !isBusy ? "cursor-pointer" : "cursor-default"
                )}
              >
                <span
                  className={cx(
                    "h-1 w-12 rounded-full transition-colors duration-150 ease-out motion-reduce:transition-none sm:w-16",
                    isActive
                      ? "bg-text-primary"
                      : isDone
                        ? "bg-text-tertiary"
                        : "bg-separator-border"
                  )}
                />
              </button>
            )
          })}
        </div>

        <div className="mt-6 hidden lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-16">
          <div className="flex items-center justify-start">
            {stepIndex > 0 ? (
              <IconButton
                icon={RiArrowLeftLine}
                type="button"
                disabled={isBusy}
                aria-label={copy.common.back}
                onClick={goBack}
              />
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-3">
            {canSkip ? (
              <Button
                variant="secondary"
                size="small"
                type="button"
                disabled={isBusy}
                onClick={handleSkipAction}
              >
                {copy.common.skip}
              </Button>
            ) : null}
            <LoadingButton
              isLoading={isBusy}
              type="button"
              onClick={handlePrimaryAction}
            >
              {primaryLabel}
            </LoadingButton>
          </div>
        </div>
      </main>

      <footer className="sticky bottom-0 z-10 bg-background-full px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 lg:hidden">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-1.5">
          <LoadingButton
            isLoading={isBusy}
            type="button"
            onClick={handlePrimaryAction}
            className="w-full"
          >
            {primaryLabel}
          </LoadingButton>
          {canSkip ? (
            <Button
              variant="secondary"
              size="small"
              type="button"
              disabled={isBusy}
              onClick={handleSkipAction}
              className="w-full"
            >
              {copy.common.skip}
            </Button>
          ) : null}
        </div>
      </footer>
    </div>
  )
}
