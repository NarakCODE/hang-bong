"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Kbd } from "@workspace/ui/components/ui/kbd"
import { List, ListItem } from "@workspace/ui/components/ui/list"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { GoogleOAuthButton } from "@/components/auth/google-oauth-button"
import { ONBOARDING_COPY } from "@/components/onboarding/onboarding-copy"
import { useCreateStore, useServerMutation } from "@/hooks"
import { buildPaymentConfigPatch, normalizeHandle } from "@/lib/api/mappers"
import {
  connectStoreBot,
  createOwnerTelegramLink,
  updatePaymentConfig,
} from "@/lib/api/stores"
import { registerAccountAction } from "@/lib/auth/actions"
import {
  PAYMENT_MODE_LABELS,
  type Currency,
  type Locale,
  type OnboardingStepId,
  type PaymentMode,
  type StoreWorkspace,
} from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

const ALL_STEPS: OnboardingStepId[] = ["account", "basics", "bot", "khqr"]
const STORE_ONLY_STEPS: OnboardingStepId[] = ["basics", "bot", "khqr"]
const PAYMENT_MODES: PaymentMode[] = ["static_qr", "emvco_khqr"]

function slugifyStoreName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
}

function getPasswordStrength(password: string): {
  level: "weak" | "fair" | "strong"
  scale: number
} {
  if (password.length < 8) {
    return { level: "weak", scale: password.length === 0 ? 0.08 : 0.33 }
  }
  const hasMix =
    /[a-zA-Z]/.test(password) &&
    (/[0-9]/.test(password) || /[^a-zA-Z0-9]/.test(password))
  if (password.length >= 10 && hasMix) {
    return { level: "strong", scale: 1 }
  }
  return { level: "fair", scale: 0.66 }
}

function isValidSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(value.trim())
}

function isValidBotToken(token: string): boolean {
  return /^\d{6,12}:[A-Za-z0-9_-]{18,}$/.test(token.trim())
}

interface RadioChoiceOption<T extends string> {
  id: T
  title: string
  description: string
  trailing?: React.ReactNode
}

/** Cardless keyboard-navigable radio choice list using NarakUI List primitives. */
function RadioChoiceList<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  locale,
  selectedLabel,
  selectHint,
}: {
  ariaLabel: string
  options: readonly RadioChoiceOption<T>[]
  value: T
  onChange: (next: T) => void
  locale: Locale
  selectedLabel: string
  selectHint: string
}) {
  return (
    <List.Root keyboardNavigation className="bg-transparent shadow-none">
      <List.Body className="p-0">
        <List.Items
          role="radiogroup"
          aria-label={ariaLabel}
          className="divide-y divide-border-gray"
        >
          {options.map((option) => {
            const selected = value === option.id
            const selectedBadge = (
              <Badge title={selectedLabel} type="blue" size="micro" />
            )
            const restingTrailing = option.trailing ?? (selected ? selectedBadge : null)
            const activeTrailing = selected ? (
              restingTrailing
            ) : (
              <ListItem.ActionHint>{selectHint}</ListItem.ActionHint>
            )

            return (
              <ListItem.Root
                key={option.id}
                role="none"
                className={cn(
                  "rounded-lg",
                  selected &&
                    "bg-blue-muted-fill has-[:enabled:hover]:bg-blue-muted-fill"
                )}
              >
                <ListItem.PrimaryAction
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange(option.id)}
                  className="px-3 py-3 transition-transform duration-150 ease-out active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <ListItem.Content
                    leading={
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-4 items-center justify-center rounded-full border",
                          selected
                            ? "border-blue-base bg-blue-base"
                            : "border-border-gray bg-bg-primary"
                        )}
                      >
                        {selected ? (
                          <span className="size-1.5 rounded-full bg-text-white" />
                        ) : null}
                      </span>
                    }
                    leadingAlign="start"
                    title={
                      <span
                        className={cn(
                          selected ? "text-blue-emphasis" : "text-text-primary",
                          locale === "km" && "leading-relaxed"
                        )}
                      >
                        {option.title}
                      </span>
                    }
                    description={
                      <span
                        className={
                          locale === "km" ? "leading-relaxed" : undefined
                        }
                      >
                        {option.description}
                      </span>
                    }
                    status={option.trailing && selected ? selectedBadge : null}
                    trailing={
                      <ListItem.Reveal
                        resting={restingTrailing}
                        active={activeTrailing}
                      />
                    }
                    titleBehavior="wrap"
                  />
                </ListItem.PrimaryAction>
              </ListItem.Root>
            )
          })}
        </List.Items>
      </List.Body>
    </List.Root>
  )
}

