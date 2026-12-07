"use client"

import * as React from "react"
import { formatMinor, type Currency } from "@hangbong/contracts"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import type { PromotionRule, PromotionType } from "@/lib/static-mvp-helpers"
import { useStaticMvp } from "@/lib/static-mvp-store"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { EditIcon, Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";

type StatusFilter = "all" | "active" | "scheduled" | "ended"
type PromotionLifecycle = "active" | "paused" | "scheduled" | "ended"

const PROMOTION_TYPE_OPTIONS: ReadonlyArray<{
  value: PromotionType
  label: string
  badgeType: BadgeType
}> = [
  { value: "percent", label: "Promo code %", badgeType: "blue" },
  { value: "fixed", label: "Fixed voucher", badgeType: "green" },
  { value: "flash_sale", label: "Flash sale", badgeType: "amber" },
  { value: "bundle", label: "Bundle deal", badgeType: "purple" },
]

function getTypeMeta(type: PromotionType) {
  return (
    PROMOTION_TYPE_OPTIONS.find((item) => item.value === type) ??
    PROMOTION_TYPE_OPTIONS[0]!
  )
}

function getPromotionLifecycle(
  promo: PromotionRule,
  nowMs: number
): PromotionLifecycle {
  const endedByDate =
    promo.endsAt !== null && Number.isFinite(Date.parse(promo.endsAt))
      ? Date.parse(promo.endsAt) < nowMs
      : false
  const endedByLimit =
    promo.usageLimit !== null && promo.usageCount >= promo.usageLimit
  if (endedByDate || endedByLimit) return "ended"
  if (Number.isFinite(Date.parse(promo.startsAt)) && Date.parse(promo.startsAt) > nowMs) {
    return "scheduled"
  }
  return promo.active ? "active" : "paused"
}

function getLifecycleBadge(lifecycle: PromotionLifecycle): {
  label: string
  type: BadgeType
} {
  switch (lifecycle) {
    case "active":
      return { label: "Active", type: "green" }
    case "scheduled":
      return { label: "Scheduled", type: "blue" }
    case "ended":
      return { label: "Ended", type: "gray" }
    case "paused":
      return { label: "Paused", type: "amber" }
  }
}

function formatDateInput(iso: string | null): string {
  if (!iso) return ""
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ""
  return new Date(ms).toISOString().slice(0, 10)
}

function formatShortDate(iso: string | null): string {
  if (!iso) return ""
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ""
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })
}

function formatScheduleWindow(promo: PromotionRule): string {
  const start = formatShortDate(promo.startsAt)
  const end = formatShortDate(promo.endsAt)
  if (start && end) return `${start} – ${end}`
  if (start) return `From ${start} · No expiry`
  return "Always on"
}

