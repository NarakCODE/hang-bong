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
  RiAddLine,
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiPencilLine,
} from "@remixicon/react"

import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Input } from "@workspace/ui/components/base/input/input"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Radio, RadioGroup } from "@workspace/ui/components/base/radio/radio"
import {
  SearchSelect,
  type SearchSelectOption,
} from "@/components/ui/search-select"
import { toast } from "@/lib/toast"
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
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

/** The option for charging the flat fee instead of a carrier rate. */
const FALLBACK_RATE_ID = "none"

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
    feeInput: idx === 0 ? defaultFee : currency === "KHR" ? "10000" : "2.50",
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
    setFallbackFeeInput(
      formatMinorInput(settings.fallbackFlatFeeMinor, currency)
    )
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

  const defaultRateOptions = React.useMemo<SearchSelectOption[]>(
    () => [
      {
        id: FALLBACK_RATE_ID,
        label: "Use fallback flat fee",
        content: (
          <span className="flex min-w-0 items-center gap-2">
            <DeliveryProviderLogo
              code="custom"
              name="Use fallback flat fee"
              size="sm"
            />
            <span className="truncate">Use fallback flat fee</span>
          </span>
        ),
      },
      ...allActiveRates.map(({ provider, rate }) => ({
        id: rate.id,
        label: `${provider.name} — ${rate.name} (${formatMinor(rate.feeMinor, rate.currency)})`,
        keywords: [provider.nameKm],
        content: (
          <span className="flex w-full min-w-0 items-center gap-2">
            <DeliveryProviderLogo
              code={provider.code}
              name={provider.name}
              size="sm"
            />
            <span className="min-w-0 flex-1 truncate">
              {provider.name} — {rate.name}
            </span>
            <span className="shrink-0 text-body-2-regular text-text-secondary tabular-nums">
              {formatMinor(rate.feeMinor, rate.currency)}
            </span>
          </span>
        ),
      })),
    ],
    [allActiveRates]
  )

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
        toast.warning(result.message)
        return
      }
      await invalidateDelivery()
      if (successHeading) {
        toast.success(successHeading)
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
      toast.warning("Enter a valid non-negative fallback fee")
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
    const preset = presets.find((item) => item.code === code) ?? presets[0]!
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
      toast.warning("Provider name is required")
      return
    }
    const trimmedTemplate = providerTrackingTemplate.trim()
    if (
      trimmedTemplate &&
      !trimmedTemplate.startsWith("https://") &&
      !trimmedTemplate.startsWith("http://")
    ) {
      toast.warning("Tracking URL template must start with http:// or https://")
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
          toast.warning(`Rate #${idx + 1} needs a name`)
          return
        }
        const feeMinor = parseMinorInput(row.feeInput, row.currency)
        if (feeMinor === null || !Number.isFinite(feeMinor) || feeMinor < 0) {
          toast.warning(`Enter a valid fee for "${rateName}"`)
          return
        }
        const thresholdMinor = parseMinorInput(row.thresholdInput, row.currency)
        if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
          toast.warning(
            `Enter a valid free-shipping threshold for "${rateName}"`
          )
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
        toast.warning(result.message)
        return
      }
      setProviderDialogOpen(false)
      await invalidateDelivery()
      toast.success(
        editingProvider
          ? "Delivery provider updated"
          : "Delivery provider added"
      )
    } finally {
      savingProviderRef.current = false
      setSavingProvider(false)
    }
  }

  // Add / Edit Rate dialog state
  const [rateDialogOpen, setRateDialogOpen] = React.useState(false)
  const [rateProvider, setRateProvider] =
    React.useState<DeliveryProviderDto | null>(null)
  const [editingRate, setEditingRate] = React.useState<DeliveryRateDto | null>(
    null
  )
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
      toast.warning("Rate name is required")
      return
    }
    const feeMinor = parseMinorInput(rateFeeInput, rateCurrency)
    if (feeMinor === null || !Number.isFinite(feeMinor) || feeMinor < 0) {
      toast.warning("Enter a valid non-negative delivery fee")
      return
    }
    const thresholdMinor = parseMinorInput(rateThresholdInput, rateCurrency)
    if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
      toast.warning("Free shipping threshold must be a non-negative amount")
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
        toast.warning(result.message)
        return
      }
      setRateDialogOpen(false)
      await invalidateDelivery()
      toast.success(
        editingRate ? "Delivery rate updated" : "Delivery rate added"
      )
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
        toast.warning(result.message)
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
        toast.warning(result.message)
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
        toast.warning(result.message)
        return
      }
      await invalidateDelivery()
      toast.success(`Default rate set to ${rate.name}`)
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
        toast.warning(result.message)
        return
      }
      setArchiveProviderTarget(null)
      await invalidateDelivery()
      toast.success("Delivery provider archived")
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
        toast.warning(result.message)
        return
      }
      setArchiveRateTarget(null)
      await invalidateDelivery()
      toast.success("Delivery rate archived")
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
              isSelected={settings?.pickupEnabled ?? true}
              onChange={(checked) =>
                void commitDefaultsPatch(
                  { pickupEnabled: checked },
                  checked ? "Store pickup enabled" : "Store pickup disabled"
                )
              }
              isDisabled={
                readOnly || !settings || savingDefaults || savingDefaults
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
                isDisabled={readOnly || !settings}
                onBlur={commitPickupInstructions}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    commitPickupInstructions()
                  }
                }}
                className={SETTINGS_CONTROL_CLASS}
                onChange={(value) => setPickupInstructionsInput(value)}
              />
            }
          />
        ) : null}

        <SettingsRow
          title="Default delivery rate"
          description="Pre-selected when creating orders without a specific carrier or zone."
          action={
            <SearchSelect
              aria-label="Default delivery rate"
              placeholder="Search delivery rates"
              emptyMessage="No delivery rates found"
              className={SETTINGS_DROPDOWN_CLASS}
              isDisabled={readOnly || !settings || savingDefaults}
              options={defaultRateOptions}
              value={currentDefaultMatch?.rate.id ?? FALLBACK_RATE_ID}
              onChange={(rateId) => {
                const match = allActiveRates.find(
                  (entry) => entry.rate.id === rateId
                )
                void commitDefaultsPatch(
                  {
                    defaultProviderId: match?.provider.id ?? null,
                    defaultRateId: match?.rate.id ?? null,
                  },
                  match
                    ? `Default rate set to ${match.provider.name} — ${match.rate.name}`
                    : "Default rate cleared"
                )
              }}
            />
          }
        />

        <SettingsRow
          title="Fallback flat fee"
          htmlFor="delivery-fallback-fee"
          description={`Used when no provider rate or zone is selected (${currency}).`}
          action={
            <NumberInput
              id="delivery-fallback-fee"
              aria-label={`Fallback flat fee (${currency})`}
              min={0}
              step={currency === "KHR" ? "100" : "0.01"}
              value={fallbackFeeInput}
              isDisabled={readOnly || !settings}
              onBlur={commitFallbackFee}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  commitFallbackFee()
                }
              }}
              className={SETTINGS_CONTROL_CLASS}
              onChange={(value) => setFallbackFeeInput(value)}
              inputClassName="font-mono tabular-nums"
            />
          }
        />

        <SettingsRow
          title="Allow manual fee overrides"
          description="Lets store owners and authorized managers override delivery fees inside Inbox drafts."
          action={
            <Switch
              aria-label="Allow manual fee overrides"
              isSelected={settings?.allowStaffManualOverride ?? false}
              onChange={(checked) =>
                void commitDefaultsPatch(
                  { allowStaffManualOverride: checked },
                  checked
                    ? "Manual delivery overrides enabled"
                    : "Manual delivery overrides disabled"
                )
              }
              isDisabled={
                readOnly || !settings || savingDefaults || savingDefaults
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
              variant="secondary"
              size="small"
              leadingIcon={RiAddLine}
              type="button"
              disabled={status.loading}
              onClick={openAddProviderDialog}
            >
              Add provider
            </Button>
          ) : undefined
        }
      >
        {status.loading && providers.length === 0 ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading delivery providers"
            className="divide-y divide-separator-border"
          >
            {Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Skeleton
                    className="shrink-0 rounded-md"
                    style={{ width: "36px", height: "36px" }}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: index === 0 ? "144px" : "120px" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: index === 0 ? "200px" : "168px" }}
                    />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "36px", height: "20px" }}
                  />
                  <Skeleton
                    className="rounded-md"
                    style={{ width: "32px", height: "32px" }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : providers.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              figure="no-files"
              size="section"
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
                    <IconButton
                      size="xs"
                      icon={expanded ? RiArrowDownSLine : RiArrowRightSLine}
                      type="button"
                      aria-expanded={expanded}
                      aria-label={
                        expanded
                          ? `Collapse rates for ${provider.name}`
                          : `Expand rates for ${provider.name}`
                      }
                      onClick={() => toggleProviderExpanded(provider.id)}
                      className="mt-0.5 shrink-0"
                    />

                    <DeliveryProviderLogo
                      code={provider.code}
                      name={provider.name}
                      size="md"
                    />

                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-body-medium text-text-primary">
                          {provider.name}
                        </span>
                        {provider.isDefault ? (
                          <Chip variant="caption" color="blue">
                            Default
                          </Chip>
                        ) : null}
                        <Chip
                          variant="caption"
                          color={provider.supportsCod ? "lime" : "soft"}
                        >
                          {provider.supportsCod
                            ? "COD supported"
                            : "Prepaid only"}
                        </Chip>
                        <Chip
                          variant="caption"
                          color="soft"
                        >{`${provider.rates.length} ${
                          provider.rates.length === 1 ? "rate" : "rates"
                        }`}</Chip>
                      </div>
                      {provider.nameKm || provider.description ? (
                        <p className="max-w-prose text-body-2-regular text-text-secondary">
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
                      isSelected={provider.active}
                      onChange={(checked) =>
                        void handleToggleProviderActive(provider, checked)
                      }
                      isDisabled={
                        readOnly || busyId !== null || busyId === provider.id
                      }
                    />
                    <IconButton
                      size="xs"
                      icon={RiPencilLine}
                      type="button"
                      aria-label={`Edit ${provider.name}`}
                      disabled={readOnly}
                      onClick={() => openEditProviderDialog(provider)}
                    />
                    <IconButton
                      size="xs"
                      icon={RiDeleteBinLine}
                      type="button"
                      aria-label={`Archive ${provider.name}`}
                      disabled={readOnly}
                      onClick={() => setArchiveProviderTarget(provider)}
                      tone="danger"
                    />
                  </div>
                </div>

                {expanded ? (
                  <div className="mt-3 ml-0 rounded-lg bg-background-secondary-default px-4 py-2 sm:ml-7">
                    {provider.rates.length === 0 ? (
                      <div className="flex flex-col items-start justify-between gap-2 py-2 sm:flex-row sm:items-center">
                        <span className="text-body-2-regular text-text-secondary">
                          No rates yet. Add a predefined shipping fee for this
                          provider.
                        </span>
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiAddLine}
                          type="button"
                          disabled={readOnly}
                          onClick={() => openAddRateDialog(provider)}
                        >
                          Add rate
                        </Button>
                      </div>
                    ) : (
                      <div className="divide-y divide-separator-border">
                        {provider.rates.map((rate) => (
                          <div
                            key={rate.id}
                            className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-body-medium text-text-primary">
                                  {rate.name}
                                </span>
                                {rate.nameKm ? (
                                  <span className="text-body-2-regular leading-relaxed text-text-secondary">
                                    {rate.nameKm}
                                  </span>
                                ) : null}
                                {rate.isDefault ? (
                                  <Chip variant="caption" color="blue">
                                    Default rate
                                  </Chip>
                                ) : null}
                                {rate.feeCollectionMode === "pay_to_courier" ? (
                                  <Chip variant="caption" color="yellow">
                                    Pay to courier
                                  </Chip>
                                ) : null}
                              </div>
                              <span className="text-body-2-regular text-text-secondary tabular-nums">
                                {formatRateSummary(rate)}
                              </span>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                              {!rate.isDefault &&
                              rate.active &&
                              provider.active ? (
                                <LoadingButton
                                  variant="secondary"
                                  size="xs"
                                  leadingIcon={RiCheckLine}
                                  isLoading={busyId === rate.id}
                                  type="button"
                                  disabled={readOnly || busyId !== null}
                                  onClick={() =>
                                    void handleSetDefaultRate(rate)
                                  }
                                >
                                  Set default
                                </LoadingButton>
                              ) : null}
                              <Switch
                                aria-label={`Toggle ${rate.name}`}
                                isSelected={rate.active}
                                onChange={(checked) =>
                                  void handleToggleRateActive(rate, checked)
                                }
                                isDisabled={
                                  readOnly ||
                                  busyId !== null ||
                                  busyId === rate.id
                                }
                              />
                              <IconButton
                                size="xs"
                                icon={RiPencilLine}
                                type="button"
                                aria-label={`Edit ${rate.name}`}
                                disabled={readOnly}
                                onClick={() =>
                                  openEditRateDialog(provider, rate)
                                }
                              />
                              <IconButton
                                size="xs"
                                icon={RiDeleteBinLine}
                                type="button"
                                aria-label={`Archive ${rate.name}`}
                                disabled={readOnly}
                                onClick={() => setArchiveRateTarget(rate)}
                                tone="danger"
                              />
                            </div>
                          </div>
                        ))}
                        <div className="flex justify-end py-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            leadingIcon={RiAddLine}
                            type="button"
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
      <Modal
        isOpen={providerDialogOpen}
        onOpenChange={(nextOpen) => {
          if (!savingProviderRef.current) setProviderDialogOpen(nextOpen)
        }}
      >
        <ModalHeader
          title={
            editingProvider ? "Edit delivery provider" : "Add delivery provider"
          }
          description={
            editingProvider
              ? "Update courier details, COD availability, and tracking template."
              : "Select a Cambodian carrier preset or configure a custom delivery fleet with starter rates."
          }
        />
        <ModalBody>
          <form
            id="delivery-provider-form"
            onSubmit={(event) => void handleSaveProvider(event)}
            className="flex flex-col gap-6"
          >
            <div className="flex flex-col gap-4">
              <h3 className="text-headline-medium text-text-primary">
                Provider details
              </h3>

              {!editingProvider ? (
                <SearchSelect
                  label="Carrier preset"
                  placeholder="Search carrier presets"
                  emptyMessage="No carrier presets found"
                  options={presets.map((preset) => ({
                    id: preset.code,
                    label: preset.name,
                    keywords: [preset.nameKm, preset.code],
                    content: (
                      <span className="flex min-w-0 items-center gap-2">
                        <DeliveryProviderLogo
                          code={preset.code}
                          name={preset.name}
                          size="sm"
                        />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate">{preset.name}</span>
                          {preset.nameKm ? (
                            <span className="truncate text-body-2-regular leading-relaxed text-text-secondary">
                              {preset.nameKm}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    ),
                  }))}
                  value={selectedPresetCode}
                  onChange={applyPreset}
                />
              ) : null}

              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <Input
                  id="provider-name"
                  label="Display name"
                  placeholder="Vireak Buntham (VET Express)"
                  value={providerName}
                  isRequired
                  autoFocus={Boolean(editingProvider)}
                  onChange={(value) => setProviderName(value)}
                />
                <Input
                  id="provider-name-km"
                  label="Khmer name"
                  placeholder="វីរៈ ប៊ុនថាំ"
                  value={providerNameKm}
                  onChange={(value) => setProviderNameKm(value)}
                  hint="Optional"
                />
              </div>

              <Input
                id="provider-description"
                label="Description"
                placeholder="Nationwide express parcel courier"
                value={providerDesc}
                onChange={(value) => setProviderDesc(value)}
                hint="Optional"
              />

              <Input
                id="provider-tracking-template"
                label="Tracking URL template"
                placeholder="https://courier.example/track?id={tracking_number}"
                hint="Include {tracking_number} where the parcel tracking code should be inserted."
                value={providerTrackingTemplate}
                onChange={(value) => setProviderTrackingTemplate(value)}
                inputClassName="font-mono"
              />
            </div>

            <div
              role="separator"
              className="h-px w-full shrink-0 bg-separator-border"
            />

            <div className="flex flex-col gap-3">
              <h3 className="text-headline-medium text-text-primary">
                Checkout options
              </h3>

              <div className="divide-y divide-separator-border rounded-xl bg-background-secondary-default">
                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body-medium text-text-primary">
                      Supports Cash on Delivery (COD)
                    </span>
                    <span className="text-body-2-regular text-text-secondary">
                      Allow COD checkout when customers select this carrier.
                    </span>
                  </div>
                  <Switch
                    aria-label="Supports Cash on Delivery"
                    isSelected={providerSupportsCod}
                    onChange={setProviderSupportsCod}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body-medium text-text-primary">
                      Set as default provider
                    </span>
                    <span className="text-body-2-regular text-text-secondary">
                      Pre-select this carrier for new orders when available.
                    </span>
                  </div>
                  <Switch
                    aria-label="Set as default provider"
                    isSelected={providerSetDefault}
                    onChange={setProviderSetDefault}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body-medium text-text-primary">
                      Active at checkout
                    </span>
                    <span className="text-body-2-regular text-text-secondary">
                      Make this carrier visible in storefront and chat checkout.
                    </span>
                  </div>
                  <Switch
                    aria-label="Active at checkout"
                    isSelected={providerActive}
                    onChange={setProviderActive}
                  />
                </div>
              </div>
            </div>

            {!editingProvider ? (
              <>
                <div
                  role="separator"
                  className="h-px w-full shrink-0 bg-separator-border"
                />

                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h3 className="text-headline-medium text-text-primary">
                        Initial rates
                      </h3>
                      <p className="text-body-2-regular text-text-secondary">
                        Created alongside this provider. You can edit or add
                        more anytime.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="small"
                      leadingIcon={RiAddLine}
                      type="button"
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
                        className="flex flex-col gap-4 rounded-xl bg-background-secondary-default p-5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-body-medium text-text-primary tabular-nums">
                            Rate #{idx + 1}
                          </span>
                          {starterRates.length > 1 ? (
                            <Button
                              variant="secondary"
                              size="small"
                              type="button"
                              onClick={() =>
                                setStarterRates((prev) =>
                                  prev.filter(
                                    (item) => item.localId !== row.localId
                                  )
                                )
                              }
                              className="text-text-error-primary"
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
                            isRequired
                            onChange={(nextValue) => {
                              const value = nextValue
                              setStarterRates((prev) =>
                                prev.map((item) =>
                                  item.localId === row.localId
                                    ? { ...item, name: value }
                                    : item
                                )
                              )
                            }}
                          />
                          <Input
                            label="Khmer name"
                            placeholder="ភ្នំពេញ"
                            value={row.nameKm}
                            onChange={(nextValue) => {
                              const value = nextValue
                              setStarterRates((prev) =>
                                prev.map((item) =>
                                  item.localId === row.localId
                                    ? { ...item, nameKm: value }
                                    : item
                                )
                              )
                            }}
                            hint="Optional"
                          />
                        </div>

                        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                          <div className="flex flex-col gap-1.5">
                            <span className="text-body-medium text-text-primary">
                              Currency
                            </span>
                            <RadioGroup
                              orientation="horizontal"
                              aria-label={`Currency for rate ${idx + 1}`}
                              value={row.currency}
                              className="min-h-8 items-center gap-4"
                              onChange={(nextValue) =>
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
                              <Radio value="USD">USD ($)</Radio>
                              <Radio value="KHR">KHR (៛)</Radio>
                            </RadioGroup>
                          </div>

                          <div className="flex flex-col gap-1.5">
                            <span className="text-body-medium text-text-primary">
                              Fee collection
                            </span>
                            <Select
                              aria-label={`Collection mode for rate ${idx + 1}`}
                              className="w-full"
                              selectedKey={row.feeCollectionMode}
                              onSelectionChange={(key) => {
                                const nextValue = String(key)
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
                              }}
                            >
                              <SelectItem id="included_in_order">
                                Included in order total
                              </SelectItem>
                              <SelectItem id="pay_to_courier">
                                Pay directly to courier
                              </SelectItem>
                            </Select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
                          <NumberInput
                            label={`Fee (${row.currency})`}
                            min={0}
                            step={row.currency === "KHR" ? "100" : "0.01"}
                            value={row.feeInput}
                            isRequired
                            onChange={(nextValue) => {
                              const value = nextValue
                              setStarterRates((prev) =>
                                prev.map((item) =>
                                  item.localId === row.localId
                                    ? { ...item, feeInput: value }
                                    : item
                                )
                              )
                            }}
                            inputClassName="font-mono tabular-nums"
                          />

                          <NumberInput
                            label={`Free over (${row.currency})`}
                            min={0}
                            step={row.currency === "KHR" ? "100" : "0.01"}
                            value={row.thresholdInput}
                            onChange={(nextValue) => {
                              const value = nextValue
                              setStarterRates((prev) =>
                                prev.map((item) =>
                                  item.localId === row.localId
                                    ? { ...item, thresholdInput: value }
                                    : item
                                )
                              )
                            }}
                            hint="Optional"
                            inputClassName="font-mono tabular-nums"
                          />

                          <Input
                            label="Estimated ETA"
                            placeholder="1 – 2 days"
                            value={row.estimatedEta}
                            onChange={(nextValue) => {
                              const value = nextValue
                              setStarterRates((prev) =>
                                prev.map((item) =>
                                  item.localId === row.localId
                                    ? { ...item, estimatedEta: value }
                                    : item
                                )
                              )
                            }}
                            hint="Optional"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </form>
        </ModalBody>
        <ModalFooter className="gap-3 px-6 py-4">
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={savingProvider}
            onClick={() => setProviderDialogOpen(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiCheckLine}
            isLoading={savingProvider}
            type="submit"
            form="delivery-provider-form"
          >
            {editingProvider ? "Save provider" : "Add provider"}
          </LoadingButton>
        </ModalFooter>
      </Modal>

      {/* Add / Edit Rate Dialog */}
      <Modal
        isOpen={rateDialogOpen}
        onOpenChange={(nextOpen) => {
          if (!savingRateRef.current) setRateDialogOpen(nextOpen)
        }}
      >
        <ModalHeader
          title={editingRate ? "Edit delivery rate" : "Add delivery rate"}
          description={
            rateProvider
              ? `Carrier: ${rateProvider.name}`
              : "Predefined carrier rate"
          }
        />
        <form
          id="delivery-rate-form"
          onSubmit={(event) => void handleSaveRate(event)}
          className="flex min-h-0 flex-1 flex-col gap-2"
        >
          <ModalBody className="flex flex-col gap-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                id="rate-name"
                label="Rate name"
                placeholder="Phnom Penh express"
                value={rateName}
                isRequired
                autoFocus
                onChange={(value) => setRateName(value)}
              />
              <Input
                id="rate-name-km"
                label="Khmer name"
                placeholder="ភ្នំពេញរហ័ស"
                value={rateNameKm}
                onChange={(value) => setRateNameKm(value)}
                hint="Optional"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <NumberInput
                id="rate-fee"
                label={`Delivery fee (${rateCurrency})`}
                min={0}
                step={rateCurrency === "KHR" ? "100" : "0.01"}
                value={rateFeeInput}
                isRequired
                onChange={(value) => setRateFeeInput(value)}
                inputClassName="font-mono tabular-nums"
              />
              <NumberInput
                id="rate-threshold"
                label={`Free shipping over (${rateCurrency})`}
                min={0}
                step={rateCurrency === "KHR" ? "100" : "0.01"}
                value={rateThresholdInput}
                onChange={(value) => setRateThresholdInput(value)}
                hint="Optional"
                inputClassName="font-mono tabular-nums"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="text-body-medium text-text-primary">
                  Rate currency
                </span>
                <Select
                  aria-label="Rate currency"
                  className="w-full justify-between"
                  selectedKey={rateCurrency}
                  onSelectionChange={(key) => {
                    const nextValue = String(key)
                    setRateCurrency(nextValue as Currency)
                  }}
                >
                  <SelectItem id="USD">USD</SelectItem>
                  <SelectItem id="KHR">KHR</SelectItem>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-body-medium text-text-primary">
                  Fee collection mode
                </span>
                <Select
                  aria-label="Fee collection mode"
                  className="w-full justify-between"
                  selectedKey={rateCollectionMode}
                  onSelectionChange={(key) => {
                    const nextValue = String(key)
                    setRateCollectionMode(
                      nextValue as DeliveryFeeCollectionMode
                    )
                  }}
                >
                  <SelectItem id="included_in_order">
                    Included in order total
                  </SelectItem>
                  <SelectItem id="pay_to_courier">
                    Pay directly to courier
                  </SelectItem>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                id="rate-eta"
                label="Estimated ETA"
                placeholder="Same day – 1 day"
                value={rateEta}
                onChange={(value) => setRateEta(value)}
                hint="Optional"
              />
              <div className="flex flex-col gap-1">
                <span className="text-body-medium text-text-primary">
                  Linked delivery zone
                </span>
                <Select
                  aria-label="Linked delivery zone"
                  className="w-full justify-between"
                  selectedKey={rateZoneId ?? "none"}
                  onSelectionChange={(key) => {
                    const nextValue = String(key)
                    setRateZoneId(nextValue === "none" ? null : nextValue)
                  }}
                >
                  <SelectItem id="none">None (applies broadly)</SelectItem>
                  {activeZones.map((zone) => (
                    <SelectItem
                      id={zone.id}
                      key={zone.id}
                      textValue={zone.name}
                    >
                      {zone.name}
                    </SelectItem>
                  ))}
                </Select>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <div className="flex items-center justify-between gap-4">
                <span className="text-body-medium text-text-primary">
                  Set as store default rate
                </span>
                <Switch
                  aria-label="Set as store default rate"
                  isSelected={rateSetDefault}
                  onChange={setRateSetDefault}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-body-medium text-text-primary">
                  Active at checkout
                </span>
                <Switch
                  aria-label="Rate active at checkout"
                  isSelected={rateActive}
                  onChange={setRateActive}
                />
              </div>
            </div>
          </ModalBody>
        </form>
        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={savingRate}
            onClick={() => setRateDialogOpen(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiCheckLine}
            isLoading={savingRate}
            type="submit"
            form="delivery-rate-form"
          >
            {editingRate ? "Save rate" : "Add rate"}
          </LoadingButton>
        </ModalFooter>
      </Modal>

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(archiveProviderTarget)}
        onOpenChange={(nextOpen) => {
          if (!archivingRef.current && !nextOpen) setArchiveProviderTarget(null)
        }}
        isLoading={archiving}
        title={
          archiveProviderTarget
            ? `Archive ${archiveProviderTarget.name}?`
            : "Archive delivery provider?"
        }
        description="Hides this provider and its rates from new checkouts. Existing confirmed orders keep their historical shipping snapshot."
        confirmLabel="Archive provider"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmArchiveProvider()}
      />

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(archiveRateTarget)}
        onOpenChange={(nextOpen) => {
          if (!archivingRef.current && !nextOpen) setArchiveRateTarget(null)
        }}
        isLoading={archiving}
        title={
          archiveRateTarget
            ? `Archive ${archiveRateTarget.name}?`
            : "Archive delivery rate?"
        }
        description="Removes this predefined rate from new orders. Confirmed orders keep their snapshot fee and rate version."
        confirmLabel="Archive rate"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmArchiveRate()}
      />
    </div>
  )
}
