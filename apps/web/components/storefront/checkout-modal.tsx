"use client"

import * as React from "react"
import {
  calculateOrderDeliveryFee,
  type Currency,
  type DeliveryFeeCollectionMode,
  type OrderFulfillmentMode,
  type PublicStoreQrAccountDto,
  type StructuredLocationInputDto,
} from "@hangbong/contracts"
import {
  RiAddLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiTruckLine,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Drawer,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { Input } from "@workspace/ui/components/base/input/input"
import { ProgressBar } from "@workspace/ui/components/base/progress/progress"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import { LocationPicker } from "@/components/location/location-picker"
import {
  khmerLeading,
  ShopChoiceList,
  ShopRow,
  ShopSection,
} from "@/components/storefront/shop-parts"
import {
  triggerHaptic,
  useTelegramBackButton,
} from "@/components/storefront/telegram-webapp"
import type {
  PublicStorefrontData,
  StorefrontPaymentMethod,
  StorefrontPaywayConfig,
  WalletSummary,
} from "@/lib/api/storefront"
import { formatMoney } from "@/lib/hangbong-types"
import type { CartSummary } from "@/lib/storefront-helpers"

export interface StorefrontDeliveryRateOption {
  providerId: string
  providerCode: string
  providerName: string
  providerNameKm: string
  supportsCod: boolean
  rateId: string
  rateVersion: number
  name: string
  nameKm: string
  currency: Currency
  feeMinor: number
  freeShippingThresholdMinor: number | null
  feeCollectionMode: DeliveryFeeCollectionMode
  estimatedEta: string
  zoneId: string | null
  isDefault: boolean
}

export interface StorefrontDeliveryZoneOption {
  id: string
  name: string
  nameKm: string
  currency?: Currency | null
  feeMinor: number
  freeShippingThresholdMinor: number | null
  isPersistedUuid: boolean
}

interface CheckoutModalProps {
  open: boolean
  onOpenChange: (next: boolean) => void
  store: PublicStorefrontData["store"]
  payway: StorefrontPaywayConfig
  inTelegram: boolean
  initData: string
  startBotUrl: string | null
  /** The bot link brings the cart along. */
  carriesCart: boolean
  cartSummary: CartSummary
  fulfillmentMode: OrderFulfillmentMode
  pickupEnabled: boolean
  pickupInstructions: string
  onFulfillmentModeChange: (mode: OrderFulfillmentMode) => void
  deliveryRates: readonly StorefrontDeliveryRateOption[]
  selectedRateId: string
  onSelectRateId: (rateId: string) => void
  deliveryZones: readonly StorefrontDeliveryZoneOption[]
  selectedZoneId: string
  onSelectZoneId: (zoneId: string) => void
  courierPayableFeeMinor: number
  freeShippingThresholdMinor: number | null
  freeShippingRemainingMinor: number | null
  selectedRateSupportsCod: boolean
  khrEquivalentMinor: number
  /** Empty when the shop cannot take payment for this order. */
  paymentMethods: readonly StorefrontPaymentMethod[]
  paymentMethod: StorefrontPaymentMethod | null
  onPaymentMethodChange: (method: StorefrontPaymentMethod) => void
  qrAccounts?: readonly PublicStoreQrAccountDto[]
  selectedQrAccountId?: string
  onSelectQrAccountId?: (qrAccountId: string) => void
  useDeposit: boolean
  onUseDepositChange: (next: boolean) => void
  depositPercent: number
  depositDueMinor: number
  remainingBalanceMinor: number
  wallet: WalletSummary | null
  walletLoading: boolean
  walletError: string | null
  onRetryWallet: () => void
  phone: string
  onPhoneChange: (next: string) => void
  address: string
  onAddressChange: (next: string) => void
  deliveryLocation?: StructuredLocationInputDto | null
  onDeliveryLocationChange?: (next: StructuredLocationInputDto | null) => void
  showCommuneField?: boolean
  note: string
  onNoteChange: (next: string) => void
  submitting: boolean
  onSubmit: (event: React.FormEvent) => void
}

const PAYMENT_METHOD_COPY: Partial<
  Record<StorefrontPaymentMethod, { title: string; subtitle: string }>
> = {
  khqr_direct: {
    title: "KHQR",
    subtitle: "Direct Bakong KHQR scan with any local bank",
  },
  cod: {
    title: "Cash on Delivery (COD)",
    subtitle: "Pay cash to the courier upon delivery",
  },
  wallet: {
    title: "Wallet",
    subtitle: "Pay instantly using your store wallet balance",
  },
}

/** Two choices side by side, across the card. */
function ShopToggle({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly { id: string; label: string }[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <SegmentedControl
      aria-label={label}
      className="w-full"
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [next] = keys
        if (next === undefined || next === value) return
        triggerHaptic("selection")
        onChange(String(next))
      }}
    >
      {options.map((option) => (
        <SegmentedControlItem key={option.id} id={option.id} className="flex-1">
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  )
}

/** A delivery fee, or "Free". */
function Fee({ amount }: { amount: string | null }) {
  return (
    amount ?? (
      <Chip variant="caption" color="lime">
        Free
      </Chip>
    )
  )
}

export function CheckoutModal({
  open,
  onOpenChange,
  store,
  payway,
  inTelegram,
  initData,
  startBotUrl,
  carriesCart,
  cartSummary,
  fulfillmentMode,
  pickupEnabled,
  pickupInstructions,
  onFulfillmentModeChange,
  deliveryRates,
  selectedRateId,
  onSelectRateId,
  deliveryZones,
  selectedZoneId,
  onSelectZoneId,
  courierPayableFeeMinor,
  freeShippingThresholdMinor,
  freeShippingRemainingMinor,
  selectedRateSupportsCod,
  khrEquivalentMinor,
  paymentMethods,
  paymentMethod,
  onPaymentMethodChange,
  qrAccounts = [],
  selectedQrAccountId = "",
  onSelectQrAccountId,
  useDeposit,
  onUseDepositChange,
  depositPercent,
  depositDueMinor,
  remainingBalanceMinor,
  wallet,
  walletLoading,
  walletError,
  onRetryWallet,
  phone,
  onPhoneChange,
  address,
  onAddressChange,
  deliveryLocation = null,
  onDeliveryLocationChange,
  showCommuneField = false,
  note,
  onNoteChange,
  submitting,
  onSubmit,
}: CheckoutModalProps) {
  const ui = store.uiConfig
  const [noteOpen, setNoteOpen] = React.useState(() => note.trim().length > 0)
  const isNoteOpen = noteOpen || note.trim().length > 0

  useTelegramBackButton(
    open && !submitting,
    () => onOpenChange(false),
    inTelegram
  )

  const availableMethods = paymentMethods.flatMap((id) => {
    const copy = PAYMENT_METHOD_COPY[id]
    return copy ? [{ id, ...copy }] : []
  })
  const codNeedsOtherDelivery =
    payway.enabledMethods.includes("cod") &&
    !selectedRateSupportsCod &&
    (pickupEnabled || deliveryRates.some((rate) => rate.supportsCod))
  const supportName = store.supportHandle?.trim().replace(/^@/, "") ?? ""
  const contactUrl = supportName
    ? `https://t.me/${encodeURIComponent(supportName)}`
    : startBotUrl

  const selectedRate =
    deliveryRates.find((rate) => rate.rateId === selectedRateId) ??
    deliveryRates[0] ??
    null
  const selectedZone =
    deliveryZones.find((zone) => zone.id === selectedZoneId) ??
    deliveryZones[0] ??
    null
  const freeShippingThreshold =
    freeShippingThresholdMinor ??
    selectedZone?.freeShippingThresholdMinor ??
    null
  const freeShippingProgress =
    freeShippingThreshold !== null && freeShippingThreshold > 0
      ? Math.min(
          100,
          Math.round((cartSummary.subtotalMinor / freeShippingThreshold) * 100)
        )
      : 0

  const dueTodayMinor =
    payway.allowDeposits && useDeposit
      ? depositDueMinor
      : cartSummary.totalMinor

  const showQrAccounts =
    paymentMethod === "khqr_direct" &&
    qrAccounts.length > 1 &&
    Boolean(onSelectQrAccountId)
  const showWallet = paymentMethod === "wallet" && Boolean(initData)
  const showDeposit = payway.allowDeposits && cartSummary.totalMinor > 0
  const singlePaymentMethod =
    availableMethods.length === 1 ? availableMethods[0] : null
  const singleQrAccount =
    paymentMethod === "khqr_direct" && qrAccounts.length === 1
      ? qrAccounts[0]
      : null

  const freeShippingBar =
    freeShippingThreshold !== null ? (
      <div className="flex flex-col gap-2 px-4 py-3">
        <div className="flex items-center gap-2 text-body-regular text-text-primary tabular-nums">
          <RiTruckLine
            aria-hidden="true"
            className="size-4 shrink-0 text-foreground-icon-secondary"
          />
          {freeShippingRemainingMinor === 0
            ? "Free shipping unlocked"
            : `Add ${formatMoney(freeShippingRemainingMinor ?? 0, store.currency)} more for free shipping`}
        </div>
        <ProgressBar
          aria-label="Progress to free shipping"
          value={freeShippingProgress}
          size="sm"
        />
      </div>
    ) : null

  const rateChoices = () =>
    deliveryRates.map((rate) => {
      const rateQuote = calculateOrderDeliveryFee({
        orderCurrency: store.currency,
        subtotalMinor: cartSummary.subtotalMinor,
        usdToKhrRate: payway.usdToKhrRate,
        fulfillmentMode: "delivery",
        settings: {
          pickupEnabled,
          allowStaffManualOverride: false,
          fallbackFlatFeeMinor: store.deliveryFeeMinor,
          fallbackCurrency: store.currency,
          quoteVersion: 1,
        },
        provider: {
          id: rate.providerId,
          code: rate.providerCode,
          name: rate.providerName,
          nameKm: rate.providerNameKm,
          supportsCod: rate.supportsCod,
          active: true,
        },
        rate: {
          id: rate.rateId,
          providerId: rate.providerId,
          zoneId: rate.zoneId,
          name: rate.name,
          nameKm: rate.nameKm,
          currency: rate.currency,
          feeMinor: rate.feeMinor,
          freeShippingThresholdMinor: rate.freeShippingThresholdMinor,
          feeCollectionMode: rate.feeCollectionMode,
          version: rate.rateVersion,
          active: true,
        },
      })
      const hintParts: string[] = []
      if (rate.nameKm) hintParts.push(rate.nameKm)
      if (rate.estimatedEta) hintParts.push(rate.estimatedEta)
      if (rate.feeCollectionMode === "pay_to_courier") {
        hintParts.push("Pay directly to courier")
      } else if (rate.freeShippingThresholdMinor !== null) {
        hintParts.push(
          `Free over ${formatMoney(
            rate.freeShippingThresholdMinor,
            rate.currency
          )}`
        )
      }

      return {
        id: rate.rateId,
        title: `${rate.providerName} — ${rate.name}`,
        hint: hintParts.join(" · ") || undefined,
        before: (
          <DeliveryProviderLogo
            code={rate.providerCode}
            name={rate.providerName}
            size="md"
          />
        ),
        after: (
          <Fee
            amount={
              rateQuote.freeShippingApplied
                ? null
                : formatMoney(rate.feeMinor, rate.currency)
            }
          />
        ),
      }
    })

  const zoneChoices = () =>
    deliveryZones.map((zone) => {
      const threshold = zone.freeShippingThresholdMinor
      const thresholdHint =
        threshold !== null
          ? `Free over ${formatMoney(threshold, store.currency)}`
          : "Flat rate"
      const isFree =
        threshold !== null && cartSummary.subtotalMinor >= threshold
      return {
        id: zone.id,
        title: zone.name,
        hint: zone.nameKm ? `${zone.nameKm} · ${thresholdHint}` : thresholdHint,
        after: (
          <Fee
            amount={isFree ? null : formatMoney(zone.feeMinor, store.currency)}
          />
        ),
      }
    })

  let deliverySection: React.ReactNode = null
  if (fulfillmentMode === "delivery") {
    if (deliveryRates.length > 1) {
      deliverySection = (
        <div className="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0">
          <ShopSection title="Delivery carrier & rate">
            <ShopChoiceList
              label="Delivery carrier and rate"
              choices={rateChoices()}
              value={selectedRate?.rateId ?? ""}
              onChange={onSelectRateId}
            />
            {freeShippingBar}
          </ShopSection>
        </div>
      )
    } else if (deliveryRates.length === 0 && deliveryZones.length > 1) {
      deliverySection = (
        <div className="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0">
          <ShopSection title="Delivery zone">
            <ShopChoiceList
              label="Delivery zone"
              choices={zoneChoices()}
              value={selectedZone?.id ?? ""}
              onChange={onSelectZoneId}
            />
            {selectedZone ? freeShippingBar : null}
          </ShopSection>
        </div>
      )
    } else if (
      freeShippingBar &&
      (deliveryRates.length === 1 || deliveryZones.length === 1)
    ) {
      deliverySection = (
        <div className="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0">
          <ShopSection>{freeShippingBar}</ShopSection>
        </div>
      )
    }
  }

  const showAddress =
    ui.checkoutFields.address && fulfillmentMode === "delivery"
  const hasDetails =
    ui.checkoutFields.phone || showAddress || ui.checkoutFields.note
  const itemCountLabel = `${cartSummary.count} ${cartSummary.count === 1 ? "item" : "items"}`

  return (
    <Drawer
      placement="bottom"
      isOpen={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next)
      }}
      isDismissable={!submitting}
      isKeyboardDismissDisabled={submitting}
      overlayClassName="pb-[max(0.5rem,var(--tma-safe-bottom))]"
      className="mx-auto w-full max-w-lg"
    >
      <DrawerHeader
        title="Confirm order"
        description={
          <span className="tabular-nums">
            {itemCountLabel} ·{" "}
            {formatMoney(cartSummary.totalMinor, store.currency)}
          </span>
        }
        closeLabel="Close checkout"
      />
      <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col gap-2">
        <DrawerBody className="flex flex-col gap-5">
          {!initData ? (
            <div
              role="note"
              className="flex items-start gap-3 rounded-2xl bg-status-yellow-background p-4 text-text-primary"
            >
              <RiErrorWarningLine
                aria-hidden="true"
                className="size-5 shrink-0 text-status-yellow-text"
              />
              <div className="flex min-w-0 flex-col items-start gap-3">
                <div className="flex flex-col gap-0.5">
                  <p className="text-body-medium">
                    Open inside Telegram to place an order
                  </p>
                  <p className="text-body-regular">
                    {carriesCart
                      ? "Your cart comes with you. In Telegram, tap Start, then View cart."
                      : "Tap Start in Telegram, open the shop from the chat, then add your items there."}
                  </p>
                </div>
                {startBotUrl ? (
                  <ButtonLink
                    href={startBotUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="secondary"
                    size="small"
                    trailingIcon={RiExternalLinkLine}
                  >
                    Continue in Telegram
                  </ButtonLink>
                ) : null}
              </div>
            </div>
          ) : null}

          {pickupEnabled ? (
            <div className="flex flex-col gap-2">
              <h2 className="px-1 text-body-medium text-text-primary">
                Fulfillment method
              </h2>
              <ShopToggle
                label="Fulfillment method"
                value={fulfillmentMode}
                options={[
                  { id: "delivery", label: "Delivery" },
                  { id: "pickup", label: "Store pickup" },
                ]}
                onChange={(id) =>
                  onFulfillmentModeChange(
                    id === "pickup" ? "pickup" : "delivery"
                  )
                }
              />
              {fulfillmentMode === "pickup" && pickupInstructions ? (
                <p
                  className={cx(
                    "px-1 text-body-regular text-text-secondary transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0",
                    khmerLeading(pickupInstructions)
                  )}
                >
                  {pickupInstructions}
                </p>
              ) : null}
            </div>
          ) : null}

          {deliverySection}

          {availableMethods.length === 0 ? (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl bg-status-yellow-background p-4 text-text-primary"
            >
              <RiErrorWarningLine
                aria-hidden="true"
                className="size-5 shrink-0 text-status-yellow-text"
              />
              <div className="flex min-w-0 flex-col items-start gap-3">
                <div className="flex flex-col gap-0.5">
                  <p className="text-body-medium">
                    {codNeedsOtherDelivery
                      ? "This delivery option doesn't take cash"
                      : "This shop can't take payment right now"}
                  </p>
                  <p className="text-body-regular">
                    {codNeedsOtherDelivery
                      ? "Choose another delivery option to pay by cash, or contact the shop."
                      : "Contact the shop to finish your order."}
                  </p>
                </div>
                {contactUrl ? (
                  <ButtonLink
                    href={contactUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="secondary"
                    size="small"
                    trailingIcon={RiExternalLinkLine}
                  >
                    Contact shop
                  </ButtonLink>
                ) : null}
              </div>
            </div>
          ) : null}

          {availableMethods.length > 1 ||
          showQrAccounts ||
          showWallet ||
          showDeposit ? (
            <ShopSection title="Payment method">
              {availableMethods.length > 1 ? (
                <ShopChoiceList
                  label="Payment method"
                  choices={availableMethods.map((method) => ({
                    id: method.id,
                    title: method.title,
                    hint: method.subtitle,
                  }))}
                  value={paymentMethod ?? ""}
                  onChange={(id) => {
                    const method = availableMethods.find(
                      (option) => option.id === id
                    )
                    if (method) onPaymentMethodChange(method.id)
                  }}
                />
              ) : null}

              {showQrAccounts ? (
                <div>
                  <p className="px-4 pt-3 text-body-2-regular text-text-secondary">
                    Select bank QR
                  </p>
                  <ShopChoiceList
                    label="Bank QR"
                    choices={qrAccounts.map((qr) => ({
                      id: qr.id,
                      title: qr.bankName,
                      hint: `${qr.accountName}${qr.accountNumberMasked ? ` · ${qr.accountNumberMasked}` : ""} (${qr.currency})`,
                    }))}
                    value={selectedQrAccountId}
                    onChange={(id) => onSelectQrAccountId?.(id)}
                  />
                </div>
              ) : null}

              {showWallet ? (
                walletError ? (
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <p role="alert" className="text-text-error-primary">
                      {walletError}
                    </p>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={onRetryWallet}
                    >
                      Retry
                    </Button>
                  </div>
                ) : (
                  <ShopRow
                    label="Wallet balance"
                    value={
                      walletLoading ? (
                        <Skeleton className="h-5 w-16" />
                      ) : (
                        (wallet?.balanceLabel ?? formatMoney(0, store.currency))
                      )
                    }
                  />
                )
              ) : null}

              {showDeposit ? (
                <div className="flex flex-col gap-2 px-4 py-3">
                  <p className="text-text-secondary">Payment schedule</p>
                  <ShopToggle
                    label="Payment schedule"
                    value={useDeposit ? "deposit" : "full"}
                    options={[
                      { id: "full", label: "Pay in full" },
                      { id: "deposit", label: `${depositPercent}% deposit` },
                    ]}
                    onChange={(id) => onUseDepositChange(id === "deposit")}
                  />
                  {useDeposit ? (
                    <div className="flex flex-wrap justify-between gap-x-3 text-body-2-regular text-text-secondary tabular-nums transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0">
                      <span>
                        Due today:{" "}
                        {formatMoney(depositDueMinor, store.currency)}
                      </span>
                      <span>
                        Balance on delivery:{" "}
                        {formatMoney(remainingBalanceMinor, store.currency)}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </ShopSection>
          ) : null}

          {hasDetails ? (
            <ShopSection
              title={
                fulfillmentMode === "pickup"
                  ? "Your details"
                  : "Delivery details"
              }
            >
              <div className="flex flex-col gap-4 p-4">
                {ui.checkoutFields.phone ? (
                  <Input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    enterKeyHint="next"
                    label="Phone number"
                    placeholder="012 345 678"
                    value={phone}
                    onChange={onPhoneChange}
                  />
                ) : null}
                {showAddress ? (
                  onDeliveryLocationChange ? (
                    <LocationPicker
                      idPrefix="checkout-location"
                      value={deliveryLocation}
                      onChange={onDeliveryLocationChange}
                      showDistrict
                      showCommune={showCommuneField}
                      showStreet
                      streetPlaceholder="House #, street, or landmark"
                    />
                  ) : (
                    <Input
                      label="Delivery address"
                      autoComplete="street-address"
                      enterKeyHint="next"
                      placeholder="Street, Sangkat, Phnom Penh"
                      value={address}
                      onChange={onAddressChange}
                    />
                  )
                ) : null}
                {ui.checkoutFields.note ? (
                  isNoteOpen ? (
                    <div className="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none starting:opacity-0">
                      <Textarea
                        label="Order note"
                        enterKeyHint="done"
                        rows={2}
                        placeholder="Optional delivery instructions"
                        value={note}
                        onChange={onNoteChange}
                      />
                    </div>
                  ) : (
                    <Button
                      variant="secondary"
                      leadingIcon={RiAddLine}
                      className="self-start"
                      onClick={() => {
                        triggerHaptic("selection")
                        setNoteOpen(true)
                      }}
                    >
                      Add order note
                    </Button>
                  )
                ) : null}
              </div>
            </ShopSection>
          ) : null}

          <ShopSection title="Summary">
            <ShopRow
              label={itemCountLabel}
              value={
                <Button
                  variant="secondary"
                  size="small"
                  disabled={submitting}
                  onClick={() => {
                    triggerHaptic("selection")
                    onOpenChange(false)
                  }}
                >
                  Edit
                </Button>
              }
            />
            <ShopRow
              label="Subtotal"
              value={formatMoney(cartSummary.subtotalMinor, store.currency)}
            />
            {singlePaymentMethod ? (
              <ShopRow
                label="Payment"
                hint={
                  singleQrAccount
                    ? `${singleQrAccount.bankName}${singleQrAccount.accountNumberMasked ? ` · ${singleQrAccount.accountNumberMasked}` : ""}`
                    : undefined
                }
                value={singlePaymentMethod.title}
              />
            ) : null}
            <ShopRow
              label="Delivery fee"
              hint={
                fulfillmentMode === "pickup"
                  ? "Store pickup"
                  : selectedRate
                    ? `${selectedRate.providerName} — ${selectedRate.name}`
                    : (selectedZone?.name ??
                      (cartSummary.deliveryFeeMinor > 0
                        ? "Flat rate"
                        : undefined))
              }
              value={
                courierPayableFeeMinor > 0 ? (
                  `${formatMoney(courierPayableFeeMinor, store.currency)} to courier`
                ) : (
                  <Fee
                    amount={
                      cartSummary.deliveryFeeMinor === 0
                        ? null
                        : formatMoney(
                            cartSummary.deliveryFeeMinor,
                            store.currency
                          )
                    }
                  />
                )
              }
            />
            <ShopRow
              strong
              label="Total"
              hint={
                store.currency === "USD" && khrEquivalentMinor > 0
                  ? `Approx. ${khrEquivalentMinor.toLocaleString("en-US")}៛ (1 USD = ${payway.usdToKhrRate.toLocaleString("en-US")}៛)`
                  : undefined
              }
              value={formatMoney(cartSummary.totalMinor, store.currency)}
            />
            {showDeposit && useDeposit ? (
              <ShopRow
                strong
                label={`Deposit due now (${depositPercent}%)`}
                hint={`Remaining balance ${formatMoney(remainingBalanceMinor, store.currency)}`}
                value={formatMoney(depositDueMinor, store.currency)}
              />
            ) : null}
          </ShopSection>
        </DrawerBody>

        <DrawerFooter className="flex-row">
          <Button
            variant="secondary"
            className="h-11 shrink-0 px-4"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            type="submit"
            className="h-11 min-w-0 flex-1 tabular-nums"
            disabled={
              !initData || cartSummary.count === 0 || paymentMethod === null
            }
            isLoading={submitting}
          >
            {payway.allowDeposits && useDeposit
              ? `Pay deposit · ${formatMoney(dueTodayMinor, store.currency)}`
              : `Place order · ${formatMoney(dueTodayMinor, store.currency)}`}
          </LoadingButton>
        </DrawerFooter>
      </form>
    </Drawer>
  )
}