function formatPercentValue(basisPoints: number): string {
  const pct = basisPoints / 100
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`
}

function formatDiscountHeadline(
  promo: PromotionRule,
  currency: Currency
): string {
  if (promo.type === "percent" || promo.type === "flash_sale") {
    return `${formatPercentValue(promo.discountValue)} off`
  }
  return `${formatMinor(promo.discountValue, currency)} off`
}

function formatRuleSummary(promo: PromotionRule, currency: Currency): string {
  const parts: string[] = [formatDiscountHeadline(promo, currency)]
  if (promo.type === "bundle" && promo.bundleMinQty) {
    parts.push(`${promo.bundleMinQty}+ items`)
  }
  if (promo.minSpendMinor > 0) {
    parts.push(`Min ${formatMinor(promo.minSpendMinor, currency)}`)
  }
  if (promo.maxDiscountMinor !== null) {
    parts.push(`Cap ${formatMinor(promo.maxDiscountMinor, currency)}`)
  }
  if (promo.perCustomerLimit !== null) {
    parts.push(`${promo.perCustomerLimit}/customer`)
  }
  return parts.join(" · ")
}

function formatMinorInput(minor: number | null, currency: Currency): string {
  if (minor === null) return ""
  if (currency === "KHR") return String(minor)
  return (minor / 100).toFixed(2)
}

function parseMinorInput(raw: string, currency: Currency): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < 0) return Number.NaN
  return currency === "KHR" ? Math.round(num) : Math.round(num * 100)
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number.parseInt(trimmed, 10)
  if (!Number.isFinite(num) || num < 1 || String(num) !== trimmed) {
    return Number.NaN
  }
  return num
}

interface PromoFormState {
  name: string
  type: PromotionType
  code: string
  discountInput: string
  minSpendInput: string
  maxDiscountInput: string
  usageLimitInput: string
  perCustomerLimitInput: string
  bundleMinQtyInput: string
  startsAtInput: string
  endsAtInput: string
  active: boolean
}

function createDefaultFormState(currency: Currency): PromoFormState {
  const today = new Date().toISOString().slice(0, 10)
  return {
    name: "",
    type: "percent",
    code: "",
    discountInput: "10",
    minSpendInput: currency === "KHR" ? "40000" : "10.00",
    maxDiscountInput: currency === "KHR" ? "20000" : "5.00",
    usageLimitInput: "100",
    perCustomerLimitInput: "1",
    bundleMinQtyInput: "3",
    startsAtInput: today,
    endsAtInput: "",
    active: true,
  }
}

export default function PromotionsPage() {
  const { activeStore, role, locale } = useHangBong()
  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const {
    promotions,
    upsertPromotion,
    togglePromotionActive,
    deletePromotion,
  } = useStaticMvp()

  const currency = activeStore.currency
  const [nowMs] = React.useState(() => Date.now())
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [search, setSearch] = React.useState("")

  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editingPromo, setEditingPromo] = React.useState<PromotionRule | null>(
    null
  )
  const [form, setForm] = React.useState<PromoFormState>(() =>
    createDefaultFormState(currency)
  )
  const [formError, setFormError] = React.useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = React.useState<PromotionRule | null>(
    null
  )

  const promotionsWithLifecycle = React.useMemo(
    () =>
      promotions.map((promo) => ({
        promo,
        lifecycle: getPromotionLifecycle(promo, nowMs),
      })),
    [promotions, nowMs]
  )

  const statusCounts = React.useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: promotionsWithLifecycle.length,
      active: 0,
      scheduled: 0,
      ended: 0,
    }
    for (const item of promotionsWithLifecycle) {
      if (item.lifecycle === "active") counts.active += 1
      else if (item.lifecycle === "scheduled") counts.scheduled += 1
      else if (item.lifecycle === "ended") counts.ended += 1
    }
    return counts
  }, [promotionsWithLifecycle])

  const kpis = React.useMemo(() => {
    const activeCount = statusCounts.active
    const totalRedemptions = promotions.reduce(
      (sum, promo) => sum + promo.usageCount,
      0
    )
    const flashAndBundles = promotions.filter(
      (promo) => promo.type === "flash_sale" || promo.type === "bundle"
    ).length
    const voucherCodes = promotions.filter((promo) => Boolean(promo.code)).length
    return { activeCount, totalRedemptions, flashAndBundles, voucherCodes }
  }, [promotions, statusCounts.active])

  const filteredPromotions = React.useMemo(() => {
    const query = search.trim().toLowerCase()
    return promotionsWithLifecycle.filter(({ promo, lifecycle }) => {
      if (statusFilter !== "all" && lifecycle !== statusFilter) {
        return false
      }
      if (!query) return true
      return (
        promo.name.toLowerCase().includes(query) ||
        (promo.code?.toLowerCase().includes(query) ?? false) ||
        getTypeMeta(promo.type).label.toLowerCase().includes(query)
      )
    })
  }, [promotionsWithLifecycle, search, statusFilter])

  const openCreateDialog = () => {
    setEditingPromo(null)
    setForm(createDefaultFormState(currency))
    setFormError(null)
    setDialogOpen(true)
  }

  const openEditDialog = (promo: PromotionRule) => {
    const isPercentType =
      promo.type === "percent" || promo.type === "flash_sale"
    setEditingPromo(promo)
    setForm({
      name: promo.name,
      type: promo.type,
      code: promo.code ?? "",
      discountInput: isPercentType
        ? String(promo.discountValue / 100)
        : formatMinorInput(promo.discountValue, currency),
      minSpendInput:
        promo.minSpendMinor > 0
          ? formatMinorInput(promo.minSpendMinor, currency)
          : "",
      maxDiscountInput: formatMinorInput(promo.maxDiscountMinor, currency),
      usageLimitInput:
        promo.usageLimit !== null ? String(promo.usageLimit) : "",
      perCustomerLimitInput:
        promo.perCustomerLimit !== null ? String(promo.perCustomerLimit) : "",
      bundleMinQtyInput: String(promo.bundleMinQty ?? 3),
      startsAtInput: formatDateInput(promo.startsAt),
      endsAtInput: formatDateInput(promo.endsAt),
      active: promo.active,
    })
    setFormError(null)
    setDialogOpen(true)
  }

  const handleTypeChange = (nextType: PromotionType) => {
    setForm((prev) => {
      const prevPercent = prev.type === "percent" || prev.type === "flash_sale"
      const nextPercent = nextType === "percent" || nextType === "flash_sale"
      const discountInput =
        prevPercent === nextPercent
          ? prev.discountInput
          : nextPercent
            ? "10"
            : currency === "KHR"
              ? "8000"
              : "2.00"
      return {
        ...prev,
        type: nextType,
        discountInput,
        bundleMinQtyInput:
          nextType === "bundle" && !prev.bundleMinQtyInput
            ? "3"
            : prev.bundleMinQtyInput,
      }
    })
  }

  const handleSavePromotion = (event: React.FormEvent) => {
    event.preventDefault()
    const trimmedName = form.name.trim()
    if (!trimmedName) {
      setFormError("Promotion name is required.")
      return
    }

    const isPercentType = form.type === "percent" || form.type === "flash_sale"
    let discountValue: number
    if (isPercentType) {
      const pct = Number(form.discountInput.trim())
      if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
        setFormError("Enter a discount percentage between 1 and 100.")
        return
      }
      discountValue = Math.round(pct * 100)
    } else {
      const fixedMinor = parseMinorInput(form.discountInput, currency)
      if (fixedMinor === null || !Number.isFinite(fixedMinor) || fixedMinor <= 0) {
        setFormError(`Enter a valid discount amount in ${currency}.`)
        return
      }
      discountValue = fixedMinor
    }

    const minSpendMinor = parseMinorInput(form.minSpendInput, currency)
    if (minSpendMinor !== null && !Number.isFinite(minSpendMinor)) {
      setFormError(`Minimum spend must be a valid non-negative ${currency} amount.`)
      return
    }

    const maxDiscountMinor = parseMinorInput(form.maxDiscountInput, currency)
    if (maxDiscountMinor !== null && !Number.isFinite(maxDiscountMinor)) {
      setFormError(`Max discount cap must be a valid non-negative ${currency} amount.`)
      return
    }

    const usageLimit = parseOptionalInt(form.usageLimitInput)
    if (usageLimit !== null && !Number.isFinite(usageLimit)) {
      setFormError("Usage limit must be a positive whole number.")
      return
    }

    const perCustomerLimit = parseOptionalInt(form.perCustomerLimitInput)
    if (perCustomerLimit !== null && !Number.isFinite(perCustomerLimit)) {
      setFormError("Per-customer limit must be a positive whole number.")
      return
    }

    let bundleMinQty: number | undefined
    if (form.type === "bundle") {
      const parsedQty = parseOptionalInt(form.bundleMinQtyInput)
      if (parsedQty === null || !Number.isFinite(parsedQty) || parsedQty < 2) {
        setFormError("Bundle minimum quantity must be at least 2 items.")
        return
      }
      bundleMinQty = parsedQty
    }

    const normalizedCode = form.code.trim().toUpperCase() || null
    if (normalizedCode && !/^[A-Z0-9_-]{3,24}$/.test(normalizedCode)) {
      setFormError(
        "Promo code must be 3–24 letters, numbers, hyphens, or underscores."
      )
      return
    }

    const duplicateCode = normalizedCode
      ? promotions.find(
          (item) =>
            item.id !== editingPromo?.id &&
            item.code?.toUpperCase() === normalizedCode
        )
      : null
    if (duplicateCode) {
      setFormError(`Promo code ${normalizedCode} is already in use.`)
      return
    }

    if (!form.startsAtInput) {
      setFormError("Start date is required.")
      return
    }
    const startsAtIso = new Date(`${form.startsAtInput}T00:00:00.000Z`).toISOString()
    const endsAtIso = form.endsAtInput
      ? new Date(`${form.endsAtInput}T23:59:59.000Z`).toISOString()
      : null
    if (endsAtIso && Date.parse(endsAtIso) < Date.parse(startsAtIso)) {
      setFormError("End date must be on or after the start date.")
      return
    }

    upsertPromotion({
      id: editingPromo?.id,
      name: trimmedName,
      type: form.type,
      code: normalizedCode,
      discountValue,
      minSpendMinor: minSpendMinor ?? 0,
      maxDiscountMinor,
      usageLimit,
      perCustomerLimit,
      bundleMinQty,
      targetCategoryIds: editingPromo?.targetCategoryIds ?? [],
      targetProductIds: editingPromo?.targetProductIds ?? [],
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      active: form.active,
    })

    setDialogOpen(false)
    setFormError(null)
    toast.success({
      heading: editingPromo ? "Promotion updated" : "Promotion created",
      description: normalizedCode
        ? `Code ${normalizedCode} is saved for ${activeStore.name}.`
        : trimmedName,
    })
  }

  const handleToggleActive = (promo: PromotionRule) => {
    togglePromotionActive(promo.id)
    toast.success({
      heading: promo.active ? "Promotion paused" : "Promotion activated",
      description: promo.code ? `${promo.name} (${promo.code})` : promo.name,
    })
  }

  const handleConfirmDelete = () => {
    if (!deleteTarget) return
    const removed = deleteTarget
    deletePromotion(removed.id)
    setDeleteTarget(null)
    toast.success({
      heading: "Promotion deleted",
      description: removed.name,
    })
  }

  const isPercentForm = form.type === "percent" || form.type === "flash_sale"
  const activeTypeMeta = getTypeMeta(form.type)

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ប្រូម៉ូសិន និងច្បាប់តម្លៃ" : "Promotions & pricing rules"}
            </h1>
            <p className="text-body-mini-regular text-text-secondary">
              Voucher codes, flash sales, and bundle discounts applied at checkout.
            </p>
          </div>
          {canEditCatalog ? (
            <Button
              type="button"
              mode="primary"
              size="small"
              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
              onClick={openCreateDialog}
            >
              New promotion
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card
            padding="sm"
            className="flex flex-col gap-1 border border-border-gray shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Active promotions
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {kpis.activeCount}
            </span>
            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
              of {promotions.length} total rules
            </span>
          </Card>

          <Card
            padding="sm"
            className="flex flex-col gap-1 border border-border-gray shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Total redemptions
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {kpis.totalRedemptions.toLocaleString("en-US")}
            </span>
            <span className="text-body-mini-regular text-text-tertiary">
              Applied across Telegram & POS
            </span>
          </Card>

          <Card
            padding="sm"
            className="flex flex-col gap-1 border border-border-gray shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Flash sales & bundles
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {kpis.flashAndBundles}
            </span>
            <span className="text-body-mini-regular text-text-tertiary">
              Automatic cart rules
            </span>
          </Card>

          <Card
            padding="sm"
            className="flex flex-col gap-1 border border-border-gray shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Voucher codes
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {kpis.voucherCodes}
            </span>
            <span className="text-body-mini-regular text-text-tertiary">
              Customer-entered codes
            </span>
          </Card>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as StatusFilter)}
          >
            <Tabs.List className="border-b border-border-gray sm:border-b-0">
              {(
                [
                  { value: "all", label: "All", count: statusCounts.all },
                  { value: "active", label: "Active", count: statusCounts.active },
                  {
                    value: "scheduled",
                    label: "Scheduled",
                    count: statusCounts.scheduled,
                  },
                  { value: "ended", label: "Ended", count: statusCounts.ended },
                ] as const
              ).map((tab) => (
                <Tabs.Trigger
                  key={tab.value}
                  value={tab.value}
                  className="gap-1.5"
                >
                  <span>{tab.label}</span>
                  <span className="min-w-5 text-center text-body-mini-regular text-text-tertiary tabular-nums">
                    {tab.count}
                  </span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Tabs>

          <div className="w-full sm:max-w-xs">
            <SearchField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search promotions or codes"
              clearLabel="Clear promotion search"
            />
          </div>
        </div>

        {filteredPromotions.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            <EmptyState
              size="section"
              icon="tag"
              title="No promotions match"
              description="Adjust your status filter or create a new voucher code, flash sale, or bundle rule."
              action={
                search || statusFilter !== "all" ? (
                  <Button
                    type="button"
                    mode="secondary"
                    onClick={() => {
                      setSearch("")
                      setStatusFilter("all")
                    }}
                  >
                    Clear filters
                  </Button>
                ) : canEditCatalog ? (
                  <Button
                    type="button"
                    mode="secondary"
                    iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                    onClick={openCreateDialog}
                  >
                    New promotion
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {filteredPromotions.map(({ promo, lifecycle }) => {
                const typeMeta = getTypeMeta(promo.type)
                const statusBadge = getLifecycleBadge(lifecycle)
                return (
                  <div key={promo.id} className="flex flex-col gap-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="truncate text-body-small-medium text-text-primary">
                          {promo.name}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {promo.code ? (
                            <Badge
                              title={promo.code}
                              type="blue"
                              size="small"
                              titleClassName="font-mono"
                            />
                          ) : null}
                          <Badge
                            title={typeMeta.label}
                            type={typeMeta.badgeType}
                            size="small"
                          />
                          <Badge
                            title={statusBadge.label}
                            type={statusBadge.type}
                            size="small"
                          />
                        </div>
                      </div>
                      <Switch
                        checked={promo.active}
                        disabled={!canEditCatalog}
                        aria-label={`Toggle ${promo.name}`}
                        onCheckedChange={() => {
                          if (canEditCatalog) handleToggleActive(promo)
                        }}
                      />
                    </div>

                    <p className="text-body-mini-regular text-text-secondary tabular-nums">
                      {formatRuleSummary(promo, currency)}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-body-mini-regular text-text-tertiary tabular-nums">
                      <span>{formatScheduleWindow(promo)}</span>
                      <span>
                        {promo.usageCount} /{" "}
                        {promo.usageLimit !== null
                          ? promo.usageLimit
                          : "Unlimited"}
                      </span>
                    </div>

                    {canEditCatalog ? (
                      <div className="flex items-center justify-end gap-1.5 pt-0.5">
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          onClick={() => openEditDialog(promo)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          className="text-red-emphasis"
                          onClick={() => setDeleteTarget(promo)}
                        >
                          Delete
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[26%] px-4 py-2.5 font-medium">
                      Promotion
                    </th>
                    <th className="w-[13%] px-3 py-2.5 font-medium">Type</th>
                    <th className="w-[21%] px-3 py-2.5 font-medium">
                      Rule summary
                    </th>
                    <th className="w-[11%] px-3 py-2.5 text-right font-medium">
                      Usage
                    </th>
                    <th className="w-[14%] px-3 py-2.5 font-medium">
                      Schedule
                    </th>
                    <th className="w-[7%] px-2 py-2.5 text-center font-medium">
                      Active
                    </th>
                    <th className="w-[8%] px-3 py-2.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {filteredPromotions.map(({ promo, lifecycle }) => {
                    const typeMeta = getTypeMeta(promo.type)
                    const statusBadge = getLifecycleBadge(lifecycle)
                    return (
                      <tr
                        key={promo.id}
                        className="transition-none hover:bg-control-hover/40"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-1">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {promo.name}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {promo.code ? (
                                <Badge
                                  title={promo.code}
                                  type="blue"
                                  size="small"
                                  titleClassName="font-mono"
                                />
                              ) : (
                                <span className="text-body-mini-regular text-text-tertiary">
                                  Automatic
                                </span>
                              )}
                              <Badge
                                title={statusBadge.label}
                                type={statusBadge.type}
                                size="micro"
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge
                            title={typeMeta.label}
                            type={typeMeta.badgeType}
                            size="small"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <span className="block truncate text-body-small-regular text-text-primary tabular-nums">
                            {formatDiscountHeadline(promo, currency)}
                          </span>
                          <span className="block truncate text-body-mini-regular text-text-tertiary tabular-nums">
                            {formatRuleSummary(promo, currency)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right text-body-small-regular whitespace-nowrap text-text-primary tabular-nums">
                          {promo.usageCount} /{" "}
                          {promo.usageLimit !== null
                            ? promo.usageLimit
                            : "Unlimited"}
                        </td>
                        <td className="px-3 py-3">
                          <span className="block truncate text-body-mini-regular text-text-secondary tabular-nums">
                            {formatScheduleWindow(promo)}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-center">
                          <div className="inline-flex items-center justify-center">
                            <Switch
                              checked={promo.active}
                              disabled={!canEditCatalog}
                              aria-label={`Toggle ${promo.name}`}
                              onCheckedChange={() => {
                                if (canEditCatalog) handleToggleActive(promo)
                              }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          {canEditCatalog ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                mode="ghost"
                                size="micro"
                                aria-label={`Edit ${promo.name}`}
                                onClick={() => openEditDialog(promo)}
                              >
                                <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                              </Button>
                              <Button
                                type="button"
                                mode="ghost"
                                size="micro"
                                aria-label={`Delete ${promo.name}`}
                                className="text-red-emphasis"
                                onClick={() => setDeleteTarget(promo)}
                              >
                                <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <span className="text-body-mini-regular text-text-tertiary">
                              View only
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <Dialog.Content
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <Dialog.Header divider className="flex-row items-start justify-between">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="text-title-mini-medium text-text-primary">
                {editingPromo ? "Edit promotion" : "New promotion"}
              </Dialog.Title>
              <Dialog.Description className="text-body-small-regular text-text-secondary">
                Configure discount value, spend minimums, and active schedule in{" "}
                {currency}.
              </Dialog.Description>
            </div>
            <Dialog.CloseButton />
          </Dialog.Header>

          <form id="promotion-rule-form" onSubmit={handleSavePromotion}>
            <Dialog.Body className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
              {formError ? (
                <div
                  role="alert"
                  className="rounded-lg bg-red-muted-fill px-3 py-2 text-body-mini-medium text-red-emphasis"
                >
                  {formError}
                </div>
              ) : null}

              <Input
                id="promo-name"
                label="Promotion name"
                placeholder="e.g. Welcome 10% off first order"
                value={form.name}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, name: event.target.value }))
                }
                required
              />

              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Promotion type
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      fullSizeAndButtonWithChevronToTheRight
                      aria-label="Promotion type"
                      className="w-full"
                    >
                      {activeTypeMeta.label}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" fullWidth>
                      <Dropdown.RadioGroup
                        value={form.type}
                        onValueChange={(value) =>
                          handleTypeChange(value as PromotionType)
                        }
                      >
                        {PROMOTION_TYPE_OPTIONS.map((option) => (
                          <Dropdown.RadioItem
                            key={option.value}
                            value={option.value}
                          >
                            {option.label}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <Input
                  id="promo-code"
                  label="Promo code"
                  endLabel="Optional"
                  placeholder="WELCOME10"
                  value={form.code}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, code: event.target.value }))
                  }
                  inputClassName="font-mono"
                />
              </div>

              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                <Input
                  id="promo-discount"
                  label={
                    isPercentForm
                      ? "Discount (%)"
                      : `Discount amount (${currency})`
                  }
                  type="number"
                  step={
                    isPercentForm
                      ? "0.5"
                      : currency === "KHR"
                        ? "100"
                        : "0.01"
                  }
                  min={0}
                  max={isPercentForm ? 100 : undefined}
                  placeholder={
                    isPercentForm ? "10" : currency === "KHR" ? "8000" : "2.00"
                  }
                  value={form.discountInput}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      discountInput: event.target.value,
                    }))
                  }
                  inputClassName="font-mono tabular-nums"
                  required
                />

                {form.type === "bundle" ? (
                  <Input
                    id="promo-bundle-qty"
                    label="Bundle min quantity"
                    type="number"
                    min={2}
                    step={1}
                    placeholder="3"
                    value={form.bundleMinQtyInput}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        bundleMinQtyInput: event.target.value,
                      }))
                    }
                    inputClassName="font-mono tabular-nums"
                    required
                  />
                ) : (
                  <Input
                    id="promo-max-discount"
                    label={`Max discount cap (${currency})`}
                    endLabel="Optional"
                    type="number"
                    step={currency === "KHR" ? "100" : "0.01"}
                    min={0}
                    placeholder={currency === "KHR" ? "20000" : "5.00"}
                    value={form.maxDiscountInput}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        maxDiscountInput: event.target.value,
                      }))
                    }
                    inputClassName="font-mono tabular-nums"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-3">
                <Input
                  id="promo-min-spend"
                  label={`Min spend (${currency})`}
                  endLabel="Optional"
                  type="number"
                  step={currency === "KHR" ? "100" : "0.01"}
                  min={0}
                  placeholder={currency === "KHR" ? "40000" : "10.00"}
                  value={form.minSpendInput}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      minSpendInput: event.target.value,
                    }))
                  }
                  inputClassName="font-mono tabular-nums"
                />

                <Input
                  id="promo-usage-limit"
                  label="Usage limit"
                  endLabel="Optional"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Unlimited"
                  value={form.usageLimitInput}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      usageLimitInput: event.target.value,
                    }))
                  }
                  inputClassName="font-mono tabular-nums"
                />

                <Input
                  id="promo-per-customer"
                  label="Per customer"
                  endLabel="Optional"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Unlimited"
                  value={form.perCustomerLimitInput}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      perCustomerLimitInput: event.target.value,
                    }))
                  }
                  inputClassName="font-mono tabular-nums"
                />
              </div>

              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                <Input
                  id="promo-start-date"
                  label="Start date"
                  type="date"
                  value={form.startsAtInput}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      startsAtInput: event.target.value,
                    }))
                  }
                  required
                />

                <Input
                  id="promo-end-date"
                  label="End date"
                  endLabel="Optional"
                  type="date"
                  value={form.endsAtInput}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      endsAtInput: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 pt-1">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-medium text-text-primary">
                    Active immediately
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary">
                    Allow shoppers to redeem this rule during its active window.
                  </span>
                </div>
                <Switch
                  aria-label="Active immediately"
                  checked={form.active}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, active: checked }))
                  }
                />
              </div>
            </Dialog.Body>
          </form>

          <Dialog.Footer divider>
            <Button
              type="button"
              mode="ghost"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="promotion-rule-form"
              mode="primary"
              iconStart="check"
            >
              {editingPromo ? "Save changes" : "Create promotion"}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeleteTarget(null)
        }}
        variant="destructive"
        title={
          deleteTarget
            ? `Delete ${deleteTarget.name}?`
            : "Delete promotion?"
        }
        description="Removes this pricing rule from future checkouts. Existing orders keep their recorded discounts."
        confirmText="Delete promotion"
        cancelText="Cancel"
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}
