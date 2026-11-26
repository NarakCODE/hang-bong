"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  EyeIcon,
  ImageIcon,
  RefreshCwIcon,
  StoreIcon,
} from "lucide-react"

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
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  hasPlatformPermission,
  type AdminPlanTier,
  type AdminStoreRecord,
  type AdminStoreStatus,
  type KhqrTier,
} from "@/lib/admin-types"
import { formatMoney } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

type StatusFilter = "all" | AdminStoreStatus

const STATUS_BADGE: Record<
  AdminStoreStatus,
  { label: string; type: BadgeType }
> = {
  active: { label: "Active", type: "green" },
  draft: { label: "Draft", type: "amber" },
  suspended: { label: "Suspended", type: "red" },
}

const PLAN_OPTIONS: { id: AdminPlanTier; label: string; defaultMax: number }[] = [
  { id: "free", label: "Free", defaultMax: 15 },
  { id: "starter", label: "Starter", defaultMax: 50 },
  { id: "growth", label: "Growth", defaultMax: 120 },
  { id: "pro", label: "Pro", defaultMax: 250 },
]

function StoreLifecycleDrawer({
  store,
  onClose,
}: {
  store: AdminStoreRecord | null
  onClose: () => void
}) {
  const router = useRouter()
  const {
    adminRole,
    suspendStore,
    reactivateStore,
    overrideEntitlement,
    resyncWebhook,
    syncStoreLogo,
    startImpersonation,
  } = useAdmin()
  const { stores: merchantStores, setActiveStoreId } = useHangBong()

  const canSuspend = hasPlatformPermission(adminRole, "stores:suspend")
  const canWriteEntitlements = hasPlatformPermission(
    adminRole,
    "entitlements:write"
  )
  const canImpersonate = hasPlatformPermission(adminRole, "impersonate:create")

  const [plan, setPlan] = React.useState<AdminPlanTier>(store?.plan ?? "starter")
  const [maxProducts, setMaxProducts] = React.useState(
    String(store?.maxProducts ?? 50)
  )
  const [khqrTier, setKhqrTier] = React.useState<KhqrTier>(
    store?.khqrTier ?? "tier1"
  )
  const [walletEnabled, setWalletEnabled] = React.useState(
    store?.walletEnabled ?? true
  )

  const [suspendDialogOpen, setSuspendDialogOpen] = React.useState(false)
  const [suspendReason, setSuspendReason] = React.useState("")
  const [impersonateDialogOpen, setImpersonateDialogOpen] = React.useState(false)
  const [impersonateReason, setImpersonateReason] = React.useState("")

  const handleSaveEntitlements = (event: React.FormEvent) => {
    event.preventDefault()
    if (!store) return
    const parsedMax = Math.max(1, Number.parseInt(maxProducts, 10) || 50)
    overrideEntitlement(store.id, {
      plan,
      maxProducts: parsedMax,
      khqrTier,
      walletEnabled,
    })
  }

  const handleConfirmSuspend = (event: React.FormEvent) => {
    event.preventDefault()
    if (!store || !suspendReason.trim()) return
    suspendStore(store.id, suspendReason.trim())
    setSuspendReason("")
    setSuspendDialogOpen(false)
  }

  const handleStartImpersonation = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!store || !impersonateReason.trim()) return
    const session = await startImpersonation(store.id, impersonateReason.trim())
    if (!session) return
    if (merchantStores.some((item) => item.id === store.id)) {
      setActiveStoreId(store.id)
    }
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
          className="w-full gap-0 overflow-y-auto border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-lg"
        >
          {store ? (
            <>
              <SheetHeader className="border-b border-border-gray px-6 py-4">
                <div className="flex items-start gap-3 pr-8">
                  <StoreLogo
                    src={store.logoUrl}
                    name={store.name}
                    size="lg"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <SheetTitle className="truncate text-title-mini-medium text-text-primary">
                        {store.name}
                      </SheetTitle>
                      <Badge
                        title={STATUS_BADGE[store.status].label}
                        type={STATUS_BADGE[store.status].type}
                        size="small"
                      />
                    </div>
                    <SheetDescription className="truncate font-mono text-body-mini-regular text-text-secondary">
                      shop.hangbong.app/{store.slug} · {store.ownerEmail}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="flex flex-col gap-6 p-6">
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

                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-body-regular-medium text-text-primary">
                      Bot & payment health
                    </h2>
                    {canSuspend && store.botConnected ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          mode="secondary"
                          size="small"
                          iconStart={<ImageIcon aria-hidden="true" />}
                          onClick={() => syncStoreLogo(store.id)}
                        >
                          Sync bot logo
                        </Button>
                        {store.status !== "suspended" ? (
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            iconStart={<RefreshCwIcon aria-hidden="true" />}
                            onClick={() => resyncWebhook(store.id)}
                          >
                            Resync webhook
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-body-small-regular">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-body-mini-regular text-text-tertiary">
                        Telegram bot
                      </dt>
                      <dd className="font-mono text-text-primary">
                        {store.botUsername}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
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
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-body-mini-regular text-text-tertiary">
                        Masked Bakong ID
                      </dt>
                      <dd className="font-mono text-text-primary">
                        {store.maskedBakongId}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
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
                    <div className="flex flex-col divide-y divide-border-gray pt-1">
                      {store.recentWebhooks.map((wh) => (
                        <div
                          key={wh.id}
                          className="flex items-center justify-between gap-2 py-2 text-body-mini-regular"
                        >
                          <span className="truncate font-mono text-text-secondary">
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

                <Separator />

                {canWriteEntitlements ? (
                  <form
                    onSubmit={handleSaveEntitlements}
                    className="flex flex-col gap-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-body-regular-medium text-text-primary">
                        Plan & quota overrides
                      </h2>
                      <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {store.productCount} / {store.maxProducts} products
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-body-small-medium text-text-primary">
                        Plan tier
                      </span>
                      <SegmentedToggleGroup
                        value={plan}
                        onValueChange={(next) => {
                          const selectedPlan = next as AdminPlanTier
                          setPlan(selectedPlan)
                          const preset = PLAN_OPTIONS.find(
                            (p) => p.id === selectedPlan
                          )
                          if (preset) {
                            setMaxProducts(String(preset.defaultMax))
                          }
                        }}
                        aria-label="Store plan tier"
                      >
                        {PLAN_OPTIONS.map((item) => (
                          <SegmentedToggleGroupItem
                            key={item.id}
                            value={item.id}
                          >
                            {item.label}
                          </SegmentedToggleGroupItem>
                        ))}
                      </SegmentedToggleGroup>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                      <Input
                        label="Max products quota"
                        type="number"
                        min={1}
                        max={5000}
                        value={maxProducts}
                        onChange={(event) => setMaxProducts(event.target.value)}
                      />

                      <div className="flex flex-col gap-1.5">
                        <span className="text-body-small-medium text-text-primary">
                          KHQR tier
                        </span>
                        <SegmentedToggleGroup
                          value={khqrTier}
                          onValueChange={(next) => setKhqrTier(next as KhqrTier)}
                          aria-label="KHQR tier"
                        >
                          <SegmentedToggleGroupItem value="tier1">
                            Tier 1 (Slip)
                          </SegmentedToggleGroupItem>
                          <SegmentedToggleGroupItem value="tier2">
                            Tier 2 (Auto)
                          </SegmentedToggleGroupItem>
                        </SegmentedToggleGroup>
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

                    <div className="flex justify-end">
                      <Button type="submit" mode="primary" size="small">
                        Save entitlements
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="text-body-mini-regular text-text-secondary">
                    Switch to Platform admin or Super admin to edit store
                    entitlements, impersonate, or suspend stores.
                  </p>
                )}

                {canImpersonate || canSuspend ? (
                  <>
                    <Separator />
                    <section className="flex flex-col gap-3">
                      <h2 className="text-body-regular-medium text-text-primary">
                        Support & lifecycle
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        {canImpersonate ? (
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            iconStart={<EyeIcon aria-hidden="true" />}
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
                              onClick={() => reactivateStore(store.id)}
                            >
                              Reactivate store
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              mode="ghost"
                              size="small"
                              onClick={() => setSuspendDialogOpen(true)}
                              className="text-red-emphasis hover:bg-red-muted-fill"
                            >
                              Suspend store
                            </Button>
                          )
                        ) : null}
                      </div>
                    </section>
                  </>
                ) : null}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={suspendDialogOpen} onOpenChange={setSuspendDialogOpen}>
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
              onSubmit={handleConfirmSuspend}
              className="flex flex-col gap-3"
            >
              <Textarea
                label="Suspension reason"
                placeholder="Describe policy violation or ticket reference (for example #TKT-918)"
                value={suspendReason}
                onChange={(event) => setSuspendReason(event.target.value)}
                required
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setSuspendDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="suspend-store-form"
              mode="destructive"
              disabled={!suspendReason.trim()}
            >
              Suspend store
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={impersonateDialogOpen}
        onOpenChange={setImpersonateDialogOpen}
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
              onSubmit={handleStartImpersonation}
              className="flex flex-col gap-3"
            >
              <Input
                label="Support ticket or reason"
                placeholder="Ticket #TKT-924 — investigate KHQR slip status"
                value={impersonateReason}
                onChange={(event) => setImpersonateReason(event.target.value)}
                required
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setImpersonateDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="impersonate-store-form"
              mode="primary"
              disabled={!impersonateReason.trim()}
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
  const { stores } = useAdmin()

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
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-mini-medium text-text-primary">
          Store directory
        </h1>
        <SegmentedToggleGroup
          value={statusFilter}
          onValueChange={(next) => setStatusFilter(next as StatusFilter)}
          aria-label="Filter stores by status"
        >
          <SegmentedToggleGroupItem value="all">All</SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="active">
            Active
          </SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="draft">
            Draft
          </SegmentedToggleGroupItem>
          <SegmentedToggleGroupItem value="suspended">
            Suspended
          </SegmentedToggleGroupItem>
        </SegmentedToggleGroup>
      </div>

      <div className="max-w-sm">
        <SearchField
          value={query}
          onValueChange={setQuery}
          placeholder="Search store, slug, @bot, or owner email"
          aria-label="Search stores"
        />
      </div>

      {filteredStores.length === 0 ? (
        <EmptyState
          size="page"
          icon={<StoreIcon aria-hidden="true" />}
          title="No matching stores"
          description="Try another store name, @bot_username, or status filter."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border-gray bg-bg-primary">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                <th className="px-4 py-3 font-medium">Store</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">
                  Owner
                </th>
                <th className="hidden px-4 py-3 font-medium sm:table-cell">
                  Bot & webhook
                </th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">
                  Plan & quota
                </th>
                <th className="px-4 py-3 text-right font-medium">24h GMV</th>
                <th className="px-4 py-3 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-gray">
              {filteredStores.map((store) => {
                const statusBadge = STATUS_BADGE[store.status]
                return (
                  <tr
                    key={store.id}
                    onClick={() => setSelectedStoreId(store.id)}
                    className="cursor-pointer transition-none hover:bg-control-hover/60"
                  >
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <StoreLogo
                          src={store.logoUrl}
                          name={store.name}
                          size="md"
                        />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {store.name}
                          </span>
                          <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                            /{store.slug}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-small-regular text-text-primary">
                          {store.ownerName}
                        </span>
                        <span className="text-body-mini-regular text-text-tertiary">
                          {store.ownerEmail}
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 sm:table-cell">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            store.webhookHealthy ? "bg-green-base" : "bg-red-base"
                          )}
                        />
                        <span className="font-mono text-body-mini-regular text-text-primary">
                          {store.botUsername}
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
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
                    </td>
                    <td className="px-4 py-3 text-right text-body-small-medium text-text-primary tabular-nums">
                      {formatMoney(store.gmv24hMinorUsd, "USD")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge
                        title={statusBadge.label}
                        type={statusBadge.type}
                        size="small"
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <StoreLifecycleDrawer
        key={selectedStore?.id ?? "empty"}
        store={selectedStore}
        onClose={() => setSelectedStoreId(null)}
      />
    </div>
  )
}

export default function AdminStoresPage() {
  return (
    <React.Suspense fallback={null}>
      <AdminStoresContent />
    </React.Suspense>
  )
}
