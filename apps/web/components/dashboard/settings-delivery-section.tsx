"use client"

import * as React from "react"
import {
  DELIVERY_PROVIDER_PRESETS,
  formatMinor,
  type Currency,
  type DeliveryFeeCollectionMode,
  type DeliveryProviderDto,
  type DeliveryProviderPreset,
  type DeliveryRateDto,
  type DeliveryZoneDto,
} from "@hangbong/contracts"
import {
  TruckIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardInlineError } from "@/components/dashboard/dashboard-skeletons"
import { SettingsDeliveryZonesSection } from "@/components/dashboard/settings-delivery-zones-section"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import {
  runServerAction,
  useDeliverySettings,
  useInvalidateDeliveryQueries,
  useQueryStatus,
} from "@/hooks"
import { impersonationCall } from "@/hooks/use-server-call"
import {
  archiveDeliveryProvider,
  archiveDeliveryRate,
  createDeliveryProvider,
  createDeliveryRate,
  patchDeliveryProvider,
  patchDeliveryRate,
  patchStoreDeliverySettings,
} from "@/lib/api/delivery"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, ArrowRight01Icon, EditIcon, Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";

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

function formatRateSummary(rate: DeliveryRateDto): string {
  const feeLabel = formatMinor(rate.feeMinor, rate.currency)
  const modeLabel =
    rate.feeCollectionMode === "pay_to_courier"
      ? "Pay to courier"
      : "Included in order"
  const freeLabel =
    rate.freeShippingThresholdMinor !== null
      ? `Free over ${formatMinor(rate.freeShippingThresholdMinor, rate.currency)}`
      : null
  const parts = [feeLabel, modeLabel]
  if (rate.zoneName) parts.push(`Zone: ${rate.zoneName}`)
  if (rate.estimatedEta) parts.push(rate.estimatedEta)
  if (freeLabel) parts.push(freeLabel)
  return parts.join(" · ")
}

interface DraftRateRow {
  localId: string
  name: string
  nameKm: string
  currency: Currency
  feeInput: string
  thresholdInput: string
  feeCollectionMode: DeliveryFeeCollectionMode
  estimatedEta: string
  zoneId: string | null
  active: boolean
}

function buildStarterRateRows(
  preset: DeliveryProviderPreset,
  currency: Currency
): DraftRateRow[] {
  const defaultFee = currency === "KHR" ? "6000" : "1.50"
  if (preset.suggestedRates.length === 0) {
    return [
      {
        localId: crypto.randomUUID(),
        name: "Standard delivery",
        nameKm: "ដឹកជញ្ជូនស្តង់ដារ",
        currency,
        feeInput: defaultFee,
        thresholdInput: "",
        feeCollectionMode: preset.defaultCollectionMode,
        estimatedEta: "Same day – 1 day",
        zoneId: null,
        active: true,
      },
    ]
  }
  return preset.suggestedRates.map((item, idx) => ({
    localId: `${preset.code}-${idx}`,
    name: item.name,
    nameKm: item.nameKm,
    currency,
    feeInput:
      idx === 0
        ? defaultFee
        : currency === "KHR"
          ? "10000"
          : "2.50",
    thresholdInput: "",
    feeCollectionMode: preset.defaultCollectionMode,
    estimatedEta: item.estimatedEta,
    zoneId: null,
    active: true,
  }))
}

