"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BUSINESS_TYPE_LIST,
  buildPresetBotUiConfig,
  getBusinessPreset,
  type BotMenuItem,
  type BusinessType,
  type SubscriptionBillingCycle,
  type SubscriptionPlanCode,
  type SubscriptionPlanDto,
} from "@hangbong/contracts"
import {
  ArrowLeftIcon,
  BellIcon,
  GlobeIcon,
  HeadphonesIcon,
  LanguagesIcon,
  Link2Icon,
  MessageSquareTextIcon,
  PackageIcon,
  QrCodeIcon,
  ShoppingBagIcon,
  SmartphoneIcon,
  UserIcon,
} from "lucide-react"
import { REGEXP_ONLY_DIGITS } from "input-otp"

import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/ui/field"
import { Input } from "@workspace/ui/components/ui/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/ui/input-otp"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  BOT_FEATURE_OPTIONS,
  ONBOARDING_COPY,
  type BusinessChoiceId,
  type PlatformChoiceId,
} from "@/components/onboarding/onboarding-copy"
import { OnboardingShell } from "@/components/onboarding/onboarding-shell"
import { OnboardingStepPlans } from "@/components/onboarding/onboarding-step-plans"
import {
  useConnectStoreBot,
  useCreateStore,
  useUpdateStoreBasics,
} from "@/hooks"
import { getStoreBillingOverview } from "@/lib/api/billing"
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

const FIVE_STEPS: readonly OnboardingStepId[] = [
  "platform",
  "store",
  "business_type",
  "bot",
  "plans",
]

const BOT_FEATURE_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  catalog: ShoppingBagIcon,
  miniapp: SmartphoneIcon,
  orders: PackageIcon,
  support: HeadphonesIcon,
  reply: MessageSquareTextIcon,
  url: Link2Icon,
  profile: UserIcon,
  language: LanguagesIcon,
  khqr_checkout: QrCodeIcon,
  order_alerts: BellIcon,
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
  if (raw === "platform" || raw === "store" || raw === "business_type" || raw === "bot" || raw === "plans" || raw === "password") {
    return raw
  }
  if (raw === "basics") return "store"
  if (raw === "connect" || raw === "khqr") return "bot"
  return null
}

