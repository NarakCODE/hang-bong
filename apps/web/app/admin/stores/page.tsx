"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type {
  AdminPlanDurationMode,
  SubscriptionBillingCycle,
  SubscriptionPlanDto,
} from "@hangbong/contracts"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { useAdmin } from "@/components/admin/admin-provider"
import {
  formatSubscriptionSummary,
  PlanScheduleFields,
  resolvePlanDefaults,
} from "@/components/admin/plan-schedule-fields"
import { StoreLogo } from "@/components/brand/store-logo"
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
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { EyeIcon, Image01Icon, RepeatIcon } from "@hugeicons/core-free-icons";

type StatusFilter = "all" | AdminStoreStatus

const STATUS_BADGE: Record<
  AdminStoreStatus,
  { label: string; type: BadgeType }
> = {
  active: { label: "Active", type: "green" },
  draft: { label: "Draft", type: "amber" },
  suspended: { label: "Suspended", type: "red" },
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
  const [billingCycle, setBillingCycle] =
    React.useState<SubscriptionBillingCycle>(
      store.subscription?.billingCycle ?? "monthly"
    )
  const [durationMode, setDurationMode] = React.useState<AdminPlanDurationMode>(
    store.plan !== "free" &&
      store.subscription &&
      !store.subscription.currentPeriodEnd
      ? "no_expiry"
      : "cycle"
  )
  const [durationDays, setDurationDays] = React.useState("30")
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
      setExtendCurrentPeriod(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (savingPlan) return
    const parsedMax = Math.max(1, Number.parseInt(maxProducts, 10) || 20)
    const parsedDays = Math.max(
      1,
      Math.min(3650, Number.parseInt(durationDays, 10) || 30)
    )
    const ok = await onActivatePlan(store.id, {
      planCode: plan,
      billingCycle,
      durationMode,
      durationDays: durationMode === "custom_days" ? parsedDays : undefined,
      extendCurrentPeriod:
        plan !== "free" && durationMode !== "no_expiry"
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
  const subBadge: { label: string; type: BadgeType } =
    subStatus === "past_due"
      ? { label: "Past due", type: "amber" }
      : subStatus === "expired"
        ? { label: "Expired", type: "red" }
        : { label: "Active", type: "green" }

  const canExtendExisting = Boolean(
    store.subscription &&
      store.subscription.status === "active" &&
      store.subscription.planCode === plan &&
      store.subscription.currentPeriodEnd
  )

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5 rounded-lg bg-bg-secondary px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-body-small-medium text-text-primary">
              Current plan: {resolvePlanDefaults(store.plan, plans).label}
            </span>
            <Badge
              title={subBadge.label}
              type={subBadge.type}
              size="micro"
            />
          </div>
          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
            {store.productCount} / {store.maxProducts} products
          </span>
        </div>
        <span className="text-body-mini-regular text-text-secondary tabular-nums">
          {formatSubscriptionSummary(store.subscription)}
        </span>
      </div>

      <PlanScheduleFields
        planCode={plan}
        onPlanChange={handlePlanChange}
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

      <div className="flex flex-col gap-3.5 border-t border-border-gray pt-4">
        <span className="text-body-mini-medium text-text-secondary">
          Quota & payment overrides
        </span>

        <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
          <Input
            label="Max products quota"
            type="number"
            min={1}
            max={100000}
            value={maxProducts}
            onChange={(event) => setMaxProducts(event.target.value)}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-body-small-medium text-text-primary">
              KHQR tier
            </span>
            <Dropdown.Root>
              <Dropdown.Trigger
                fullSizeAndButtonWithChevronToTheRight
                aria-label={`${
                  khqrTier === "tier2" ? "Tier 2 (Auto)" : "Tier 1 (Slip)"
                } — KHQR tier`}
                className="w-full"
              >
                {khqrTier === "tier2" ? "Tier 2 (Auto)" : "Tier 1 (Slip)"}
              </Dropdown.Trigger>
              <Dropdown.Content fullWidth align="start">
                <Dropdown.RadioGroup
                  value={khqrTier}
                  onValueChange={(next) => setKhqrTier(next as KhqrTier)}
                >
                  <Dropdown.RadioItem value="tier1">
                    Tier 1 (Slip)
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="tier2">
                    Tier 2 (Auto)
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-body-small-regular text-text-primary">
            Customer store wallet enabled
          </span>
          <Switch
            color="green"
            checked={walletEnabled}
            onCheckedChange={setWalletEnabled}
            aria-label="Customer store wallet enabled"
          />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <Button
          type="submit"
          mode="primary"
          size="small"
          iconStart="check"
          loading={{ isLoading: savingPlan }}
        >
          Activate plan
        </Button>
      </div>
    </form>
  )
}

function StoreLifecycleDrawer({
  store,
  plans,
  onClose,
}: {
  store: AdminStoreRecord | null
  plans: readonly SubscriptionPlanDto[]
  onClose: () => void
}) {
  const router = useRouter()
  const {
    adminRole,
    isActionPending,
    suspendStore,
    reactivateStore,
    activateStorePlan,
    resyncWebhook,
    syncStoreLogo,
    startImpersonation,
  } = useAdmin()

  const canSuspend = hasPlatformPermission(adminRole, "stores:suspend")
  const canWriteEntitlements = hasPlatformPermission(
    adminRole,
    "entitlements:write"
  )
  const canImpersonate = hasPlatformPermission(adminRole, "impersonate:create")
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")

  const [suspendDialogOpen, setSuspendDialogOpen] = React.useState(false)
  const [suspendReason, setSuspendReason] = React.useState("")
  const [suspendError, setSuspendError] = React.useState<string | null>(null)
  const [impersonateDialogOpen, setImpersonateDialogOpen] = React.useState(false)
  const [impersonateReason, setImpersonateReason] = React.useState("")
  const [impersonateError, setImpersonateError] = React.useState<string | null>(null)
  const suspendInputRef = React.useRef<HTMLTextAreaElement | null>(null)
  const impersonateInputRef = React.useRef<HTMLInputElement | null>(null)

  const syncingLogo = store ? isActionPending(`store:logo:${store.id}`) : false
  const resyncingWebhook = store
    ? isActionPending(`store:webhook:${store.id}`)
    : false
  const savingPlan = store
    ? isActionPending(`store:plan:${store.id}`) ||
      isActionPending(`store:entitlement:${store.id}`)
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

  const handleConfirmSuspend = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!store || suspending) return
    if (!suspendReason.trim()) {
      setSuspendError("Enter a suspension reason or ticket reference.")
      suspendInputRef.current?.focus()
      return
    }
    setSuspendError(null)
    const ok = await suspendStore(store.id, suspendReason.trim())
    if (!ok) return
    setSuspendReason("")
    setSuspendDialogOpen(false)
  }

  const handleStartImpersonation = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!store || impersonating) return
    if (!impersonateReason.trim()) {
      setImpersonateError("Enter a support ticket or reason.")
      impersonateInputRef.current?.focus()
      return
    }
    setImpersonateError(null)
    const ok = await startImpersonation(store.id, impersonateReason.trim())
    if (!ok) return
    setImpersonateReason("")
    setImpersonateDialogOpen(false)
    onClose()
    router.push("/dashboard")
  }

  return (
    <>
      <Sheet open={Boolean(store)} onOpenChange={(open) => !open && onClose()}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto overscroll-contain border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-lg"
        >
          {store ? (
            <>
              <SheetHeader className="border-b border-border-gray px-6 py-4">
                <div className="flex items-start gap-3 pe-8">
                  <StoreLogo
                    src={store.logoUrl}
                    name={store.name}
                    size="lg"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="wrap-anywhere text-title-mini-medium text-text-primary">
                        {store.name}
                      </SheetTitle>
                      <Badge
                        title={STATUS_BADGE[store.status].label}
                        type={STATUS_BADGE[store.status].type}
                        size="small"
                      />
                    </div>
                    <SheetDescription className="wrap-anywhere font-mono text-body-mini-regular text-text-secondary">
                      {resolveStorefrontUrlPrefix()}
                      {store.slug} · {store.ownerEmail}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="flex flex-col gap-5 p-6">
                {store.status === "suspended" && store.suspendedReason ? (
                  <div className="flex flex-col gap-1 rounded-lg bg-red-muted-fill px-3.5 py-3 text-red-emphasis">
                    <span className="text-body-mini-medium">
                      Suspended ({store.suspendedAt ?? "Today"})
                    </span>
                    <span className="text-body-small-regular">
                      {store.suspendedReason}
                    </span>
                  </div>
                ) : null}

                <Tabs.Root defaultValue="health" className="flex flex-col gap-5">
                  <Tabs.List
                    aria-label="Store administration sections"
                    className="border-b border-fill-quaternary"
                  >
                    <Tabs.Trigger value="health" className="h-9">
                      Health
                    </Tabs.Trigger>
                    <Tabs.Trigger value="entitlements" className="h-9">
                      Plan & quota
                    </Tabs.Trigger>
                    <Tabs.Trigger value="lifecycle" className="h-9">
                      Lifecycle
                    </Tabs.Trigger>
                  </Tabs.List>

                  <Tabs.Content value="health" className="mt-0 flex flex-col gap-5">
                    <section className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-body-regular-medium text-text-primary">
                          Bot & payment health
                        </h2>
                        {canSuspend && store.botConnected ? (
                          <div className="flex flex-wrap items-center gap-3">
                            <Button
                              type="button"
                              mode="secondary"
                              size="small"
                              loading={{ isLoading: syncingLogo }}
                              iconStart={<HugeiconsIcon icon={Image01Icon} strokeWidth={2} aria-hidden="true" />}
                              onClick={() => void syncStoreLogo(store.id)}
                            >
                              Sync bot logo
                            </Button>
                            {store.status !== "suspended" ? (
                              <Button
                                type="button"
                                mode="secondary"
                                size="small"
                                loading={{ isLoading: resyncingWebhook }}
                                iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
                                onClick={() => void resyncWebhook(store.id)}
                              >
                                Resync webhook
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-body-small-regular sm:grid-cols-2">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <dt className="text-body-mini-regular text-text-tertiary">
                            Telegram bot
                          </dt>
                          <dd className="wrap-anywhere font-mono text-text-primary">
                            {store.botUsername}
                          </dd>
                        </div>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <dt className="text-body-mini-regular text-text-tertiary">
                            Webhook status
                          </dt>
                          <dd>
                            <Badge
                              title={store.webhookHealthy ? "Healthy" : "Disconnected"}
                              type={store.webhookHealthy ? "green" : "red"}
                              size="small"
                            />
                          </dd>
                        </div>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <dt className="text-body-mini-regular text-text-tertiary">
                            Masked Bakong ID
                          </dt>
                          <dd className="wrap-anywhere font-mono text-text-primary">
                            {store.maskedBakongId}
                          </dd>
                        </div>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <dt className="text-body-mini-regular text-text-tertiary">
                            KYC verification
                          </dt>
                          <dd>
                            <Badge
                              title={
                                store.kycStatus === "verified"
                                  ? "Verified"
                                  : store.kycStatus === "pending"
                                    ? "Pending"
                                    : store.kycStatus === "rejected"
                                      ? "Rejected"
                                      : "Unsubmitted"
                              }
                              type={
                                store.kycStatus === "verified"
                                  ? "green"
                                  : store.kycStatus === "pending"
                                    ? "amber"
                                    : store.kycStatus === "rejected"
                                      ? "red"
                                      : "gray"
                              }
                              size="small"
                            />
                          </dd>
                        </div>
                      </dl>

                      {store.recentWebhooks.length > 0 ? (
                        <div className="flex flex-col gap-1.5 pt-2">
                          {store.recentWebhooks.map((wh) => (
                            <div
                              key={wh.id}
                              className="flex items-center justify-between gap-2 py-1.5 text-body-mini-regular"
                            >
                              <span className="min-w-0 truncate font-mono text-text-secondary">
                                {wh.event}
                              </span>
                              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                                <Badge
                                  title={String(wh.statusCode)}
                                  type={wh.statusCode < 300 ? "green" : "red"}
                                  size="micro"
                                />
                                <span className="text-text-tertiary">
                                  {wh.latencyMs}ms · {wh.timestamp}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </section>
                  </Tabs.Content>

                  <Tabs.Content value="entitlements" className="mt-0">
                    {canWriteEntitlements ? (
                      <StorePlanTabForm
                        key={`${store.id}:${store.plan}:${store.maxProducts}:${store.khqrTier}:${store.walletEnabled}:${store.subscription?.updatedAt ?? ""}`}
                        store={store}
                        plans={plans}
                        savingPlan={savingPlan}
                        onActivatePlan={activateStorePlan}
                      />
                    ) : (
                      <p className="text-body-small-regular text-text-secondary">
                        Switch to Platform admin or Super admin to manage store
                        plans and entitlements.
                      </p>
                    )}
                  </Tabs.Content>

                  <Tabs.Content value="lifecycle" className="mt-0">
                    {canImpersonate || canSuspend || canManageUsers ? (
                      <section className="flex flex-col gap-4">
                        <h2 className="text-body-regular-medium text-text-primary">
                          Support & lifecycle
                        </h2>
                        <div className="flex flex-wrap items-center gap-3">
                          {canManageUsers && store.ownerEmail ? (
                            <Button
                              mode="secondary"
                              size="small"
                              href={`/admin/approvals?q=${encodeURIComponent(store.ownerEmail)}`}
                            >
                              Review owner status
                            </Button>
                          ) : null}
                          {canImpersonate ? (
                            <Button
                              type="button"
                              mode="secondary"
                              size="small"
                              disabled={impersonating}
                              iconStart={<HugeiconsIcon icon={EyeIcon} strokeWidth={2} aria-hidden="true" />}
                              onClick={() => setImpersonateDialogOpen(true)}
                            >
                              View store (read-only)
                            </Button>
                          ) : null}

                          {canSuspend ? (
                            store.status === "suspended" ? (
                              <Button
                                type="button"
                                mode="secondary"
                                size="small"
                                iconStart="refresh"
                                loading={{ isLoading: reactivating }}
                                onClick={() => void reactivateStore(store.id)}
                              >
                                Reactivate store
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                mode="ghost"
                                size="small"
                                disabled={suspending}
                                onClick={() => setSuspendDialogOpen(true)}
                                className="text-red-emphasis hover:bg-red-muted-fill"
                              >
                                Suspend store
                              </Button>
                            )
                          ) : null}
                        </div>
                      </section>
                    ) : (
                      <p className="text-body-small-regular text-text-secondary">
                        Switch to Platform admin or Super admin to impersonate or
                        suspend stores.
                      </p>
                    )}
                  </Tabs.Content>
                </Tabs.Root>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog
        open={suspendDialogOpen}
        onOpenChange={(open) => {
          if (!suspending) {
            if (!open) setSuspendError(null)
            setSuspendDialogOpen(open)
          }
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Suspend {store?.name}</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Suspending removes the store&apos;s Telegram webhook, blocks
              shopper checkout, and writes an immutable audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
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
                error={Boolean(suspendError)}
                errorMessage={suspendError ?? undefined}
                onChange={(event) => {
                  setSuspendReason(event.target.value)
                  if (suspendError) setSuspendError(null)
                }}
                required
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              disabled={suspending}
              onClick={() => setSuspendDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="suspend-store-form"
              mode="destructive"
              iconStart="warning"
              loading={{ isLoading: suspending }}
            >
              Suspend store
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={impersonateDialogOpen}
        onOpenChange={(open) => {
          if (!impersonating) {
            if (!open) setImpersonateError(null)
            setImpersonateDialogOpen(open)
          }
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Start read-only support session</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Mints a 15-minute read-only X-Impersonation-Session for{" "}
              {store?.name}. Bot tokens remain hidden and all mutations stay
              disabled.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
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
                error={Boolean(impersonateError)}
                errorMessage={impersonateError ?? undefined}
                reserveFeedbackSpace
                onChange={(event) => {
                  setImpersonateReason(event.target.value)
                  if (impersonateError) setImpersonateError(null)
                }}
                autoFocus
                required
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              disabled={impersonating}
              onClick={() => setImpersonateDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="impersonate-store-form"
              mode="primary"
              iconStart="eye"
              loading={{ isLoading: impersonating }}
            >
              Open read-only view
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function AdminStoresContent() {
  const searchParams = useSearchParams()
  const {
    principalId,
    adminRole,
    impersonation,
    stores,
    storesStatus,
    isActionPending,
  } = useAdmin()
  const plansQuery = useAdminSubscriptionPlans({
    enabled:
      Boolean(principalId) &&
      hasPlatformPermission(adminRole, "billing:read"),
    principalId,
    impersonationSessionId: impersonation?.id,
  })

  const [query, setQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [selectedStoreId, setSelectedStoreId] = React.useState<string | null>(
    () => searchParams.get("store")
  )

  const filteredStores = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return stores.filter((store) => {
      if (statusFilter !== "all" && store.status !== statusFilter) return false
      if (!q) return true
      return (
        store.name.toLowerCase().includes(q) ||
        store.slug.toLowerCase().includes(q) ||
        store.botUsername.toLowerCase().includes(q) ||
        store.ownerEmail.toLowerCase().includes(q)
      )
    })
  }, [query, statusFilter, stores])

  const selectedStore =
    stores.find((store) => store.id === selectedStoreId) ?? null

  return (
    <div className="flex flex-1 flex-col gap-5">
      <h1 className="text-title-mini-medium text-text-primary">
        Store directory
      </h1>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <SearchField
            value={query}
            onValueChange={setQuery}
            placeholder="Search store, slug, @bot, or owner email"
            aria-label="Search stores"
          />
        </div>
        <SegmentedToggleGroup.Root
          size="small"
          value={statusFilter}
          onValueChange={(next) => setStatusFilter(next as StatusFilter)}
          aria-label="Filter stores by status"
        >
          <SegmentedToggleGroup.Item value="all">
            All
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="active">
            Active
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="draft">
            Draft
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="suspended">
            Suspended
          </SegmentedToggleGroup.Item>
        </SegmentedToggleGroup.Root>
      </div>

      {storesStatus.loading ? (
        <SkeletonGroup
          label="Loading stores"
          className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-4 px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <Skeleton width="36px" height="36px" className="rounded-full" />
                <div className="flex flex-col gap-1.5">
                  <Skeleton width="140px" height="16px" />
                  <Skeleton width="96px" height="12px" />
                </div>
              </div>
              <Skeleton width="72px" height="20px" className="rounded-full" />
            </div>
          ))}
        </SkeletonGroup>
      ) : storesStatus.error && stores.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
          <span className="text-body-small-regular text-red-emphasis">
            {storesStatus.error}
          </span>
          <Button
            type="button"
            mode="secondary"
            secondarySurface="page"
            size="small"
            iconStart="refresh"
            loading={{ isLoading: storesStatus.refreshing }}
            onClick={() => void storesStatus.retry()}
          >
            Retry
          </Button>
        </div>
      ) : filteredStores.length === 0 ? (
        <EmptyState
          size="page"
          icon="shopping"
          title="No matching stores"
          description="Try another store name, @bot_username, or status filter."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
            {filteredStores.map((store) => {
              const statusBadge = STATUS_BADGE[store.status]
              const rowBusy =
                isActionPending(`store:suspend:${store.id}`) ||
                isActionPending(`store:reactivate:${store.id}`) ||
                isActionPending(`store:plan:${store.id}`) ||
                isActionPending(`store:entitlement:${store.id}`) ||
                isActionPending(`store:webhook:${store.id}`) ||
                isActionPending(`store:logo:${store.id}`) ||
                isActionPending(`store:impersonate:${store.id}`)
              return (
                <button
                  key={store.id}
                  type="button"
                  onClick={() => setSelectedStoreId(store.id)}
                  className="flex w-full cursor-pointer flex-col gap-2.5 px-4 py-3 text-start transition-none hover:bg-brand-tint-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <StoreLogo
                        src={store.logoUrl}
                        name={store.name}
                        size="md"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="block truncate text-body-small-medium text-text-primary">
                          {store.name}
                        </span>
                        <span className="block truncate font-mono text-body-mini-regular text-text-tertiary">
                          /{store.slug}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {rowBusy ? (
                        <Spinner
                          aria-label={`Updating ${store.name}`}
                          className="size-3.5 text-text-tertiary"
                        />
                      ) : null}
                      <Badge
                        title={statusBadge.label}
                        type={statusBadge.type}
                        size="small"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-mini-regular text-text-secondary">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="block truncate font-mono text-text-primary">
                        {store.botUsername}
                      </span>
                      <Badge
                        title={store.webhookHealthy ? "Healthy" : "Unhealthy"}
                        type={store.webhookHealthy ? "green" : "red"}
                        size="micro"
                      />
                    </div>
                    <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                      {formatMoney(store.gmv24hMinorUsd, "USD")}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Stores table"
            className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
          >
            <table className="w-full min-w-[680px] table-fixed border-collapse text-start">
              <thead>
                <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                  <th className="w-56 px-4 py-3 font-medium">Store</th>
                  <th className="hidden w-48 px-4 py-3 font-medium md:table-cell">
                    Owner
                  </th>
                  <th className="w-44 px-4 py-3 font-medium">
                    Bot & webhook
                  </th>
                  <th className="hidden w-32 px-4 py-3 font-medium lg:table-cell">
                    Plan & quota
                  </th>
                  <th className="w-28 px-4 py-3 text-end font-medium">
                    24h GMV
                  </th>
                  <th className="w-28 px-4 py-3 text-end font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody
                key={`${statusFilter}:${query.trim()}`}
                className="divide-y divide-border-gray"
              >
                {filteredStores.map((store) => {
                  const statusBadge = STATUS_BADGE[store.status]
                  const rowBusy =
                    isActionPending(`store:suspend:${store.id}`) ||
                    isActionPending(`store:reactivate:${store.id}`) ||
                    isActionPending(`store:plan:${store.id}`) ||
                    isActionPending(`store:entitlement:${store.id}`) ||
                    isActionPending(`store:webhook:${store.id}`) ||
                    isActionPending(`store:logo:${store.id}`) ||
                    isActionPending(`store:impersonate:${store.id}`)
                  return (
                    <tr
                      key={store.id}
                      className="relative transition-none hover:bg-brand-tint-subtle"
                    >
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <StoreLogo
                            src={store.logoUrl}
                            name={store.name}
                            size="md"
                          />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => setSelectedStoreId(store.id)}
                              className="block max-w-full cursor-pointer truncate rounded-sm text-start text-body-small-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-0"
                            >
                              {store.name}
                            </button>
                            <span className="block truncate font-mono text-body-mini-regular text-text-tertiary">
                              /{store.slug}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="block truncate text-body-small-regular text-text-primary">
                            {store.ownerName}
                          </span>
                          <span className="block truncate text-body-mini-regular text-text-tertiary">
                            {store.ownerEmail}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="block truncate font-mono text-body-mini-regular text-text-primary">
                            {store.botUsername}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                store.webhookHealthy
                                  ? "bg-green-base"
                                  : "bg-red-base"
                              )}
                            />
                            <Badge
                              title={
                                store.webhookHealthy ? "Healthy" : "Unhealthy"
                              }
                              type={store.webhookHealthy ? "green" : "red"}
                              size="micro"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <Badge
                              title={store.plan}
                              type={store.plan === "pro" ? "purple" : "default"}
                              size="micro"
                            />
                            <span className="text-body-mini-regular text-text-secondary tabular-nums">
                              {store.productCount}/{store.maxProducts}
                            </span>
                          </div>
                          {store.subscription && store.plan !== "free" ? (
                            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                              {store.subscription.status === "past_due"
                                ? "Past due"
                                : store.subscription.status === "expired"
                                  ? "Expired"
                                  : !store.subscription.currentPeriodEnd
                                    ? "No expiry (comp)"
                                    : store.subscription.daysRemaining !== null
                                      ? `${Math.max(0, store.subscription.daysRemaining)}d left`
                                      : "Active"}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-end text-body-small-medium text-text-primary tabular-nums">
                        {formatMoney(store.gmv24hMinorUsd, "USD")}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center justify-end gap-2">
                          {rowBusy ? (
                            <Spinner
                              aria-label={`Updating ${store.name}`}
                              className="size-3.5 text-text-tertiary"
                            />
                          ) : null}
                          <Badge
                            title={statusBadge.label}
                            type={statusBadge.type}
                            size="small"
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {storesStatus.error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-border bg-red-muted-fill px-3.5 py-2.5">
              <span className="text-body-mini-regular text-red-emphasis">
                {storesStatus.error}
              </span>
              <Button
                type="button"
                mode="secondary"
                secondarySurface="page"
                size="micro"
                iconStart="refresh"
                loading={{ isLoading: storesStatus.refreshing }}
                onClick={() => void storesStatus.retry()}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {storesStatus.hasMore ? (
            <div className="flex justify-center">
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart="refresh"
                loading={{ isLoading: storesStatus.loadingMore }}
                onClick={() => void storesStatus.loadMore()}
              >
                Load more stores
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <StoreLifecycleDrawer
        key={selectedStore?.id ?? "empty"}
        store={selectedStore}
        plans={plansQuery.data ?? []}
        onClose={() => setSelectedStoreId(null)}
      />
    </div>
  )
}

export default function AdminStoresPage() {
  return (
    <React.Suspense
      fallback={
        <SkeletonGroup
          label="Loading store directory"
          className="flex flex-1 flex-col gap-6"
        >
          <Skeleton width="160px" height="24px" />
          <Skeleton width="100%" height="240px" className="rounded-xl" />
        </SkeletonGroup>
      }
    >
      <AdminStoresContent />
    </React.Suspense>
  )
}