/** Multi-step first-user registration & Telegram store onboarding wizard. */
export function OnboardingWizard({
  isAuthenticated = false,
  initialStores = [],
  googleOAuthEnabled = false,
}: {
  isAuthenticated?: boolean
  initialStores?: StoreWorkspace[]
  googleOAuthEnabled?: boolean
} = {}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const locale = "en" as Locale
  const stores = initialStores
  const modeParam = searchParams.get("mode")
  const storeParam = searchParams.get("store")
  const stepParam = searchParams.get("step") as OnboardingStepId | null

  const existingStore = React.useMemo(
    () => (storeParam ? stores.find((s) => s.id === storeParam) : undefined),
    [storeParam, stores]
  )

  const [authenticated, setAuthenticated] = React.useState(isAuthenticated)
  const [createdStoreId, setCreatedStoreId] = React.useState<string | null>(
    existingStore?.id ?? null
  )

  const [isStoreOnlyFlow] = React.useState(
    () => isAuthenticated || modeParam === "new-store" || Boolean(existingStore)
  )
  const steps = isStoreOnlyFlow ? STORE_ONLY_STEPS : ALL_STEPS

  const createStoreMutation = useCreateStore()
  const connectBotMutation = useServerMutation(
    (input: { storeId: string; botToken: string }) =>
      connectStoreBot(input.storeId, { botToken: input.botToken })
  )
  const ownerLinkMutation = useServerMutation((storeId: string) =>
    createOwnerTelegramLink(storeId)
  )
  const updatePaymentMutation = useServerMutation(
    (input: {
      storeId: string
      config: Parameters<typeof updatePaymentConfig>[1]
    }) => updatePaymentConfig(input.storeId, input.config)
  )

  const initialStepIndex = React.useMemo(() => {
    if (stepParam) {
      const idx = steps.indexOf(stepParam)
      if (idx >= 0) return idx
    }
    if (existingStore) {
      if (!existingStore.onboarding.botDone) return steps.indexOf("bot")
      if (!existingStore.onboarding.khqrDone) return steps.indexOf("khqr")
    }
    return 0
  }, [existingStore, stepParam, steps])

  const [stepIndex, setStepIndex] = React.useState<number>(initialStepIndex)
  const [direction, setDirection] = React.useState<1 | -1>(1)
  const [completedSteps, setCompletedSteps] = React.useState<
    Set<OnboardingStepId>
  >(() => {
    const initial = new Set<OnboardingStepId>()
    if (existingStore?.onboarding.basicsDone) initial.add("basics")
    if (existingStore?.onboarding.botDone) initial.add("bot")
    if (existingStore?.onboarding.khqrDone) initial.add("khqr")
    return initial
  })

  // Account fields
  const [ownerName, setOwnerName] = React.useState("")
  const [ownerContact, setOwnerContact] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)

  // Store basics fields
  const [storeName, setStoreName] = React.useState(existingStore?.name ?? "")
  const [slug, setSlug] = React.useState(existingStore?.slug ?? "")
  const [slugEdited, setSlugEdited] = React.useState(Boolean(existingStore))
  const [location, setLocation] = React.useState(
    existingStore?.location ?? "Phnom Penh"
  )
  const [currency, setCurrency] = React.useState<Currency>(
    existingStore?.currency ?? "USD"
  )

  // Telegram bot fields
  const [botToken, setBotToken] = React.useState("")
  const [showToken, setShowToken] = React.useState(false)
  const [botVerifying, setBotVerifying] = React.useState(false)
  const [botConnected, setBotConnected] = React.useState(
    existingStore?.botConnected ?? false
  )
  const [botUsername, setBotUsername] = React.useState(
    existingStore?.botUsername ?? ""
  )

  // Owner Telegram alerts & KHQR fields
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
  const [submitting, setSubmitting] = React.useState(false)
  const [errors, setErrors] = React.useState<Record<string, string>>({})

  const submittingRef = React.useRef(false)
  const botVerifyingRef = React.useRef(false)
  const linkingTelegramRef = React.useRef(false)
  const primaryFieldRef = React.useRef<HTMLInputElement | null>(null)
  const isBusy = submitting || botVerifying

  const activeStep = steps[stepIndex] ?? steps[0]!
  const copy = ONBOARDING_COPY[locale]
  const stageMeta = copy.stages[activeStep]
  const passwordStrength = getPasswordStrength(password)

  React.useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      primaryFieldRef.current?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [activeStep])

  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const validateCurrentStep = (allowSkipBot = false): boolean => {
    const nextErrors: Record<string, string> = {}

    if (activeStep === "account") {
      if (!ownerName.trim()) {
        nextErrors.ownerName = copy.account.errors.nameRequired
      }
      if (ownerContact.trim().length < 5) {
        nextErrors.ownerContact = copy.account.errors.contactRequired
      }
      if (password.length < 10) {
        nextErrors.password = copy.account.errors.passwordTooShort
      }
    }

    if (activeStep === "basics") {
      if (!storeName.trim()) {
        nextErrors.storeName = copy.basics.errors.storeNameRequired
      }
      if (!isValidSlug(slug)) {
        nextErrors.slug = copy.basics.errors.slugInvalid
      }
    }

    if (activeStep === "bot" && !allowSkipBot && !botConnected) {
      if (!isValidBotToken(botToken)) {
        nextErrors.botToken = copy.bot.errors.tokenInvalid
      }
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const goToIndex = (nextIdx: number) => {
    if (submittingRef.current || botVerifyingRef.current) return
    const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx))
    setDirection(clamped >= stepIndex ? 1 : -1)
    setStepIndex(clamped)
    setErrors({})
  }

  const handleStoreNameChange = (value: string) => {
    setStoreName(value)
    clearError("storeName")
    if (!slugEdited) {
      const derived = slugifyStoreName(value)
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

  const handleVerifyBotToken = async (
    tokenOverride?: string,
    advanceAfter = false
  ) => {
    if (botVerifyingRef.current || submittingRef.current) return
    const candidate = (tokenOverride ?? botToken).trim()
    if (!isValidBotToken(candidate)) {
      setErrors((prev) => ({ ...prev, botToken: copy.bot.errors.tokenInvalid }))
      return
    }
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) {
      const msg = "Complete Step 2 (Store basics) before connecting your bot."
      setErrors((prev) => ({ ...prev, botToken: msg }))
      toast.warning({ heading: msg })
      return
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
        toast.warning({ heading: result.message })
        return
      }
      const resolvedBot = normalizeHandle(result.data.botUsername) || botUsername
      setBotUsername(resolvedBot)
      setBotConnected(true)
      setCompletedSteps((prev) => new Set(prev).add("bot"))
      toast.success({
        heading: `Connected ${resolvedBot || "Telegram bot"}`,
        description: "Webhook registered and Mini App menu button configured.",
      })
      if (advanceAfter && stepIndex < steps.length - 1) {
        botVerifyingRef.current = false
        setBotVerifying(false)
        goToIndex(stepIndex + 1)
      }
    } finally {
      botVerifyingRef.current = false
      setBotVerifying(false)
    }
  }

  const handleLinkOwnerTelegram = async () => {
    if (linkingTelegramRef.current) return
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) {
      toast.warning({ heading: "Create your store first" })
      return
    }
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

  const handleCompleteOnboarding = async () => {
    if (submittingRef.current) return
    const targetStoreId = createdStoreId ?? existingStore?.id
    if (!targetStoreId) {
      toast.warning({ heading: "Store has not been created yet" })
      return
    }
    clearError("form")
    submittingRef.current = true
    setSubmitting(true)
    let succeeded = false
    try {
      const paymentConfig = buildPaymentConfigPatch(undefined, {
        merchantName: storeName.trim() || "HangBong Store",
        currency,
        paymentMode,
        bakongAccountId: bakongAccountId.trim(),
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
      succeeded = true
      document.cookie = `hb_active_store=${encodeURIComponent(targetStoreId)}; Path=/; Max-Age=31536000; SameSite=Lax`
      toast.success({
        heading: `${storeName.trim() || "Store"} is ready`,
        description: botConnected
          ? `Connected to ${botUsername || "your Telegram bot"}`
          : "Finish connecting your Telegram bot anytime from the dashboard.",
      })
      router.push("/dashboard")
      router.refresh()
    } finally {
      if (!succeeded) {
        submittingRef.current = false
        setSubmitting(false)
      }
    }
  }

  const handleNext = async (allowSkipBot = false) => {
    if (submittingRef.current || botVerifyingRef.current) return
    if (!validateCurrentStep(allowSkipBot)) return

    if (activeStep === "account" && !authenticated) {
      submittingRef.current = true
      setSubmitting(true)
      try {
        const registered = await registerAccountAction({
          email: ownerContact.trim(),
          password,
          displayName: ownerName.trim(),
        })
        if (!registered.ok) {
          setErrors((prev) => ({ ...prev, ownerContact: registered.message }))
          toast.warning({ heading: registered.message })
          return
        }
        setAuthenticated(true)
        setCompletedSteps((prev) => new Set(prev).add("account"))
        submittingRef.current = false
        setSubmitting(false)
        goToIndex(stepIndex + 1)
      } finally {
        submittingRef.current = false
        setSubmitting(false)
      }
      return
    }

    if (activeStep === "basics" && !createdStoreId) {
      submittingRef.current = true
      setSubmitting(true)
      try {
        const created = await createStoreMutation.mutate({
          name: storeName.trim(),
          slug: slug.trim(),
          location: location.trim() || undefined,
          currency,
        })
        if (!created.ok) {
          setErrors((prev) => ({ ...prev, slug: created.message }))
          toast.warning({ heading: created.message })
          return
        }
        setCreatedStoreId(created.data.id)
        document.cookie = `hb_active_store=${encodeURIComponent(created.data.id)}; Path=/; Max-Age=31536000; SameSite=Lax`
        setCompletedSteps((prev) => new Set(prev).add("basics"))
        submittingRef.current = false
        setSubmitting(false)
        goToIndex(stepIndex + 1)
      } finally {
        submittingRef.current = false
        setSubmitting(false)
      }
      return
    }

    if (activeStep === "bot" && !botConnected && !allowSkipBot) {
      await handleVerifyBotToken(undefined, true)
      return
    }

    setCompletedSteps((prev) => new Set(prev).add(activeStep))

    if (stepIndex < steps.length - 1) {
      goToIndex(stepIndex + 1)
      return
    }

    await handleCompleteOnboarding()
  }

  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      handleNext(false)
    }
  }

  const derivedBakongPlaceholder = slug.trim()
    ? `${slug.trim().replace(/-/g, "")}@aclb`
    : copy.khqr.bakongIdPlaceholder

  const getStepSummary = (stepId: OnboardingStepId): string | null => {
    if (stepId === "account") {
      return ownerName.trim() || ownerContact.trim() || null
    }
    if (stepId === "basics") {
      if (!storeName.trim() && !slug.trim()) return null
      return storeName.trim()
        ? `${storeName.trim()} · ${currency}`
        : `shop.hangbong.app/${slug.trim()}`
    }
    if (stepId === "bot") {
      return botConnected && botUsername ? botUsername : null
    }
    if (stepId === "khqr") {
      return bakongAccountId.trim() || null
    }
    return null
  }

  return (
    <div className="min-h-screen bg-bg-base text-text-primary">
      <main className="flex w-full max-w-4xl flex-col gap-8 p-4 md:flex-row md:items-start md:gap-12 md:p-8">
        <aside className="flex shrink-0 flex-col gap-4 md:sticky md:top-8 md:w-56">
          <div className="flex items-center justify-between gap-2">
            <span className="text-body-mini-medium text-text-tertiary tabular-nums">
              {stepIndex + 1} / {steps.length}
            </span>
          </div>

          <nav aria-label="Onboarding steps">
            <ol className="flex flex-col">
              {steps.map((stepId, idx) => {
                const isCurrent = idx === stepIndex
                const isDone = completedSteps.has(stepId) && !isCurrent
                const canJump = isDone || idx < stepIndex
                const isLast = idx === steps.length - 1
                const summary = isDone ? getStepSummary(stepId) : null

                return (
                  <li key={stepId} className="relative flex items-stretch gap-3">
                    <div className="flex w-4 shrink-0 flex-col items-center">
                      <span className="flex h-5 items-center justify-center">
                        {isDone ? (
                          <CheckIcon
                            aria-hidden="true"
                            className="size-3.5 text-green-emphasis"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className={cn(
                              "rounded-full",
                              isCurrent
                                ? "size-2 bg-blue-base"
                                : "size-1.5 bg-text-quaternary"
                            )}
                          />
                        )}
                      </span>
                      {!isLast ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "my-0.5 w-px flex-1 min-h-4",
                            isDone ? "bg-green-border" : "bg-border-gray"
                          )}
                        />
                      ) : null}
                    </div>

                    <button
                      type="button"
                      disabled={!canJump || isBusy}
                      aria-current={isCurrent ? "step" : undefined}
                      onClick={() => {
                        if (canJump && !isBusy) goToIndex(idx)
                      }}
                      className={cn(
                        "flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-2 py-0.5 pb-4 text-left transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isLast && "pb-0.5",
                        canJump && !isBusy
                          ? "cursor-pointer hover:text-blue-emphasis"
                          : "cursor-default"
                      )}
                    >
                      <span
                        className={cn(
                          "text-body-small-medium",
                          isCurrent
                            ? "text-blue-emphasis"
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
        </aside>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            handleNext()
          }}
          onKeyDown={handleFormKeyDown}
          className="flex min-w-0 flex-1 max-w-xl flex-col gap-7"
        >
            <div
              key={activeStep}
              className={cn(
                "flex flex-col gap-6 starting:opacity-0 starting:blur-[2px] transition-[opacity,transform,filter] duration-200 ease-out motion-reduce:transition-none",
                direction >= 0
                  ? "starting:translate-x-2"
                  : "starting:-translate-x-2"
              )}
            >
              <div className="flex flex-col gap-1.5">
                <h1
                  className={cn(
                    "text-title-small-medium text-text-primary",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {stageMeta.title}
                </h1>
                <p
                  className={cn(
                    "max-w-prose text-body-regular text-text-secondary",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {stageMeta.description}
                </p>
              </div>

                {activeStep === "account" ? (
                  <div className="flex flex-col gap-4">
                    {googleOAuthEnabled && !authenticated ? (
                      <div className="flex flex-col gap-4">
                        <GoogleOAuthButton
                          nextPath="/onboarding"
                          label={copy.account.continueWithGoogle}
                        />
                        <div className="flex items-center gap-3">
                          <Separator decorative className="flex-1" />
                          <span
                            className={cn(
                              "text-body-mini-regular text-text-tertiary",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
                            {copy.account.orWithEmail}
                          </span>
                          <Separator decorative className="flex-1" />
                        </div>
                      </div>
                    ) : null}
                    <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
                      <Input
                        ref={primaryFieldRef}
                        label={copy.account.fullNameLabel}
                        placeholder={copy.account.fullNamePlaceholder}
                        value={ownerName}
                        autoComplete="name"
                        error={Boolean(errors.ownerName)}
                        errorMessage={errors.ownerName}
                        onChange={(event) => {
                          setOwnerName(event.target.value)
                          clearError("ownerName")
                        }}
                      />
                      <Input
                        label={copy.account.contactLabel}
                        placeholder={copy.account.contactPlaceholder}
                        hint={copy.account.contactHint}
                        value={ownerContact}
                        autoComplete="email"
                        error={Boolean(errors.ownerContact)}
                        errorMessage={errors.ownerContact}
                        onChange={(event) => {
                          setOwnerContact(event.target.value)
                          clearError("ownerContact")
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <Input
                        label={copy.account.passwordLabel}
                        placeholder={copy.account.passwordPlaceholder}
                        hint={copy.account.passwordHint}
                        type={showPassword ? "text" : "password"}
                        value={password}
                        autoComplete="new-password"
                        iconEnd={showPassword ? "eye-off" : "eye"}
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
                        <div className="flex items-center gap-3 starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none">
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-fill-quinary">
                            <div
                              style={{
                                transform: `scaleX(${passwordStrength.scale})`,
                              }}
                              className={cn(
                                "h-full w-full origin-left rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
                                passwordStrength.level === "strong"
                                  ? "bg-green-base"
                                  : passwordStrength.level === "fair"
                                    ? "bg-amber-base"
                                    : "bg-red-base"
                              )}
                            />
                          </div>
                          <span
                            className={cn(
                              "text-body-mini-medium",
                              passwordStrength.level === "strong"
                                ? "text-green-emphasis"
                                : passwordStrength.level === "fair"
                                  ? "text-amber-emphasis"
                                  : "text-text-tertiary",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
                            {copy.account.strengthLabels[passwordStrength.level]}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {activeStep === "basics" ? (
                  <div className="flex flex-col gap-4">
                    <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
                      <Input
                        ref={primaryFieldRef}
                        label={copy.basics.storeNameLabel}
                        placeholder={copy.basics.storeNamePlaceholder}
                        value={storeName}
                        error={Boolean(errors.storeName)}
                        errorMessage={errors.storeName}
                        onChange={(event) =>
                          handleStoreNameChange(event.target.value)
                        }
                      />

                      <Input
                        label={copy.basics.locationLabel}
                        placeholder={copy.basics.locationPlaceholder}
                        value={location}
                        onChange={(event) => setLocation(event.target.value)}
                      />
                    </div>

                    <Input
                      label={copy.basics.slugLabel}
                      endLabel={
                        isValidSlug(slug) ? (
                          <Badge
                            title={copy.basics.slugAvailable}
                            type="green"
                            size="micro"
                          />
                        ) : null
                      }
                      preInputNode={
                        <span className="px-1.5 font-mono text-body-mini-regular text-text-tertiary select-none">
                          shop.hangbong.app/
                        </span>
                      }
                      placeholder="roastco"
                      hint={copy.basics.slugHint}
                      value={slug}
                      error={Boolean(errors.slug)}
                      errorMessage={errors.slug}
                      onChange={(event) => handleSlugChange(event.target.value)}
                    />

                    <div className="flex flex-col gap-2">
                      <span
                        className={cn(
                          "text-body-small-medium text-text-primary",
                          locale === "km" && "leading-relaxed"
                        )}
                      >
                        {copy.basics.currencyLabel}
                      </span>

                      <RadioChoiceList
                        ariaLabel={copy.basics.currencyLabel}
                        value={currency}
                        onChange={setCurrency}
                        locale={locale}
                        selectedLabel={copy.actions.selectedLabel}
                        selectHint={copy.actions.selectHint}
                        options={[
                          {
                            id: "USD",
                            title: "USD ($)",
                            description: copy.basics.usdDescription,
                            trailing: (
                              <span
                                className={cn(
                                  "font-mono text-body-small-medium tabular-nums",
                                  currency === "USD"
                                    ? "text-blue-emphasis"
                                    : "text-text-primary"
                                )}
                              >
                                $4.50
                              </span>
                            ),
                          },
                          {
                            id: "KHR",
                            title: "KHR (៛)",
                            description: copy.basics.khrDescription,
                            trailing: (
                              <span
                                className={cn(
                                  "font-mono text-body-small-medium tabular-nums",
                                  currency === "KHR"
                                    ? "text-blue-emphasis"
                                    : "text-text-primary"
                                )}
                              >
                                18,000៛
                              </span>
                            ),
                          },
                        ]}
                      />
                    </div>
                  </div>
                ) : null}

                {activeStep === "bot" ? (
                  <div className="flex flex-col gap-5">
                    <div className="flex flex-col gap-2 border-l-2 border-border-gray pl-4">
                      <span
                        className={cn(
                          "text-body-small-medium text-text-primary",
                          locale === "km" && "leading-relaxed"
                        )}
                      >
                        {copy.bot.guideTitle}
                      </span>
                      <ul className="flex flex-col gap-1.5 text-body-mini-regular text-text-secondary">
                        {copy.bot.guideItems.map((item) => (
                          <li
                            key={item}
                            className={cn(
                              "flex items-start gap-2",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className="mt-1.5 size-1.5 shrink-0 rounded-full bg-text-tertiary"
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Input
                      ref={primaryFieldRef}
                      label={copy.bot.tokenLabel}
                      type={showToken ? "text" : "password"}
                      placeholder={copy.bot.tokenPlaceholder}
                      hint={copy.bot.tokenHint}
                      value={botToken}
                      iconEnd={showToken ? "eye-off" : "eye"}
                      endIconLabel={showToken ? "Hide token" : "Show token"}
                      onEndIconClick={() => setShowToken((prev) => !prev)}
                      error={Boolean(errors.botToken)}
                      errorMessage={errors.botToken}
                      onChange={(event) => {
                        setBotToken(event.target.value)
                        clearError("botToken")
                        if (botConnected) {
                          setBotConnected(false)
                        }
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Button
                        type="button"
                        mode="secondary"
                        size="regular"
                        loading={{ isLoading: botVerifying }}
                        onClick={() => handleVerifyBotToken()}
                      >
                        {botConnected
                          ? copy.bot.reconnectAction
                          : copy.bot.connectAction}
                      </Button>

                      {botConnected ? (
                        <div className="flex items-center gap-2 starting:scale-[0.97] starting:opacity-0 starting:blur-[2px] transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none">
                          <span className="font-mono text-body-small-medium text-text-primary">
                            {botUsername}
                          </span>
                          <Badge
                            title={copy.bot.webhookStatus}
                            type="green"
                            size="small"
                            iconStart={<CheckIcon aria-hidden="true" />}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {activeStep === "khqr" ? (
                  <div className="flex flex-col gap-5">
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "text-body-small-medium text-text-primary",
                                locale === "km" && "leading-relaxed"
                              )}
                            >
                              {copy.khqr.telegramCardTitle}
                            </span>
                            {ownerTelegramLinked ? (
                              <Badge
                                title={copy.khqr.linkedBadge}
                                type="green"
                                size="micro"
                                iconStart={<CheckIcon aria-hidden="true" />}
                              />
                            ) : null}
                          </div>
                          <p
                            className={cn(
                              "text-body-mini-regular text-text-secondary",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
                            {copy.khqr.telegramCardDescription}
                          </p>
                        </div>

                        {!ownerTelegramLinked ? (
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            loading={{ isLoading: linkingTelegram }}
                            onClick={handleLinkOwnerTelegram}
                            className="shrink-0"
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
                        <div className="flex items-center justify-between gap-3 pt-1 starting:opacity-0 starting:blur-[2px] transition-[opacity,filter] duration-150 ease-out motion-reduce:transition-none">
                          <span
                            className={cn(
                              "text-body-small-regular text-text-primary",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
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
                      <span
                        className={cn(
                          "text-body-small-medium text-text-primary",
                          locale === "km" && "leading-relaxed"
                        )}
                      >
                        {copy.khqr.paymentModeLabel}
                      </span>

                      <RadioChoiceList
                        ariaLabel={copy.khqr.paymentModeLabel}
                        value={paymentMode}
                        onChange={setPaymentMode}
                        locale={locale}
                        selectedLabel={copy.actions.selectedLabel}
                        selectHint={copy.actions.selectHint}
                        options={PAYMENT_MODES.map((mode) => ({
                          id: mode,
                          title: PAYMENT_MODE_LABELS[mode].title,
                          description: PAYMENT_MODE_LABELS[mode].description,
                        }))}
                      />
                    </div>

                    <Input
                      ref={primaryFieldRef}
                      label={copy.khqr.bakongIdLabel}
                      placeholder={derivedBakongPlaceholder}
                      hint={copy.khqr.bakongIdHint}
                      value={bakongAccountId}
                      onChange={(event) => {
                        const next = event.target.value
                        setBakongAccountId(next)
                        setBakongEdited(next.trim().length > 0)
                        clearError("form")
                      }}
                    />

                    {errors.form ? (
                      <p
                        role="alert"
                        className="rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
                      >
                        {errors.form}
                      </p>
                    ) : null}
                  </div>
                ) : null}
            </div>

          <Separator />

          <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                {stepIndex > 0 ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="regular"
                    disabled={isBusy}
                    iconStart={<ArrowLeftIcon aria-hidden="true" />}
                    onClick={() => goToIndex(stepIndex - 1)}
                  >
                    {copy.actions.back}
                  </Button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {activeStep === "bot" && !botConnected ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="regular"
                    disabled={isBusy}
                    onClick={() => handleNext(true)}
                  >
                    {copy.bot.skipStep}
                  </Button>
                ) : null}

                <Button
                  type="submit"
                  mode="primary"
                  size="regular"
                  loading={{ isLoading: isBusy }}
                  iconEnd={
                    stepIndex < steps.length - 1 ? (
                      <ArrowRightIcon aria-hidden="true" />
                    ) : (
                      <Kbd keys={["mod", "Enter"]} variant="dark" />
                    )
                  }
                >
                  {stepIndex < steps.length - 1
                    ? copy.actions.next
                    : existingStore
                      ? copy.actions.saveAndReturn
                      : copy.actions.launchStore}
                </Button>
              </div>
            </div>
          </form>
      </main>
    </div>
  )
}