export function SettingsDeliverySection({
  storeId,
  currency,
  impersonationSessionId,
  readOnly = false,
}: {
  storeId: string
  currency: Currency
  impersonationSessionId?: string
  readOnly?: boolean
}) {
  const bundleQuery = useDeliverySettings(storeId, {
    enabled: Boolean(storeId),
    impersonationSessionId,
  })
  const status = useQueryStatus(bundleQuery)
  const invalidateDelivery = useInvalidateDeliveryQueries(storeId, {
    impersonationSessionId,
  })

  const bundle = bundleQuery.data
  const settings = bundle?.settings
  const providers = React.useMemo(() => bundle?.providers ?? [], [bundle])
  const zones = React.useMemo(() => bundle?.zones ?? [], [bundle])
  const presets = React.useMemo(
    () => bundle?.presets ?? [...DELIVERY_PROVIDER_PRESETS],
    [bundle]
  )

  const [fallbackFeeInput, setFallbackFeeInput] = React.useState("")
  const [pickupInstructionsInput, setPickupInstructionsInput] =
    React.useState("")
  const [savingDefaults, setSavingDefaults] = React.useState(false)
  const savingDefaultsRef = React.useRef(false)
  const lastSettingsVersionRef = React.useRef<string>("")

  React.useEffect(() => {
    if (!settings) return
    const key = `${settings.quoteVersion}:${settings.updatedAt}:${currency}`
    if (lastSettingsVersionRef.current === key) return
    lastSettingsVersionRef.current = key
    setFallbackFeeInput(formatMinorInput(settings.fallbackFlatFeeMinor, currency))
    setPickupInstructionsInput(settings.pickupInstructions)
  }, [settings, currency])

  const [expandedProviders, setExpandedProviders] = React.useState<
    Record<string, boolean>
  >({})

  const isProviderExpanded = (providerId: string) =>
    expandedProviders[providerId] ?? true

  const toggleProviderExpanded = (providerId: string) => {
    setExpandedProviders((prev) => ({
      ...prev,
      [providerId]: !(prev[providerId] ?? true),
    }))
  }

  const allActiveRates = React.useMemo(() => {
    const out: Array<{ provider: DeliveryProviderDto; rate: DeliveryRateDto }> =
      []
    for (const provider of providers) {
      if (!provider.active) continue
      for (const rate of provider.rates) {
        if (!rate.active) continue
        out.push({ provider, rate })
      }
    }
    return out
  }, [providers])

  const currentDefaultLabel = React.useMemo(() => {
    if (!settings?.defaultRateId) return "Use fallback flat fee"
    const match = allActiveRates.find(
      (entry) => entry.rate.id === settings.defaultRateId
    )
    if (!match) return "Use fallback flat fee"
    return `${match.provider.name} — ${match.rate.name} (${formatMinor(
      match.rate.feeMinor,
      match.rate.currency
    )})`
  }, [allActiveRates, settings?.defaultRateId])

  const commitDefaultsPatch = async (
    patch: Parameters<typeof patchStoreDeliverySettings>[1],
    successHeading?: string
  ) => {
    if (readOnly || savingDefaultsRef.current) return
    savingDefaultsRef.current = true
    setSavingDefaults(true)
    try {
      const result = await runServerAction(() =>
        patchStoreDeliverySettings(
          storeId,
          patch,
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      await invalidateDelivery()
      if (successHeading) {
        toast.success({ heading: successHeading })
      }
    } finally {
      savingDefaultsRef.current = false
      setSavingDefaults(false)
    }
  }

  const commitFallbackFee = () => {
    if (!settings || readOnly) return
    const parsed = parseMinorInput(fallbackFeeInput, currency)
    if (parsed === null || !Number.isFinite(parsed) || parsed < 0) {
      toast.warning({ heading: "Enter a valid non-negative fallback fee" })
      setFallbackFeeInput(
        formatMinorInput(settings.fallbackFlatFeeMinor, currency)
      )
      return
    }
    if (parsed === settings.fallbackFlatFeeMinor) return
    void commitDefaultsPatch(
      { fallbackFlatFeeMinor: parsed },
      "Fallback delivery fee updated"
    )
  }

  const commitPickupInstructions = () => {
    if (!settings || readOnly) return
    const next = pickupInstructionsInput.trim()
    if (next === settings.pickupInstructions) return
    void commitDefaultsPatch({ pickupInstructions: next })
  }

  // Add / Edit Provider dialog state
  const [providerDialogOpen, setProviderDialogOpen] = React.useState(false)
  const [editingProvider, setEditingProvider] =
    React.useState<DeliveryProviderDto | null>(null)
  const [selectedPresetCode, setSelectedPresetCode] =
    React.useState<string>("vireak_buntham")
  const [providerName, setProviderName] = React.useState("")
  const [providerNameKm, setProviderNameKm] = React.useState("")
  const [providerDesc, setProviderDesc] = React.useState("")
  const [providerTrackingTemplate, setProviderTrackingTemplate] =
    React.useState("")
  const [providerSupportsCod, setProviderSupportsCod] = React.useState(true)
  const [providerActive, setProviderActive] = React.useState(true)
  const [providerSetDefault, setProviderSetDefault] = React.useState(false)
  const [starterRates, setStarterRates] = React.useState<DraftRateRow[]>([])
  const [savingProvider, setSavingProvider] = React.useState(false)
  const savingProviderRef = React.useRef(false)

  const applyPreset = (code: string) => {
    const preset =
      presets.find((item) => item.code === code) ?? presets[0]!
    setSelectedPresetCode(preset.code)
    setProviderName(preset.isCustom ? "" : preset.name)
    setProviderNameKm(preset.isCustom ? "" : preset.nameKm)
    setProviderDesc(preset.description)
    setProviderTrackingTemplate(preset.trackingUrlTemplate ?? "")
    setProviderSupportsCod(preset.supportsCodDefault)
    setStarterRates(buildStarterRateRows(preset, currency))
  }

  const openAddProviderDialog = () => {
    setEditingProvider(null)
    applyPreset(presets[0]?.code ?? "custom")
    setProviderActive(true)
    setProviderSetDefault(providers.length === 0)
    setProviderDialogOpen(true)
  }

  const openEditProviderDialog = (provider: DeliveryProviderDto) => {
    setEditingProvider(provider)
    setSelectedPresetCode(provider.code)
    setProviderName(provider.name)
    setProviderNameKm(provider.nameKm)
    setProviderDesc(provider.description)
    setProviderTrackingTemplate(provider.trackingUrlTemplate ?? "")
    setProviderSupportsCod(provider.supportsCod)
    setProviderActive(provider.active)
    setProviderSetDefault(provider.isDefault)
    setStarterRates([])
    setProviderDialogOpen(true)
  }

  const handleSaveProvider = async (event: React.FormEvent) => {
    event.preventDefault()
    if (readOnly || savingProviderRef.current) return
    const trimmedName = providerName.trim()
    if (!trimmedName) {
      toast.warning({ heading: "Provider name is required" })
      return
    }
    const trimmedTemplate = providerTrackingTemplate.trim()
    if (
      trimmedTemplate &&
      !trimmedTemplate.startsWith("https://") &&
      !trimmedTemplate.startsWith("http://")
    ) {
      toast.warning({
        heading: "Tracking URL template must start with http:// or https://",
      })
      return
    }

    const parsedRates: Array<{
      zoneId?: string | null
      name: string
      nameKm: string
      currency: Currency
      feeMinor: number
      freeShippingThresholdMinor: number | null
      feeCollectionMode: DeliveryFeeCollectionMode
      estimatedEta: string
      sortOrder: number
      active: boolean
    }> = []

    if (!editingProvider) {
      for (const [idx, row] of starterRates.entries()) {
        const rateName = row.name.trim()
        if (!rateName) {
          toast.warning({ heading: `Rate #${idx + 1} needs a name` })
          return
        }
        const feeMinor = parseMinorInput(row.feeInput, row.currency)
        if (feeMinor === null || !Number.isFinite(feeMinor) || feeMinor < 0) {
          toast.warning({ heading: `Enter a valid fee for "${rateName}"` })
          return
        }
        const thresholdMinor = parseMinorInput(row.thresholdInput, row.currency)
        if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
          toast.warning({
            heading: `Enter a valid free-shipping threshold for "${rateName}"`,
          })
          return
        }
        parsedRates.push({
          zoneId: row.zoneId,
          name: rateName,
          nameKm: row.nameKm.trim(),
          currency: row.currency,
          feeMinor,
          freeShippingThresholdMinor: thresholdMinor,
          feeCollectionMode: row.feeCollectionMode,
          estimatedEta: row.estimatedEta.trim(),
          sortOrder: idx,
          active: row.active,
        })
      }
    }

    savingProviderRef.current = true
    setSavingProvider(true)
    try {
      const result = await runServerAction(() =>
        editingProvider
          ? patchDeliveryProvider(
              storeId,
              editingProvider.id,
              {
                name: trimmedName,
                nameKm: providerNameKm.trim(),
                description: providerDesc.trim(),
                supportsCod: providerSupportsCod,
                trackingUrlTemplate: trimmedTemplate || null,
                active: providerActive,
                setAsDefault: providerSetDefault || undefined,
              },
              impersonationCall(impersonationSessionId)
            )
          : createDeliveryProvider(
              storeId,
              {
                code: selectedPresetCode,
                name: trimmedName,
                nameKm: providerNameKm.trim(),
                description: providerDesc.trim(),
                supportsCod: providerSupportsCod,
                trackingUrlTemplate: trimmedTemplate || null,
                sortOrder: providers.length,
                active: providerActive,
                setAsDefault: providerSetDefault || undefined,
                rates: parsedRates,
              },
              impersonationCall(impersonationSessionId)
            )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setProviderDialogOpen(false)
      await invalidateDelivery()
      toast.success({
        heading: editingProvider
          ? "Delivery provider updated"
          : "Delivery provider added",
      })
    } finally {
      savingProviderRef.current = false
      setSavingProvider(false)
    }
  }

  // Add / Edit Rate dialog state
  const [rateDialogOpen, setRateDialogOpen] = React.useState(false)
  const [rateProvider, setRateProvider] =
    React.useState<DeliveryProviderDto | null>(null)
  const [editingRate, setEditingRate] =
    React.useState<DeliveryRateDto | null>(null)
  const [rateName, setRateName] = React.useState("")
  const [rateNameKm, setRateNameKm] = React.useState("")
  const [rateCurrency, setRateCurrency] = React.useState<Currency>(currency)
  const [rateFeeInput, setRateFeeInput] = React.useState("")
  const [rateThresholdInput, setRateThresholdInput] = React.useState("")
  const [rateCollectionMode, setRateCollectionMode] =
    React.useState<DeliveryFeeCollectionMode>("included_in_order")
  const [rateEta, setRateEta] = React.useState("")
  const [rateZoneId, setRateZoneId] = React.useState<string | null>(null)
  const [rateActive, setRateActive] = React.useState(true)
  const [rateSetDefault, setRateSetDefault] = React.useState(false)
  const [savingRate, setSavingRate] = React.useState(false)
  const savingRateRef = React.useRef(false)

  const openAddRateDialog = (provider: DeliveryProviderDto) => {
    setRateProvider(provider)
    setEditingRate(null)
    setRateName("")
    setRateNameKm("")
    setRateCurrency(currency)
    setRateFeeInput(currency === "KHR" ? "6000" : "1.50")
    setRateThresholdInput("")
    setRateCollectionMode("included_in_order")
    setRateEta("")
    setRateZoneId(null)
    setRateActive(true)
    setRateSetDefault(!settings?.defaultRateId)
    setRateDialogOpen(true)
  }

  const openEditRateDialog = (
    provider: DeliveryProviderDto,
    rate: DeliveryRateDto
  ) => {
    setRateProvider(provider)
    setEditingRate(rate)
    setRateName(rate.name)
    setRateNameKm(rate.nameKm)
    setRateCurrency(rate.currency)
    setRateFeeInput(formatMinorInput(rate.feeMinor, rate.currency))
    setRateThresholdInput(
      formatMinorInput(rate.freeShippingThresholdMinor, rate.currency)
    )
    setRateCollectionMode(rate.feeCollectionMode)
    setRateEta(rate.estimatedEta)
    setRateZoneId(rate.zoneId)
    setRateActive(rate.active)
    setRateSetDefault(rate.isDefault)
    setRateDialogOpen(true)
  }

  const handleSaveRate = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!rateProvider || readOnly || savingRateRef.current) return
    const trimmedName = rateName.trim()
    if (!trimmedName) {
      toast.warning({ heading: "Rate name is required" })
      return
    }
    const feeMinor = parseMinorInput(rateFeeInput, rateCurrency)
    if (feeMinor === null || !Number.isFinite(feeMinor) || feeMinor < 0) {
      toast.warning({ heading: "Enter a valid non-negative delivery fee" })
      return
    }
    const thresholdMinor = parseMinorInput(rateThresholdInput, rateCurrency)
    if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
      toast.warning({
        heading: "Free shipping threshold must be a non-negative amount",
      })
      return
    }

    savingRateRef.current = true
    setSavingRate(true)
    try {
      const payload = {
        zoneId: rateZoneId,
        name: trimmedName,
        nameKm: rateNameKm.trim(),
        currency: rateCurrency,
        feeMinor,
        freeShippingThresholdMinor: thresholdMinor,
        feeCollectionMode: rateCollectionMode,
        estimatedEta: rateEta.trim(),
        active: rateActive,
        setAsDefault: rateSetDefault || undefined,
      }
      const result = await runServerAction(() =>
        editingRate
          ? patchDeliveryRate(
              storeId,
              editingRate.id,
              payload,
              impersonationCall(impersonationSessionId)
            )
          : createDeliveryRate(
              storeId,
              rateProvider.id,
              { ...payload, sortOrder: rateProvider.rates.length },
              impersonationCall(impersonationSessionId)
            )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setRateDialogOpen(false)
      await invalidateDelivery()
      toast.success({
        heading: editingRate ? "Delivery rate updated" : "Delivery rate added",
      })
    } finally {
      savingRateRef.current = false
      setSavingRate(false)
    }
  }

  // Toggle switches + Archive dialogs
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [archiveProviderTarget, setArchiveProviderTarget] =
    React.useState<DeliveryProviderDto | null>(null)
  const [archiveRateTarget, setArchiveRateTarget] =
    React.useState<DeliveryRateDto | null>(null)
  const [archiving, setArchiving] = React.useState(false)
  const archivingRef = React.useRef(false)

  const handleToggleProviderActive = async (
    provider: DeliveryProviderDto,
    next: boolean
  ) => {
    if (readOnly || busyId) return
    setBusyId(provider.id)
    try {
      const result = await runServerAction(() =>
        patchDeliveryProvider(
          storeId,
          provider.id,
          { active: next },
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      await invalidateDelivery()
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleRateActive = async (
    rate: DeliveryRateDto,
    next: boolean
  ) => {
    if (readOnly || busyId) return
    setBusyId(rate.id)
    try {
      const result = await runServerAction(() =>
        patchDeliveryRate(
          storeId,
          rate.id,
          { active: next },
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      await invalidateDelivery()
    } finally {
      setBusyId(null)
    }
  }

  const handleSetDefaultRate = async (rate: DeliveryRateDto) => {
    if (readOnly || busyId) return
    setBusyId(rate.id)
    try {
      const result = await runServerAction(() =>
        patchDeliveryRate(
          storeId,
          rate.id,
          { setAsDefault: true },
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      await invalidateDelivery()
      toast.success({ heading: `Default rate set to ${rate.name}` })
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmArchiveProvider = async () => {
    if (!archiveProviderTarget || readOnly || archivingRef.current) return
    archivingRef.current = true
    setArchiving(true)
    try {
      const result = await runServerAction(() =>
        archiveDeliveryProvider(
          storeId,
          archiveProviderTarget.id,
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setArchiveProviderTarget(null)
      await invalidateDelivery()
      toast.success({ heading: "Delivery provider archived" })
    } finally {
      archivingRef.current = false
      setArchiving(false)
    }
  }

  const handleConfirmArchiveRate = async () => {
    if (!archiveRateTarget || readOnly || archivingRef.current) return
    archivingRef.current = true
    setArchiving(true)
    try {
      const result = await runServerAction(() =>
        archiveDeliveryRate(
          storeId,
          archiveRateTarget.id,
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setArchiveRateTarget(null)
      await invalidateDelivery()
      toast.success({ heading: "Delivery rate archived" })
    } finally {
      archivingRef.current = false
      setArchiving(false)
    }
  }

  const activeZones: DeliveryZoneDto[] = zones.filter((zone) => zone.active)

  return (
    <div className="flex flex-col gap-4">
      {status.error ? (
        <DashboardInlineError
          message={status.error}
          onRetry={() => void status.retry()}
          retrying={status.refreshing}
        />
      ) : null}

      <SettingsGroup
        title="Checkout & fulfillment defaults"
        footer="Changes automatically apply to new Inbox order drafts, Mini App checkout, Telegram bot orders, and Messenger carts."
      >
        <SettingsRow
          title="Allow store pickup"
          description="Let buyers and staff choose $0 self-pickup at your store counter."
          action={
            <Switch
              aria-label="Allow store pickup"
              checked={settings?.pickupEnabled ?? true}
              isLoading={savingDefaults}
              disabled={readOnly || !settings || savingDefaults}
              onCheckedChange={(checked) =>
                void commitDefaultsPatch(
                  { pickupEnabled: checked },
                  checked ? "Store pickup enabled" : "Store pickup disabled"
                )
              }
            />
          }
        />

        {settings?.pickupEnabled !== false ? (
          <SettingsRow
            title="Pickup instructions"
            htmlFor="delivery-pickup-instructions"
            description="Shown when customers select pickup."
            action={
              <Input
                id="delivery-pickup-instructions"
                aria-label="Pickup instructions"
                placeholder="Pick up at counter during 8 AM – 8 PM"
                value={pickupInstructionsInput}
                disabled={readOnly || !settings}
                onChange={(event) =>
                  setPickupInstructionsInput(event.target.value)
                }
                onBlur={commitPickupInstructions}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    commitPickupInstructions()
                  }
                }}
                className="w-full sm:w-72"
              />
            }
          />
        ) : null}

        <SettingsRow
          title="Default delivery rate"
          description="Pre-selected when creating orders without a specific carrier or zone."
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="Default delivery rate"
                className="w-full justify-between sm:w-72"
                disabled={readOnly || !settings || savingDefaults}
              >
                <span className="truncate">{currentDefaultLabel}</span>
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={320}>
                <Dropdown.RadioGroup
                  value={settings?.defaultRateId ?? "none"}
                  onValueChange={(nextValue) => {
                    if (nextValue === "none") {
                      void commitDefaultsPatch(
                        { defaultProviderId: null, defaultRateId: null },
                        "Default rate cleared"
                      )
                      return
                    }
                    const found = allActiveRates.find(
                      (entry) => entry.rate.id === nextValue
                    )
                    if (!found) return
                    void commitDefaultsPatch(
                      {
                        defaultProviderId: found.provider.id,
                        defaultRateId: found.rate.id,
                      },
                      `Default rate set to ${found.provider.name} — ${found.rate.name}`
                    )
                  }}
                >
                  <Dropdown.RadioItem value="none">
                    Use fallback flat fee
                  </Dropdown.RadioItem>
                  {allActiveRates.map(({ provider, rate }) => (
                    <Dropdown.RadioItem key={rate.id} value={rate.id}>
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="truncate">
                          {provider.name} — {rate.name}
                        </span>
                        <span className="shrink-0 font-mono text-body-mini-regular text-text-secondary tabular-nums">
                          {formatMinor(rate.feeMinor, rate.currency)}
                        </span>
                      </span>
                    </Dropdown.RadioItem>
                  ))}
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />

        <SettingsRow
          title="Fallback flat fee"
          htmlFor="delivery-fallback-fee"
          description={`Used when no provider rate or zone is selected (${currency}).`}
          action={
            <Input
              id="delivery-fallback-fee"
              aria-label={`Fallback flat fee (${currency})`}
              type="number"
              min={0}
              step={currency === "KHR" ? "100" : "0.01"}
              value={fallbackFeeInput}
              disabled={readOnly || !settings}
              onChange={(event) => setFallbackFeeInput(event.target.value)}
              onBlur={commitFallbackFee}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  commitFallbackFee()
                }
              }}
              inputClassName="font-mono tabular-nums"
              className="w-full sm:w-44"
            />
          }
        />

        <SettingsRow
          title="Allow manual fee overrides"
          description="Lets store owners and authorized managers override delivery fees inside Inbox drafts."
          action={
            <Switch
              aria-label="Allow manual fee overrides"
              checked={settings?.allowStaffManualOverride ?? false}
              isLoading={savingDefaults}
              disabled={readOnly || !settings || savingDefaults}
              onCheckedChange={(checked) =>
                void commitDefaultsPatch(
                  { allowStaffManualOverride: checked },
                  checked
                    ? "Manual delivery overrides enabled"
                    : "Manual delivery overrides disabled"
                )
              }
            />
          }
        />
      </SettingsGroup>

      <section className="flex flex-col pt-4">
        <div className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-body-regular-medium text-text-primary">
              Delivery providers & rates
            </h2>
            <p className="max-w-prose text-body-mini-regular text-text-secondary">
              Configure Cambodian couriers or custom delivery fleets and assign predefined shipping rates.
            </p>
          </div>
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
            disabled={readOnly || status.loading}
            onClick={openAddProviderDialog}
          >
            Add delivery provider
          </Button>
        </div>

        <div className="divide-y divide-border-gray">
          {providers.length === 0 && !status.loading ? (
            <div className="py-6">
              <EmptyState
                size="section"
                icon="truck"
                title="No delivery providers yet"
                description="Add Vireak Buntham, J&T Express, GrabExpress, Cambodia Post, or a custom courier with predefined rates."
              />
            </div>
          ) : (
            providers.map((provider) => {
              const expanded = isProviderExpanded(provider.id)
              return (
                <div key={provider.id} className="py-3">
                  <div className="flex flex-col gap-3 py-1 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        aria-label={
                          expanded
                            ? `Collapse rates for ${provider.name}`
                            : `Expand rates for ${provider.name}`
                        }
                        onClick={() => toggleProviderExpanded(provider.id)}
                        className="mt-0.5 shrink-0"
                      >
                        {expanded ? (
                          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                        ) : (
                          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                        )}
                      </Button>

                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {provider.name}
                          </span>
                          {provider.isDefault ? (
                            <Badge title="Default" type="blue" size="micro" />
                          ) : null}
                          <Badge
                            title={
                              provider.supportsCod ? "COD supported" : "Prepaid only"
                            }
                            type={provider.supportsCod ? "green" : "gray"}
                            size="micro"
                          />
                          <Badge
                            title={`${provider.rates.length} ${
                              provider.rates.length === 1 ? "rate" : "rates"
                            }`}
                            type="gray"
                            size="micro"
                          />
                        </div>
                        {provider.nameKm || provider.description ? (
                          <p className="max-w-prose text-body-mini-regular text-text-secondary">
                            {provider.nameKm ? (
                              <span className="leading-relaxed">
                                {provider.nameKm}
                                {provider.description ? " · " : ""}
                              </span>
                            ) : null}
                            {provider.description}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
                      <Switch
                        aria-label={`Toggle ${provider.name}`}
                        checked={provider.active}
                        isLoading={busyId === provider.id}
                        disabled={readOnly || busyId !== null}
                        onCheckedChange={(checked) =>
                          void handleToggleProviderActive(provider, checked)
                        }
                      />
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        aria-label={`Edit ${provider.name}`}
                        disabled={readOnly}
                        onClick={() => openEditProviderDialog(provider)}
                      >
                        <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        aria-label={`Archive ${provider.name}`}
                        disabled={readOnly}
                        className="text-red-emphasis"
                        onClick={() => setArchiveProviderTarget(provider)}
                      >
                        <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  {expanded ? (
                    <div className="mt-2 ml-0 rounded-xl bg-bg-secondary px-4 py-2 sm:ml-7">
                      {provider.rates.length === 0 ? (
                        <div className="flex flex-col items-start justify-between gap-2 py-2 sm:flex-row sm:items-center">
                          <span className="text-body-mini-regular text-text-secondary">
                            No rates yet. Add a predefined shipping fee for this provider.
                          </span>
                          <Button
                            type="button"
                            mode="secondary"
                            size="micro"
                            iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                            disabled={readOnly}
                            onClick={() => openAddRateDialog(provider)}
                          >
                            Add rate
                          </Button>
                        </div>
                      ) : (
                        <div className="divide-y divide-border-gray">
                          {provider.rates.map((rate) => (
                            <div
                              key={rate.id}
                              className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-body-small-medium text-text-primary">
                                    {rate.name}
                                  </span>
                                  {rate.nameKm ? (
                                    <span className="text-body-mini-regular leading-relaxed text-text-secondary">
                                      {rate.nameKm}
                                    </span>
                                  ) : null}
                                  {rate.isDefault ? (
                                    <Badge
                                      title="Default rate"
                                      type="blue"
                                      size="micro"
                                    />
                                  ) : null}
                                  {rate.feeCollectionMode === "pay_to_courier" ? (
                                    <Badge
                                      title="Pay to courier"
                                      type="amber"
                                      size="micro"
                                    />
                                  ) : null}
                                </div>
                                <span className="text-body-mini-regular text-text-secondary tabular-nums">
                                  {formatRateSummary(rate)}
                                </span>
                              </div>

                              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                {!rate.isDefault && rate.active && provider.active ? (
                                  <Button
                                    type="button"
                                    mode="ghost"
                                    size="micro"
                                    iconStart="check"
                                    disabled={readOnly || busyId !== null}
                                    loading={{ isLoading: busyId === rate.id }}
                                    onClick={() => void handleSetDefaultRate(rate)}
                                  >
                                    Set default
                                  </Button>
                                ) : null}
                                <Switch
                                  aria-label={`Toggle ${rate.name}`}
                                  checked={rate.active}
                                  isLoading={busyId === rate.id}
                                  disabled={readOnly || busyId !== null}
                                  onCheckedChange={(checked) =>
                                    void handleToggleRateActive(rate, checked)
                                  }
                                />
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="micro"
                                  aria-label={`Edit ${rate.name}`}
                                  disabled={readOnly}
                                  onClick={() => openEditRateDialog(provider, rate)}
                                >
                                  <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="micro"
                                  aria-label={`Archive ${rate.name}`}
                                  disabled={readOnly}
                                  className="text-red-emphasis"
                                  onClick={() => setArchiveRateTarget(rate)}
                                >
                                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))}
                          <div className="flex justify-end py-2">
                            <Button
                              type="button"
                              mode="secondary"
                              size="micro"
                              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                              disabled={readOnly}
                              onClick={() => openAddRateDialog(provider)}
                            >
                              Add rate
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </section>

      <SettingsDeliveryZonesSection
        storeId={storeId}
        currency={currency}
        impersonationSessionId={impersonationSessionId}
        readOnly={readOnly}
      />

      {/* Add / Edit Provider Dialog */}
      <Dialog
        open={providerDialogOpen}
        onOpenChange={(nextOpen) => {
          if (!savingProviderRef.current) setProviderDialogOpen(nextOpen)
        }}
      >
        <Dialog.Content
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <Dialog.Header divider className="flex-row items-start justify-between">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="text-title-mini-medium text-text-primary">
                {editingProvider
                  ? "Edit delivery provider"
                  : "Add delivery provider"}
              </Dialog.Title>
              <Dialog.Description className="text-body-small-regular text-text-secondary">
                {editingProvider
                  ? "Update courier details, COD availability, and tracking template."
                  : "Select a Cambodian carrier preset or configure a custom delivery fleet with initial rates."}
              </Dialog.Description>
            </div>
            <Dialog.CloseButton />
          </Dialog.Header>

          <form
            id="delivery-provider-form"
            onSubmit={(event) => void handleSaveProvider(event)}
          >
            <Dialog.Body className="flex max-h-[68vh] flex-col gap-4 overflow-y-auto">
              {!editingProvider ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Carrier preset
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="Carrier preset"
                      className="w-full justify-between"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <TruckIcon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-text-secondary"
                        />
                        <span className="truncate">
                          {presets.find((p) => p.code === selectedPresetCode)
                            ?.name ?? "Custom delivery provider"}
                        </span>
                      </span>
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" size={340}>
                      <Dropdown.RadioGroup
                        value={selectedPresetCode}
                        onValueChange={applyPreset}
                      >
                        {presets.map((preset) => (
                          <Dropdown.RadioItem
                            key={preset.code}
                            value={preset.code}
                          >
                            <span className="flex flex-col">
                              <span className="text-body-small-medium text-text-primary">
                                {preset.name}
                              </span>
                              <span className="text-body-mini-regular leading-relaxed text-text-secondary">
                                {preset.nameKm}
                              </span>
                            </span>
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  id="provider-name"
                  label="Provider name"
                  placeholder="Vireak Buntham (VET Express)"
                  value={providerName}
                  onChange={(event) => setProviderName(event.target.value)}
                  required
                  autoFocus={Boolean(editingProvider)}
                />
                <Input
                  id="provider-name-km"
                  label="Khmer name"
                  endLabel="Optional"
                  placeholder="វីរៈ ប៊ុនថាំ"
                  value={providerNameKm}
                  onChange={(event) => setProviderNameKm(event.target.value)}
                />
              </div>

              <Input
                id="provider-description"
                label="Description"
                endLabel="Optional"
                placeholder="Nationwide express parcel courier"
                value={providerDesc}
                onChange={(event) => setProviderDesc(event.target.value)}
              />

              <Input
                id="provider-tracking-template"
                label="Tracking URL template"
                endLabel="Optional"
                placeholder="https://courier.example/track?id={tracking_number}"
                value={providerTrackingTemplate}
                onChange={(event) =>
                  setProviderTrackingTemplate(event.target.value)
                }
                inputClassName="font-mono"
              />

              <div className="flex flex-col gap-3 rounded-xl bg-bg-secondary p-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex flex-col">
                    <span className="text-body-small-medium text-text-primary">
                      Supports Cash on Delivery (COD)
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      Allow COD checkout when customers select this carrier.
                    </span>
                  </div>
                  <Switch
                    aria-label="Supports Cash on Delivery"
                    checked={providerSupportsCod}
                    onCheckedChange={setProviderSupportsCod}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-body-small-medium text-text-primary">
                    Set as default provider
                  </span>
                  <Switch
                    aria-label="Set as default provider"
                    checked={providerSetDefault}
                    onCheckedChange={setProviderSetDefault}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-body-small-medium text-text-primary">
                    Active at checkout
                  </span>
                  <Switch
                    aria-label="Active at checkout"
                    checked={providerActive}
                    onCheckedChange={setProviderActive}
                  />
                </div>
              </div>

              {!editingProvider ? (
                <div className="flex flex-col gap-3 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      Initial predefined rates
                    </span>
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={() =>
                        setStarterRates((prev) => [
                          ...prev,
                          {
                            localId: crypto.randomUUID(),
                            name: "",
                            nameKm: "",
                            currency,
                            feeInput: currency === "KHR" ? "6000" : "1.50",
                            thresholdInput: "",
                            feeCollectionMode: "included_in_order",
                            estimatedEta: "",
                            zoneId: null,
                            active: true,
                          },
                        ])
                      }
                    >
                      Add rate row
                    </Button>
                  </div>

                  {starterRates.map((row, idx) => (
                    <div
                      key={row.localId}
                      className="flex flex-col gap-2.5 rounded-xl bg-bg-secondary p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-mini-medium text-text-secondary">
                          Rate #{idx + 1}
                        </span>
                        {starterRates.length > 1 ? (
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            className="text-red-emphasis"
                            onClick={() =>
                              setStarterRates((prev) =>
                                prev.filter((item) => item.localId !== row.localId)
                              )
                            }
                          >
                            Remove
                          </Button>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          label="Rate name"
                          placeholder="Phnom Penh"
                          value={row.name}
                          onChange={(event) => {
                            const value = event.target.value
                            setStarterRates((prev) =>
                              prev.map((item) =>
                                item.localId === row.localId
                                  ? { ...item, name: value }
                                  : item
                              )
                            )
                          }}
                          required
                        />
                        <Input
                          label="Khmer name"
                          endLabel="Optional"
                          placeholder="ភ្នំពេញ"
                          value={row.nameKm}
                          onChange={(event) => {
                            const value = event.target.value
                            setStarterRates((prev) =>
                              prev.map((item) =>
                                item.localId === row.localId
                                  ? { ...item, nameKm: value }
                                  : item
                              )
                            )
                          }}
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Input
                          label={`Fee (${row.currency})`}
                          type="number"
                          min={0}
                          step={row.currency === "KHR" ? "100" : "0.01"}
                          value={row.feeInput}
                          onChange={(event) => {
                            const value = event.target.value
                            setStarterRates((prev) =>
                              prev.map((item) =>
                                item.localId === row.localId
                                  ? { ...item, feeInput: value }
                                  : item
                              )
                            )
                          }}
                          inputClassName="font-mono tabular-nums"
                          required
                        />

                        <Input
                          label={`Free over (${row.currency})`}
                          endLabel="Optional"
                          type="number"
                          min={0}
                          step={row.currency === "KHR" ? "100" : "0.01"}
                          value={row.thresholdInput}
                          onChange={(event) => {
                            const value = event.target.value
                            setStarterRates((prev) =>
                              prev.map((item) =>
                                item.localId === row.localId
                                  ? { ...item, thresholdInput: value }
                                  : item
                              )
                            )
                          }}
                          inputClassName="font-mono tabular-nums"
                        />

                        <Input
                          label="Estimated ETA"
                          endLabel="Optional"
                          placeholder="1 – 2 days"
                          value={row.estimatedEta}
                          onChange={(event) => {
                            const value = event.target.value
                            setStarterRates((prev) =>
                              prev.map((item) =>
                                item.localId === row.localId
                                  ? { ...item, estimatedEta: value }
                                  : item
                              )
                            )
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Dropdown.Root>
                          <Dropdown.Trigger
                            buttonWithChevron
                            size="micro"
                            aria-label={`Collection mode for rate ${idx + 1}`}
                          >
                            {row.feeCollectionMode === "pay_to_courier"
                              ? "Pay to courier"
                              : "Included in order"}
                          </Dropdown.Trigger>
                          <Dropdown.Content align="start" size={200}>
                            <Dropdown.RadioGroup
                              value={row.feeCollectionMode}
                              onValueChange={(nextValue) =>
                                setStarterRates((prev) =>
                                  prev.map((item) =>
                                    item.localId === row.localId
                                      ? {
                                          ...item,
                                          feeCollectionMode:
                                            nextValue as DeliveryFeeCollectionMode,
                                        }
                                      : item
                                  )
                                )
                              }
                            >
                              <Dropdown.RadioItem value="included_in_order">
                                Included in order total
                              </Dropdown.RadioItem>
                              <Dropdown.RadioItem value="pay_to_courier">
                                Pay directly to courier
                              </Dropdown.RadioItem>
                            </Dropdown.RadioGroup>
                          </Dropdown.Content>
                        </Dropdown.Root>

                        <Dropdown.Root>
                          <Dropdown.Trigger
                            buttonWithChevron
                            size="micro"
                            aria-label={`Currency for rate ${idx + 1}`}
                          >
                            {row.currency}
                          </Dropdown.Trigger>
                          <Dropdown.Content align="start" size={120}>
                            <Dropdown.RadioGroup
                              value={row.currency}
                              onValueChange={(nextValue) =>
                                setStarterRates((prev) =>
                                  prev.map((item) =>
                                    item.localId === row.localId
                                      ? {
                                          ...item,
                                          currency: nextValue as Currency,
                                        }
                                      : item
                                  )
                                )
                              }
                            >
                              <Dropdown.RadioItem value="USD">
                                USD
                              </Dropdown.RadioItem>
                              <Dropdown.RadioItem value="KHR">
                                KHR
                              </Dropdown.RadioItem>
                            </Dropdown.RadioGroup>
                          </Dropdown.Content>
                        </Dropdown.Root>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </Dialog.Body>
          </form>

          <Dialog.Footer divider>
            <Button
              type="button"
              mode="ghost"
              disabled={savingProvider}
              onClick={() => setProviderDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="delivery-provider-form"
              mode="primary"
              iconStart="check"
              loading={{ isLoading: savingProvider }}
            >
              {editingProvider ? "Save provider" : "Add provider"}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>

      {/* Add / Edit Rate Dialog */}
      <Dialog
        open={rateDialogOpen}
        onOpenChange={(nextOpen) => {
          if (!savingRateRef.current) setRateDialogOpen(nextOpen)
        }}
      >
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
                {editingRate ? "Edit delivery rate" : "Add delivery rate"}
              </Dialog.Title>
              <Dialog.Description className="text-body-small-regular text-text-secondary">
                {rateProvider ? `Carrier: ${rateProvider.name}` : "Predefined carrier rate"}
              </Dialog.Description>
            </div>
            <Dialog.CloseButton />
          </Dialog.Header>

          <form
            id="delivery-rate-form"
            onSubmit={(event) => void handleSaveRate(event)}
          >
            <Dialog.Body className="flex flex-col gap-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  id="rate-name"
                  label="Rate name"
                  placeholder="Phnom Penh express"
                  value={rateName}
                  onChange={(event) => setRateName(event.target.value)}
                  required
                  autoFocus
                />
                <Input
                  id="rate-name-km"
                  label="Khmer name"
                  endLabel="Optional"
                  placeholder="ភ្នំពេញរហ័ស"
                  value={rateNameKm}
                  onChange={(event) => setRateNameKm(event.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  id="rate-fee"
                  label={`Delivery fee (${rateCurrency})`}
                  type="number"
                  min={0}
                  step={rateCurrency === "KHR" ? "100" : "0.01"}
                  value={rateFeeInput}
                  onChange={(event) => setRateFeeInput(event.target.value)}
                  inputClassName="font-mono tabular-nums"
                  required
                />
                <Input
                  id="rate-threshold"
                  label={`Free shipping over (${rateCurrency})`}
                  endLabel="Optional"
                  type="number"
                  min={0}
                  step={rateCurrency === "KHR" ? "100" : "0.01"}
                  value={rateThresholdInput}
                  onChange={(event) =>
                    setRateThresholdInput(event.target.value)
                  }
                  inputClassName="font-mono tabular-nums"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <span className="text-body-small-medium text-text-primary">
                    Rate currency
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="Rate currency"
                      className="w-full justify-between"
                    >
                      {rateCurrency}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start" size={140}>
                      <Dropdown.RadioGroup
                        value={rateCurrency}
                        onValueChange={(nextValue) =>
                          setRateCurrency(nextValue as Currency)
                        }
                      >
                        <Dropdown.RadioItem value="USD">USD</Dropdown.RadioItem>
                        <Dropdown.RadioItem value="KHR">KHR</Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-body-small-medium text-text-primary">
                    Fee collection mode
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="Fee collection mode"
                      className="w-full justify-between"
                    >
                      <span className="truncate">
                        {rateCollectionMode === "pay_to_courier"
                          ? "Pay directly to courier"
                          : "Included in order total"}
                      </span>
                    </Dropdown.Trigger>
                    <Dropdown.Content align="end" size={240}>
                      <Dropdown.RadioGroup
                        value={rateCollectionMode}
                        onValueChange={(nextValue) =>
                          setRateCollectionMode(
                            nextValue as DeliveryFeeCollectionMode
                          )
                        }
                      >
                        <Dropdown.RadioItem value="included_in_order">
                          Included in order total
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem value="pay_to_courier">
                          Pay directly to courier
                        </Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  id="rate-eta"
                  label="Estimated ETA"
                  endLabel="Optional"
                  placeholder="Same day – 1 day"
                  value={rateEta}
                  onChange={(event) => setRateEta(event.target.value)}
                />
                <div className="flex flex-col gap-1">
                  <span className="text-body-small-medium text-text-primary">
                    Linked delivery zone
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
                      aria-label="Linked delivery zone"
                      className="w-full justify-between"
                    >
                      <span className="truncate">
                        {activeZones.find((z) => z.id === rateZoneId)?.name ??
                          "None (applies broadly)"}
                      </span>
                    </Dropdown.Trigger>
                    <Dropdown.Content align="end" size={240}>
                      <Dropdown.RadioGroup
                        value={rateZoneId ?? "none"}
                        onValueChange={(nextValue) =>
                          setRateZoneId(nextValue === "none" ? null : nextValue)
                        }
                      >
                        <Dropdown.RadioItem value="none">
                          None (applies broadly)
                        </Dropdown.RadioItem>
                        {activeZones.map((zone) => (
                          <Dropdown.RadioItem key={zone.id} value={zone.id}>
                            {zone.name}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-body-small-medium text-text-primary">
                    Set as store default rate
                  </span>
                  <Switch
                    aria-label="Set as store default rate"
                    checked={rateSetDefault}
                    onCheckedChange={setRateSetDefault}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-body-small-medium text-text-primary">
                    Active at checkout
                  </span>
                  <Switch
                    aria-label="Rate active at checkout"
                    checked={rateActive}
                    onCheckedChange={setRateActive}
                  />
                </div>
              </div>
            </Dialog.Body>
          </form>

          <Dialog.Footer divider>
            <Button
              type="button"
              mode="ghost"
              disabled={savingRate}
              onClick={() => setRateDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="delivery-rate-form"
              mode="primary"
              iconStart="check"
              loading={{ isLoading: savingRate }}
            >
              {editingRate ? "Save rate" : "Add rate"}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveProviderTarget)}
        onOpenChange={(nextOpen) => {
          if (!archivingRef.current && !nextOpen) setArchiveProviderTarget(null)
        }}
        variant="destructive"
        isLoading={archiving}
        title={
          archiveProviderTarget
            ? `Archive ${archiveProviderTarget.name}?`
            : "Archive delivery provider?"
        }
        description="Hides this provider and its rates from new checkouts. Existing confirmed orders keep their historical shipping snapshot."
        confirmText="Archive provider"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmArchiveProvider()}
      />

      <ConfirmDialog
        open={Boolean(archiveRateTarget)}
        onOpenChange={(nextOpen) => {
          if (!archivingRef.current && !nextOpen) setArchiveRateTarget(null)
        }}
        variant="destructive"
        isLoading={archiving}
        title={
          archiveRateTarget
            ? `Archive ${archiveRateTarget.name}?`
            : "Archive delivery rate?"
        }
        description="Removes this predefined rate from new orders. Confirmed orders keep their snapshot fee and rate version."
        confirmText="Archive rate"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmArchiveRate()}
      />
    </div>
  )
}
