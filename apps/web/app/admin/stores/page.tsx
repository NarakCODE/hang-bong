"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import type {
  AdminPlanActivationStatus,
  AdminPlanDurationMode,
  AdminTriggerSubscriptionReminderResponse,
  StoreSubscriptionDto,
  SubscriptionAlertChannel,
  SubscriptionAlertDeliveryDto,
  SubscriptionAlertDeliveryStatus,
  SubscriptionAlertMilestone,
  SubscriptionBillingCycle,
  SubscriptionPlanDto,
} from "@hangbong/contracts"
import {
  RiAlertLine,
  RiArrowRightUpLine,
  RiCheckLine,
  RiEqualizerLine,
  RiExternalLinkLine,
  RiEyeLine,
  RiFileCopyLine,
  RiImageLine,
  RiInformationLine,
  RiMoreLine,
  RiRefreshLine,
} from "@remixicon/react"

import {
  Drawer,
  DrawerBody,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Checkbox } from "@workspace/ui/components/base/checkbox/checkbox"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Input } from "@workspace/ui/components/base/input/input"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { useAdmin } from "@/components/admin/admin-provider"
import {
  formatSubscriptionSummary,
  PlanScheduleFields,
  resolvePlanDefaults,
} from "@/components/admin/plan-schedule-fields"
import { StoreLogo } from "@/components/brand/store-logo"
import { StorefrontCoverEditor } from "@/components/dashboard/storefront-cover-editor"
import { useAdminSubscriptionPlans } from "@/hooks"
import {
  hasPlatformPermission,
  type AdminPlanTier,
  type AdminStoreRecord,
  type AdminStoreStatus,
  type KhqrTier,
} from "@/lib/admin-types"
import { resolveStorefrontUrlPrefix } from "@/lib/app-url"
import { formatMoney } from "@/lib/hangbong-types"
import { prepareValidatedImageUpload } from "@/lib/upload-image"
import { queryKeys } from "@/lib/query/keys"
import { createAdminScope } from "@/lib/query/scope"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { ButtonNextLink } from "@/components/ui/links"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

type StatusFilter = "all" | AdminStoreStatus
type PlanFilter = "all" | AdminPlanTier
type DrawerTab = "health" | "entitlements" | "lifecycle"

const STATUS_BADGE: Record<
  AdminStoreStatus,
  { label: string; type: ChipTone }
> = {
  active: { label: "Active", type: "green" },
  draft: { label: "Draft", type: "amber" },
  suspended: { label: "Suspended", type: "red" },
}

const PLAN_BADGE: Record<AdminPlanTier, { label: string; type: ChipTone }> = {
  free: { label: "Free", type: "gray" },
  starter: { label: "Starter", type: "blue" },
  growth: { label: "Growth", type: "cyan" },
  pro: { label: "Pro", type: "purple" },
}

const PLAN_FILTER_OPTIONS: readonly { value: PlanFilter; label: string }[] = [
  { value: "all", label: "All plans" },
  { value: "free", label: "Free" },
  { value: "starter", label: "Starter" },
  { value: "growth", label: "Growth" },
  { value: "pro", label: "Pro" },
]

const ALERT_MILESTONE_OPTIONS: readonly SubscriptionAlertMilestone[] = [
  "manual",
  "7d",
  "3d",
  "1d",
  "past_due",
  "expired",
]

const ALERT_MILESTONE_META: Record<
  SubscriptionAlertMilestone,
  { label: string; type: ChipTone }
> = {
  "7d": { label: "7d", type: "blue" },
  "3d": { label: "3d", type: "amber" },
  "1d": { label: "1d", type: "orange" },
  past_due: { label: "Past due", type: "amber" },
  expired: { label: "Expired", type: "red" },
  manual: { label: "Manual", type: "purple" },
}

const ALERT_CHANNEL_LABEL: Record<SubscriptionAlertChannel, string> = {
  email: "Email",
  telegram: "Telegram",
  in_app: "In-app",
}

const ALERT_DELIVERY_STATUS_META: Record<
  SubscriptionAlertDeliveryStatus,
  { label: string; type: ChipTone }
> = {
  sent: { label: "Sent", type: "green" },
  failed: { label: "Failed", type: "red" },
  skipped: { label: "Skipped", type: "gray" },
  pending: { label: "Pending", type: "amber" },
}

function getSubscriptionStatusBadge(
  subscription?: StoreSubscriptionDto | null
): { label: string; type: ChipTone } | null {
  if (subscription?.status === "trialing") {
    return { label: "Trial", type: "blue" }
  }
  if (subscription?.status === "past_due") {
    return { label: "Past due", type: "amber" }
  }
  return null
}

function formatAlertTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—"
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
}

