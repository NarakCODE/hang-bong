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

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardInlineError } from "@/components/dashboard/dashboard-skeletons"
import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import { SettingsDeliveryZonesSection } from "@/components/dashboard/settings-delivery-zones-section"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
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

  const defaultRateId = settings?.defaultRateId
  const currentDefaultMatch = React.useMemo(() => {
    if (!defaultRateId) return null
    return (
      allActiveRates.find((entry) => entry.rate.id === defaultRateId) ?? null
    )
  }, [allActiveRates, defaultRateId])

  const currentDefaultLabel = currentDefaultMatch
    ? `${currentDefaultMatch.provider.name} — ${currentDefaultMatch.rate.name} (${formatMinor(
        currentDefaultMatch.rate.feeMinor,
        currentDefaultMatch.rate.currency
      )})`
    : "Use fallback flat fee"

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
  const presetLabelId = React.useId()
  const [defaultRateOpen, setDefaultRateOpen] = React.useState(false)
  const [presetOpen, setPresetOpen] = React.useState(false)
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

  const selectedPreset = React.useMemo(
    () => presets.find((item) => item.code === selectedPresetCode) ?? null,
    [presets, selectedPresetCode]
  )

  const openAddProviderDialog = () => {
    setEditingProvider(null)
    setPresetOpen(false)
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
    <div className="flex flex-col gap-8">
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
                className={SETTINGS_CONTROL_CLASS}
              />
            }
          />
        ) : null}

        <SettingsRow
          title="Default delivery rate"
          description="Pre-selected when creating orders without a specific carrier or zone."
          action={
            <Combobox.Root
              open={defaultRateOpen}
              onOpenChange={setDefaultRateOpen}
            >
              <Combobox.Trigger
                fullSizeAndButtonWithChevronToTheRight
                aria-label="Default delivery rate"
                className={SETTINGS_DROPDOWN_CLASS}
                disabled={readOnly || !settings || savingDefaults}
                iconStart={
                  <DeliveryProviderLogo
                    code={currentDefaultMatch?.provider.code}
                    name={
                      currentDefaultMatch?.provider.name ?? "Fallback flat fee"
                    }
                    size="xs"
                  />
                }
              >
                {currentDefaultLabel}
              </Combobox.Trigger>
              <Combobox.Content
                align="end"
                size={320}
                sideOffset={6}
                className="border border-border-gray"
              >
                <Combobox.Command>
                  <Combobox.Input
                    placeholder="Search delivery rates"
                    autoFocus
                  />
                  <Combobox.List height={240}>
                    <Combobox.Empty>No delivery rates found</Combobox.Empty>
                    <Combobox.Group>
                      <Combobox.Item
                        value="none"
                        keywords={["fallback", "flat fee"]}
                        start={
                          <DeliveryProviderLogo
                            code="custom"
                            name="Use fallback flat fee"
                            size="sm"
                          />
                        }
                        end={
                          !settings?.defaultRateId
                            ? {
                                name: "check",
                                className: "text-text-secondary",
                              }
                            : undefined
                        }
                        onSelect={() => {
                          setDefaultRateOpen(false)
                          void commitDefaultsPatch(
                            { defaultProviderId: null, defaultRateId: null },
                            "Default rate cleared"
                          )
                        }}
                      >
                        Use fallback flat fee
                      </Combobox.Item>
                      {allActiveRates.map(({ provider, rate }) => {
                        const selected = settings?.defaultRateId === rate.id
                        return (
                          <Combobox.Item
                            key={rate.id}
                            value={rate.id}
                            keywords={[provider.name, provider.nameKm, rate.name]}
                            disableTooltip
                            start={
                              <DeliveryProviderLogo
                                code={provider.code}
                                name={provider.name}
                                size="sm"
                              />
                            }
                            end={
                              selected ? (
                                {
                                  name: "check",
                                  className: "text-text-secondary",
                                }
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="size-4 shrink-0"
                                />
                              )
                            }
                            onSelect={() => {
                              setDefaultRateOpen(false)
                              void commitDefaultsPatch(
                                {
                                  defaultProviderId: provider.id,
                                  defaultRateId: rate.id,
                                },
                                `Default rate set to ${provider.name} — ${rate.name}`
                              )
                            }}
                          >
                            <span className="flex w-full items-center justify-between gap-2">
                              <span className="truncate">
                                {provider.name} — {rate.name}
                              </span>
                              <span className="shrink-0 font-mono text-body-mini-regular text-text-secondary tabular-nums">
                                {formatMinor(rate.feeMinor, rate.currency)}
                              </span>
                            </span>
                          </Combobox.Item>
                        )
                      })}
                    </Combobox.Group>
                  </Combobox.List>
                </Combobox.Command>
              </Combobox.Content>
            </Combobox.Root>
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
              className={SETTINGS_CONTROL_CLASS}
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

      <SettingsGroup
        title="Delivery providers & rates"
        action={
          !readOnly ? (
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
              disabled={status.loading}
              onClick={openAddProviderDialog}
            >
              Add delivery provider
            </Button>
          ) : undefined
        }
      >
        {status.loading && providers.length === 0 ? (
          <SkeletonGroup
            label="Loading delivery providers"
            className="divide-y divide-border-gray"
          >
            {Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Skeleton width="36px" height="36px" className="shrink-0 rounded-md" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <SkeletonText variant="text-body-small-medium" width={index === 0 ? "144px" : "120px"} />
                    <SkeletonText variant="text-body-mini-regular" width={index === 0 ? "200px" : "168px"} />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton width="36px" height="20px" className="rounded-full" />
                  <Skeleton width="32px" height="32px" className="rounded-md" />
                </div>
              </div>
            ))}
          </SkeletonGroup>
        ) : providers.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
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
              <div key={provider.id} className="px-4 py-3.5 sm:px-5 sm:py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <Button
                      type="button"
                      mode="ghost"
                      size="micro"
                      aria-expanded={expanded}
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

                    <DeliveryProviderLogo
                      code={provider.code}
                      name={provider.name}
                      size="md"
                    />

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

                  <div className="flex shrink-0 items-center justify-end gap-2 pl-7 sm:pl-0">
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
                  <div className="mt-3 ml-0 rounded-lg bg-bg-secondary px-4 py-2 sm:ml-7">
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

                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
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
      </SettingsGroup>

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
          size={editingProvider ? "lg" : "xl"}
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <Dialog.Header
            divider
            className="flex-row items-start justify-between gap-4 px-6 pt-5 pb-4"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Dialog.Title className="text-title-mini-medium text-text-primary">
                {editingProvider
                  ? "Edit delivery provider"
                  : "Add delivery provider"}
              </Dialog.Title>
              <Dialog.Description className="text-body-small-regular text-text-secondary">
                {editingProvider
                  ? "Update courier details, COD availability, and tracking template."
                  : "Select a Cambodian carrier preset or configure a custom delivery fleet with starter rates."}
              </Dialog.Description>
            </div>
            <Dialog.CloseButton />
          </Dialog.Header>

          <Dialog.Body scrollShadow viewportClassName="px-6 py-5">
            <form
              id="delivery-provider-form"
              onSubmit={(event) => void handleSaveProvider(event)}
              className="flex flex-col gap-6"
            >
              <div className="flex flex-col gap-4">
                <h3 className="text-body-regular-medium text-text-primary">
                  Provider details
                </h3>

                {!editingProvider ? (
                  <div className="flex flex-col gap-1.5">
                    <label
                      id={presetLabelId}
                      htmlFor="provider-preset-trigger"
                      className="text-body-small-medium text-text-primary"
                    >
                      Carrier preset
                    </label>
                    <Combobox.Root open={presetOpen} onOpenChange={setPresetOpen}>
                      <Combobox.Trigger
                        id="provider-preset-trigger"
                        aria-labelledby={`${presetLabelId} provider-preset-trigger`}
                        fullSizeAndButtonWithChevronToTheRight
                        className="w-full"
                        iconStart={
                          <DeliveryProviderLogo
                            code={selectedPreset?.code ?? selectedPresetCode}
                            name={
                              selectedPreset?.name ?? "Custom delivery provider"
                            }
                            size="xs"
                          />
                        }
                      >
                        {selectedPreset?.name ?? "Custom delivery provider"}
                      </Combobox.Trigger>
                      <Combobox.Content
                        align="start"
                        fullWidth
                        sideOffset={6}
                        className="border border-border-gray"
                      >
                        <Combobox.Command>
                          <Combobox.Input
                            placeholder="Search carrier presets"
                            autoFocus
                          />
                          <Combobox.List height={240}>
                            <Combobox.Empty>
                              No carrier presets found
                            </Combobox.Empty>
                            <Combobox.Group>
                              {presets.map((preset) => (
                                <Combobox.Item
                                  key={preset.code}
                                  value={preset.code}
                                  keywords={[
                                    preset.name,
                                    preset.nameKm,
                                    preset.code,
                                  ]}
                                  disableTooltip
                                  start={
                                    <DeliveryProviderLogo
                                      code={preset.code}
                                      name={preset.name}
                                      size="sm"
                                    />
                                  }
                                  end={
                                    preset.code === selectedPresetCode
                                      ? {
                                          name: "check",
                                          className: "text-text-secondary",
                                        }
                                      : undefined
                                  }
                                  onSelect={() => {
                                    applyPreset(preset.code)
                                    setPresetOpen(false)
                                  }}
                                >
                                  <span className="flex flex-col gap-0.5">
                                    <span className="text-body-small-medium text-text-primary">
                                      {preset.name}
                                    </span>
                                    {preset.nameKm ? (
                                      <span className="text-body-mini-regular leading-relaxed text-text-secondary">
                                        {preset.nameKm}
                                      </span>
                                    ) : null}
                                  </span>
                                </Combobox.Item>
                              ))}
                            </Combobox.Group>
                          </Combobox.List>
                        </Combobox.Command>
                      </Combobox.Content>
                    </Combobox.Root>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                  <Input
                    id="provider-name"
                    label="Display name"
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
                  hint="Include {tracking_number} where the parcel tracking code should be inserted."
                  value={providerTrackingTemplate}
                  onChange={(event) =>
                    setProviderTrackingTemplate(event.target.value)
                  }
                  inputClassName="font-mono"
                />
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <h3 className="text-body-regular-medium text-text-primary">
                  Checkout options
                </h3>

                <div className="divide-y divide-border-gray rounded-xl bg-bg-secondary">
                  <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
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

                  <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-body-small-medium text-text-primary">
                        Set as default provider
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        Pre-select this carrier for new orders when available.
                      </span>
                    </div>
                    <Switch
                      aria-label="Set as default provider"
                      checked={providerSetDefault}
                      onCheckedChange={setProviderSetDefault}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-body-small-medium text-text-primary">
                        Active at checkout
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        Make this carrier visible in storefront and chat checkout.
                      </span>
                    </div>
                    <Switch
                      aria-label="Active at checkout"
                      checked={providerActive}
                      onCheckedChange={setProviderActive}
                    />
                  </div>
                </div>
              </div>

              {!editingProvider ? (
                <>
                  <Separator />

                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <h3 className="text-body-regular-medium text-text-primary">
                          Initial rates
                        </h3>
                        <p className="text-body-mini-regular text-text-secondary">
                          Created alongside this provider. You can edit or add more anytime.
                        </p>
                      </div>
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        iconStart={
                          <HugeiconsIcon
                            icon={Add01Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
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
                        Add rate
                      </Button>
                    </div>

                    <div className="flex flex-col gap-4">
                      {starterRates.map((row, idx) => (
                        <div
                          key={row.localId}
                          className="flex flex-col gap-4 rounded-xl bg-bg-secondary p-5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-body-small-medium text-text-primary tabular-nums">
                              Rate #{idx + 1}
                            </span>
                            {starterRates.length > 1 ? (
                              <Button
                                type="button"
                                mode="ghost"
                                className="text-red-emphasis"
                                onClick={() =>
                                  setStarterRates((prev) =>
                                    prev.filter(
                                      (item) => item.localId !== row.localId
                                    )
                                  )
                                }
                              >
                                Remove
                              </Button>
                            ) : null}
                          </div>

                          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                            <Input
                              label="Name"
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

                          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                              <span className="text-body-small-medium text-text-primary">
                                Currency
                              </span>
                              <RadioGroup
                                orientation="horizontal"
                                aria-label={`Currency for rate ${idx + 1}`}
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
                                className="min-h-8 items-center gap-4"
                              >
                                <RadioGroupItem value="USD">
                                  USD ($)
                                </RadioGroupItem>
                                <RadioGroupItem value="KHR">
                                  KHR (៛)
                                </RadioGroupItem>
                              </RadioGroup>
                            </div>

                            <div className="flex flex-col gap-1.5">
                              <span className="text-body-small-medium text-text-primary">
                                Fee collection
                              </span>
                              <Dropdown.Root>
                                <Dropdown.Trigger
                                  fullSizeAndButtonWithChevronToTheRight
                                  mode="secondary"
                                  size="regular"
                                  aria-label={`Collection mode for rate ${idx + 1}`}
                                  className="w-full"
                                >
                                  {row.feeCollectionMode === "pay_to_courier"
                                    ? "Pay directly to courier"
                                    : "Included in order total"}
                                </Dropdown.Trigger>
                                <Dropdown.Content align="start" size={240}>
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
                            </div>
                          </div>

                          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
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
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </form>
          </Dialog.Body>

          <Dialog.Footer divider className="gap-3 px-6 py-4">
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