function buildSelectedPersistentMenu(
  selectedFeatureIds: readonly string[]
): BotMenuItem[] {
  const items: BotMenuItem[] = []
  for (const option of BOT_FEATURE_OPTIONS) {
    if (!option.action || !selectedFeatureIds.includes(option.id)) continue
    if (items.length >= 8) break
    if (option.action === "reply") {
      items.push({
        label: option.menuLabel,
        action: "reply",
        span: "half",
        replyText: "We are open daily from 8:00 AM to 8:00 PM.",
      })
    } else if (option.action === "url") {
      items.push({
        label: option.menuLabel,
        action: "url",
        span: "half",
        url: "https://maps.google.com",
      })
    } else {
      items.push({
        label: option.menuLabel,
        action: option.action,
        span: items.length === 0 ? "full" : "half",
      })
    }
  }
  return items.length > 0
    ? items
    : [{ label: "Browse products", action: "catalog", span: "full" }]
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
    () => (storeParam ? initialStores.find((s) => s.id === storeParam) : undefined),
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
    return "platform"
  }, [existingStore, requiresPasswordSetup, stepParam])

  const [activeStep, setActiveStep] = React.useState<OnboardingStepId>(initialStep)
  const [submitting, setSubmitting] = React.useState(false)
  const [loggingOut, setLoggingOut] = React.useState(false)
  const [errors, setErrors] = React.useState<Record<string, string>>({})

  // OAuth password setup state
  const [accountEmail, setAccountEmail] = React.useState(initialUser?.email ?? "")
  const [emailBound, setEmailBound] = React.useState(Boolean(initialUser?.email))
  const [bindToken, setBindToken] = React.useState<string | null>(null)
  const [bindCode, setBindCode] = React.useState("")
  const [bindCooldown, setBindCooldown] = React.useState(0)
  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")

  // Step 1: Platform choice
  const [platformChoice, setPlatformChoice] =
    React.useState<PlatformChoiceId>("telegram_chat_shop")

  // Step 2: Setup store (Profile form)
  const [storeName, setStoreName] = React.useState(existingStore?.name ?? "")
  const [currency, setCurrency] = React.useState<Currency>(
    existingStore?.currency ?? "USD"
  )
  const [slug, setSlug] = React.useState(existingStore?.slug ?? "")
  const [slugEdited, setSlugEdited] = React.useState(Boolean(existingStore))
  const [location, setLocation] = React.useState(existingStore?.location ?? "")
  const [seedCategories, setSeedCategories] = React.useState(true)

  // Step 3: Business type (9 single-choice radio options)
  const [businessChoice, setBusinessChoice] = React.useState<BusinessChoiceId>(
    existingStore?.businessType ?? "clothing_fashion"
  )

  // Step 4: Setup bot (10 compact multi-select options + optional token)
  const [selectedBotFeatures, setSelectedBotFeatures] = React.useState<string[]>(
    ["catalog", "miniapp", "orders", "support", "language", "khqr_checkout"]
  )
  const [botToken, setBotToken] = React.useState("")
  const [botConnected, setBotConnected] = React.useState(
    existingStore?.botConnected ?? false
  )
  const [botUsername, setBotUsername] = React.useState(
    existingStore?.botUsername ?? ""
  )
  const [botVerifying, setBotVerifying] = React.useState(false)

  // Step 5: Live subscription plans
  const [livePlans, setLivePlans] = React.useState<SubscriptionPlanDto[] | undefined>(
    undefined
  )

  const createStoreMutation = useCreateStore()
  const updateStoreBasicsMutation = useUpdateStoreBasics()
  const connectBotMutation = useConnectStoreBot()

  const copy = ONBOARDING_COPY[locale]
  const isKm = locale === "km"
  const isBusy = submitting || botVerifying

  React.useEffect(() => {
    if (bindCooldown <= 0) return
    const timer = window.setInterval(() => {
      setBindCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [bindCooldown])

  React.useEffect(() => {
    if (activeStep !== "plans" || !createdStoreId) return
    let active = true
    void getStoreBillingOverview(createdStoreId).then((res) => {
      if (active && res.ok && res.data.plans.length >= 3) {
        setLivePlans(res.data.plans)
      }
    })
    return () => {
      active = false
    }
  }, [activeStep, createdStoreId])

  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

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

  const resolvedBusinessType: BusinessType =
    businessChoice === "other" ? "general_retail" : businessChoice

  const ensureStoreCreated = async (overrideBusinessType?: BusinessType): Promise<string | null> => {
    if (createdStoreId) return createdStoreId
    const chosenType = overrideBusinessType ?? resolvedBusinessType
    const preset = getBusinessPreset(chosenType)
    const cleanName = storeName.trim() || "My Store"
    setSubmitting(true)
    try {
      const created = await createStoreMutation.mutate({
        name: cleanName,
        slug: slugEdited && isValidSlug(slug) ? slug.trim() : undefined,
        location: location.trim() || "Phnom Penh",
        currency,
        businessType: chosenType,
        seedCategories,
        starterCategories: seedCategories
          ? preset.starterCategories.map((c) => c.name)
          : [],
      })
      if (!created.ok) {
        setErrors((prev) => ({ ...prev, form: created.message }))
        toast.warning({ heading: created.message })
        return null
      }
      setCreatedStoreId(created.data.id)
      setSlug(created.data.slug)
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
      setActiveStep("platform")
      toast.success({ heading: "Password saved" })
    } finally {
      setSubmitting(false)
    }
  }

  const handleStep2Continue = () => {
    const nextErrors: Record<string, string> = {}
    if (!storeName.trim()) {
      nextErrors.storeName = copy.store.errors.storeNameRequired
    }
    if (slugEdited && slug.trim() && !isValidSlug(slug)) {
      nextErrors.slug = copy.store.errors.slugInvalid
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }
    setErrors({})
    setActiveStep("business_type")
  }

  const handleStep3Proceed = async (skipped: boolean) => {
    if (isBusy) return
    const nextType: BusinessType = skipped
      ? "general_retail"
      : resolvedBusinessType
    const storeId = await ensureStoreCreated(nextType)
    if (!storeId) return
    if (existingStore) {
      await updateStoreBasicsMutation.mutate({
        storeId,
        patch: { businessType: nextType },
      })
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

  const handleStep4Proceed = async (skipped: boolean) => {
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
        const baseBotCfg = buildPresetBotUiConfig(
          storeName.trim() || "My Store",
          resolvedBusinessType
        )
        const nextMenu = buildSelectedPersistentMenu(selectedBotFeatures)
        await updateBotUi(storeId, {
          ...baseBotCfg,
          persistentMenu: nextMenu,
        })
      } finally {
        setSubmitting(false)
      }
    } else {
      await updateStoreBasicsMutation.mutate({
        storeId,
        patch: { onboardingMeta: { skippedSteps: ["bot"] } },
      })
    }

    setErrors({})
    setActiveStep("plans")
  }

  const finishOnboarding = (destination: string) => {
    if (createdStoreId) {
      setActiveStoreCookie(createdStoreId)
    }
    router.push(destination)
    router.refresh()
  }

  const handleSelectPlan = (
    planCode: SubscriptionPlanCode,
    cycle: SubscriptionBillingCycle
  ) => {
    if (planCode === "free") {
      finishOnboarding("/dashboard")
      return
    }
    finishOnboarding(
      `/settings/billing?plan=${encodeURIComponent(planCode)}&cycle=${encodeURIComponent(cycle)}`
    )
  }

  const toggleBotFeature = (id: string) => {
    setSelectedBotFeatures((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const stepNumber =
    activeStep === "password"
      ? 1
      : Math.max(1, FIVE_STEPS.indexOf(activeStep) + 1)

  const layoutMode =
    activeStep === "platform" || activeStep === "plans" ? "wide" : "split"

  const languageDropdown = (
    <Dropdown.Root>
      <Dropdown.Trigger
        buttonWithChevron
        mode="ghost"
        aria-label="Language"
        className="text-text-secondary"
      >
        <GlobeIcon aria-hidden="true" className="size-4" />
        <span>{locale === "km" ? "ភាសាខ្មែរ" : "English"}</span>
      </Dropdown.Trigger>
      <Dropdown.Content align="start" size={180}>
        <Dropdown.RadioGroup
          value={locale}
          onValueChange={(v) => setLocale(v as Locale)}
        >
          <Dropdown.RadioItem value="en">English</Dropdown.RadioItem>
          <Dropdown.RadioItem value="km">ភាសាខ្មែរ</Dropdown.RadioItem>
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Root>
  )

  const backHref = initialStores.length > 0 ? "/dashboard" : undefined

  return (
    <OnboardingShell
      mainLabel="Store onboarding"
      layout={layoutMode}
      stepNumber={stepNumber}
      totalSteps={5}
      backHref={backHref}
      backLabel={copy.common.backToDashboard}
      footerLeft={activeStep === "platform" ? languageDropdown : null}
      footerRight={
        activeStep === "platform" ? (
          <Button
            type="button"
            mode="ghost"
            loading={{ isLoading: loggingOut }}
            onClick={() => void handleLogout()}
            className="text-text-tertiary"
          >
            {copy.common.logout}
          </Button>
        ) : null
      }
    >
      {/* OAuth Password Gate (when required for passwordless new accounts) */}
      {activeStep === "password" && passwordRequired ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void handlePasswordSubmit()
          }}
          className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16"
        >
          <div className="flex flex-col justify-between gap-8">
            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-regular text-text-secondary">
                {copy.password.lead}
              </span>
              <h1
                className={cn(
                  "text-title-small-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {copy.password.headingLine1}
                <br />
                {copy.password.headingLine2}
              </h1>
            </div>
          </div>

          <div className="flex flex-col gap-5">
            {!emailBound ? (
              !bindToken ? (
                <Input
                  label={copy.password.emailLabel}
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

            <div className="pt-2">
              <Button
                type="submit"
                mode="primary"
                loading={{ isLoading: submitting }}
              >
                {!emailBound
                  ? bindToken
                    ? copy.password.verifyEmail
                    : copy.password.sendCode
                  : copy.password.saveAction}
              </Button>
            </div>
          </div>
        </form>
      ) : null}

      {/* Step 1: Platform Choice (Single Wide Container) */}
      {activeStep === "platform" ? (
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h1
              className={cn(
                "text-title-small-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {copy.platform.heading}
            </h1>
            <p
              className={cn(
                "max-w-xs text-body-small-regular text-text-secondary sm:text-end",
                isKm && "leading-relaxed"
              )}
            >
              {copy.platform.note}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {(
              [
                {
                  id: "telegram_chat_shop" as const,
                  title: copy.platform.telegramTitle,
                  description: copy.platform.telegramDescription,
                  icon: SmartphoneIcon,
                },
                {
                  id: "storefront_pos" as const,
                  title: copy.platform.storefrontTitle,
                  description: copy.platform.storefrontDescription,
                  icon: ShoppingBagIcon,
                },
              ] as const
            ).map((option) => {
              const Icon = option.icon
              const isSelected = platformChoice === option.id
              return (
                <div key={option.id} className="flex flex-col gap-3">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setPlatformChoice(option.id)}
                    className={cn(
                      "group relative flex h-64 w-full cursor-pointer flex-col items-center justify-between overflow-hidden rounded-2xl border bg-bg-primary px-6 pt-7 text-center transition-colors duration-150 ease-out motion-reduce:transition-none",
                      isSelected
                        ? "border-fill-secondary ring-2 ring-fill-secondary/15"
                        : "border-border-gray hover:border-text-tertiary"
                    )}
                  >
                    <span
                      className={cn(
                        "text-body-regular-medium text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {option.title}
                    </span>

                    {/* Bottom-cropped geometric dome shape (pure semantic tokens, zero gradients) */}
                    <div
                      aria-hidden="true"
                      className={cn(
                        "flex h-40 w-56 translate-y-6 flex-col items-center justify-start rounded-t-full border border-b-0 pt-9 transition-colors duration-150 ease-out motion-reduce:transition-none",
                        isSelected
                          ? "border-fill-secondary/30 bg-control-selected"
                          : "border-border-gray bg-bg-secondary group-hover:bg-control-hover"
                      )}
                    >
                      <Icon className="size-6 text-text-primary" />
                      <div className="mt-4 flex w-28 flex-col gap-2">
                        <span className="h-2 w-full rounded-full bg-border-gray" />
                        <span className="mx-auto h-2 w-20 rounded-full bg-border-gray" />
                      </div>
                    </div>
                  </button>

                  <p
                    className={cn(
                      "px-1 text-body-small-regular text-text-secondary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {option.description}
                  </p>
                </div>
              )
            })}
          </div>

          {/* Single right-aligned Continue button under the right card */}
          <div className="flex justify-end">
            <Button
              type="button"
              mode="primary"
              onClick={() => setActiveStep("store")}
            >
              {copy.common.continue}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Step 2: Setup store (Two-Column Split — Profile Form) */}
      {activeStep === "store" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleStep2Continue()
          }}
          className="flex flex-col gap-8"
        >
          <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16">
            <div className="flex flex-col justify-between">
              <h1
                className={cn(
                  "text-title-small-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {copy.store.headingLine1}
                <br />
                <span className="text-text-secondary">
                  {copy.store.headingLine2}
                </span>
              </h1>
            </div>

            <div className="flex flex-col gap-5">
              <Input
                label={copy.store.storeNameLabel}
                placeholder={copy.store.storeNamePlaceholder}
                maxLength={80}
                value={storeName}
                error={Boolean(errors.storeName)}
                errorMessage={errors.storeName}
                reserveFeedbackSpace
                onChange={(e) => {
                  const val = e.target.value
                  setStoreName(val)
                  clearError("storeName")
                  if (!slugEdited) {
                    setSlug(val.trim() ? slugifyStoreName(val) : "")
                  }
                }}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                        <Dropdown.RadioItem value="USD">USD ($)</Dropdown.RadioItem>
                        <Dropdown.RadioItem value="KHR">KHR (៛)</Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    {copy.store.languageLabel}
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      mode="secondary"
                      className="w-full justify-between"
                    >
                      {locale === "km" ? "ភាសាខ្មែរ" : "English"}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" size={200}>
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
              </div>

              <Input
                label={copy.store.slugLabel}
                endLabel={
                  <span className="text-text-tertiary">
                    {copy.common.optional}
                  </span>
                }
                prefix={copy.store.slugPrefix}
                placeholder="roast-co-coffee"
                maxLength={40}
                value={slug}
                error={Boolean(errors.slug)}
                errorMessage={errors.slug}
                reserveFeedbackSpace
                onChange={(e) => {
                  const sanitized = e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9-]/g, "")
                  setSlug(sanitized)
                  setSlugEdited(sanitized.length > 0)
                  clearError("slug")
                }}
              />

              <Input
                label={copy.store.locationLabel}
                endLabel={
                  <span className="text-text-tertiary">
                    {copy.common.optional}
                  </span>
                }
                placeholder={copy.store.locationPlaceholder}
                maxLength={80}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />

              <Checkbox
                checked={seedCategories}
                onCheckedChange={(checked) =>
                  setSeedCategories(checked === true)
                }
                disablePadding
              >
                <span
                  className={cn(
                    "text-body-small-regular text-text-secondary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {copy.store.seedCategoriesLabel}
                </span>
              </Checkbox>
            </div>
          </div>

          {/* Action row: small back arrow bottom-left, left-aligned Continue under right form */}
          <div className="grid grid-cols-[auto_1fr] items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16">
            <div>
              <Button
                type="button"
                mode="ghost"
                size="icon"
                aria-label={copy.common.back}
                onClick={() => setActiveStep("platform")}
              >
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div>
              <Button type="submit" mode="primary">
                {copy.common.continue}
              </Button>
            </div>
          </div>
        </form>
      ) : null}

      {/* Step 3: Business Type (Two-Column Split — 9 Single-Line Radio Options) */}
      {activeStep === "business_type" ? (
        <div className="flex flex-col gap-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16">
            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-regular text-text-secondary">
                {copy.businessType.lead}
              </span>
              <h1
                className={cn(
                  "text-title-small-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {copy.businessType.headingLine1}
                <br />
                {copy.businessType.headingLine2}
              </h1>
            </div>

            <div className="flex flex-col gap-3">
              <span className="text-body-small-medium text-text-secondary">
                {copy.businessType.selectOne}
              </span>

              <div
                role="radiogroup"
                aria-label={copy.businessType.selectOne}
                className="flex flex-col gap-2"
              >
                {[
                  ...BUSINESS_TYPE_LIST.map((preset) => ({
                    id: preset.id as BusinessChoiceId,
                    label: preset.label,
                  })),
                  {
                    id: "other" as BusinessChoiceId,
                    label: copy.businessType.otherLabel,
                  },
                ].map((opt) => {
                  const selected = businessChoice === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setBusinessChoice(opt.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-start text-body-small-medium transition-colors duration-150 ease-out motion-reduce:transition-none",
                        selected
                          ? "border-fill-secondary bg-control-selected text-text-primary"
                          : "border-border-gray bg-bg-primary text-text-primary hover:bg-control-hover"
                      )}
                    >
                      <span className="truncate">{opt.label}</span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-full border",
                          selected
                            ? "border-fill-secondary bg-fill-secondary"
                            : "border-border-control bg-bg-primary"
                        )}
                      >
                        {selected ? (
                          <span className="size-1.5 rounded-full bg-text-inverse" />
                        ) : null}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Action row: small back arrow bottom-left, Skip + Continue left-aligned under list */}
          <div className="grid grid-cols-[auto_1fr] items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16">
            <div>
              <Button
                type="button"
                mode="ghost"
                size="icon"
                disabled={isBusy}
                aria-label={copy.common.back}
                onClick={() => setActiveStep("store")}
              >
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                mode="primary"
                loading={{ isLoading: submitting }}
                onClick={() => void handleStep3Proceed(false)}
              >
                {copy.common.continue}
              </Button>
              <Button
                type="button"
                mode="ghost"
                disabled={isBusy}
                onClick={() => void handleStep3Proceed(true)}
              >
                {copy.common.skip}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Step 4: Setup bot (Two-Column Split — 10-Option 2-Col Multi-Select Grid + Optional Bot Token) */}
      {activeStep === "bot" ? (
        <div className="flex flex-col gap-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16">
            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-regular text-text-secondary">
                {copy.bot.lead}
              </span>
              <h1
                className={cn(
                  "text-title-small-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {copy.bot.headingLine1}
                <br />
                {copy.bot.headingLine2}
              </h1>
            </div>

            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3">
                <span className="text-body-small-medium text-text-secondary">
                  {copy.bot.selectAll}
                </span>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {BOT_FEATURE_OPTIONS.map((option) => {
                    const Icon = BOT_FEATURE_ICONS[option.id] ?? ShoppingBagIcon
                    const active = selectedBotFeatures.includes(option.id)
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleBotFeature(option.id)}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 text-start transition-colors duration-150 ease-out motion-reduce:transition-none",
                          active
                            ? "border-fill-secondary bg-control-selected text-text-primary"
                            : "border-border-gray bg-bg-primary text-text-primary hover:bg-control-hover"
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            aria-hidden={true}
                            className="size-4 shrink-0 text-text-secondary"
                          />
                          <span
                            className={cn(
                              "truncate text-body-small-medium",
                              isKm && "leading-relaxed"
                            )}
                          >
                            {isKm ? option.labelKm : option.label}
                          </span>
                        </span>

                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-4 shrink-0 items-center justify-center rounded-full border",
                            active
                              ? "border-fill-secondary bg-fill-secondary"
                              : "border-border-control bg-bg-primary"
                          )}
                        >
                          {active ? (
                            <span className="size-1.5 rounded-full bg-text-inverse" />
                          ) : null}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Optional @BotFather token row strictly scoped to Setup bot */}
              <div className="flex flex-col gap-2 border-t border-border-gray pt-4">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Input
                      label={copy.bot.tokenLabel}
                      endLabel={
                        botConnected ? (
                          <Tag className="border border-green-border bg-green-muted-fill text-green-emphasis">
                            {botUsername || copy.bot.connectedBadge}
                          </Tag>
                        ) : (
                          <span className="text-text-tertiary">
                            {copy.common.optional}
                          </span>
                        )
                      }
                      type="password"
                      placeholder={copy.bot.tokenPlaceholder}
                      hint={copy.bot.tokenHint}
                      value={botToken}
                      error={Boolean(errors.botToken)}
                      errorMessage={errors.botToken}
                      onChange={(e) => {
                        setBotToken(e.target.value)
                        clearError("botToken")
                      }}
                    />
                  </div>
                  {botToken.trim() && !botConnected ? (
                    <Button
                      type="button"
                      mode="secondary"
                      loading={{ isLoading: botVerifying }}
                      onClick={() => void handleConnectBotToken()}
                    >
                      {copy.bot.connectAction}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* Action row: small back arrow bottom-left, Skip + Continue left-aligned under grid */}
          <div className="grid grid-cols-[auto_1fr] items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-16">
            <div>
              <Button
                type="button"
                mode="ghost"
                size="icon"
                disabled={isBusy}
                aria-label={copy.common.back}
                onClick={() => setActiveStep("business_type")}
              >
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                mode="primary"
                loading={{ isLoading: submitting }}
                onClick={() => void handleStep4Proceed(false)}
              >
                {copy.common.continue}
              </Button>
              <Button
                type="button"
                mode="ghost"
                disabled={isBusy}
                onClick={() => void handleStep4Proceed(true)}
              >
                {copy.common.skip}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Step 5: Pricing Plans (Single Wide Container) */}
      {activeStep === "plans" ? (
        <OnboardingStepPlans
          plans={livePlans}
          copy={copy}
          isKm={isKm}
          busy={isBusy}
          onSelectPlan={handleSelectPlan}
          onSkip={() => finishOnboarding("/dashboard")}
          onExploreAll={() => finishOnboarding("/settings/billing")}
        />
      ) : null}
    </OnboardingShell>
  )
}
