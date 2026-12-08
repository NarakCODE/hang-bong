"use client"

import * as React from "react"
import Link from "next/link"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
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
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useStoreBilling } from "@/hooks"
import { formatMoney } from "@/lib/hangbong-types"
import {
  evaluateStoreDeletionObligations,
  PLAN_CATALOG,
  type BranchSummaryRecord,
  type InventoryTransferItem,
  type InventoryTransferRecord,
  type TransferStatus,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";

type StoresTab = "branches" | "transfers"

interface DraftTransferRow {
  id: string
  sku: string
  productName: string
  variantTitle: string
  qty: string
  unitCostUsd: string
}

const BRANCH_STATUS_META: Record<
  BranchSummaryRecord["status"],
  { label: string; type: BadgeType }
> = {
  active: { label: "Active", type: "green" },
  archived: { label: "Archived", type: "gray" },
  draft: { label: "Draft", type: "amber" },
}

const TRANSFER_STATUS_META: Record<
  TransferStatus,
  { label: string; type: BadgeType }
> = {
  draft: { label: "Draft", type: "gray" },
  in_transit: { label: "In transit", type: "blue" },
  received: { label: "Received", type: "green" },
  cancelled: { label: "Cancelled", type: "red" },
}

const FALLBACK_SKUS: ReadonlyArray<{
  sku: string
  productName: string
  variantTitle: string
  unitCostUsd: string
}> = [
  {
    sku: "MK-ARB-500",
    productName: "Mondulkiri Arabica Roast",
    variantTitle: "500g Whole Bean",
    unitCostUsd: "6.20",
  },
  {
    sku: "DRP-WHT-01",
    productName: "Ceramic Pour-Over Dripper",
    variantTitle: "Matte White",
    unitCostUsd: "8.50",
  },
  {
    sku: "MTC-OAT-L",
    productName: "Iced Matcha Oat Latte",
    variantTitle: "Large 22oz",
    unitCostUsd: "1.45",
  },
]

function formatShortDate(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function makeDraftRow(preset?: {
  sku: string
  productName: string
  variantTitle: string
  unitCostUsd: string
}): DraftTransferRow {
  return {
    id: `row_${Math.random().toString(36).slice(2, 8)}`,
    sku: preset?.sku ?? "",
    productName: preset?.productName ?? "",
    variantTitle: preset?.variantTitle ?? "Standard",
    qty: "5",
    unitCostUsd: preset?.unitCostUsd ?? "5.00",
  }
}

export default function StoresPage() {
  const {
    stores,
    activeStore,
    setActiveStoreId,
    isSwitchingStore,
    currency,
    locale,
    products,
    orders,
    staff,
    ownerProfile,
  } = useHangBong()
  const billingQuery = useStoreBilling(activeStore.id)
  const activePlanDef = React.useMemo(() => {
    const planCode = billingQuery.data?.entitlement.plan ?? "starter"
    if (planCode === "pro" || planCode === "growth") return PLAN_CATALOG[1]!
    return PLAN_CATALOG[0]!
  }, [billingQuery.data?.entitlement.plan])

  const [localBranches, setLocalBranches] = React.useState<
    BranchSummaryRecord[]
  >([])
  const [archivedBranchIds, setArchivedBranchIds] = React.useState<
    Record<string, boolean>
  >({})
  const [deletedBranchIds, setDeletedBranchIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [transfers, setTransfers] = React.useState<InventoryTransferRecord[]>(
    []
  )

  const baseBranches = React.useMemo<BranchSummaryRecord[]>(() => {
    const paidOrders = orders.filter(
      (o) => o.status !== "rejected" && o.status !== "expired"
    )
    const activeRevenue = paidOrders.reduce(
      (sum, o) => sum + o.totalMinor,
      0
    )
    const activeCogs = paidOrders.reduce(
      (sum, o) =>
        sum +
        o.items.reduce(
          (lineSum, item) =>
            lineSum + Math.round(item.unitPriceMinor * 0.48) * item.quantity,
          0
        ),
      0
    )
    const openOrdersCount = orders.filter((o) =>
      ["paid", "preparing", "shipped"].includes(o.status)
    ).length
    const pendingPaywayCount = orders.filter((o) =>
      ["pending_payment", "awaiting_verification"].includes(o.status)
    ).length
    const unpaidCodCount = orders.filter(
      (o) => o.codStatus === "unpaid"
    ).length

    const storeList =
      stores.length > 0
        ? stores
        : [activeStore]

    return storeList.map((store) => {
      const isActive = store.id === activeStore.id
      const inTransitTransfersCount = transfers.filter(
        (t) =>
          t.status === "in_transit" &&
          (t.fromStoreId === store.id || t.toStoreId === store.id)
      ).length
      return {
        id: store.id,
        name: store.name,
        slug: store.slug,
        location: store.location || "Cambodia",
        currency: store.currency,
        status: archivedBranchIds[store.id] ? "archived" : "active",
        openOrdersCount: isActive ? openOrdersCount : 0,
        pendingPaywayCount: isActive ? pendingPaywayCount : 0,
        unpaidCodCount: isActive ? unpaidCodCount : 0,
        customerWalletLiabilityMinor: 0,
        inTransitTransfersCount,
        productCount: isActive ? products.length : 0,
        staffCount: isActive ? staff.length : 0,
        monthlyRevenueMinor: isActive ? activeRevenue : 0,
        monthlyCogsMinor: isActive ? activeCogs : 0,
        createdAt: new Date().toISOString(),
      }
    })
  }, [
    activeStore,
    archivedBranchIds,
    orders,
    products.length,
    staff.length,
    stores,
    transfers,
  ])

  const branches = React.useMemo(
    () =>
      [...baseBranches, ...localBranches].filter(
        (b) => !deletedBranchIds.has(b.id)
      ),
    [baseBranches, deletedBranchIds, localBranches]
  )

  const getVariantCostMinor = React.useCallback(
    (_productId: string, _variantId: string, fallbackPriceMinor: number) =>
      Math.round(fallbackPriceMinor * 0.48),
    []
  )

  const duplicateBranch = React.useCallback(
    (sourceId: string, newName: string, newLocation: string) => {
      const source =
        branches.find((b) => b.id === sourceId) ?? branches[0]
      const slug = `${(source?.slug || "branch").slice(0, 16)}-${Math.random().toString(36).slice(2, 6)}`
      const created: BranchSummaryRecord = {
        id: `branch_${Date.now().toString(36)}`,
        name: newName,
        slug,
        location: newLocation,
        currency: source?.currency ?? currency,
        status: "active",
        openOrdersCount: 0,
        pendingPaywayCount: 0,
        unpaidCodCount: 0,
        customerWalletLiabilityMinor: 0,
        inTransitTransfersCount: 0,
        productCount: source?.productCount ?? 0,
        staffCount: 1,
        monthlyRevenueMinor: 0,
        monthlyCogsMinor: 0,
        createdAt: new Date().toISOString(),
      }
      setLocalBranches((prev) => [...prev, created])
      return created
    },
    [branches, currency]
  )

  const toggleArchiveBranch = React.useCallback(
    (branchId: string) => {
      setLocalBranches((prev) =>
        prev.map((b) =>
          b.id === branchId
            ? { ...b, status: b.status === "archived" ? "active" : "archived" }
            : b
        )
      )
      setArchivedBranchIds((prev) => ({
        ...prev,
        [branchId]: !prev[branchId],
      }))
    },
    []
  )

  const deleteBranchLocal = React.useCallback((branchId: string) => {
    setDeletedBranchIds((prev) => new Set([...prev, branchId]))
  }, [])

  const createTransfer = React.useCallback(
    (input: {
      fromStoreId: string
      toStoreId: string
      items: InventoryTransferItem[]
      note: string
    }) => {
      const fromName =
        branches.find((b) => b.id === input.fromStoreId)?.name ??
        input.fromStoreId
      const toName =
        branches.find((b) => b.id === input.toStoreId)?.name ?? input.toStoreId
      const created: InventoryTransferRecord = {
        id: `trf_${Date.now().toString(36)}`,
        transferNumber: `TRF-${Math.floor(1000 + Math.random() * 8999)}`,
        fromStoreId: input.fromStoreId,
        fromStoreName: fromName,
        toStoreId: input.toStoreId,
        toStoreName: toName,
        status: "draft",
        items: input.items,
        note: input.note,
        createdBy: ownerProfile.name || "Store Owner",
        receivedBy: null,
        shippedAt: null,
        receivedAt: null,
        createdAt: new Date().toISOString(),
      }
      setTransfers((prev) => [created, ...prev])
    },
    [branches, ownerProfile.name]
  )

  const advanceTransferStatus = React.useCallback(
    (
      transferId: string,
      nextStatus: "in_transit" | "received" | "cancelled"
    ) => {
      const now = new Date().toISOString()
      setTransfers((prev) =>
        prev.map((t) =>
          t.id === transferId
            ? {
                ...t,
                status: nextStatus,
                shippedAt: nextStatus === "in_transit" ? now : t.shippedAt,
                receivedAt: nextStatus === "received" ? now : t.receivedAt,
                receivedBy:
                  nextStatus === "received"
                    ? ownerProfile.name || "Store Owner"
                    : t.receivedBy,
              }
            : t
        )
      )
    },
    [ownerProfile.name]
  )

  const [activeTab, setActiveTab] = React.useState<StoresTab>("branches")

  const [duplicateOpen, setDuplicateOpen] = React.useState(false)
  const [duplicateSource, setDuplicateSource] =
    React.useState<BranchSummaryRecord | null>(null)
  const [duplicateName, setDuplicateName] = React.useState("")
  const [duplicateLocation, setDuplicateLocation] = React.useState("")

  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleteTarget, setDeleteTarget] =
    React.useState<BranchSummaryRecord | null>(null)

  const [transferOpen, setTransferOpen] = React.useState(false)
  const [fromStoreId, setFromStoreId] = React.useState("")
  const [toStoreId, setToStoreId] = React.useState("")
  const [transferNote, setTransferNote] = React.useState("")
  const [draftItems, setDraftItems] = React.useState<DraftTransferRow[]>([
    makeDraftRow(),
  ])

  const realStoreIds = React.useMemo(
    () => new Set(stores.map((store) => store.id)),
    [stores]
  )

  const catalogPresets = React.useMemo(() => {
    const fromProducts = products.flatMap((product) =>
      product.variants.map((variant) => ({
        sku: variant.sku,
        productName: product.name,
        variantTitle: variant.title,
        unitCostUsd: (
          getVariantCostMinor(product.id, variant.id, variant.priceMinor) / 100
        ).toFixed(2),
      }))
    )
    if (fromProducts.length > 0) return fromProducts.slice(0, 12)
    return activeStore.businessType === "food_beverage" ? [...FALLBACK_SKUS] : []
  }, [activeStore.businessType, products, getVariantCostMinor])

  const quotaRatio =
    activePlanDef.maxStores > 0
      ? Math.min(100, Math.round((branches.length / activePlanDef.maxStores) * 100))
      : 100
  const atStoreLimit = branches.length >= activePlanDef.maxStores

  const inventorySummary = React.useMemo(() => {
    const activeBranches = branches.filter((b) => b.status === "active").length
    const totalProducts = branches.reduce((sum, b) => sum + b.productCount, 0)
    const inTransitList = transfers.filter((t) => t.status === "in_transit")
    const inTransitUnits = inTransitList.reduce(
      (sum, t) => sum + t.items.reduce((s, item) => s + item.qty, 0),
      0
    )
    const inTransitCostMinor = inTransitList.reduce(
      (sum, t) =>
        sum + t.items.reduce((s, item) => s + item.qty * item.unitCostMinor, 0),
      0
    )
    return {
      activeBranches,
      totalProducts,
      inTransitCount: inTransitList.length,
      inTransitUnits,
      inTransitCostMinor,
    }
  }, [branches, transfers])

  const openDuplicateDialog = (branch: BranchSummaryRecord) => {
    setDuplicateSource(branch)
    setDuplicateName(`${branch.name} — Copy`)
    setDuplicateLocation(branch.location)
    setDuplicateOpen(true)
  }

  const handleDuplicateSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!duplicateSource || atStoreLimit) return
    const trimmedName = duplicateName.trim()
    const trimmedLocation = duplicateLocation.trim()
    if (!trimmedName || !trimmedLocation) return
    const created = duplicateBranch(
      duplicateSource.id,
      trimmedName,
      trimmedLocation
    )
    toast.success({
      heading: "Branch duplicated",
      description: `${created.name} cloned settings, delivery zones, catalog, and modifiers.`,
    })
    setDuplicateOpen(false)
  }

  const openDeleteDialog = (branch: BranchSummaryRecord) => {
    setDeleteTarget(branch)
    setDeleteOpen(true)
  }

  const deleteObligationCheck = React.useMemo(
    () => (deleteTarget ? evaluateStoreDeletionObligations(deleteTarget) : null),
    [deleteTarget]
  )

  const handleConfirmDelete = () => {
    if (!deleteTarget || !deleteObligationCheck?.canDelete) return
    deleteBranchLocal(deleteTarget.id)
    toast.success({
      heading: "Branch deleted",
      description: `${deleteTarget.name} was removed after clearing all obligation checks.`,
    })
    setDeleteOpen(false)
  }

  const openNewTransferDialog = () => {
    const first = branches[0]?.id ?? ""
    const second = branches.find((b) => b.id !== first)?.id ?? first
    setFromStoreId(first)
    setToStoreId(second)
    setTransferNote("")
    setDraftItems([makeDraftRow(catalogPresets[0])])
    setTransferOpen(true)
  }

  const handleCreateTransferSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!fromStoreId || !toStoreId || fromStoreId === toStoreId) {
      toast.error({
        heading: "Choose two different branches",
        description: "Source and destination branches must be distinct.",
      })
      return
    }
    const items: InventoryTransferItem[] = draftItems
      .map((row) => ({
        sku: row.sku.trim(),
        productName: row.productName.trim(),
        variantTitle: row.variantTitle.trim() || "Standard",
        qty: Math.max(0, Number.parseInt(row.qty, 10) || 0),
        unitCostMinor: Math.max(
          0,
          Math.round((Number.parseFloat(row.unitCostUsd) || 0) * 100)
        ),
      }))
      .filter((item) => item.sku && item.productName && item.qty > 0)

    if (items.length === 0) {
      toast.error({
        heading: "Add at least one transfer item",
        description: "Each line requires a SKU, product name, and positive quantity.",
      })
      return
    }

    createTransfer({
      fromStoreId,
      toStoreId,
      items,
      note: transferNote.trim(),
    })
    toast.success({
      heading: "Transfer draft created",
      description: `${items.length} SKU ${items.length === 1 ? "line" : "lines"} queued for shipment.`,
    })
    setTransferOpen(false)
  }

  const fromBranchLabel =
    branches.find((b) => b.id === fromStoreId)?.name ?? "Select source branch"
  const toBranchLabel =
    branches.find((b) => b.id === toStoreId)?.name ??
    "Select destination branch"

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ហាង និងសាខា" : "Stores & branches"}
            </h1>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-body-mini-regular text-text-secondary tabular-nums">
                {branches.length} / {activePlanDef.maxStores} stores on{" "}
                {activePlanDef.name} plan
              </span>
              <div className="w-28">
                <LinearProgress
                  value={quotaRatio}
                  size="sm"
                  fill={
                    atStoreLimit
                      ? "bg-fill-red"
                      : quotaRatio >= 80
                        ? "bg-fill-amber"
                        : "bg-fill-primary"
                  }
                  label="Store branch quota"
                />
              </div>
              {atStoreLimit ? (
                <Link
                  href="/dashboard/billing"
                  className="text-body-mini-medium text-blue-emphasis hover:underline"
                >
                  Upgrade plan
                </Link>
              ) : null}
            </div>
          </div>

          {activeTab === "branches" ? (
            <Button
              mode="primary"
              size="small"
              href="/onboarding?mode=new-store"
              iconStart="plus"
            >
              Create store
            </Button>
          ) : (
            <Button
              mode="primary"
              size="small"
              iconStart="plus"
              onClick={openNewTransferDialog}
            >
              New transfer
            </Button>
          )}
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(next) => setActiveTab(next as StoresTab)}
          className="flex flex-col gap-4"
        >
          <Tabs.List className="border-b border-border-gray">
            <Tabs.Trigger value="branches">
              <span>Stores & branches</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {branches.length}
              </span>
            </Tabs.Trigger>
            <Tabs.Trigger value="transfers">
              <span>Branch transfers</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {transfers.length}
              </span>
            </Tabs.Trigger>
          </Tabs.List>

          <Tabs.Content value="branches" className="flex flex-col gap-4">
            {branches.length === 0 ? (
              <Card className="shadow-none border border-border-gray p-6">
                <EmptyState
                  size="section"
                  icon="house"
                  title="No stores configured"
                  description="Create your first branch to start selling across Telegram and Counter POS."
                  action={
                    <Button
                      mode="secondary"
                      size="small"
                      href="/onboarding?mode=new-store"
                      iconStart="plus"
                    >
                      Create store
                    </Button>
                  }
                />
              </Card>
            ) : (
              <>
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                  {branches.map((branch) => {
                    const statusMeta = BRANCH_STATUS_META[branch.status]
                    const grossProfit =
                      branch.monthlyRevenueMinor - branch.monthlyCogsMinor
                    const marginPct =
                      branch.monthlyRevenueMinor > 0
                        ? (grossProfit / branch.monthlyRevenueMinor) * 100
                        : 0
                    const isRealStore = realStoreIds.has(branch.id)
                    const isCurrent = branch.id === activeStore.id

                    return (
                      <div key={branch.id} className="flex flex-col gap-3 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-body-small-medium text-text-primary">
                                {branch.name}
                              </span>
                              {isCurrent ? (
                                <Badge title="Current" type="blue" size="micro" />
                              ) : null}
                            </div>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              /{branch.slug} · {branch.location}
                            </span>
                          </div>
                          <Badge
                            title={statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-body-mini-regular tabular-nums">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-text-tertiary">Catalog & team</span>
                            <span className="text-text-primary">
                              {branch.productCount} products · {branch.staffCount} staff
                            </span>
                          </div>
                          <div className="flex flex-col gap-0.5 text-right">
                            <span className="text-text-tertiary">Monthly revenue</span>
                            <span className="text-body-small-medium text-text-primary">
                              {formatMoney(branch.monthlyRevenueMinor, currency)}
                            </span>
                            <span className="text-green-emphasis">
                              {marginPct.toFixed(1)}% gross margin
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {isRealStore && !isCurrent ? (
                            <Button
                              mode="secondary"
                              size="micro"
                              disabled={isSwitchingStore}
                              onClick={() => setActiveStoreId(branch.id)}
                            >
                              Switch
                            </Button>
                          ) : null}
                          <Button
                            mode="secondary"
                            size="micro"
                            onClick={() => openDuplicateDialog(branch)}
                          >
                            Duplicate
                          </Button>
                          <Button
                            mode="ghost"
                            size="micro"
                            onClick={() => {
                              toggleArchiveBranch(branch.id)
                              toast.success({
                                heading:
                                  branch.status === "archived"
                                    ? "Branch restored"
                                    : "Branch archived",
                                description: branch.name,
                              })
                            }}
                          >
                            {branch.status === "archived" ? "Restore" : "Archive"}
                          </Button>
                          <Button
                            mode="ghost"
                            size="micro"
                            className="text-red-emphasis"
                            onClick={() => openDeleteDialog(branch)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="w-[30%] px-4 py-2.5 font-medium">
                          Branch
                        </th>
                        <th className="w-[11%] px-4 py-2.5 font-medium">
                          Status
                        </th>
                        <th className="w-[15%] px-4 py-2.5 text-right font-medium">
                          Products / Staff
                        </th>
                        <th className="w-[18%] px-4 py-2.5 text-right font-medium">
                          Monthly revenue
                        </th>
                        <th className="w-[26%] px-4 py-2.5 text-right font-medium">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {branches.map((branch) => {
                        const statusMeta = BRANCH_STATUS_META[branch.status]
                        const grossProfit =
                          branch.monthlyRevenueMinor - branch.monthlyCogsMinor
                        const marginPct =
                          branch.monthlyRevenueMinor > 0
                            ? (grossProfit / branch.monthlyRevenueMinor) * 100
                            : 0
                        const isRealStore = realStoreIds.has(branch.id)
                        const isCurrent = branch.id === activeStore.id

                        return (
                          <tr
                            key={branch.id}
                            className="transition-none hover:bg-control-hover/40"
                          >
                            <td className="px-4 py-3">
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-body-small-medium text-text-primary">
                                    {branch.name}
                                  </span>
                                  {isCurrent ? (
                                    <Badge
                                      title="Current"
                                      type="blue"
                                      size="micro"
                                    />
                                  ) : null}
                                </div>
                                <span className="truncate text-body-mini-regular text-text-tertiary">
                                  /{branch.slug} · {branch.location}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge
                                title={statusMeta.label}
                                type={statusMeta.type}
                                size="small"
                              />
                            </td>
                            <td className="px-4 py-3 text-right text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                              {branch.productCount} / {branch.staffCount}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="text-body-small-medium text-text-primary">
                                  {formatMoney(
                                    branch.monthlyRevenueMinor,
                                    currency
                                  )}
                                </span>
                                <span className="text-body-mini-regular text-green-emphasis">
                                  {marginPct.toFixed(1)}% margin
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {isRealStore && !isCurrent ? (
                                  <Button
                                    mode="secondary"
                                    size="micro"
                                    disabled={isSwitchingStore}
                                    onClick={() => setActiveStoreId(branch.id)}
                                  >
                                    Switch
                                  </Button>
                                ) : null}
                                <Button
                                  mode="secondary"
                                  size="micro"
                                  onClick={() => openDuplicateDialog(branch)}
                                >
                                  Duplicate
                                </Button>
                                <Button
                                  mode="ghost"
                                  size="micro"
                                  onClick={() => {
                                    toggleArchiveBranch(branch.id)
                                    toast.success({
                                      heading:
                                        branch.status === "archived"
                                          ? "Branch restored"
                                          : "Branch archived",
                                      description: branch.name,
                                    })
                                  }}
                                >
                                  {branch.status === "archived"
                                    ? "Restore"
                                    : "Archive"}
                                </Button>
                                <Button
                                  mode="ghost"
                                  size="micro"
                                  className="text-red-emphasis"
                                  onClick={() => openDeleteDialog(branch)}
                                >
                                  Delete
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Tabs.Content>

          <Tabs.Content value="transfers" className="flex flex-col gap-4">
            <Card className="shadow-none border border-border-gray p-4">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Active branches
                  </span>
                  <span className="text-title-mini-medium text-text-primary tabular-nums">
                    {inventorySummary.activeBranches} / {branches.length}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Consolidated SKUs
                  </span>
                  <span className="text-title-mini-medium text-text-primary tabular-nums">
                    {inventorySummary.totalProducts}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    In-transit shipments
                  </span>
                  <span className="text-title-mini-medium text-blue-emphasis tabular-nums">
                    {inventorySummary.inTransitCount} ({inventorySummary.inTransitUnits} units)
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    In-transit inventory value
                  </span>
                  <span className="text-title-mini-medium text-text-primary tabular-nums">
                    {formatMoney(inventorySummary.inTransitCostMinor, currency)}
                  </span>
                </div>
              </div>
            </Card>

            {transfers.length === 0 ? (
              <Card className="shadow-none border border-border-gray p-6">
                <EmptyState
                  size="section"
                  icon="box"
                  title="No branch transfers yet"
                  description="Move stock between stores with full transfer-out and transfer-in audit records."
                  action={
                    <Button
                      mode="secondary"
                      size="small"
                      iconStart="plus"
                      onClick={openNewTransferDialog}
                    >
                      New transfer
                    </Button>
                  }
                />
              </Card>
            ) : (
              <>
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                  {transfers.map((transfer) => {
                    const meta = TRANSFER_STATUS_META[transfer.status]
                    const totalQty = transfer.items.reduce(
                      (sum, item) => sum + item.qty,
                      0
                    )
                    const totalCostMinor = transfer.items.reduce(
                      (sum, item) => sum + item.qty * item.unitCostMinor,
                      0
                    )
                    return (
                      <div key={transfer.id} className="flex flex-col gap-3 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-body-small-medium text-text-primary tabular-nums">
                            {transfer.transferNumber}
                          </span>
                          <Badge title={meta.label} type={meta.type} size="small" />
                        </div>
                        <div className="flex items-center gap-1.5 text-body-small-regular text-text-primary">
                          <span className="truncate">{transfer.fromStoreName}</span>
                          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-text-tertiary" />
                          <span className="truncate">{transfer.toStoreName}</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 text-body-mini-regular text-text-secondary tabular-nums">
                          <span>
                            {transfer.items.length}{" "}
                            {transfer.items.length === 1 ? "SKU" : "SKUs"} ·{" "}
                            {totalQty} units
                          </span>
                          <span className="text-body-small-medium text-text-primary">
                            {formatMoney(totalCostMinor, currency)}
                          </span>
                        </div>
                        {transfer.note ? (
                          <p className="text-body-mini-regular text-text-tertiary">
                            {transfer.note}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {transfer.status === "draft" ? (
                            <>
                              <Button
                                mode="secondary"
                                size="micro"
                                onClick={() => {
                                  advanceTransferStatus(transfer.id, "in_transit")
                                  toast.success({
                                    heading: "Transfer shipped",
                                    description: `${transfer.transferNumber} is now in transit.`,
                                  })
                                }}
                              >
                                Ship transfer
                              </Button>
                              <Button
                                mode="ghost"
                                size="micro"
                                className="text-red-emphasis"
                                onClick={() => {
                                  advanceTransferStatus(transfer.id, "cancelled")
                                  toast.success({
                                    heading: "Transfer cancelled",
                                    description: transfer.transferNumber,
                                  })
                                }}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : null}
                          {transfer.status === "in_transit" ? (
                            <>
                              <Button
                                mode="secondary"
                                size="micro"
                                onClick={() => {
                                  advanceTransferStatus(transfer.id, "received")
                                  toast.success({
                                    heading: "Transfer received",
                                    description: `${transfer.transferNumber} stock added to destination branch.`,
                                  })
                                }}
                              >
                                Mark received
                              </Button>
                              <Button
                                mode="ghost"
                                size="micro"
                                className="text-red-emphasis"
                                onClick={() => {
                                  advanceTransferStatus(transfer.id, "cancelled")
                                  toast.success({
                                    heading: "Transfer cancelled",
                                    description: transfer.transferNumber,
                                  })
                                }}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="w-[17%] px-4 py-2.5 font-medium">
                          Transfer #
                        </th>
                        <th className="w-[31%] px-4 py-2.5 font-medium">
                          Route
                        </th>
                        <th className="w-[18%] px-4 py-2.5 text-right font-medium">
                          Items & cost
                        </th>
                        <th className="w-[12%] px-4 py-2.5 font-medium">
                          Status
                        </th>
                        <th className="w-[22%] px-4 py-2.5 text-right font-medium">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {transfers.map((transfer) => {
                        const meta = TRANSFER_STATUS_META[transfer.status]
                        const totalQty = transfer.items.reduce(
                          (sum, item) => sum + item.qty,
                          0
                        )
                        const totalCostMinor = transfer.items.reduce(
                          (sum, item) => sum + item.qty * item.unitCostMinor,
                          0
                        )
                        return (
                          <tr
                            key={transfer.id}
                            className="transition-none hover:bg-control-hover/40"
                          >
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-0.5">
                                <span className="truncate font-mono text-body-small-medium text-text-primary tabular-nums">
                                  {transfer.transferNumber}
                                </span>
                                <span className="truncate text-body-mini-regular text-text-tertiary tabular-nums">
                                  {formatShortDate(transfer.createdAt)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <div className="flex items-center gap-1.5 text-body-small-regular text-text-primary">
                                  <span className="truncate">
                                    {transfer.fromStoreName}
                                  </span>
                                  <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-text-tertiary" />
                                  <span className="truncate">
                                    {transfer.toStoreName}
                                  </span>
                                </div>
                                <span className="truncate text-body-mini-regular text-text-tertiary">
                                  {transfer.note ||
                                    transfer.items
                                      .map((item) => `${item.qty}x ${item.sku}`)
                                      .join(", ")}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="text-body-small-medium text-text-primary">
                                  {formatMoney(totalCostMinor, currency)}
                                </span>
                                <span className="text-body-mini-regular text-text-tertiary">
                                  {transfer.items.length}{" "}
                                  {transfer.items.length === 1 ? "SKU" : "SKUs"} ·{" "}
                                  {totalQty} units
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge
                                title={meta.label}
                                type={meta.type}
                                size="small"
                              />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {transfer.status === "draft" ? (
                                  <>
                                    <Button
                                      mode="secondary"
                                      size="micro"
                                      onClick={() => {
                                        advanceTransferStatus(
                                          transfer.id,
                                          "in_transit"
                                        )
                                        toast.success({
                                          heading: "Transfer shipped",
                                          description: `${transfer.transferNumber} is now in transit.`,
                                        })
                                      }}
                                    >
                                      Ship transfer
                                    </Button>
                                    <Button
                                      mode="ghost"
                                      size="micro"
                                      className="text-red-emphasis"
                                      onClick={() => {
                                        advanceTransferStatus(
                                          transfer.id,
                                          "cancelled"
                                        )
                                        toast.success({
                                          heading: "Transfer cancelled",
                                          description: transfer.transferNumber,
                                        })
                                      }}
                                    >
                                      Cancel
                                    </Button>
                                  </>
                                ) : transfer.status === "in_transit" ? (
                                  <>
                                    <Button
                                      mode="secondary"
                                      size="micro"
                                      onClick={() => {
                                        advanceTransferStatus(
                                          transfer.id,
                                          "received"
                                        )
                                        toast.success({
                                          heading: "Transfer received",
                                          description: `${transfer.transferNumber} stock added to destination branch.`,
                                        })
                                      }}
                                    >
                                      Mark received
                                    </Button>
                                    <Button
                                      mode="ghost"
                                      size="micro"
                                      className="text-red-emphasis"
                                      onClick={() => {
                                        advanceTransferStatus(
                                          transfer.id,
                                          "cancelled"
                                        )
                                        toast.success({
                                          heading: "Transfer cancelled",
                                          description: transfer.transferNumber,
                                        })
                                      }}
                                    >
                                      Cancel
                                    </Button>
                                  </>
                                ) : (
                                  <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                    {transfer.receivedAt
                                      ? `Received ${formatShortDate(transfer.receivedAt)}`
                                      : "Closed"}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Tabs.Content>
        </Tabs>
      </div>

      {/* Duplicate Store Dialog */}
      <Dialog open={duplicateOpen} onOpenChange={setDuplicateOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Duplicate store branch</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Clone store settings, delivery zones, product catalog, and modifier
              groups from {duplicateSource?.name ?? "this branch"}.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="duplicate-branch-form"
              onSubmit={handleDuplicateSubmit}
              className="flex flex-col gap-4"
            >
              {atStoreLimit ? (
                <div className="flex flex-col gap-2 rounded-lg bg-amber-muted-fill p-3 text-body-small-regular text-amber-emphasis">
                  <span>
                    Plan limit reached ({branches.length} /{" "}
                    {activePlanDef.maxStores} stores on {activePlanDef.name}).
                    Upgrade to add another branch.
                  </span>
                  <Link
                    href="/dashboard/billing"
                    className="w-fit text-body-small-medium underline"
                  >
                    Open billing & plan quotas
                  </Link>
                </div>
              ) : null}

              <Input
                label="New branch name"
                placeholder="e.g. Flagship — Sen Sok"
                value={duplicateName}
                onChange={(event) => setDuplicateName(event.target.value)}
                disabled={atStoreLimit}
                required
              />
              <Input
                label="Branch location"
                placeholder="e.g. Sen Sok, Phnom Penh"
                value={duplicateLocation}
                onChange={(event) => setDuplicateLocation(event.target.value)}
                disabled={atStoreLimit}
                required
              />

              <div className="rounded-lg bg-bg-secondary p-3 text-body-mini-regular text-text-secondary">
                Clones {duplicateSource?.productCount ?? 0} products, delivery
                zones, modifier groups, and store hours into a draft branch.
                Order history and ABA PayWay credentials stay isolated.
              </div>
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setDuplicateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="duplicate-branch-form"
              disabled={
                atStoreLimit ||
                !duplicateName.trim() ||
                !duplicateLocation.trim()
              }
            >
              Duplicate branch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pre-Delete Obligation Check Dialog */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        variant="destructive"
        title="Pre-delete obligation check"
        description={`${deleteTarget?.name ?? "Branch"} must clear all operational and financial obligations before permanent deletion.`}
        confirmText="Delete branch"
        cancelText="Close"
        confirmDisabled={!deleteObligationCheck?.canDelete}
        onConfirm={handleConfirmDelete}
      >
        {deleteObligationCheck ? (
          deleteObligationCheck.canDelete ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-lg bg-green-muted-fill p-3 text-body-small-regular text-green-emphasis">
                All obligation checks passed. No open orders, pending
                settlements, customer wallet balances, or in-transit stock
                transfers remain on this branch.
              </div>
              <p className="text-body-small-regular text-text-secondary">
                Deleting{" "}
                <span className="font-medium text-text-primary">
                  {deleteTarget?.name}
                </span>{" "}
                removes this branch from your multi-store hub immediately.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="rounded-lg bg-red-muted-fill p-3 text-body-small-regular text-red-emphasis">
                Cannot delete this branch while{" "}
                {deleteObligationCheck.blockers.length}{" "}
                {deleteObligationCheck.blockers.length === 1
                  ? "obligation remains"
                  : "obligations remain"}
                . Resolve each item below first.
              </div>

              <div className="divide-y divide-border-gray rounded-lg bg-bg-secondary">
                {deleteObligationCheck.blockers.map((blocker) => (
                  <div
                    key={blocker.code}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {blocker.label}
                      </span>
                      <span className="text-body-mini-regular text-red-emphasis tabular-nums">
                        {blocker.countOrAmount}
                      </span>
                    </div>
                    <Link
                      href={blocker.href}
                      onClick={() => setDeleteOpen(false)}
                      className="shrink-0 text-body-mini-medium text-blue-emphasis hover:underline"
                    >
                      Resolve
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )
        ) : null}
      </ConfirmDialog>

      {/* Create Transfer Dialog */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>New inter-branch transfer</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Create a draft stock transfer between branches. Shipping records
              transfer-out movements; receiving credits destination inventory.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="create-transfer-form"
              onSubmit={handleCreateTransferSubmit}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Source branch
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      fullSizeAndButtonWithChevronToTheRight
                      className="w-full"
                    >
                      {fromBranchLabel}
                    </Dropdown.Trigger>
                    <Dropdown.Content fullWidth align="start">
                      <Dropdown.RadioGroup
                        value={fromStoreId}
                        onValueChange={setFromStoreId}
                      >
                        {branches.map((branch) => (
                          <Dropdown.RadioItem key={branch.id} value={branch.id}>
                            {branch.name}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Destination branch
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      fullSizeAndButtonWithChevronToTheRight
                      className="w-full"
                    >
                      {toBranchLabel}
                    </Dropdown.Trigger>
                    <Dropdown.Content fullWidth align="start">
                      <Dropdown.RadioGroup
                        value={toStoreId}
                        onValueChange={setToStoreId}
                      >
                        {branches.map((branch) => (
                          <Dropdown.RadioItem key={branch.id} value={branch.id}>
                            {branch.name}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Transfer SKU items
                  </span>
                  <div className="flex items-center gap-2">
                    <Dropdown.Root>
                      <Dropdown.Trigger buttonWithChevron size="micro">
                        Quick add SKU
                      </Dropdown.Trigger>
                      <Dropdown.Content align="end" size={240}>
                        {catalogPresets.map((preset) => (
                          <Dropdown.Item
                            key={preset.sku}
                            onSelect={() =>
                              setDraftItems((prev) => [
                                ...prev,
                                makeDraftRow(preset),
                              ])
                            }
                          >
                            <span className="truncate">
                              {preset.sku} · {preset.productName}
                            </span>
                          </Dropdown.Item>
                        ))}
                      </Dropdown.Content>
                    </Dropdown.Root>
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={() =>
                        setDraftItems((prev) => [...prev, makeDraftRow()])
                      }
                    >
                      Add row
                    </Button>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  {draftItems.map((row) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-1 items-start gap-2 rounded-lg bg-bg-secondary p-3 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-3">
                        <Input
                          label="SKU"
                          size="small"
                          placeholder="MK-ARB-500"
                          value={row.sku}
                          onChange={(event) =>
                            setDraftItems((prev) =>
                              prev.map((item) =>
                                item.id === row.id
                                  ? { ...item, sku: event.target.value }
                                  : item
                              )
                            )
                          }
                          required
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          label="Product"
                          size="small"
                          placeholder="Product name"
                          value={row.productName}
                          onChange={(event) =>
                            setDraftItems((prev) =>
                              prev.map((item) =>
                                item.id === row.id
                                  ? { ...item, productName: event.target.value }
                                  : item
                              )
                            )
                          }
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Qty"
                          type="number"
                          min={1}
                          size="small"
                          value={row.qty}
                          onChange={(event) =>
                            setDraftItems((prev) =>
                              prev.map((item) =>
                                item.id === row.id
                                  ? { ...item, qty: event.target.value }
                                  : item
                              )
                            )
                          }
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Cost ($)"
                          type="number"
                          step="0.01"
                          min={0}
                          size="small"
                          value={row.unitCostUsd}
                          onChange={(event) =>
                            setDraftItems((prev) =>
                              prev.map((item) =>
                                item.id === row.id
                                  ? { ...item, unitCostUsd: event.target.value }
                                  : item
                              )
                            )
                          }
                          required
                        />
                      </div>
                      <div className="flex items-end justify-end sm:col-span-1 sm:pt-6">
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          aria-label="Remove item row"
                          disabled={draftItems.length <= 1}
                          iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
                          onClick={() =>
                            setDraftItems((prev) =>
                              prev.filter((item) => item.id !== row.id)
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Textarea
                label="Transfer note"
                size="small"
                placeholder="Driver, courier receipt, or replenishment note"
                value={transferNote}
                onChange={(event) => setTransferNote(event.target.value)}
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setTransferOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="create-transfer-form"
              disabled={
                !fromStoreId ||
                !toStoreId ||
                fromStoreId === toStoreId ||
                draftItems.length === 0
              }
            >
              Create draft transfer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
