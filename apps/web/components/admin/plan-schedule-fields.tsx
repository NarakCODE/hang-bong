"use client"

import * as React from "react"
import {
  computeManualSubscriptionPeriod,
  formatMinor,
  type AdminAssignedUserPlanDto,
  type AdminPlanActivationStatus,
  type AdminPlanDurationMode,
  type StoreSubscriptionDto,
  type SubscriptionBillingCycle,
  type SubscriptionPlanDto,
} from "@hangbong/contracts"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Switch } from "@workspace/ui/components/ui/switch"

import type { AdminPlanTier, KhqrTier } from "@/lib/admin-types"

export const ADMIN_PLAN_FALLBACKS: Record<
  AdminPlanTier,
  {
    label: string
    maxProducts: number
    khqrTier: KhqrTier
    walletEnabled: boolean
    monthlyPriceUsdMinor: number
    yearlyPriceUsdMinor: number
  }
> = {
  free: {
    label: "Free",
    maxProducts: 20,
    khqrTier: "tier1",
    walletEnabled: true,
    monthlyPriceUsdMinor: 0,
    yearlyPriceUsdMinor: 0,
  },
  starter: {
    label: "Starter",
    maxProducts: 100,
    khqrTier: "tier1",
    walletEnabled: true,
    monthlyPriceUsdMinor: 1500,
    yearlyPriceUsdMinor: 14400,
  },
  growth: {
    label: "Growth",
    maxProducts: 500,
    khqrTier: "tier2",
    walletEnabled: true,
    monthlyPriceUsdMinor: 3900,
    yearlyPriceUsdMinor: 37400,
  },
  pro: {
    label: "Pro",
    maxProducts: 5000,
    khqrTier: "tier2",
    walletEnabled: true,
    monthlyPriceUsdMinor: 8900,
    yearlyPriceUsdMinor: 85400,
  },
}

const PLAN_ORDER: readonly AdminPlanTier[] = ["free", "starter", "growth", "pro"]

export function resolvePlanDefaults(
  planCode: AdminPlanTier,
  plans?: readonly SubscriptionPlanDto[]
) {
  const matched = plans?.find((item) => item.code === planCode)
  const fallback = ADMIN_PLAN_FALLBACKS[planCode]
  return {
    label: matched?.name ?? fallback.label,
    maxProducts: matched?.maxProducts ?? fallback.maxProducts,
    khqrTier: (matched?.khqrTier ?? fallback.khqrTier) as KhqrTier,
    walletEnabled: matched?.walletEnabled ?? fallback.walletEnabled,
    monthlyPriceUsdMinor:
      matched?.monthlyPriceUsdMinor ?? fallback.monthlyPriceUsdMinor,
    yearlyPriceUsdMinor:
      matched?.yearlyPriceUsdMinor ?? fallback.yearlyPriceUsdMinor,
  }
}

