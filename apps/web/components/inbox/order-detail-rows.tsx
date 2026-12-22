"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type DeliveryProviderDto,
  type DeliveryRateDto,
  type DeliveryZoneDto,
} from "@hangbong/contracts"
import { StoreIcon, TruckIcon } from "lucide-react"

import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import type { DeliveryChoice } from "@/lib/inbox-order-form"
import type { DraftPaymentMethod } from "@/lib/inbox-order-state"
import { cn } from "@/lib/utils"

export type DeliveryRateOption = {
  provider: DeliveryProviderDto
  rate: DeliveryRateDto
}

const TRIGGER =
  "min-w-0 flex-1 px-2.25 text-base font-normal sm:text-body-small-regular"

const FIELD_SURFACE =
  "flex min-h-8 min-w-0 flex-1 items-center rounded-md px-2.5 py-1 transition-none hover:bg-control-hover has-[:focus-visible]:bg-bg-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"

function RowLabel({
  isKm,
  className,
  ...props
}: React.ComponentProps<"label"> & { isKm: boolean }) {
  return (
    <label
      className={cn(
        "w-18 shrink-0 text-body-small-regular text-text-tertiary",
        isKm && "leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

/** Label on the left, value edited in place on the right. */
export function OrderTextRow({
  label,
  isKm,
  multiline = false,
  value,
  onChange,
  ...props
}: {
  label: string
  isKm: boolean
  /** Grows with long text; line breaks become spaces. */
  multiline?: boolean
  value: string
  onChange: (value: string) => void
  placeholder?: string
  maxLength?: number
  inputMode?: "tel" | "decimal"
  autoFocus?: boolean
  error?: boolean
}) {
  const id = React.useId()
  return (
    <div className="flex items-start gap-1">
      <RowLabel htmlFor={id} isKm={isKm} className={isKm ? "py-1" : "py-1.75"}>
        {label}
      </RowLabel>
      <div className={FIELD_SURFACE}>
        {multiline ? (
          <Textarea
            id={id}
            variant="chromeless"
            size="small"
            rows={1}
            value={value}
            placeholder={props.placeholder}
            maxLength={props.maxLength}
            onChange={(event) =>
              onChange(event.target.value.replace(/\s*\n\s*/g, " "))
            }
          />
        ) : (
          <Input
            id={id}
            variant="chromeless"
            inputClassName="p-0"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            {...props}
          />
        )}
      </div>
    </div>
  )
}

function CheckEnd({ selected }: { selected: boolean }) {
  return selected ? (
    { name: "check", className: "text-text-secondary" }
  ) : (
    <span aria-hidden="true" className="size-4 shrink-0" />
  )
}

/** Pickup, carriers, zones, and fee overrides in one menu. */
export function DeliveryRow({
  isKm,
  value,
  freeShipping,
  rates,
  zones,
  pickupEnabled,
  canOverrideFee,
  flatFeeMinor,
  flatFeeCurrency,
  orderCurrency,
  onChange,
  onFreeShippingChange,
}: {
  isKm: boolean
  value: DeliveryChoice
  freeShipping: boolean
  rates: readonly DeliveryRateOption[]
  zones: readonly DeliveryZoneDto[]
  pickupEnabled: boolean
  canOverrideFee: boolean
  flatFeeMinor: number
  flatFeeCurrency: Currency
  orderCurrency: Currency
  onChange: (value: DeliveryChoice) => void
  onFreeShippingChange: (value: boolean) => void
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)

  const pickupLabel = isKm ? "ទទួលនៅហាង" : "Store pickup"
  const flatLabel = isKm ? "ថ្លៃដឹកស្តង់ដារ" : "Store flat rate"
  const customLabel = isKm ? "កំណត់ថ្លៃដឹកដោយដៃ" : "Custom fee"
  const freeLabel = isKm ? "ដឹកឥតគិតថ្លៃ" : "Free delivery"

  const selectedRate = rates.find(({ rate }) => value === `rate:${rate.id}`)
  const selectedZone = zones.find((zone) => value === `zone:${zone.id}`)
  const label = selectedRate
    ? `${selectedRate.provider.name} · ${selectedRate.rate.name}`
    : selectedZone
      ? selectedZone.name
      : value === "pickup"
        ? pickupLabel
        : value === "manual" && canOverrideFee
          ? customLabel
          : flatLabel

  const choose = (next: DeliveryChoice) => {
    onChange(next)
    setOpen(false)
  }
  const truck = (
    <TruckIcon
      aria-hidden="true"
      className="size-4 shrink-0 text-text-tertiary"
    />
  )
  const store = (
    <StoreIcon
      aria-hidden="true"
      className="size-4 shrink-0 text-text-tertiary"
    />
  )
  const option = (
    optionValue: DeliveryChoice,
    name: string,
    start: React.ReactElement,
    fee: string,
    keywords: string[] = []
  ) => (
    <Combobox.Item
      key={optionValue}
      value={optionValue}
      keywords={[name, ...keywords]}
      disableTooltip
      start={start}
      end={CheckEnd({ selected: value === optionValue })}
      childrenClassName="flex items-center justify-between gap-2"
      onSelect={() => choose(optionValue)}
    >
      <span className={cn("truncate", isKm && "leading-relaxed")}>{name}</span>
      <span className="shrink-0 text-text-tertiary tabular-nums">{fee}</span>
    </Combobox.Item>
  )

  return (
    <div className="flex items-center gap-1">
      <RowLabel id={`${id}-label`} htmlFor={id} isKm={isKm}>
        {isKm ? "ដឹកជញ្ជូន" : "Delivery"}
      </RowLabel>
      <Combobox.Root open={open} onOpenChange={setOpen}>
        <Combobox.Trigger
          id={id}
          aria-labelledby={`${id}-label ${id}`}
          fullSizeAndButtonWithChevronToTheRight
          mode="ghost"
          className={TRIGGER}
        >
          {label}
        </Combobox.Trigger>
        <Combobox.Content align="end" size={320} sideOffset={4}>
          <Combobox.Command defaultValue={value}>
            <Combobox.Input
              placeholder={
                isKm ? "ស្វែងរកក្រុមហ៊ុនដឹក..." : "Search delivery options"
              }
              autoFocus
            />
            <Combobox.List height={280}>
              <Combobox.Empty>
                {isKm ? "រកមិនឃើញ" : "No delivery options found"}
              </Combobox.Empty>
              <Combobox.Group>
                {pickupEnabled || value === "pickup"
                  ? option("pickup", pickupLabel, store, "", ["pickup"])
                  : null}
                {rates.map(({ provider, rate }) =>
                  option(
                    `rate:${rate.id}`,
                    `${provider.name} · ${rate.name}`,
                    <DeliveryProviderLogo
                      code={provider.code}
                      name={provider.name}
                      size="xs"
                    />,
                    rate.feeCollectionMode === "pay_to_courier"
                      ? isKm
                        ? `${formatMinor(rate.feeMinor, rate.currency)} ឱ្យអ្នកដឹក`
                        : `${formatMinor(rate.feeMinor, rate.currency)} to courier`
                      : formatMinor(rate.feeMinor, rate.currency),
                    [provider.nameKm, rate.nameKm]
                  )
                )}
                {zones.map((zone) =>
                  option(
                    `zone:${zone.id}`,
                    zone.name,
                    truck,
                    formatMinor(zone.feeMinor, zone.currency ?? orderCurrency),
                    [zone.nameKm, "zone"]
                  )
                )}
                {option(
                  "fallback",
                  flatLabel,
                  truck,
                  formatMinor(flatFeeMinor, flatFeeCurrency)
                )}
                {canOverrideFee
                  ? option("manual", customLabel, truck, "", ["manual"])
                  : null}
              </Combobox.Group>
              {canOverrideFee && value !== "pickup" ? (
                <Combobox.Group className="border-t border-border-gray pt-1">
                  <Combobox.Item
                    value="free-delivery"
                    keywords={[freeLabel, "free"]}
                    disableTooltip
                    start={
                      <span aria-hidden="true" className="size-4 shrink-0" />
                    }
                    end={CheckEnd({ selected: freeShipping })}
                    onSelect={() => {
                      onFreeShippingChange(!freeShipping)
                      setOpen(false)
                    }}
                  >
                    {freeLabel}
                  </Combobox.Item>
                </Combobox.Group>
              ) : null}
            </Combobox.List>
          </Combobox.Command>
        </Combobox.Content>
      </Combobox.Root>
    </div>
  )
}

/** Payment method, with methods the store can't take shown but disabled. */
export function PaymentRow({
  isKm,
  value,
  sendKhqr,
  khqrAvailable,
  walletEnabled,
  codSupported,
  onChange,
  onSendKhqrChange,
}: {
  isKm: boolean
  value: DraftPaymentMethod
  sendKhqr: boolean
  khqrAvailable: boolean
  walletEnabled: boolean
  codSupported: boolean
  onChange: (value: DraftPaymentMethod) => void
  onSendKhqrChange: (value: boolean) => void
}) {
  const id = React.useId()
  const options: Array<{
    value: DraftPaymentMethod
    label: string
    unavailable: string | null
  }> = [
    {
      value: "khqr_direct",
      label: "KHQR",
      unavailable: khqrAvailable ? null : isKm ? "មិនទាន់រៀបចំ" : "Not set up",
    },
    {
      value: "cod",
      label: isKm ? "ទូទាត់ពេលដល់" : "Cash on delivery",
      unavailable: codSupported
        ? null
        : isKm
          ? "អ្នកដឹកមិនគាំទ្រ"
          : "Not with this carrier",
    },
    {
      value: "wallet",
      label: isKm ? "កាបូប" : "Wallet",
      unavailable: walletEnabled
        ? null
        : isKm
          ? "មិនមានក្នុងគម្រោង"
          : "Not on your plan",
    },
  ]
  const selected = options.find((option) => option.value === value)

  return (
    <div className="flex items-center gap-1">
      <RowLabel id={`${id}-label`} htmlFor={id} isKm={isKm}>
        {isKm ? "ទូទាត់" : "Payment"}
      </RowLabel>
      <Dropdown.Root>
        <Dropdown.Trigger
          id={id}
          aria-labelledby={`${id}-label ${id}`}
          fullSizeAndButtonWithChevronToTheRight
          mode="ghost"
          className={TRIGGER}
        >
          {selected?.label ?? "KHQR"}
          {value === "khqr_direct" && !sendKhqr
            ? isKm
              ? " · មិនផ្ញើតំណ"
              : " · link not sent"
            : ""}
        </Dropdown.Trigger>
        <Dropdown.Content
          align="end"
          fullWidth
          sideOffset={4}
          restoreTriggerFocus
        >
          <Dropdown.RadioGroup
            value={value}
            onValueChange={(next) => onChange(next as DraftPaymentMethod)}
          >
            {options.map((option) => (
              <Dropdown.RadioItem
                key={option.value}
                value={option.value}
                disabled={option.unavailable !== null}
                disableTooltip
                childrenClassName="flex items-center justify-between gap-3"
              >
                <span className={cn("truncate", isKm && "leading-relaxed")}>
                  {option.label}
                </span>
                {option.unavailable ? (
                  <span className="shrink-0 text-body-mini-regular">
                    {option.unavailable}
                  </span>
                ) : null}
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
          {value === "khqr_direct" ? (
            <>
              <Dropdown.Separator />
              <Dropdown.CheckboxItem
                checked={sendKhqr}
                onCheckedChange={(checked) =>
                  onSendKhqrChange(checked === true)
                }
                onSelect={(event) => event.preventDefault()}
              >
                {isKm ? "ផ្ញើតំណទូទាត់ទៅការជជែក" : "Send payment link to chat"}
              </Dropdown.CheckboxItem>
            </>
          ) : null}
        </Dropdown.Content>
      </Dropdown.Root>
    </div>
  )
}