function formatReminderToast(
  result: AdminTriggerSubscriptionReminderResponse
): { kind: "success" | "warning"; heading: string; description?: string } {
  const totalSent =
    result.emailSentCount + result.telegramSentCount + result.inAppSentCount
  const failedCount = result.deliveries.filter(
    (item) => item.status === "failed"
  ).length
  const skippedCount = result.deliveries.filter(
    (item) => item.status === "skipped"
  ).length
  const issueParts: string[] = []
  if (failedCount > 0) {
    issueParts.push(`${failedCount} failed`)
  }
  if (skippedCount > 0) {
    issueParts.push(`${skippedCount} skipped`)
  }
  const issueSummary =
    issueParts.length > 0 ? `${issueParts.join(", ")}.` : undefined

  if (totalSent === 0) {
    return {
      kind: "warning",
      heading: "No reminders delivered",
      description:
        issueSummary ?? "No eligible recipients found for this store.",
    }
  }

  const parts: string[] = []
  if (result.emailSentCount > 0) {
    parts.push(
      `${result.emailSentCount} ${result.emailSentCount === 1 ? "email" : "emails"}`
    )
  }
  if (result.telegramSentCount > 0) {
    parts.push(`${result.telegramSentCount} Telegram`)
  }
  if (result.inAppSentCount > 0) {
    parts.push(
      `${result.inAppSentCount} in-app ${result.inAppSentCount === 1 ? "alert" : "alerts"}`
    )
  }

  const heading =
    parts.length === 1 && result.telegramSentCount > 0
      ? `Sent ${result.telegramSentCount} Telegram ${result.telegramSentCount === 1 ? "alert" : "alerts"}`
      : `Sent ${parts.join(", ")}`

  return {
    kind: "success",
    heading,
    description: issueSummary,
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
}

function getWebhookBadge(store: AdminStoreRecord): {
  label: string
  type: ChipTone
} {
  if (!store.botConnected) {
    return { label: "Not connected", type: "gray" }
  }
  return store.webhookHealthy
    ? { label: "Connected", type: "green" }
    : { label: "Webhook error", type: "red" }
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—"
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function StorePlanTabForm({
  store,
  plans,
  savingPlan,
  onActivatePlan,
}: {
  store: AdminStoreRecord
  plans: readonly SubscriptionPlanDto[]
  savingPlan: boolean
  onActivatePlan: (
    storeId: string,
    input: Parameters<ReturnType<typeof useAdmin>["activateStorePlan"]>[1]
  ) => Promise<boolean>
}) {
  const [plan, setPlan] = React.useState<AdminPlanTier>(store.plan)
  const [subscriptionStatus, setSubscriptionStatus] =
    React.useState<AdminPlanActivationStatus>(
      store.subscription?.status === "trialing" ? "trialing" : "active"
    )
  const [billingCycle, setBillingCycle] =
    React.useState<SubscriptionBillingCycle>(
      store.subscription?.billingCycle ?? "monthly"
    )
  const [durationMode, setDurationMode] = React.useState<AdminPlanDurationMode>(
    store.plan !== "free" &&
      store.subscription?.status !== "trialing" &&
      store.subscription &&
      !store.subscription.currentPeriodEnd
      ? "no_expiry"
      : "cycle"
  )
  const [durationDays, setDurationDays] = React.useState(
    store.subscription?.status === "trialing" ? "14" : "30"
  )
  const [extendCurrentPeriod, setExtendCurrentPeriod] = React.useState(false)
  const [maxProducts, setMaxProducts] = React.useState(
    String(store.maxProducts)
  )
  const [khqrTier, setKhqrTier] = React.useState<KhqrTier>(store.khqrTier)
  const [walletEnabled, setWalletEnabled] = React.useState(store.walletEnabled)
  const [note, setNote] = React.useState("")

  const handlePlanChange = (nextPlan: AdminPlanTier) => {
    setPlan(nextPlan)
    const preset = resolvePlanDefaults(nextPlan, plans)
    setMaxProducts(String(preset.maxProducts))
    setKhqrTier(preset.khqrTier)
    setWalletEnabled(preset.walletEnabled)
    if (nextPlan === "free") {
      setSubscriptionStatus("active")
      setExtendCurrentPeriod(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (savingPlan) return
    const parsedMax = Math.max(1, Number.parseInt(maxProducts, 10) || 20)
    const effectiveStatus: AdminPlanActivationStatus =
      plan === "free" ? "active" : subscriptionStatus
    const effectiveMode: AdminPlanDurationMode =
      effectiveStatus === "trialing" && durationMode === "no_expiry"
        ? "custom_days"
        : durationMode
    const parsedDays = Math.max(
      1,
      Math.min(
        3650,
        Number.parseInt(durationDays, 10) ||
          (effectiveStatus === "trialing" ? 14 : 30)
      )
    )
    const ok = await onActivatePlan(store.id, {
      planCode: plan,
      billingCycle,
      durationMode: effectiveMode,
      durationDays: effectiveMode === "custom_days" ? parsedDays : undefined,
      subscriptionStatus: effectiveStatus,
      extendCurrentPeriod:
        plan !== "free" && effectiveMode !== "no_expiry"
          ? extendCurrentPeriod
          : false,
      maxProducts: parsedMax,
      khqrTier,
      walletEnabled,
      note: note.trim() || undefined,
    })
    if (ok) {
      setNote("")
    }
  }

  const subStatus = store.subscription?.status
  const subBadge: { label: string; type: ChipTone } =
    subStatus === "trialing"
      ? { label: "Trial", type: "blue" }
      : subStatus === "past_due"
        ? { label: "Past due", type: "amber" }
        : subStatus === "expired"
          ? { label: "Expired", type: "red" }
          : { label: "Active", type: "green" }

  const canExtendExisting = Boolean(
    store.subscription &&
    (store.subscription.status === "active" ||
      store.subscription.status === "trialing") &&
    store.subscription.planCode === plan &&
    store.subscription.currentPeriodEnd
  )

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5 rounded-lg bg-background-secondary-default px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-body-medium text-text-primary">
              Current plan: {resolvePlanDefaults(store.plan, plans).label}
            </span>
            <Chip variant="caption" color={chipColor(subBadge.type)}>
              {subBadge.label}
            </Chip>
          </div>
          <span className="text-body-2-regular text-text-tertiary tabular-nums">
            {store.productCount} / {store.maxProducts} products
          </span>
        </div>
        <span className="text-body-2-regular text-text-secondary tabular-nums">
          {formatSubscriptionSummary(store.subscription)}
        </span>
      </div>

      <PlanScheduleFields
        planCode={plan}
        onPlanChange={handlePlanChange}
        subscriptionStatus={subscriptionStatus}
        onSubscriptionStatusChange={setSubscriptionStatus}
        billingCycle={billingCycle}
        onBillingCycleChange={setBillingCycle}
        durationMode={durationMode}
        onDurationModeChange={setDurationMode}
        durationDays={durationDays}
        onDurationDaysChange={setDurationDays}
        plans={plans}
        canExtendCurrentPeriod={canExtendExisting}
        extendCurrentPeriod={extendCurrentPeriod}
        onExtendCurrentPeriodChange={setExtendCurrentPeriod}
        currentPeriodEnd={store.subscription?.currentPeriodEnd}
        note={note}
        onNoteChange={setNote}
        ariaLabelPrefix="Store plan"
      />

      <div className="flex flex-col gap-3.5 border-t border-border-button-default pt-4">
        <span className="text-body-2-medium text-text-secondary">
          Quota & payment overrides
        </span>

        <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
          <NumberInput
            id="store-plan-max-products"
            label="Max products quota"
            inputMode="numeric"
            min={1}
            max={100000}
            value={maxProducts}
            onChange={(value) => setMaxProducts(value)}
          />

          <div className="flex flex-col gap-1.5">
            <span
              id="store-plan-khqr-label"
              className="text-body-medium text-text-primary"
            >
              KHQR tier
            </span>
            <Select
              aria-labelledby="store-plan-khqr-label"
              className="w-full"
              selectedKey={khqrTier}
              onSelectionChange={(key) => {
                const next = String(key)
                setKhqrTier(next as KhqrTier)
              }}
            >
              <SelectItem id="tier1">Tier 1 (Slip)</SelectItem>
              <SelectItem id="tier2">Tier 2 (Auto)</SelectItem>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor="store-plan-wallet-switch"
            className="cursor-pointer text-body-regular text-text-primary select-none"
          >
            Customer store wallet enabled
          </label>
          <Switch
            id="store-plan-wallet-switch"
            isSelected={walletEnabled}
            onChange={setWalletEnabled}
          />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <LoadingButton
          size="small"
          leadingIcon={RiCheckLine}
          isLoading={savingPlan}
          type="submit"
        >
          Activate plan
        </LoadingButton>
      </div>
    </form>
  )
}

function StoreExpiryAlertsSection({
  store,
  canWriteEntitlements,
  alerts,
  loading,
  fetching,
  error,
  sending,
  onRetry,
  onSendReminder,
}: {
  store: AdminStoreRecord
  canWriteEntitlements: boolean
  alerts: readonly SubscriptionAlertDeliveryDto[]
  loading: boolean
  fetching: boolean
  error: string | null
  sending: boolean
  onRetry: () => Promise<unknown>
  onSendReminder: (milestone: SubscriptionAlertMilestone) => Promise<void>
}) {
  const [milestone, setMilestone] =
    React.useState<SubscriptionAlertMilestone>("manual")
  const selectedMilestoneMeta = ALERT_MILESTONE_META[milestone]

  const rows = (
    <div className="divide-y divide-separator-border">
      {alerts.map((delivery) => {
        const milestoneMeta = ALERT_MILESTONE_META[delivery.milestone]
        const statusMeta = ALERT_DELIVERY_STATUS_META[delivery.status]
        const showErrorSubline =
          (delivery.status === "failed" || delivery.status === "skipped") &&
          Boolean(delivery.errorMessage)
        return (
          <div key={delivery.id} className="flex flex-col gap-1 px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Chip variant="caption" color={chipColor(milestoneMeta.type)}>
                  {milestoneMeta.label}
                </Chip>
                <span className="shrink-0 text-body-2-medium text-text-primary">
                  {ALERT_CHANNEL_LABEL[delivery.channel]}
                </span>
                <span
                  title={delivery.recipient}
                  className="min-w-0 truncate font-mono text-caption-1-regular text-text-tertiary tabular-nums"
                >
                  {delivery.recipient}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span title={delivery.errorMessage ?? undefined}>
                  <Chip variant="caption" color={chipColor(statusMeta.type)}>
                    {statusMeta.label}
                  </Chip>
                </span>
                <span className="text-caption-1-regular whitespace-nowrap text-text-tertiary tabular-nums">
                  {formatAlertTimestamp(delivery.sentAt ?? delivery.createdAt)}
                </span>
              </div>
            </div>
            {showErrorSubline ? (
              <p
                title={delivery.errorMessage ?? undefined}
                className={cx(
                  "truncate text-caption-1-regular",
                  delivery.status === "failed"
                    ? "text-text-error-primary"
                    : "text-text-tertiary"
                )}
              >
                {delivery.errorMessage}
              </p>
            ) : null}
          </div>
        )
      })}
    </div>
  )

  return (
    <section
      aria-labelledby="store-expiry-alerts-heading"
      className="flex flex-col rounded-3xl border border-border-button-default bg-background-full"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3
            id="store-expiry-alerts-heading"
            className="text-headline-medium text-text-primary"
          >
            Expiry alerts
          </h3>
          <p className="text-body-2-regular text-text-secondary">
            Email, Telegram, and in-app renewal reminders.
          </p>
        </div>
        {canWriteEntitlements ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Select
              size="sm"
              aria-label={`${selectedMilestoneMeta.label} — reminder milestone for ${store.name}`}
              className="min-w-24"
              isDisabled={sending}
              selectedKey={milestone}
              onSelectionChange={(key) => {
                const next = String(key)
                setMilestone(next as SubscriptionAlertMilestone)
              }}
            >
              {ALERT_MILESTONE_OPTIONS.map((option) => (
                <SelectItem
                  id={option}
                  key={option}
                  textValue={ALERT_MILESTONE_META[option].label}
                >
                  {ALERT_MILESTONE_META[option].label}
                </SelectItem>
              ))}
            </Select>
            <LoadingButton
              variant="secondary"
              size="small"
              isLoading={sending}
              type="button"
              onClick={() => void onSendReminder(milestone)}
            >
              Send reminder
            </LoadingButton>
          </div>
        ) : null}
      </div>

      <div className="border-t border-border-button-default">
        {loading && alerts.length === 0 ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading expiry alert history"
            className="divide-y divide-separator-border"
          >
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "44px", height: "18px" }}
                  />
                  <Skeleton style={{ width: "52px", height: "14px" }} />
                  <Skeleton style={{ width: "96px", height: "12px" }} />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "48px", height: "18px" }}
                  />
                  <Skeleton style={{ width: "68px", height: "12px" }} />
                </div>
              </div>
            ))}
          </div>
        ) : error && alerts.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-status-rose-background px-4 py-3">
            <span className="text-body-2-regular text-text-error-primary">
              {error}
            </span>
            <LoadingButton
              variant="secondary"
              size="xs"
              leadingIcon={RiRefreshLine}
              isLoading={fetching}
              type="button"
              onClick={() => void onRetry()}
            >
              Retry
            </LoadingButton>
          </div>
        ) : alerts.length === 0 ? (
          <EmptyState
            figure="no-prompts"
            size="inline"
            title="No alerts sent yet"
            description="Scheduled reminders and manual alerts for this store appear here."
            className="px-4 py-6"
          />
        ) : alerts.length > 6 ? (
          <div className="max-h-72 overflow-y-auto overscroll-contain [&>div]:block!">
            {rows}
          </div>
        ) : (
          rows
        )}

        {error && alerts.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-button-default bg-status-rose-background px-4 py-2.5">
            <span className="text-body-2-regular text-text-error-primary">
              {error}
            </span>
            <LoadingButton
              variant="secondary"
              size="xs"
              leadingIcon={RiRefreshLine}
              isLoading={fetching}
              type="button"
              onClick={() => void onRetry()}
            >
              Retry
            </LoadingButton>
          </div>
        ) : null}
      </div>
    </section>
  )
}