export function formatShortPlanDate(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

export function formatSubscriptionSummary(
  subscription?: StoreSubscriptionDto | null
): string {
  if (!subscription) return "Subscription not initialized yet"
  if (subscription.planCode === "free") {
    return subscription.status === "expired"
      ? "Free · Downgraded after expiration"
      : "Free · No expiration"
  }
  if (subscription.status === "trialing") {
    if (!subscription.currentPeriodEnd) {
      return "Trial · End date pending"
    }
    const dateLabel = formatShortPlanDate(subscription.currentPeriodEnd)
    if (
      subscription.daysRemaining !== null &&
      subscription.daysRemaining <= 0
    ) {
      return `Trial · Ended ${dateLabel}`
    }
    const days =
      subscription.daysRemaining !== null
        ? ` (${subscription.daysRemaining}d left)`
        : ""
    return `Trial · Ends ${dateLabel}${days}`
  }
  const cycleLabel =
    subscription.billingCycle === "yearly" ? "Yearly" : "Monthly"
  if (!subscription.currentPeriodEnd) {
    return `${cycleLabel} · No expiration (comped)`
  }
  const dateLabel = formatShortPlanDate(subscription.currentPeriodEnd)
  if (subscription.status === "past_due") {
    return `${cycleLabel} · Past due (ended ${dateLabel})`
  }
  if (subscription.status === "expired") {
    return `${cycleLabel} · Expired ${dateLabel}`
  }
  const days =
    subscription.daysRemaining !== null
      ? ` (${Math.max(0, subscription.daysRemaining)}d left)`
      : ""
  return `${cycleLabel} · Expires ${dateLabel}${days}`
}

export function formatAssignedPlanSummary(
  assigned: AdminAssignedUserPlanDto
): string {
  const label = ADMIN_PLAN_FALLBACKS[assigned.planCode].label
  if (assigned.planCode === "free") return "Free (default)"
  const cycle = assigned.billingCycle === "yearly" ? "Yearly" : "Monthly"
  const duration =
    assigned.durationMode === "no_expiry"
      ? "No expiration (comp)"
      : assigned.durationMode === "custom_days"
        ? `${assigned.durationDays ?? 30} days`
        : assigned.billingCycle === "yearly"
          ? "1 year"
          : "1 month"
  if (assigned.subscriptionStatus === "trialing") {
    return `${label} (Trial) · ${duration}`
  }
  return `${label} · ${cycle} · ${duration}`
}

const DURATION_OPTIONS: {
  id: AdminPlanDurationMode
  labelFor: (cycle: SubscriptionBillingCycle) => string
}[] = [
  {
    id: "cycle",
    labelFor: (cycle) =>
      cycle === "yearly" ? "1 billing cycle (1 year)" : "1 billing cycle (1 month)",
  },
  { id: "custom_days", labelFor: () => "Custom days" },
  { id: "no_expiry", labelFor: () => "No expiration (comp)" },
]

export function PlanScheduleFields({
  planCode,
  onPlanChange,
  billingCycle,
  onBillingCycleChange,
  durationMode,
  onDurationModeChange,
  durationDays,
  onDurationDaysChange,
  subscriptionStatus = "active",
  onSubscriptionStatusChange,
  plans,
  allowFreeLabel = "Free",
  canExtendCurrentPeriod = false,
  extendCurrentPeriod = false,
  onExtendCurrentPeriodChange,
  currentPeriodEnd,
  note,
  onNoteChange,
  notePlaceholder = "Optional note (e.g. promo comp or offline receipt ref)",
  ariaLabelPrefix = "Plan activation",
}: {
  planCode: AdminPlanTier
  onPlanChange: (next: AdminPlanTier) => void
  billingCycle: SubscriptionBillingCycle
  onBillingCycleChange: (next: SubscriptionBillingCycle) => void
  durationMode: AdminPlanDurationMode
  onDurationModeChange: (next: AdminPlanDurationMode) => void
  durationDays: string
  onDurationDaysChange: (next: string) => void
  subscriptionStatus?: AdminPlanActivationStatus
  onSubscriptionStatusChange?: (next: AdminPlanActivationStatus) => void
  plans?: readonly SubscriptionPlanDto[]
  allowFreeLabel?: string
  canExtendCurrentPeriod?: boolean
  extendCurrentPeriod?: boolean
  onExtendCurrentPeriodChange?: (next: boolean) => void
  currentPeriodEnd?: string | null
  note?: string
  onNoteChange?: (next: string) => void
  notePlaceholder?: string
  ariaLabelPrefix?: string
}) {
  const activeDefaults = resolvePlanDefaults(planCode, plans)
  const triggerLabel =
    planCode === "free" ? allowFreeLabel : activeDefaults.label
  const isTrial = planCode !== "free" && subscriptionStatus === "trialing"
  const effectiveDurationMode: AdminPlanDurationMode =
    isTrial && durationMode === "no_expiry" ? "custom_days" : durationMode
  const availableDurationOptions = isTrial
    ? DURATION_OPTIONS.filter((option) => option.id !== "no_expiry")
    : DURATION_OPTIONS

  const durationTriggerLabel =
    availableDurationOptions
      .find((item) => item.id === effectiveDurationMode)
      ?.labelFor(billingCycle) ?? "1 billing cycle"

  const parsedDays = Math.max(
    1,
    Math.min(3650, Number.parseInt(durationDays, 10) || (isTrial ? 14 : 30))
  )

  const handleSubscriptionStatusChange = (next: string) => {
    const status = next as AdminPlanActivationStatus
    onSubscriptionStatusChange?.(status)
    if (status === "trialing" && durationMode === "no_expiry") {
      onDurationModeChange("custom_days")
      const parsed = Number.parseInt(durationDays, 10)
      if (!durationDays.trim() || !Number.isFinite(parsed) || parsed < 1 || parsed > 3650) {
        onDurationDaysChange("14")
      }
    }
  }

  const periodPreview = React.useMemo(() => {
    if (planCode === "free") {
      return "Standard Free plan with no expiration."
    }
    if (effectiveDurationMode === "no_expiry") {
      return "Stays active indefinitely with no automatic expiration."
    }
    const existingEnd = currentPeriodEnd ? new Date(currentPeriodEnd) : null
    const { periodEnd } = computeManualSubscriptionPeriod({
      planCode,
      billingCycle,
      durationMode: effectiveDurationMode,
      durationDays: parsedDays,
      currentPeriodEnd:
        existingEnd && !Number.isNaN(existingEnd.getTime()) ? existingEnd : null,
      extendCurrentPeriod: Boolean(canExtendCurrentPeriod && extendCurrentPeriod),
    })
    if (!periodEnd) {
      return "Stays active indefinitely."
    }
    return isTrial
      ? `Trial ends ${formatShortPlanDate(periodEnd.toISOString())}.`
      : `Active until ${formatShortPlanDate(periodEnd.toISOString())}.`
  }, [
    billingCycle,
    canExtendCurrentPeriod,
    currentPeriodEnd,
    effectiveDurationMode,
    extendCurrentPeriod,
    isTrial,
    parsedDays,
    planCode,
  ])

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <span className="text-body-small-medium text-text-primary">
          Plan tier
        </span>
        <Dropdown.Root>
          <Dropdown.Trigger
            fullSizeAndButtonWithChevronToTheRight
            aria-label={`${triggerLabel} — ${ariaLabelPrefix} tier`}
            className="w-full"
          >
            {triggerLabel}
          </Dropdown.Trigger>
          <Dropdown.Content fullWidth align="start">
            <Dropdown.RadioGroup
              value={planCode}
              onValueChange={(next) => onPlanChange(next as AdminPlanTier)}
            >
              {PLAN_ORDER.map((tier) => {
                const info = resolvePlanDefaults(tier, plans)
                const tierLabel = tier === "free" ? allowFreeLabel : info.label
                const priceHint =
                  tier === "free"
                    ? `${info.maxProducts} products`
                    : `${formatMinor(info.monthlyPriceUsdMinor, "USD")}/mo · ${info.maxProducts} products`
                return (
                  <Dropdown.RadioItem key={tier} value={tier}>
                    <span className="flex flex-1 items-baseline justify-between gap-3">
                      <span>{tierLabel}</span>
                      <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {priceHint}
                      </span>
                    </span>
                  </Dropdown.RadioItem>
                )
              })}
            </Dropdown.RadioGroup>
          </Dropdown.Content>
        </Dropdown.Root>
      </div>

      {planCode !== "free" ? (
        <>
          {onSubscriptionStatusChange ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-medium text-text-primary">
                Plan mode
              </span>
              <SegmentedToggleGroup.Root
                value={subscriptionStatus}
                onValueChange={handleSubscriptionStatusChange}
                aria-label={`${ariaLabelPrefix} mode`}
              >
                <SegmentedToggleGroup.Item value="active">
                  Paid
                </SegmentedToggleGroup.Item>
                <SegmentedToggleGroup.Item value="trialing">
                  Free trial
                </SegmentedToggleGroup.Item>
              </SegmentedToggleGroup.Root>
              {isTrial ? (
                <p className="text-body-mini-regular text-text-secondary">
                  Trial plans require an end date and downgrade to Free
                  automatically when the trial ends.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-medium text-text-primary">
                Billing cycle
              </span>
              <SegmentedToggleGroup.Root
                value={billingCycle}
                onValueChange={(next) =>
                  onBillingCycleChange(next as SubscriptionBillingCycle)
                }
                aria-label={`${ariaLabelPrefix} billing cycle`}
              >
                <SegmentedToggleGroup.Item value="monthly">
                  Monthly
                </SegmentedToggleGroup.Item>
                <SegmentedToggleGroup.Item value="yearly">
                  Yearly
                </SegmentedToggleGroup.Item>
              </SegmentedToggleGroup.Root>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-medium text-text-primary">
                Duration
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  aria-label={`${durationTriggerLabel} — ${ariaLabelPrefix} duration`}
                  className="w-full"
                >
                  {durationTriggerLabel}
                </Dropdown.Trigger>
                <Dropdown.Content fullWidth align="start">
                  <Dropdown.RadioGroup
                    value={effectiveDurationMode}
                    onValueChange={(next) =>
                      onDurationModeChange(next as AdminPlanDurationMode)
                    }
                  >
                    {availableDurationOptions.map((option) => (
                      <Dropdown.RadioItem key={option.id} value={option.id}>
                        {option.labelFor(billingCycle)}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>
          </div>

          {effectiveDurationMode === "custom_days" ? (
            <Input
              label="Duration (days)"
              type="number"
              min={1}
              max={3650}
              value={durationDays}
              onChange={(event) => onDurationDaysChange(event.target.value)}
            />
          ) : null}

          {canExtendCurrentPeriod &&
          effectiveDurationMode !== "no_expiry" &&
          currentPeriodEnd &&
          onExtendCurrentPeriodChange ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-body-small-regular text-text-primary tabular-nums">
                Extend from current end ({formatShortPlanDate(currentPeriodEnd)})
              </span>
              <Switch
                color="green"
                checked={extendCurrentPeriod}
                onCheckedChange={onExtendCurrentPeriodChange}
                aria-label="Extend from current period end"
              />
            </div>
          ) : null}
        </>
      ) : null}

      <p className="text-body-mini-regular text-text-secondary tabular-nums">
        {periodPreview}
      </p>

      {onNoteChange ? (
        <Input
          label="Note (optional)"
          value={note ?? ""}
          onChange={(event) => onNoteChange(event.target.value)}
          placeholder={notePlaceholder}
        />
      ) : null}
    </div>
  )
}
