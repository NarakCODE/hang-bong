"use client"

import * as React from "react"
import {
  formatMinor,
  type CreateDeliveryProviderBody,
  type Currency,
  type DeliveryFeeCollectionMode,
  type DeliveryProviderDto,
  type DeliveryProviderPreset,
} from "@hangbong/contracts"
import { RiAddLine, RiArrowDownSLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { cx } from "@workspace/ui/utils/cx"
import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import { SearchSelect } from "@/components/ui/search-select"
import { parseMinorInput } from "@/lib/delivery-money"
import { toast } from "@/lib/toast"

const FORM_ID = "delivery-provider-form"

const COLLECTION_LABELS: Record<DeliveryFeeCollectionMode, string> = {
  included_in_order: "Included in order total",
  pay_to_courier: "Pay directly to courier",
}

type StarterRate = NonNullable<CreateDeliveryProviderBody["rates"]>[number]

export interface DeliveryProviderDraft {
  code: string
  name: string
  nameKm: string
  description: string
  supportsCod: boolean
  trackingUrlTemplate: string | null
  active: boolean
  setAsDefault: boolean
  /** Only for a new provider. Saved ones edit their rates in the list. */
  rates: StarterRate[]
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
}

function defaultFeeInput(currency: Currency): string {
  return currency === "KHR" ? "6000" : "1.50"
}

function buildStarterRateRows(
  preset: DeliveryProviderPreset,
  currency: Currency
): DraftRateRow[] {
  if (preset.suggestedRates.length === 0) {
    return [
      {
        localId: crypto.randomUUID(),
        name: "Standard delivery",
        nameKm: "ដឹកជញ្ជូនស្តង់ដារ",
        currency,
        feeInput: defaultFeeInput(currency),
        thresholdInput: "",
        feeCollectionMode: preset.defaultCollectionMode,
        estimatedEta: "Same day – 1 day",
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
        ? defaultFeeInput(currency)
        : currency === "KHR"
          ? "10000"
          : "2.50",
    thresholdInput: "",
    feeCollectionMode: preset.defaultCollectionMode,
    estimatedEta: item.estimatedEta,
  }))
}

/** What a closed rate row still says about its hidden fields. */
function rateRowSummary(row: DraftRateRow): string {
  const threshold = parseMinorInput(row.thresholdInput, row.currency)
  return [
    row.estimatedEta.trim(),
    COLLECTION_LABELS[row.feeCollectionMode],
    threshold !== null && Number.isFinite(threshold)
      ? `Free over ${formatMinor(threshold, row.currency)}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ")
}

export function DeliveryProviderDialog({
  isOpen,
  onOpenChange,
  provider,
  presets,
  currency,
  defaultSelected,
  onSave,
}: {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  /** The provider to edit, or null to add one. */
  provider: DeliveryProviderDto | null
  presets: readonly DeliveryProviderPreset[]
  currency: Currency
  /** Starts a new provider as the default one. */
  defaultSelected: boolean
  /** Resolves to whether the provider was saved. Shows its own error. */
  onSave: (draft: DeliveryProviderDraft) => Promise<boolean>
}) {
  const savingRef = React.useRef(false)

  return (
    <Modal
      size="lg"
      isOpen={isOpen}
      onOpenChange={(nextOpen) => {
        if (!savingRef.current) onOpenChange(nextOpen)
      }}
    >
      {/* The modal mounts its content each time it opens, so every opening
          starts from the provider or the first preset. */}
      <DeliveryProviderForm
        provider={provider}
        presets={presets}
        currency={currency}
        defaultSelected={defaultSelected}
        savingRef={savingRef}
        onSave={onSave}
        onClose={() => onOpenChange(false)}
      />
    </Modal>
  )
}

function DeliveryProviderForm({
  provider,
  presets,
  currency,
  defaultSelected,
  savingRef,
  onSave,
  onClose,
}: {
  provider: DeliveryProviderDto | null
  presets: readonly DeliveryProviderPreset[]
  currency: Currency
  defaultSelected: boolean
  savingRef: React.RefObject<boolean>
  onSave: (draft: DeliveryProviderDraft) => Promise<boolean>
  onClose: () => void
}) {
  const baseId = React.useId()
  const firstPreset = provider ? undefined : presets[0]

  const [code, setCode] = React.useState(
    provider?.code ?? firstPreset?.code ?? "custom"
  )
  const [name, setName] = React.useState(
    provider?.name ?? (firstPreset?.isCustom ? "" : (firstPreset?.name ?? ""))
  )
  const [nameKm, setNameKm] = React.useState(
    provider?.nameKm ??
      (firstPreset?.isCustom ? "" : (firstPreset?.nameKm ?? ""))
  )
  const [description, setDescription] = React.useState(
    provider?.description ?? firstPreset?.description ?? ""
  )
  const [trackingTemplate, setTrackingTemplate] = React.useState(
    (provider ?? firstPreset)?.trackingUrlTemplate ?? ""
  )
  const [supportsCod, setSupportsCod] = React.useState(
    provider?.supportsCod ?? firstPreset?.supportsCodDefault ?? true
  )
  const [active, setActive] = React.useState(provider?.active ?? true)
  const [setAsDefault, setSetAsDefault] = React.useState(
    provider?.isDefault ?? defaultSelected
  )
  const [rates, setRates] = React.useState<DraftRateRow[]>(() =>
    firstPreset ? buildStarterRateRows(firstPreset, currency) : []
  )
  const [openRateId, setOpenRateId] = React.useState<string | null>(null)
  const [addedRateId, setAddedRateId] = React.useState<string | null>(null)
  const [detailsOpen, setDetailsOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  const applyPreset = (nextCode: string) => {
    const preset = presets.find((item) => item.code === nextCode)
    if (!preset) return
    setCode(preset.code)
    setName(preset.isCustom ? "" : preset.name)
    setNameKm(preset.isCustom ? "" : preset.nameKm)
    setDescription(preset.description)
    setTrackingTemplate(preset.trackingUrlTemplate ?? "")
    setSupportsCod(preset.supportsCodDefault)
    setRates(buildStarterRateRows(preset, currency))
    setOpenRateId(null)
    setAddedRateId(null)
  }

  const patchRate = (localId: string, patch: Partial<DraftRateRow>) =>
    setRates((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row))
    )

  const addRate = () => {
    const localId = crypto.randomUUID()
    setRates((prev) => [
      ...prev,
      {
        localId,
        name: "",
        nameKm: "",
        currency,
        feeInput: defaultFeeInput(currency),
        thresholdInput: "",
        feeCollectionMode: "included_in_order",
        estimatedEta: "",
      },
    ])
    setOpenRateId(null)
    setAddedRateId(localId)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (savingRef.current) return
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.warning("Provider name is required")
      return
    }
    const trimmedTemplate = trackingTemplate.trim()
    if (trimmedTemplate && !/^https?:\/\//.test(trimmedTemplate)) {
      setDetailsOpen(true)
      toast.warning("Tracking URL template must start with http:// or https://")
      return
    }

    const parsedRates: StarterRate[] = []
    for (const [idx, row] of rates.entries()) {
      const rateName = row.name.trim()
      if (!rateName) {
        toast.warning(`Rate #${idx + 1} needs a name`)
        return
      }
      const feeMinor = parseMinorInput(row.feeInput, row.currency)
      if (feeMinor === null || !Number.isFinite(feeMinor)) {
        toast.warning(`Enter a valid fee for "${rateName}"`)
        return
      }
      const thresholdMinor = parseMinorInput(row.thresholdInput, row.currency)
      if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
        setOpenRateId(row.localId)
        toast.warning(`Enter a valid free-shipping threshold for "${rateName}"`)
        return
      }
      parsedRates.push({
        zoneId: null,
        name: rateName,
        nameKm: row.nameKm.trim(),
        currency: row.currency,
        feeMinor,
        freeShippingThresholdMinor: thresholdMinor,
        feeCollectionMode: row.feeCollectionMode,
        estimatedEta: row.estimatedEta.trim(),
        sortOrder: idx,
        active: true,
      })
    }

    savingRef.current = true
    setSaving(true)
    try {
      const saved = await onSave({
        code,
        name: trimmedName,
        nameKm: nameKm.trim(),
        description: description.trim(),
        supportsCod,
        trackingUrlTemplate: trimmedTemplate || null,
        active,
        setAsDefault,
        rates: parsedRates,
      })
      if (saved) onClose()
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const nameField = (
    <Input
      id="provider-name"
      label="Display name"
      placeholder="Vireak Buntham (VET Express)"
      value={name}
      isRequired
      autoFocus={Boolean(provider)}
      onChange={setName}
    />
  )
  const nameKmField = (
    <OptionalField label="Khmer name" htmlFor="provider-name-km">
      <Input
        aria-label="Khmer name"
        id="provider-name-km"
        placeholder="វីរៈ ប៊ុនថាំ"
        value={nameKm}
        onChange={setNameKm}
      />
    </OptionalField>
  )
  const extraFields = (
    <>
      <OptionalField label="Description" htmlFor="provider-description">
        <Input
          aria-label="Description"
          id="provider-description"
          placeholder="Nationwide express parcel courier"
          value={description}
          onChange={setDescription}
        />
      </OptionalField>
      <OptionalField
        label="Tracking URL template"
        htmlFor="provider-tracking-template"
      >
        <Input
          aria-label="Tracking URL template"
          id="provider-tracking-template"
          placeholder="https://courier.example/track?id={tracking_number}"
          hint="Put {tracking_number} where the parcel's tracking code goes."
          value={trackingTemplate}
          onChange={setTrackingTemplate}
          inputClassName="font-mono"
        />
      </OptionalField>
    </>
  )

  return (
    <>
      <ModalHeader
        title={provider ? "Edit delivery provider" : "Add delivery provider"}
        description={
          provider
            ? undefined
            : "Pick a carrier and check its fees. The rest is filled in for you."
        }
      />
      <ModalBody>
        <form
          id={FORM_ID}
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 items-start gap-x-3 gap-y-4 sm:grid-cols-2">
            {provider ? null : (
              <SearchSelect
                label="Carrier"
                placeholder="Search carriers"
                emptyMessage="No carriers found"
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
                value={code}
                onChange={applyPreset}
              />
            )}
            {nameField}
            {provider ? nameKmField : null}
          </div>

          {provider ? (
            extraFields
          ) : (
            <section
              aria-labelledby={`${baseId}-rates`}
              className="flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-3">
                <h3
                  id={`${baseId}-rates`}
                  className="text-body-medium text-text-primary"
                >
                  Delivery fees
                </h3>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiAddLine}
                  type="button"
                  onClick={addRate}
                >
                  Add rate
                </Button>
              </div>
              <ul className="divide-y divide-separator-border rounded-2xl bg-background-secondary-default ps-3">
                {rates.map((row, idx) => (
                  <StarterRateRow
                    key={row.localId}
                    row={row}
                    position={idx + 1}
                    isOpen={openRateId === row.localId}
                    autoFocusName={addedRateId === row.localId}
                    onToggle={() =>
                      setOpenRateId((prev) =>
                        prev === row.localId ? null : row.localId
                      )
                    }
                    onChange={(patch) => patchRate(row.localId, patch)}
                    onRemove={
                      rates.length > 1
                        ? () =>
                            setRates((prev) =>
                              prev.filter(
                                (item) => item.localId !== row.localId
                              )
                            )
                        : undefined
                    }
                  />
                ))}
              </ul>
            </section>
          )}

          <div className="divide-y divide-separator-border rounded-2xl bg-background-secondary-default ps-3">
            <OptionSwitch
              label="Accepts cash on delivery (COD)"
              isSelected={supportsCod}
              onChange={setSupportsCod}
            />
            <OptionSwitch
              label="Default for new orders"
              isSelected={setAsDefault}
              onChange={setSetAsDefault}
            />
            <OptionSwitch
              label="Show at checkout"
              isSelected={active}
              onChange={setActive}
            />
          </div>

          {provider ? null : (
            <div className="flex flex-col gap-4">
              <Button
                variant="ghost"
                size="small"
                type="button"
                className="-ms-2 self-start"
                trailingIcon={detailsOpen ? ArrowUp : RiArrowDownSLine}
                aria-expanded={detailsOpen}
                aria-controls={detailsOpen ? `${baseId}-details` : undefined}
                onClick={() => setDetailsOpen((prev) => !prev)}
              >
                Khmer name, description and tracking
              </Button>
              {detailsOpen ? (
                <div
                  id={`${baseId}-details`}
                  className={cx("flex flex-col gap-4", REVEAL_CLASS)}
                >
                  {nameKmField}
                  {extraFields}
                </div>
              ) : null}
            </div>
          )}
        </form>
      </ModalBody>
      {/* Side by side on phones too: stacked buttons take a row from the form. */}
      <ModalFooter className="flex-row">
        <Button
          className="flex-1 sm:flex-none"
          variant="secondary"
          type="button"
          disabled={saving}
          onClick={onClose}
        >
          Cancel
        </Button>
        <LoadingButton
          className="flex-1 sm:flex-none"
          isLoading={saving}
          type="submit"
          form={FORM_ID}
        >
          {provider ? "Save provider" : "Add provider"}
        </LoadingButton>
      </ModalFooter>
    </>
  )
}