function StoreRowActionsMenu({
  store,
  canWriteEntitlements,
  canImpersonate,
  canSuspend,
  canManageUsers,
  rowBusy,
  onOpenDrawer,
  onImpersonate,
  onResyncWebhook,
  onSyncLogo,
  onSuspend,
  onReactivate,
}: {
  store: AdminStoreRecord
  canWriteEntitlements: boolean
  canImpersonate: boolean
  canSuspend: boolean
  canManageUsers: boolean
  rowBusy: boolean
  onOpenDrawer: (storeId: string, tab: DrawerTab) => void
  onImpersonate: (store: AdminStoreRecord) => void
  onResyncWebhook: (storeId: string) => void
  onSyncLogo: (storeId: string) => void
  onSuspend: (store: AdminStoreRecord) => void
  onReactivate: (store: AdminStoreRecord) => void
}) {
  const showSupportGroup =
    canImpersonate ||
    (canManageUsers && Boolean(store.ownerEmail)) ||
    (canSuspend && store.botConnected)

  return (
    <ActionMenu
      aria-label={`Support and lifecycle actions for ${store.name}`}
      trigger={
        <IconButton
          icon={RiMoreLine}
          type="button"
          disabled={rowBusy}
          aria-label={`Support and lifecycle actions for ${store.name}`}
          onClick={(event) => event.stopPropagation()}
          className="relative z-10 text-text-tertiary group-hover/row:text-text-primary hover:text-text-primary focus-visible:text-text-primary"
        />
      }
    >
      <ActionMenuItem
        icon={RiInformationLine}
        onAction={() => onOpenDrawer(store.id, "health")}
      >
        Store details
      </ActionMenuItem>
      {canWriteEntitlements ? (
        <ActionMenuItem
          icon={RiEqualizerLine}
          onAction={() => onOpenDrawer(store.id, "entitlements")}
        >
          Plan & quota
        </ActionMenuItem>
      ) : null}
      {showSupportGroup ? (
        <>
          <ActionMenuSeparator />
          {canImpersonate ? (
            <ActionMenuItem
              icon={RiEyeLine}
              onAction={() => onImpersonate(store)}
            >
              View store (read-only)
            </ActionMenuItem>
          ) : null}
          {canManageUsers && store.ownerEmail ? (
            <ActionMenuItem
              icon={RiExternalLinkLine}
              href={`/admin/approvals?q=${encodeURIComponent(store.ownerEmail)}`}
            >
              Review owner status
            </ActionMenuItem>
          ) : null}
          {canSuspend && store.botConnected && store.status !== "suspended" ? (
            <ActionMenuItem
              icon={RiRefreshLine}
              onAction={() => onResyncWebhook(store.id)}
            >
              Resync webhook
            </ActionMenuItem>
          ) : null}
          {canSuspend && store.botConnected ? (
            <ActionMenuItem
              icon={RiImageLine}
              onAction={() => onSyncLogo(store.id)}
            >
              Sync bot logo
            </ActionMenuItem>
          ) : null}
        </>
      ) : null}
      {canSuspend ? (
        <>
          <ActionMenuSeparator />
          {store.status === "suspended" ? (
            <ActionMenuItem
              icon={RiRefreshLine}
              onAction={() => onReactivate(store)}
            >
              Reactivate store
            </ActionMenuItem>
          ) : (
            <ActionMenuItem
              icon={RiAlertLine}
              variant="danger"
              onAction={() => onSuspend(store)}
            >
              Suspend store
            </ActionMenuItem>
          )}
        </>
      ) : null}
    </ActionMenu>
  )
}

