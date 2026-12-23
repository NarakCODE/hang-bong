"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type DeliveryProviderDto,
  type DeliveryRateDto,
  type DeliveryZoneDto,
} from "@hangbong/contracts"
import {
  RiArrowDownSLine,
  RiCheckLine,
  RiStore2Line,
  RiTruckLine,
} from "@remixicon/react"

import {
  SearchMenu,
  type SearchMenuItem,
} from "@workspace/ui/components/base/dropdown/search-menu"
import {
  Popover,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import type { DeliveryChoice } from "@/lib/inbox-order-form"
import type { DraftPaymentMethod } from "@/lib/inbox-order-state"

export type DeliveryRateOption = {
  provider: DeliveryProviderDto
  rate: DeliveryRateDto
}

const ROW_TRIGGER = "min-w-0 flex-1 justify-between"
const FREE_DELIVERY_ID = "free-delivery"

function RowLabel({
  isKm,
  className,
  ...props
}: React.ComponentProps<"label"> & { isKm: boolean }) {
  return (
    <label
      className={cx(
        "w-18 shrink-0 text-body-regular text-text-tertiary",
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
}) {
  const id = React.useId()
  return (
    <div className="flex items-start gap-1">
      <RowLabel
        id={`${id}-label`}
        htmlFor={id}
        isKm={isKm}
        className={multiline ? "py-2.5" : "py-1.5"}
      >
        {label}
      </RowLabel>
      {multiline ? (
        <Textarea
          id={id}
          aria-labelledby={`${id}-label`}
          className="min-w-0 flex-1"
          size="small"
          rows={1}
          autoResize
          value={value}
          placeholder={props.placeholder}
          maxLength={props.maxLength}
          onChange={(value) => onChange(value.replace(/\s*\n\s*/g, " "))}
        />
      ) : (
        <Input
          id={id}
          aria-labelledby={`${id}-label`}
          className="min-w-0 flex-1"
          size="small"
          value={value}
          {...props}
          onChange={(value) => onChange(value)}
        />
      )}
    </div>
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

  const truck = (
    <RiTruckLine
      aria-hidden="true"
      className="size-4 shrink-0 text-text-tertiary"
    />
  )
  const store = (
    <RiStore2Line
      aria-hidden="true"
      className="size-4 shrink-0 text-text-tertiary"
    />
  )
  const option = (
    id: string,
    name: string,
    start: React.ReactElement,
    fee: string,
    keywords: readonly (string | null | undefined)[] = []
  ): SearchMenuItem => ({
    id,
    textValue: [name, ...keywords].filter(Boolean).join(" "),
    content: (
      <>
        {start}
        <span
          className={cx("min-w-0 flex-1 truncate", isKm && "leading-relaxed")}
        >
          {name}
        </span>
        <span className="shrink-0 text-text-tertiary tabular-nums">{fee}</span>
      </>
    ),
  })

  const items: SearchMenuItem[] = [
    ...(pickupEnabled || value === "pickup"
      ? [option("pickup", pickupLabel, store, "", ["pickup"])]
      : []),
    ...rates.map(({ provider, rate }) =>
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
    ),
    ...zones.map((zone) =>
      option(
        `zone:${zone.id}`,
        zone.name,
        truck,
        formatMinor(zone.feeMinor, zone.currency ?? orderCurrency),
        [zone.nameKm, "zone"]
      )
    ),
    option(
      "fallback",
      flatLabel,
      truck,
      formatMinor(flatFeeMinor, flatFeeCurrency)
    ),
    ...(canOverrideFee ? [option("manual", customLabel, truck, "")] : []),
    ...(canOverrideFee && value !== "pickup"
      ? [
          {
            id: FREE_DELIVERY_ID,
            textValue: freeLabel,
            isPinned: true,
            content: (
              <>
                <RiCheckLine
                  aria-hidden="true"
                  className={cx(
                    "size-4 shrink-0 text-accent-500",
                    !freeShipping && "invisible"
                  )}
                />
                <span className={cx(isKm && "leading-relaxed")}>
                  {freeLabel}
                </span>
              </>
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="flex items-center gap-1">
      <RowLabel id={`${id}-label`} htmlFor={id} isKm={isKm}>
        {isKm ? "ដឹកជញ្ជូន" : "Delivery"}
      </RowLabel>
      <PopoverTrigger isOpen={open} onOpenChange={setOpen}>
        <Button
          id={id}
          type="button"
          variant="secondary"
          size="small"
          trailingIcon={RiArrowDownSLine}
          aria-labelledby={`${id}-label ${id}`}
          className={ROW_TRIGGER}
        >
          {label}
        </Button>
        <Popover
          placement="bottom end"
          offset={4}
          aria-label={isKm ? "ដឹកជញ្ជូន" : "Delivery"}
          className="w-80 rounded-2xl p-1"
          dialogClassName="gap-1 p-0"
        >
          <SearchMenu
            aria-label={isKm ? "ជម្រើសដឹកជញ្ជូន" : "Delivery options"}
            // Free delivery is on top of the chosen carrier, not instead of it.
            selectionMode="multiple"
            selectedIds={freeShipping ? [value, FREE_DELIVERY_ID] : [value]}
            items={items}
            placeholder={isKm ? "ស្វែងរកក្រុមហ៊ុនដឹក..." : "Search delivery options"}
            clearLabel={isKm ? "សម្អាត" : "Clear search"}
            onAction={(next) => {
              if (next === FREE_DELIVERY_ID) onFreeShippingChange(!freeShipping)
              else onChange(next as DeliveryChoice)
              setOpen(false)
            }}
          />
        </Popover>
      </PopoverTrigger>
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
      <ActionMenu
        aria-label={isKm ? "ទូទាត់" : "Payment"}
        trigger={
          <Button
            type="button"
            variant="secondary"
            size="small"
            trailingIcon={RiArrowDownSLine}
            className={ROW_TRIGGER}
            id={id}
            aria-labelledby={`${id}-label ${id}`}
          >
            {selected?.label ?? "KHQR"}
            {value === "khqr_direct" && !sendKhqr
              ? isKm
                ? " · មិនផ្ញើតំណ"
                : " · link not sent"
              : ""}
          </Button>
        }
      >
        <ActionMenuSection
          selectionMode="single"
          selectedKeys={[value]}
          onSelectionChange={(keys) => {
            const [next] = keys
            if (next != null)
              ((next) => onChange(next as DraftPaymentMethod))(String(next))
          }}
        >
          {options.map((option) => (
            <ActionMenuItem
              id={option.value}
              key={option.value}
              isDisabled={option.unavailable !== null}
            >
              <span className={cx("truncate", isKm && "leading-relaxed")}>
                {option.label}
              </span>
              {option.unavailable ? (
                <span className="ms-auto shrink-0 ps-3 text-body-2-regular">
                  {option.unavailable}
                </span>
              ) : null}
            </ActionMenuItem>
          ))}
        </ActionMenuSection>
        {value === "khqr_direct" ? (
          <>
            <ActionMenuSeparator />
            <ActionMenuSection
              selectionMode="multiple"
              selectedKeys={sendKhqr ? ["send-khqr"] : []}
              onSelectionChange={(keys) =>
                onSendKhqrChange([...keys].includes("send-khqr"))
              }
            >
              <ActionMenuItem id="send-khqr">
                {isKm ? "ផ្ញើតំណទូទាត់ទៅការជជែក" : "Send payment link to chat"}
              </ActionMenuItem>
            </ActionMenuSection>
          </>
        ) : null}
      </ActionMenu>
    </div>
  )
}