const REVEAL_CLASS =
  "transition-opacity duration-150 ease-out motion-reduce:transition-none starting:opacity-0"

function ArrowUp({ className }: { className?: string }) {
  return (
    <RiArrowDownSLine aria-hidden className={cx(className, "rotate-180")} />
  )
}

/**
 * Pass the label as the control's `aria-label` too: without its own `label`,
 * Input is named after its placeholder.
 */
function OptionalField({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: React.ReactNode
}) {
  return (
    <LabeledField
      label={label}
      htmlFor={htmlFor}
      action={
        <span className="text-body-2-regular text-text-tertiary">Optional</span>
      }
    >
      {() => children}
    </LabeledField>
  )
}

function OptionSwitch({
  label,
  isSelected,
  onChange,
}: {
  label: string
  isSelected: boolean
  onChange: (isSelected: boolean) => void
}) {
  return (
    // The whole row is the label, so pressing the text works too.
    <Switch
      className="flex min-h-11 w-full flex-row-reverse justify-between gap-4 py-2 pe-2.5"
      isSelected={isSelected}
      onChange={onChange}
    >
      {label}
    </Switch>
  )
}

/** One fee: its name and price stay visible, the rest opens below them. */
function StarterRateRow({
  row,
  position,
  isOpen,
  autoFocusName,
  onToggle,
  onChange,
  onRemove,
}: {
  row: DraftRateRow
  position: number
  isOpen: boolean
  autoFocusName: boolean
  onToggle: () => void
  onChange: (patch: Partial<DraftRateRow>) => void
  /** Left out for the only rate: a provider needs one. */
  onRemove?: () => void
}) {
  const baseId = React.useId()
  const rateLabel = row.name.trim() || `rate ${position}`
  const step = row.currency === "KHR" ? "100" : "0.01"

  return (
    <li className="flex flex-col gap-1.5 py-2.5 pe-2.5">
      <div className="flex items-start gap-2">
        <Input
          aria-label={`Rate ${position} name`}
          placeholder="Rate name"
          value={row.name}
          isRequired
          autoFocus={autoFocusName}
          className="min-w-0 flex-1"
          onChange={(value) => onChange({ name: value })}
        />
        <NumberInput
          aria-label={`Fee for ${rateLabel} (${row.currency})`}
          min={0}
          step={step}
          value={row.feeInput}
          isRequired
          className="w-28 shrink-0 sm:w-36"
          inputClassName="text-end tabular-nums"
          trailingAddon={
            <span className="shrink-0 pe-1 text-body-2-regular text-text-secondary">
              {row.currency}
            </span>
          }
          onChange={(value) => onChange({ feeInput: value })}
        />
        <IconButton
          size="medium"
          aria-label={`More options for ${rateLabel}`}
          aria-expanded={isOpen}
          aria-controls={isOpen ? `${baseId}-options` : undefined}
          onClick={onToggle}
        >
          <RiArrowDownSLine
            aria-hidden
            className={cx(
              "transition-transform duration-150 ease-out motion-reduce:transition-none",
              isOpen && "rotate-180"
            )}
          />
        </IconButton>
      </div>

      {isOpen ? (
        <div
          id={`${baseId}-options`}
          className={cx("flex flex-col gap-4 pt-1.5 pb-1", REVEAL_CLASS)}
        >
          <div className="grid grid-cols-1 items-start gap-x-3 gap-y-4 sm:grid-cols-2">
            <Select
              label="Fee collection"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={row.feeCollectionMode}
              onSelectionChange={(key) =>
                onChange({
                  feeCollectionMode: String(key) as DeliveryFeeCollectionMode,
                })
              }
            >
              <SelectItem
                id="included_in_order"
                textValue={COLLECTION_LABELS.included_in_order}
              >
                {COLLECTION_LABELS.included_in_order}
              </SelectItem>
              <SelectItem
                id="pay_to_courier"
                textValue={COLLECTION_LABELS.pay_to_courier}
              >
                {COLLECTION_LABELS.pay_to_courier}
              </SelectItem>
            </Select>
            <Select
              label="Currency"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={row.currency}
              onSelectionChange={(key) =>
                onChange({ currency: String(key) as Currency })
              }
            >
              <SelectItem id="USD" textValue="USD ($)">
                USD ($)
              </SelectItem>
              <SelectItem id="KHR" textValue="KHR (៛)">
                KHR (៛)
              </SelectItem>
            </Select>
            <OptionalField
              label={`Free over (${row.currency})`}
              htmlFor={`${baseId}-threshold`}
            >
              <NumberInput
                aria-label={`Free over (${row.currency})`}
                id={`${baseId}-threshold`}
                min={0}
                step={step}
                value={row.thresholdInput}
                inputClassName="tabular-nums"
                onChange={(value) => onChange({ thresholdInput: value })}
              />
            </OptionalField>
            <OptionalField label="Delivery time" htmlFor={`${baseId}-eta`}>
              <Input
                aria-label="Delivery time"
                id={`${baseId}-eta`}
                placeholder="1 – 2 days"
                value={row.estimatedEta}
                onChange={(value) => onChange({ estimatedEta: value })}
              />
            </OptionalField>
            <OptionalField label="Khmer name" htmlFor={`${baseId}-name-km`}>
              <Input
                aria-label="Khmer name"
                id={`${baseId}-name-km`}
                placeholder="ភ្នំពេញ"
                value={row.nameKm}
                onChange={(value) => onChange({ nameKm: value })}
              />
            </OptionalField>
          </div>
          {onRemove ? (
            <Button
              variant="secondary"
              size="small"
              type="button"
              className="self-start text-text-error-primary"
              onClick={onRemove}
            >
              Remove rate
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-body-2-regular text-text-secondary tabular-nums">
          {rateRowSummary(row)}
        </p>
      )}
    </li>
  )
}