function StoreLifecycleDrawer({
  open,
  store,
  initialTab,
  plans,
  onClose,
  onOpenImpersonate,
  onOpenReactivate,
  onOpenSuspend,
}: {
  open: boolean
  store: AdminStoreRecord | null
  initialTab: DrawerTab
  plans: readonly SubscriptionPlanDto[]
  onClose: () => void
  onOpenImpersonate: (store: AdminStoreRecord) => void
  onOpenReactivate: (store: AdminStoreRecord) => void
  onOpenSuspend: (store: AdminStoreRecord) => void
}) {
  const {
    principalId,
    adminRole,
    impersonation,
    isActionPending,
    activateStorePlan,
    fetchStoreSubscriptionAlerts,
    sendStoreSubscriptionReminder,
    resyncWebhook,
    syncStoreLogo,
    uploadStoreCover,
    removeStoreCover,
  } = useAdmin()

  const adminScope = React.useMemo(
    () =>
      createAdminScope({
        principalId,
        impersonationSessionId: impersonation?.id,
      }),
    [impersonation?.id, principalId]
  )
  const storeId = store?.id ?? ""
  const alertsQuery = useQuery({
    queryKey: queryKeys.adminStoreSubscriptionAlerts(adminScope, storeId, {
      limit: 30,
    }),
    enabled: open && Boolean(storeId),
    staleTime: 30_000,
    queryFn: () => fetchStoreSubscriptionAlerts(storeId, 30),
  })

  const canSuspend = hasPlatformPermission(adminRole, "stores:suspend")
  const canWriteEntitlements = hasPlatformPermission(
    adminRole,
    "entitlements:write"
  )
  const canImpersonate = hasPlatformPermission(adminRole, "impersonate:create")
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")

  const syncingLogo = store ? isActionPending(`store:logo:${store.id}`) : false
  const updatingCover = store
    ? isActionPending(`store:cover:${store.id}`)
    : false
  const resyncingWebhook = store
    ? isActionPending(`store:webhook:${store.id}`)
    : false
  const savingPlan = store
    ? isActionPending(`store:plan:${store.id}`) ||
      isActionPending(`store:entitlement:${store.id}`)
    : false
  const sendingReminder = store
    ? isActionPending(`store:reminder:${store.id}`)
    : false
  const reactivating = store
    ? isActionPending(`store:reactivate:${store.id}`)
    : false
  const suspending = store
    ? isActionPending(`store:suspend:${store.id}`)
    : false
  const impersonating = store
    ? isActionPending(`store:impersonate:${store.id}`)
    : false
  const [copiedSlug, setCopiedSlug] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const storefrontUrl = store
    ? `${resolveStorefrontUrlPrefix()}${store.slug}`
    : ""

  const handleCopyStorefront = async () => {
    if (!storefrontUrl) return
    try {
      await navigator.clipboard.writeText(storefrontUrl)
      setCopiedSlug(true)
      toast.success("Storefront link copied")
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedSlug(false), 1800)
    } catch {
      toast.error("Could not copy storefront link")
    }
  }

  const handleSendReminder = async (milestone: SubscriptionAlertMilestone) => {
    if (!store || sendingReminder) return
    try {
      const result = await sendStoreSubscriptionReminder(store.id, {
        milestone,
      })
      const feedback = formatReminderToast(result)
      if (feedback.kind === "success") {
        toast.success(feedback.heading, {
          description: feedback.description,
        })
      } else {
        toast.warning(feedback.heading, {
          description: feedback.description,
        })
      }
      await alertsQuery.refetch()
    } catch (error) {
      toast.warning(
        error instanceof Error ? error.message : "Could not send reminder"
      )
    }
  }

  const webhookBadge = store ? getWebhookBadge(store) : null
  const planBadge = store ? PLAN_BADGE[store.plan] : null
  const subStatusBadge = store
    ? getSubscriptionStatusBadge(store.subscription)
    : null
  const kycBadge: { label: string; type: ChipTone } | null = store
    ? store.kycStatus === "verified"
      ? { label: "Verified", type: "green" }
      : store.kycStatus === "pending"
        ? { label: "Pending", type: "amber" }
        : store.kycStatus === "rejected"
          ? { label: "Rejected", type: "red" }
          : { label: "Unsubmitted", type: "gray" }
    : null

  return (
    <Drawer
      size="lg"
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      {store ? (
        <>
          <DrawerHeader
            title={
              <span className="flex min-w-0 items-center gap-3">
                <StoreLogo src={store.logoUrl} name={store.name} size="lg" />
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="text-headline-medium leading-relaxed wrap-anywhere">
                    {store.name}
                  </span>
                  <Chip
                    variant="caption"
                    color={chipColor(STATUS_BADGE[store.status].type)}
                  >
                    {STATUS_BADGE[store.status].label}
                  </Chip>
                  {subStatusBadge ? (
                    <Chip
                      variant="caption"
                      color={chipColor(subStatusBadge.type)}
                    >
                      {subStatusBadge.label}
                    </Chip>
                  ) : null}
                </span>
              </span>
            }
            description={
              store.ownerEmail
                ? `${store.ownerName} · ${store.ownerEmail}`
                : store.ownerName
            }
          >
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-2xl bg-background-secondary-default px-3.5 py-2.5 sm:grid-cols-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption-1-regular text-text-tertiary">
                  24h GMV
                </dt>
                <dd className="truncate text-body-medium text-text-primary tabular-nums">
                  {formatMoney(store.gmv24hMinorUsd, "USD")}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption-1-regular text-text-tertiary">
                  24h orders
                </dt>
                <dd className="truncate text-body-medium text-text-primary tabular-nums">
                  {store.orders24h}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption-1-regular text-text-tertiary">
                  Products
                </dt>
                <dd className="truncate text-body-medium text-text-primary tabular-nums">
                  {store.productCount}/{store.maxProducts}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption-1-regular text-text-tertiary">
                  Plan
                </dt>
                <dd className="flex items-center pt-0.5">
                  {planBadge ? (
                    <Chip variant="caption" color={chipColor(planBadge.type)}>
                      {planBadge.label}
                    </Chip>
                  ) : null}
                </dd>
              </div>
            </dl>
          </DrawerHeader>

          <DrawerBody className="flex flex-1 flex-col gap-5">
            {store.status === "suspended" && store.suspendedReason ? (
              <div
                role="status"
                className="flex flex-col gap-1 rounded-lg bg-status-rose-background px-3.5 py-3 text-text-error-primary"
              >
                <span className="text-body-2-medium">
                  Suspended ({formatShortDate(store.suspendedAt)})
                </span>
                <span className="text-body-regular">
                  {store.suspendedReason}
                </span>
              </div>
            ) : null}

            <Tabs
              key={`${store.id}:${initialTab}`}
              defaultSelectedKey={initialTab}
              className="flex flex-col gap-5"
            >
              <TabList aria-label="Store administration sections">
                <Tab id="health">Health</Tab>
                <Tab id="entitlements">Plan & quota</Tab>
                <Tab id="lifecycle">Lifecycle</Tab>
              </TabList>

              <TabPanel id="health" className="flex flex-col gap-6">
                <section
                  aria-labelledby="store-details-overview-heading"
                  className="flex flex-col gap-3"
                >
                  <h2
                    id="store-details-overview-heading"
                    className="text-headline-medium text-text-primary"
                  >
                    Store profile
                  </h2>

                  <StorefrontCoverEditor
                    coverImageUrl={store.coverImageUrl}
                    logoUrl={store.logoUrl}
                    storeName={store.name}
                    canEdit={canSuspend}
                    busy={updatingCover}
                    compact
                    onUploadCroppedFile={async (file) => {
                      const prepared = await prepareValidatedImageUpload(file)
                      if (!prepared) return false
                      return uploadStoreCover(store.id, prepared)
                    }}
                    onRemoveCover={() => removeStoreCover(store.id)}
                  />

                  <dl className="divide-y divide-separator-border text-body-regular">
                    <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Storefront link
                      </dt>
                      <dd className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-mono text-body-2-regular text-text-primary">
                          {storefrontUrl}
                        </span>
                        <IconButton
                          icon={copiedSlug ? RiCheckLine : RiFileCopyLine}
                          type="button"
                          aria-label={`Copy storefront link for ${store.name}`}
                          onClick={() => void handleCopyStorefront()}
                          className="shrink-0 text-text-tertiary hover:text-text-primary"
                        />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Location
                      </dt>
                      <dd className="truncate text-end text-text-primary">
                        {store.location || "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Team members
                      </dt>
                      <dd className="text-text-primary tabular-nums">
                        {store.staffCount}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Created
                      </dt>
                      <dd className="text-text-primary tabular-nums">
                        {formatShortDate(store.createdAt)}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section
                  aria-labelledby="store-details-health-heading"
                  className="flex flex-col gap-3 border-t border-border-button-default pt-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="store-details-health-heading"
                      className="text-headline-medium text-text-primary"
                    >
                      Bot & payment health
                    </h2>
                    {canSuspend && store.botConnected ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <LoadingButton
                          variant="secondary"
                          size="small"
                          leadingIcon={RiImageLine}
                          isLoading={syncingLogo}
                          type="button"
                          onClick={() => void syncStoreLogo(store.id)}
                        >
                          Sync logo
                        </LoadingButton>
                        {store.status !== "suspended" ? (
                          <LoadingButton
                            variant="secondary"
                            size="small"
                            leadingIcon={RiRefreshLine}
                            isLoading={resyncingWebhook}
                            type="button"
                            onClick={() => void resyncWebhook(store.id)}
                          >
                            Resync webhook
                          </LoadingButton>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <dl className="divide-y divide-separator-border text-body-regular">
                    <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Telegram bot
                      </dt>
                      <dd
                        className={cx(
                          "truncate text-end",
                          store.botConnected
                            ? "font-mono text-body-2-regular text-text-primary"
                            : "text-text-tertiary"
                        )}
                      >
                        {store.botConnected
                          ? store.botUsername
                          : "Not connected"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Webhook status
                      </dt>
                      <dd>
                        {webhookBadge ? (
                          <Chip
                            variant="caption"
                            color={chipColor(webhookBadge.type)}
                          >
                            {webhookBadge.label}
                          </Chip>
                        ) : null}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        Masked Bakong ID
                      </dt>
                      <dd className="truncate text-end font-mono text-body-2-regular text-text-primary">
                        {store.maskedBakongId || "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                      <dt className="shrink-0 text-body-2-regular text-text-tertiary">
                        KYC verification
                      </dt>
                      <dd>
                        {kycBadge ? (
                          <Chip
                            variant="caption"
                            color={chipColor(kycBadge.type)}
                          >
                            {kycBadge.label}
                          </Chip>
                        ) : null}
                      </dd>
                    </div>
                  </dl>

                  {store.recentWebhooks.length > 0 ? (
                    <div className="flex flex-col gap-2 border-t border-border-button-default pt-4">
                      <h3 className="text-body-2-medium text-text-secondary">
                        Recent webhook deliveries
                      </h3>
                      <div className="divide-y divide-separator-border">
                        {store.recentWebhooks.map((wh) => (
                          <div
                            key={wh.id}
                            className="flex items-center justify-between gap-2 py-2 text-body-2-regular first:pt-0 last:pb-0"
                          >
                            <span className="min-w-0 truncate font-mono text-text-secondary">
                              {wh.event}
                            </span>
                            <div className="flex shrink-0 items-center gap-2 tabular-nums">
                              <Chip
                                variant="caption"
                                color={wh.statusCode < 300 ? "lime" : "rose"}
                              >
                                {String(wh.statusCode)}
                              </Chip>
                              <span className="text-text-tertiary">
                                {wh.latencyMs}ms · {wh.timestamp}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </section>
              </TabPanel>

              <TabPanel id="entitlements" className="mt-0 flex flex-col gap-6">
                {canWriteEntitlements ? (
                  <StorePlanTabForm
                    key={`${store.id}:${store.plan}:${store.maxProducts}:${store.khqrTier}:${store.walletEnabled}:${store.subscription?.status ?? ""}:${store.subscription?.updatedAt ?? ""}`}
                    store={store}
                    plans={plans}
                    savingPlan={savingPlan}
                    onActivatePlan={activateStorePlan}
                  />
                ) : (
                  <p className="text-body-regular text-text-secondary">
                    Switch to Platform admin or Super admin to manage store
                    plans and entitlements.
                  </p>
                )}

                <StoreExpiryAlertsSection
                  key={store.id}
                  store={store}
                  canWriteEntitlements={canWriteEntitlements}
                  alerts={alertsQuery.data ?? []}
                  loading={alertsQuery.isLoading}
                  fetching={alertsQuery.isFetching}
                  error={
                    alertsQuery.error instanceof Error
                      ? alertsQuery.error.message
                      : alertsQuery.error
                        ? "Could not load alert history."
                        : null
                  }
                  sending={sendingReminder}
                  onRetry={() => alertsQuery.refetch()}
                  onSendReminder={handleSendReminder}
                />
              </TabPanel>

              <TabPanel id="lifecycle">
                {canImpersonate || canSuspend || canManageUsers ? (
                  <section
                    aria-labelledby="store-details-lifecycle-heading"
                    className="flex flex-col gap-3"
                  >
                    <h2
                      id="store-details-lifecycle-heading"
                      className="text-headline-medium text-text-primary"
                    >
                      Support & lifecycle
                    </h2>
                    <div className="divide-y divide-separator-border">
                      {canImpersonate ? (
                        <div className="flex flex-col gap-3 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-body-medium text-text-primary">
                              Read-only support session
                            </span>
                            <span className="max-w-prose text-body-2-regular text-text-secondary">
                              Inspect this store for 15 minutes with all
                              mutations locked.
                            </span>
                          </div>
                          <Button
                            variant="secondary"
                            size="small"
                            leadingIcon={RiEyeLine}
                            type="button"
                            disabled={impersonating}
                            onClick={() => onOpenImpersonate(store)}
                            className="shrink-0 self-start sm:self-center"
                          >
                            View store
                          </Button>
                        </div>
                      ) : null}

                      {canManageUsers && store.ownerEmail ? (
                        <div className="flex flex-col gap-3 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-body-medium text-text-primary">
                              Owner approval record
                            </span>
                            <span className="max-w-prose truncate text-body-2-regular text-text-secondary">
                              {store.ownerEmail}
                            </span>
                          </div>
                          <ButtonNextLink
                            variant="secondary"
                            size="small"
                            trailingIcon={RiArrowRightUpLine}
                            href={`/admin/approvals?q=${encodeURIComponent(store.ownerEmail)}`}
                            className="shrink-0 self-start sm:self-center"
                          >
                            Review owner
                          </ButtonNextLink>
                        </div>
                      ) : null}

                      {canSuspend ? (
                        <div className="flex flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-body-medium text-text-primary">
                              {store.status === "suspended"
                                ? "Restore store access"
                                : "Suspend store"}
                            </span>
                            <span className="max-w-prose text-body-2-regular text-text-secondary">
                              {store.status === "suspended"
                                ? "Re-enable checkout and optionally resync the Telegram bot webhook."
                                : "Deletes the Telegram webhook, blocks checkout, and writes an audit log."}
                            </span>
                          </div>
                          {store.status === "suspended" ? (
                            <LoadingButton
                              variant="secondary"
                              size="small"
                              leadingIcon={RiRefreshLine}
                              isLoading={reactivating}
                              type="button"
                              onClick={() => onOpenReactivate(store)}
                              className="shrink-0 self-start sm:self-center"
                            >
                              Reactivate
                            </LoadingButton>
                          ) : (
                            <Button
                              variant="secondary"
                              size="small"
                              type="button"
                              disabled={suspending}
                              onClick={() => onOpenSuspend(store)}
                              className="shrink-0 self-start text-text-error-primary hover:bg-status-rose-background sm:self-center"
                            >
                              Suspend store
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </section>
                ) : (
                  <p className="text-body-regular text-text-secondary">
                    Switch to Platform admin or Super admin to impersonate or
                    suspend stores.
                  </p>
                )}
              </TabPanel>
            </Tabs>
          </DrawerBody>
        </>
      ) : null}
    </Drawer>
  )
}

function AdminStoresContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const {
    principalId,
    adminRole,
    impersonation,
    stores,
    storesStatus,
    isActionPending,
    suspendStore,
    reactivateStore,
    resyncWebhook,
    syncStoreLogo,
    startImpersonation,
  } = useAdmin()
  const plansQuery = useAdminSubscriptionPlans({
    enabled:
      Boolean(principalId) && hasPlatformPermission(adminRole, "billing:read"),
    principalId,
    impersonationSessionId: impersonation?.id,
  })

  const canSuspend = hasPlatformPermission(adminRole, "stores:suspend")
  const canWriteEntitlements = hasPlatformPermission(
    adminRole,
    "entitlements:write"
  )
  const canImpersonate = hasPlatformPermission(adminRole, "impersonate:create")
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")

  const [query, setQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [planFilter, setPlanFilter] = React.useState<PlanFilter>("all")
  const [selectedStoreId, setSelectedStoreId] = React.useState<string | null>(
    () => searchParams.get("store")
  )
  const [drawerTab, setDrawerTab] = React.useState<DrawerTab>("health")
  const [retainedDrawerStore, setRetainedDrawerStore] =
    React.useState<AdminStoreRecord | null>(null)

  const [suspendTarget, setSuspendTarget] =
    React.useState<AdminStoreRecord | null>(null)
  const [suspendDialogOpen, setSuspendDialogOpen] = React.useState(false)
  const [suspendReason, setSuspendReason] = React.useState("")
  const [suspendError, setSuspendError] = React.useState<string | null>(null)
  const suspendInputRef = React.useRef<HTMLTextAreaElement | null>(null)

  const [reactivateTarget, setReactivateTarget] =
    React.useState<AdminStoreRecord | null>(null)
  const [reactivateDialogOpen, setReactivateDialogOpen] = React.useState(false)
  const [alsoResyncBot, setAlsoResyncBot] = React.useState(true)
  const [reactivatingChain, setReactivatingChain] = React.useState(false)

  const [impersonateTarget, setImpersonateTarget] =
    React.useState<AdminStoreRecord | null>(null)
  const [impersonateDialogOpen, setImpersonateDialogOpen] =
    React.useState(false)
  const [impersonateReason, setImpersonateReason] = React.useState("")
  const [impersonateError, setImpersonateError] = React.useState<string | null>(
    null
  )
  const impersonateInputRef = React.useRef<HTMLInputElement | null>(null)

  const suspending = suspendTarget
    ? isActionPending(`store:suspend:${suspendTarget.id}`)
    : false
  const reactivating = reactivateTarget
    ? isActionPending(`store:reactivate:${reactivateTarget.id}`)
    : false
  const impersonating = impersonateTarget
    ? isActionPending(`store:impersonate:${impersonateTarget.id}`)
    : false

  const openDrawer = React.useCallback((storeId: string, tab: DrawerTab) => {
    setDrawerTab(tab)
    setSelectedStoreId(storeId)
  }, [])

  const openSuspendDialog = React.useCallback((store: AdminStoreRecord) => {
    setSuspendReason("")
    setSuspendError(null)
    setSuspendTarget(store)
    setSuspendDialogOpen(true)
  }, [])

  const openReactivateDialog = React.useCallback((store: AdminStoreRecord) => {
    setAlsoResyncBot(true)
    setReactivateTarget(store)
    setReactivateDialogOpen(true)
  }, [])

  const openImpersonateDialog = React.useCallback((store: AdminStoreRecord) => {
    setImpersonateReason("")
    setImpersonateError(null)
    setImpersonateTarget(store)
    setImpersonateDialogOpen(true)
  }, [])

  const handleConfirmReactivate = async () => {
    if (!reactivateTarget || reactivating || reactivatingChain) return
    setReactivatingChain(true)
    try {
      const ok = await reactivateStore(reactivateTarget.id)
      if (!ok) return
      if (alsoResyncBot && reactivateTarget.botConnected) {
        const webhookOk = await resyncWebhook(reactivateTarget.id)
        if (webhookOk) {
          await syncStoreLogo(reactivateTarget.id)
        }
      }
      setReactivateDialogOpen(false)
    } finally {
      setReactivatingChain(false)
    }
  }

  const handleConfirmSuspend = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!suspendTarget || suspending) return
    if (!suspendReason.trim()) {
      setSuspendError("Enter a suspension reason or ticket reference.")
      suspendInputRef.current?.focus()
      return
    }
    setSuspendError(null)
    const ok = await suspendStore(suspendTarget.id, suspendReason.trim())
    if (!ok) return
    setSuspendReason("")
    setSuspendDialogOpen(false)
  }

  const handleStartImpersonation = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!impersonateTarget || impersonating) return
    if (!impersonateReason.trim()) {
      setImpersonateError("Enter a support ticket or reason.")
      impersonateInputRef.current?.focus()
      return
    }
    setImpersonateError(null)
    const ok = await startImpersonation(
      impersonateTarget.id,
      impersonateReason.trim()
    )
    if (!ok) return
    setImpersonateReason("")
    setImpersonateDialogOpen(false)
    setSelectedStoreId(null)
    router.push("/dashboard")
  }

  const statusCounts = React.useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: 0,
      active: 0,
      draft: 0,
      suspended: 0,
    }
    const q = query.trim().toLowerCase()
    for (const store of stores) {
      if (planFilter !== "all" && store.plan !== planFilter) continue
      if (
        q &&
        !store.name.toLowerCase().includes(q) &&
        !store.slug.toLowerCase().includes(q) &&
        !store.botUsername.toLowerCase().includes(q) &&
        !store.ownerEmail.toLowerCase().includes(q)
      ) {
        continue
      }
      counts.all += 1
      counts[store.status] += 1
    }
    return counts
  }, [planFilter, query, stores])

  const filteredStores = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return stores.filter((store) => {
      if (statusFilter !== "all" && store.status !== statusFilter) return false
      if (planFilter !== "all" && store.plan !== planFilter) return false
      if (!q) return true
      return (
        store.name.toLowerCase().includes(q) ||
        store.slug.toLowerCase().includes(q) ||
        store.botUsername.toLowerCase().includes(q) ||
        store.ownerEmail.toLowerCase().includes(q)
      )
    })
  }, [planFilter, query, statusFilter, stores])

  const selectedStore =
    stores.find((store) => store.id === selectedStoreId) ?? null

  if (selectedStore && selectedStore !== retainedDrawerStore) {
    setRetainedDrawerStore(selectedStore)
  }

  const drawerStore = selectedStore ?? retainedDrawerStore
  const isFiltered =
    query.trim().length > 0 || statusFilter !== "all" || planFilter !== "all"
  const activePlanLabel =
    PLAN_FILTER_OPTIONS.find((option) => option.value === planFilter)?.label ??
    "All plans"

  const clearFilters = React.useCallback(() => {
    setQuery("")
    setStatusFilter("all")
    setPlanFilter("all")
  }, [])

  React.useEffect(() => {
    if (
      !selectedStoreId ||
      suspendDialogOpen ||
      reactivateDialogOpen ||
      impersonateDialogOpen
    ) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableElement(event.target)
      ) {
        return
      }
      if (event.key !== "j" && event.key !== "k") return
      if (filteredStores.length === 0) return
      const currentIdx = filteredStores.findIndex(
        (store) => store.id === selectedStoreId
      )
      if (currentIdx === -1) return
      event.preventDefault()
      const delta = event.key === "j" ? 1 : -1
      const nextIdx =
        (currentIdx + delta + filteredStores.length) % filteredStores.length
      const nextStore = filteredStores[nextIdx]
      if (nextStore) {
        setSelectedStoreId(nextStore.id)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [
    filteredStores,
    impersonateDialogOpen,
    reactivateDialogOpen,
    selectedStoreId,
    suspendDialogOpen,
  ])

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-title-1-medium text-text-primary">
            Store directory
          </h1>
          {!storesStatus.loading ? (
            <span className="text-body-2-regular text-text-tertiary tabular-nums">
              {isFiltered
                ? `${filteredStores.length} of ${stores.length}`
                : `${stores.length}`}
            </span>
          ) : null}
        </div>
        <LoadingButton
          variant="secondary"
          size="small"
          leadingIcon={RiRefreshLine}
          isLoading={storesStatus.refreshing}
          type="button"
          onClick={() => void storesStatus.retry()}
        >
          Refresh
        </LoadingButton>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Search store, slug, @bot, or owner email"
              aria-label="Search stores"
            />
          </div>
          <Select
            aria-label={`${activePlanLabel} — filter by plan`}
            className="w-full min-w-32 justify-between sm:w-auto"
            selectedKey={planFilter}
            onSelectionChange={(key) => {
              const next = String(key)
              setPlanFilter(next as PlanFilter)
            }}
          >
            {PLAN_FILTER_OPTIONS.map((option) => (
              <SelectItem
                id={option.value}
                key={option.value}
                textValue={option.label}
              >
                {option.label}
              </SelectItem>
            ))}
          </Select>
        </div>
        <SegmentedControl
          aria-label="Filter stores by status"
          selectedKeys={[statusFilter]}
          onSelectionChange={(keys) => {
            const [next] = keys
            if (next != null)
              ((next) => setStatusFilter(next as StatusFilter))(String(next))
          }}
        >
          <SegmentedControlItem id="all">
            <span>All</span>
            <span className="ms-1 min-w-[2ch] text-caption-1-regular text-text-tertiary tabular-nums">
              {statusCounts.all}
            </span>
          </SegmentedControlItem>
          <SegmentedControlItem id="active">
            <span>Active</span>
            <span className="ms-1 min-w-[2ch] text-caption-1-regular text-text-tertiary tabular-nums">
              {statusCounts.active}
            </span>
          </SegmentedControlItem>
          <SegmentedControlItem id="draft">
            <span>Draft</span>
            <span className="ms-1 min-w-[2ch] text-caption-1-regular text-text-tertiary tabular-nums">
              {statusCounts.draft}
            </span>
          </SegmentedControlItem>
          <SegmentedControlItem id="suspended">
            <span>Suspended</span>
            <span className="ms-1 min-w-[2ch] text-caption-1-regular text-text-tertiary tabular-nums">
              {statusCounts.suspended}
            </span>
          </SegmentedControlItem>
        </SegmentedControl>
      </div>

      {storesStatus.loading ? (
        <>
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading stores"
            className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full sm:hidden"
          >
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <Skeleton
                    className="rounded-md"
                    style={{ width: "32px", height: "32px" }}
                  />
                  <Skeleton style={{ width: "140px", height: "16px" }} />
                </div>
                <Skeleton
                  className="rounded-full"
                  style={{ width: "72px", height: "20px" }}
                />
              </div>
            ))}
          </div>
          <div className="hidden overflow-hidden rounded-3xl border border-border-button-default bg-background-full sm:block">
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading stores table"
            >
              <div className="flex items-center gap-4 border-b border-border-button-default bg-background-secondary-default px-4 py-3">
                <Skeleton style={{ width: "72px", height: "14px" }} />
                <Skeleton
                  className="ms-auto"
                  style={{ width: "64px", height: "14px" }}
                />
                <Skeleton style={{ width: "64px", height: "14px" }} />
              </div>
              <div className="divide-y divide-separator-border">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-12 items-center gap-4 px-4 py-3.5"
                  >
                    <div className="col-span-4 flex items-center gap-3">
                      <Skeleton
                        className="rounded-md"
                        style={{ width: "32px", height: "32px" }}
                      />
                      <Skeleton style={{ width: "132px", height: "14px" }} />
                    </div>
                    <div className="col-span-3 flex flex-col gap-1.5">
                      <Skeleton style={{ width: "112px", height: "14px" }} />
                      <Skeleton style={{ width: "144px", height: "12px" }} />
                    </div>
                    <div className="col-span-2 flex flex-col gap-1.5">
                      <Skeleton style={{ width: "88px", height: "14px" }} />
                      <Skeleton
                        className="rounded-full"
                        style={{ width: "68px", height: "18px" }}
                      />
                    </div>
                    <div className="col-span-2 flex justify-end">
                      <Skeleton style={{ width: "64px", height: "16px" }} />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Skeleton
                        className="rounded-full"
                        style={{ width: "60px", height: "20px" }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : storesStatus.error && stores.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-status-rose-background px-4 py-3">
          <span className="text-body-regular text-text-error-primary">
            {storesStatus.error}
          </span>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={storesStatus.refreshing}
            type="button"
            onClick={() => void storesStatus.retry()}
          >
            Retry
          </LoadingButton>
        </div>
      ) : filteredStores.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            size="section"
            title={isFiltered ? "No matching stores" : "No stores yet"}
            description={
              isFiltered
                ? "Try another store name, @bot_username, plan, or status filter."
                : "New merchant stores will appear here once created."
            }
            actions={
              isFiltered ? (
                <Button variant="secondary" size="small" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full sm:hidden">
            {filteredStores.map((store) => {
              const statusBadge = STATUS_BADGE[store.status]
              const webhookBadge = getWebhookBadge(store)
              const planBadge = PLAN_BADGE[store.plan]
              const subStatusBadge = getSubscriptionStatusBadge(
                store.subscription
              )
              const isSelected = store.id === selectedStoreId
              const rowBusy =
                isActionPending(`store:suspend:${store.id}`) ||
                isActionPending(`store:reactivate:${store.id}`) ||
                isActionPending(`store:plan:${store.id}`) ||
                isActionPending(`store:entitlement:${store.id}`) ||
                isActionPending(`store:reminder:${store.id}`) ||
                isActionPending(`store:webhook:${store.id}`) ||
                isActionPending(`store:logo:${store.id}`) ||
                isActionPending(`store:impersonate:${store.id}`)
              return (
                <div
                  key={store.id}
                  data-selected={isSelected || undefined}
                  className={cx(
                    "group/row relative flex w-full flex-col gap-2.5 px-4 py-3 text-start transition-none",
                    isSelected
                      ? "bg-background-tertiary-default"
                      : "hover:bg-background-secondary-default"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <StoreLogo
                        src={store.logoUrl}
                        name={store.name}
                        size="md"
                      />
                      <button
                        type="button"
                        onClick={() => openDrawer(store.id, "health")}
                        className="block max-w-full min-w-0 cursor-pointer truncate rounded-sm text-start text-body-medium text-text-primary after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                      >
                        {store.name}
                      </button>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {rowBusy ? (
                        <Spinner
                          size="sm"
                          aria-label={`Updating ${store.name}`}
                        />
                      ) : null}
                      <Chip
                        variant="caption"
                        color={chipColor(statusBadge.type)}
                      >
                        {statusBadge.label}
                      </Chip>
                      <StoreRowActionsMenu
                        store={store}
                        canWriteEntitlements={canWriteEntitlements}
                        canImpersonate={canImpersonate}
                        canSuspend={canSuspend}
                        canManageUsers={canManageUsers}
                        rowBusy={rowBusy}
                        onOpenDrawer={openDrawer}
                        onImpersonate={openImpersonateDialog}
                        onResyncWebhook={(storeId) =>
                          void resyncWebhook(storeId)
                        }
                        onSyncLogo={(storeId) => void syncStoreLogo(storeId)}
                        onSuspend={openSuspendDialog}
                        onReactivate={openReactivateDialog}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-2-regular text-text-secondary">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <Chip variant="caption" color={chipColor(planBadge.type)}>
                        {planBadge.label}
                      </Chip>
                      {subStatusBadge ? (
                        <Chip
                          variant="caption"
                          color={chipColor(subStatusBadge.type)}
                        >
                          {subStatusBadge.label}
                        </Chip>
                      ) : null}
                      <Chip
                        variant="caption"
                        color={chipColor(webhookBadge.type)}
                      >
                        {webhookBadge.label}
                      </Chip>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                      <span className="text-body-medium text-text-primary">
                        {formatMoney(store.gmv24hMinorUsd, "USD")}
                      </span>
                      <span className="text-caption-1-regular text-text-tertiary">
                        {store.orders24h}{" "}
                        {store.orders24h === 1 ? "order" : "orders"}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
            {storesStatus.hasMore ? (
              <div className="flex items-center justify-between gap-3 bg-background-secondary-default px-4 py-2.5">
                <span className="text-body-2-regular text-text-tertiary tabular-nums">
                  Showing {filteredStores.length} of {stores.length}
                </span>
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={storesStatus.loadingMore}
                  type="button"
                  onClick={() => void storesStatus.loadMore()}
                >
                  Load more
                </LoadingButton>
              </div>
            ) : null}
          </div>

          <div className="hidden overflow-hidden rounded-3xl border border-border-button-default bg-background-full sm:block">
            <div
              tabIndex={0}
              role="region"
              aria-label="Stores table"
              className="overflow-x-auto focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset"
            >
              <Table
                aria-label="Stores table"
                className="w-full min-w-160 table-fixed"
              >
                <TableHeader>
                  <TableColumn isRowHeader className="w-56">
                    Store
                  </TableColumn>
                  <TableColumn className="hidden w-48 2xl:table-cell">
                    Owner
                  </TableColumn>
                  <TableColumn className="w-44">Bot & webhook</TableColumn>
                  <TableColumn className="hidden w-36 lg:table-cell">
                    Plan & quota
                  </TableColumn>
                  <TableColumn className="w-28 text-end">
                    24h activity
                  </TableColumn>
                  <TableColumn className="w-28 text-end">Status</TableColumn>
                  <TableColumn className="w-12 text-end">
                    <span className="sr-only">Actions</span>
                  </TableColumn>
                </TableHeader>
                <TableBody>
                  {filteredStores.map((store) => {
                    const statusBadge = STATUS_BADGE[store.status]
                    const webhookBadge = getWebhookBadge(store)
                    const planBadge = PLAN_BADGE[store.plan]
                    const subStatusBadge = getSubscriptionStatusBadge(
                      store.subscription
                    )
                    const isSelected = store.id === selectedStoreId
                    const quotaRatio =
                      store.maxProducts > 0
                        ? store.productCount / store.maxProducts
                        : 0
                    const rowBusy =
                      isActionPending(`store:suspend:${store.id}`) ||
                      isActionPending(`store:reactivate:${store.id}`) ||
                      isActionPending(`store:plan:${store.id}`) ||
                      isActionPending(`store:entitlement:${store.id}`) ||
                      isActionPending(`store:reminder:${store.id}`) ||
                      isActionPending(`store:webhook:${store.id}`) ||
                      isActionPending(`store:logo:${store.id}`) ||
                      isActionPending(`store:impersonate:${store.id}`)
                    return (
                      <TableRow
                        key={store.id}
                        id={store.id}
                        onAction={() => openDrawer(store.id, "health")}
                        aria-selected={isSelected}
                        data-selected={isSelected || undefined}
                        className="cursor-pointer hover:bg-background-secondary-default"
                      >
                        <TableCell>
                          <div className="flex min-w-0 items-center gap-3">
                            <StoreLogo
                              src={store.logoUrl}
                              name={store.name}
                              size="md"
                            />
                            <button
                              type="button"
                              onClick={() => openDrawer(store.id, "health")}
                              className="block max-w-full min-w-0 cursor-pointer truncate rounded-sm text-start text-body-medium text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                            >
                              {store.name}
                            </button>
                          </div>
                        </TableCell>
                        <TableCell className="hidden 2xl:table-cell">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="block truncate text-body-regular text-text-primary">
                              {store.ownerName}
                            </span>
                            <span className="block truncate text-body-2-regular text-text-tertiary">
                              {store.ownerEmail}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex min-w-0 flex-col items-start gap-1">
                            <span
                              className={cx(
                                "block max-w-full truncate text-body-2-regular",
                                store.botConnected
                                  ? "font-mono text-text-primary"
                                  : "text-text-tertiary"
                              )}
                            >
                              {store.botConnected
                                ? store.botUsername
                                : "No bot connected"}
                            </span>
                            <Chip
                              variant="caption"
                              color={chipColor(webhookBadge.type)}
                            >
                              {webhookBadge.label}
                            </Chip>
                          </div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <Chip
                                variant="caption"
                                color={chipColor(planBadge.type)}
                              >
                                {planBadge.label}
                              </Chip>
                              <span
                                className={cx(
                                  "text-body-2-regular tabular-nums",
                                  quotaRatio >= 1
                                    ? "text-text-error-primary"
                                    : quotaRatio >= 0.85
                                      ? "text-status-yellow-text"
                                      : "text-text-secondary"
                                )}
                              >
                                {store.productCount}/{store.maxProducts}
                              </span>
                            </div>
                            {store.subscription && store.plan !== "free" ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {subStatusBadge ? (
                                  <Chip
                                    variant="caption"
                                    color={chipColor(subStatusBadge.type)}
                                  >
                                    {subStatusBadge.label}
                                  </Chip>
                                ) : null}
                                {store.subscription.status !== "past_due" ? (
                                  <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                                    {store.subscription.status === "expired"
                                      ? "Expired"
                                      : !store.subscription.currentPeriodEnd
                                        ? "No expiry (comp)"
                                        : store.subscription.daysRemaining !==
                                            null
                                          ? `${Math.max(0, store.subscription.daysRemaining)}d left`
                                          : store.subscription.status ===
                                              "trialing"
                                            ? ""
                                            : "Active"}
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex flex-col items-end gap-0.5 tabular-nums">
                            <span className="text-body-medium text-text-primary">
                              {formatMoney(store.gmv24hMinorUsd, "USD")}
                            </span>
                            <span className="text-caption-1-regular text-text-tertiary">
                              {store.orders24h}{" "}
                              {store.orders24h === 1 ? "order" : "orders"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="inline-flex items-center justify-end gap-2">
                            {rowBusy ? (
                              <Spinner
                                size="sm"
                                aria-label={`Updating ${store.name}`}
                              />
                            ) : null}
                            <Chip
                              variant="caption"
                              color={chipColor(statusBadge.type)}
                            >
                              {statusBadge.label}
                            </Chip>
                          </div>
                        </TableCell>
                        <TableCell className="text-end">
                          <StoreRowActionsMenu
                            store={store}
                            canWriteEntitlements={canWriteEntitlements}
                            canImpersonate={canImpersonate}
                            canSuspend={canSuspend}
                            canManageUsers={canManageUsers}
                            rowBusy={rowBusy}
                            onOpenDrawer={openDrawer}
                            onImpersonate={openImpersonateDialog}
                            onResyncWebhook={(storeId) =>
                              void resyncWebhook(storeId)
                            }
                            onSyncLogo={(storeId) =>
                              void syncStoreLogo(storeId)
                            }
                            onSuspend={openSuspendDialog}
                            onReactivate={openReactivateDialog}
                          />
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-button-default bg-background-secondary-default px-4 py-2.5">
              <span className="text-body-2-regular text-text-tertiary tabular-nums">
                Showing {filteredStores.length} of {stores.length}{" "}
                {stores.length === 1 ? "store" : "stores"}
              </span>
              {storesStatus.hasMore ? (
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={storesStatus.loadingMore}
                  type="button"
                  onClick={() => void storesStatus.loadMore()}
                >
                  Load more stores
                </LoadingButton>
              ) : null}
            </div>
          </div>

          {storesStatus.error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-transparent bg-status-rose-background px-3.5 py-2.5">
              <span className="text-body-2-regular text-text-error-primary">
                {storesStatus.error}
              </span>
              <LoadingButton
                variant="secondary"
                size="xs"
                leadingIcon={RiRefreshLine}
                isLoading={storesStatus.refreshing}
                type="button"
                onClick={() => void storesStatus.retry()}
              >
                Retry
              </LoadingButton>
            </div>
          ) : null}
        </div>
      )}

      <StoreLifecycleDrawer
        open={Boolean(selectedStoreId && drawerStore)}
        store={drawerStore}
        initialTab={drawerTab}
        plans={plansQuery.data ?? []}
        onClose={() => setSelectedStoreId(null)}
        onOpenImpersonate={openImpersonateDialog}
        onOpenReactivate={openReactivateDialog}
        onOpenSuspend={openSuspendDialog}
      />

      <ConfirmModal
        isOpen={reactivateDialogOpen}
        onOpenChange={(open) => {
          if (!reactivating && !reactivatingChain) {
            setReactivateDialogOpen(open)
          }
        }}
        title={`Reactivate ${reactivateTarget?.name ?? "store"}`}
        description="Restores merchant access and shopper checkout for this store."
        confirmLabel="Reactivate store"
        isLoading={reactivating || reactivatingChain}
        onConfirm={() => void handleConfirmReactivate()}
      >
        <Checkbox
          isSelected={alsoResyncBot}
          isDisabled={reactivating || reactivatingChain}
          onChange={(checked) => setAlsoResyncBot(checked === true)}
        >
          Also resync Telegram webhook and bot logo
        </Checkbox>
      </ConfirmModal>

      <Modal
        isOpen={suspendDialogOpen}
        onOpenChange={(open) => {
          if (!suspending) {
            if (!open) setSuspendError(null)
            setSuspendDialogOpen(open)
          }
        }}
      >
        <ModalHeader
          title={<>Suspend {suspendTarget?.name}</>}
          description="Suspending removes the store's Telegram webhook, blocks shopper checkout, and writes an immutable audit log."
        />
        <ModalBody>
          <form
            id="suspend-store-form"
            noValidate
            onSubmit={(event) => void handleConfirmSuspend(event)}
            className="flex flex-col gap-3"
          >
            <Textarea
              ref={suspendInputRef}
              label="Suspension reason"
              placeholder="Describe policy violation or ticket reference (for example #TKT-918)"
              value={suspendReason}
              hint={suspendError ?? undefined}
              isRequired
              onChange={(value) => {
                setSuspendReason(value)
                if (suspendError) setSuspendError(null)
              }}
              isInvalid={Boolean(suspendError)}
              validationBehavior="aria"
            />
          </form>
        </ModalBody>
        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={suspending}
            onClick={() => setSuspendDialogOpen(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            variant="danger"
            size="small"
            leadingIcon={RiAlertLine}
            isLoading={suspending}
            type="submit"
            form="suspend-store-form"
          >
            Suspend store
          </LoadingButton>
        </ModalFooter>
      </Modal>

      <Modal
        isOpen={impersonateDialogOpen}
        onOpenChange={(open) => {
          if (!impersonating) {
            if (!open) setImpersonateError(null)
            setImpersonateDialogOpen(open)
          }
        }}
      >
        <ModalHeader
          title="Start read-only support session"
          description={
            <>
              Mints a 15-minute read-only X-Impersonation-Session for{" "}
              {impersonateTarget?.name}. Bot tokens remain hidden and all
              mutations stay disabled.
            </>
          }
        />
        <ModalBody>
          <form
            id="impersonate-store-form"
            noValidate
            onSubmit={(event) => void handleStartImpersonation(event)}
            className="flex flex-col gap-3"
          >
            <Input
              ref={impersonateInputRef}
              label="Support ticket or reason"
              placeholder="Ticket #TKT-924 — investigate KHQR slip status"
              value={impersonateReason}
              errorMessage={impersonateError ?? undefined}
              autoFocus
              isRequired
              onChange={(value) => {
                setImpersonateReason(value)
                if (impersonateError) setImpersonateError(null)
              }}
              isInvalid={Boolean(impersonateError)}
              validationBehavior="aria"
            />
          </form>
        </ModalBody>
        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={impersonating}
            onClick={() => setImpersonateDialogOpen(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiEyeLine}
            isLoading={impersonating}
            type="submit"
            form="impersonate-store-form"
          >
            Open read-only view
          </LoadingButton>
        </ModalFooter>
      </Modal>
    </div>
  )
}

export default function AdminStoresPage() {
  return (
    <React.Suspense
      fallback={
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading store directory"
          className="flex flex-1 flex-col gap-6"
        >
          <Skeleton style={{ width: "160px", height: "24px" }} />
          <Skeleton
            className="rounded-xl"
            style={{ width: "100%", height: "240px" }}
          />
        </div>
      }
    >
      <AdminStoresContent />
    </React.Suspense>
  )
}
