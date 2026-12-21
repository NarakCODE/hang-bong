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
  Badge,
  Banner,
  Button,
  Caption,
  Cell,
  IconButton,
  Input,
  Modal,
  Progress,
  Section,
  SegmentedControl,
  Skeleton,
  Text,
  Textarea,
  Title,
} from "@telegram-apps/telegram-ui"
import { Icon24Close } from "@telegram-apps/telegram-ui/dist/icons/24/close"
import { TruckIcon } from "lucide-react"

import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import { LocationPicker } from "@/components/location/location-picker"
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
import type { CartSummary, TelegramPlatform } from "@/lib/storefront-helpers"
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, AlertCircleIcon, Tick02Icon, LinkSquare02Icon } from "@hugeicons/core-free-icons";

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
  platform: TelegramPlatform
  inTelegram: boolean
  initData: string
  startBotUrl: string | null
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
  paymentMethod: StorefrontPaymentMethod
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

export function CheckoutModal({
  open,
  onOpenChange,
  store,
  payway,
  platform,
  inTelegram,
  initData,
  startBotUrl,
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

  const enabledMethodSet = new Set(payway.enabledMethods)
  const availableMethods: Array<{
    id: StorefrontPaymentMethod
    title: string
    subtitle: string
  }> = []

  if (enabledMethodSet.has("khqr")) {
    availableMethods.push({
      id: "khqr_direct",
      title: "KHQR",
      subtitle: "Direct Bakong KHQR scan with any local bank",
    })
  }
  if (enabledMethodSet.has("cod") && selectedRateSupportsCod) {
    availableMethods.push({
      id: "cod",
      title: "Cash on Delivery (COD)",
      subtitle: "Pay cash to the courier upon delivery",
    })
  }
  if (store.walletEnabled && enabledMethodSet.has("wallet")) {
    availableMethods.push({
      id: "wallet",
      title: "Wallet",
      subtitle: "Pay instantly using your store wallet balance",
    })
  }
  if (availableMethods.length === 0) {
    availableMethods.push({
      id: "khqr_direct",
      title: "KHQR",
      subtitle: "Direct Bakong KHQR scan with any local bank",
    })
  }

  const selectedRate =
    deliveryRates.find((rate) => rate.rateId === selectedRateId) ??
    deliveryRates[0] ??
    null
  const selectedZone =
    deliveryZones.find((zone) => zone.id === selectedZoneId) ??
    deliveryZones[0] ??
    null
  const freeShippingThreshold =
    freeShippingThresholdMinor ?? selectedZone?.freeShippingThresholdMinor ?? null
  const freeShippingProgress =
    freeShippingThreshold !== null && freeShippingThreshold > 0
      ? Math.min(
          100,
          Math.round((cartSummary.subtotalMinor / freeShippingThreshold) * 100)
        )
      : 0

  const dueTodayMinor =
    payway.allowDeposits && useDeposit ? depositDueMinor : cartSummary.totalMinor

  const paymentChildren: React.ReactElement[] =
    availableMethods.length > 1
      ? availableMethods.map((method) => {
          const selected = paymentMethod === method.id
          return (
            <Cell
              key={method.id}
              Component="button"
              type="button"
              subtitle={method.subtitle}
              after={
                <span className="flex size-4 shrink-0 items-center justify-center">
                  {selected ? (
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                  ) : null}
                </span>
              }
              className="w-full text-left"
              onClick={() => {
                triggerHaptic("selection")
                onPaymentMethodChange(method.id)
              }}
            >
              {method.title}
            </Cell>
          )
        })
      : []

  if (paymentMethod === "khqr_direct" && qrAccounts.length > 1 && onSelectQrAccountId) {
    paymentChildren.push(
      <div key="manual-qr-accounts" className="flex flex-col gap-1 py-1">
        <Caption level="1" className="px-4 pt-1">
          Select bank QR
        </Caption>
        {qrAccounts.map((qr) => {
          const selected = qr.id === selectedQrAccountId
          return (
            <Cell
              key={qr.id}
              Component="button"
              type="button"
              subtitle={`${qr.accountName}${qr.accountNumberMasked ? ` · ${qr.accountNumberMasked}` : ""} (${qr.currency})`}
              after={
                <span className="flex size-4 shrink-0 items-center justify-center">
                  {selected ? (
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                  ) : null}
                </span>
              }
              className="w-full text-left"
              onClick={() => {
                triggerHaptic("selection")
                onSelectQrAccountId(qr.id)
              }}
            >
              {qr.bankName}
            </Cell>
          )
        })}
      </div>
    )
  }

  if (paymentMethod === "wallet" && initData) {
    paymentChildren.push(
      <div
        key="wallet"
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
      >
        {walletError ? (
          <div className="flex items-center gap-2">
            <Caption level="1" className="hangbong-tma-tone-warning">
              {walletError}
            </Caption>
            <Button
              type="button"
              mode="plain"
              size="s"
              onClick={onRetryWallet}
            >
              Retry
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            <Caption level="1">Wallet balance</Caption>
            <Skeleton visible={walletLoading}>
              <Text weight="2" className="tabular-nums">
                {wallet?.balanceLabel ?? formatMoney(0, store.currency)}
              </Text>
            </Skeleton>
          </div>
        )}
      </div>
    )
  }

  if (payway.allowDeposits && cartSummary.totalMinor > 0) {
    paymentChildren.push(
      <div key="deposit-toggle" className="flex flex-col gap-2 px-4 py-3">
        <Caption level="1">Payment schedule</Caption>
        <SegmentedControl>
          <SegmentedControl.Item
            type="button"
            selected={!useDeposit}
            onClick={() => {
              triggerHaptic("selection")
              onUseDepositChange(false)
            }}
          >
            Pay full amount
          </SegmentedControl.Item>
          <SegmentedControl.Item
            type="button"
            selected={useDeposit}
            onClick={() => {
              triggerHaptic("selection")
              onUseDepositChange(true)
            }}
          >
            {`Pay ${depositPercent}% deposit now`}
          </SegmentedControl.Item>
        </SegmentedControl>
        {useDeposit ? (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <Caption level="1" className="tabular-nums">
              Due today: {formatMoney(depositDueMinor, store.currency)}
            </Caption>
            <Caption level="1" className="tabular-nums">
              Balance on delivery:{" "}
              {formatMoney(remainingBalanceMinor, store.currency)}
            </Caption>
          </div>
        ) : null}
      </div>
    )
  }

  const deliveryChildren: React.ReactElement[] = []
  if (ui.checkoutFields.phone) {
    deliveryChildren.push(
      <Input
        key="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        enterKeyHint="next"
        header="Phone number"
        aria-label="Phone number"
        placeholder="Phone number (e.g. 012 345 678)"
        value={phone}
        onChange={(event) => onPhoneChange(event.target.value)}
      />
    )
  }
  if (ui.checkoutFields.address && fulfillmentMode === "delivery") {
    if (onDeliveryLocationChange) {
      deliveryChildren.push(
        <div key="location-picker" className="px-4 py-3">
          <LocationPicker
            idPrefix="checkout-location"
            value={deliveryLocation}
            onChange={onDeliveryLocationChange}
            showDistrict
            showCommune={showCommuneField}
            showStreet
            streetPlaceholder="House #, street, or landmark"
          />
        </div>
      )
    } else {
      deliveryChildren.push(
        <Input
          key="address"
          header="Delivery address"
          aria-label="Delivery address"
          autoComplete="street-address"
          enterKeyHint="next"
          placeholder="Delivery address (Street, Sangkat, Phnom Penh)"
          value={address}
          onChange={(event) => onAddressChange(event.target.value)}
        />
      )
    }
  }
  if (ui.checkoutFields.note) {
    deliveryChildren.push(
      isNoteOpen ? (
        <Textarea
          key="note"
          header="Order note"
          aria-label="Order note"
          enterKeyHint="done"
          rows={2}
          placeholder="Optional delivery instructions"
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
        />
      ) : (
        <div key="note-toggle" className="px-4 py-2">
          <Button
            type="button"
            mode="plain"
            size="s"
            before={
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-4"
              />
            }
            onClick={() => {
              triggerHaptic("selection")
              setNoteOpen(true)
            }}
          >
            Add order note
          </Button>
        </div>
      )
    )
  }

  const singlePaymentMethod =
    availableMethods.length === 1 ? availableMethods[0] : null
  const singleQrAccount =
    paymentMethod === "khqr_direct" && qrAccounts.length === 1
      ? qrAccounts[0]
      : null

  const summaryChildren: React.ReactElement[] = [
    <Cell
      key="items"
      Component="div"
      readOnly
      after={
        <Button
          type="button"
          mode="plain"
          size="s"
          disabled={submitting}
          onClick={() => {
            triggerHaptic("selection")
            onOpenChange(false)
          }}
        >
          Edit
        </Button>
      }
    >
      {`${cartSummary.count} ${cartSummary.count === 1 ? "item" : "items"}`}
    </Cell>,
    <Cell
      key="subtotal"
      Component="div"
      readOnly
      after={
        <Text className="tabular-nums">
          {formatMoney(cartSummary.subtotalMinor, store.currency)}
        </Text>
      }
    >
      Subtotal
    </Cell>,
  ]

  if (singlePaymentMethod) {
    summaryChildren.push(
      <Cell
        key="payment-single"
        Component="div"
        readOnly
        subtitle={
          singleQrAccount
            ? `${singleQrAccount.bankName}${singleQrAccount.accountNumberMasked ? ` · ${singleQrAccount.accountNumberMasked}` : ""}`
            : undefined
        }
        after={<Text>{singlePaymentMethod.title}</Text>}
      >
        Payment
      </Cell>
    )
  }

  summaryChildren.push(
    <Cell
      key="delivery"
      Component="div"
      readOnly
      subtitle={
        fulfillmentMode === "pickup"
          ? "Store pickup"
          : selectedRate
            ? `${selectedRate.providerName} — ${selectedRate.name}`
            : selectedZone?.name ??
              (cartSummary.deliveryFeeMinor > 0 ? "Flat rate" : undefined)
      }
      after={
        courierPayableFeeMinor > 0 ? (
          <Text className="tabular-nums">
            {formatMoney(courierPayableFeeMinor, store.currency)} to courier
          </Text>
        ) : cartSummary.deliveryFeeMinor === 0 ? (
          <Badge type="number" mode="secondary" className="m-0 shrink-0">
            Free
          </Badge>
        ) : (
          <Text className="tabular-nums">
            {formatMoney(cartSummary.deliveryFeeMinor, store.currency)}
          </Text>
        )
      }
    >
      Delivery fee
    </Cell>
  )

  summaryChildren.push(
    <Cell
      key="total"
      Component="div"
      readOnly
      subtitle={
        store.currency === "USD" && khrEquivalentMinor > 0
          ? `Approx. ${khrEquivalentMinor.toLocaleString("en-US")}៛ (1 USD = ${payway.usdToKhrRate.toLocaleString("en-US")}៛)`
          : undefined
      }
      after={
        <Text weight="2" className="tabular-nums">
          {formatMoney(cartSummary.totalMinor, store.currency)}
        </Text>
      }
    >
      Total
    </Cell>
  )

  if (payway.allowDeposits && useDeposit && cartSummary.totalMinor > 0) {
    summaryChildren.push(
      <Cell
        key="deposit-due"
        Component="div"
        readOnly
        subtitle={`Remaining balance ${formatMoney(remainingBalanceMinor, store.currency)}`}
        after={
          <Text weight="2" className="tabular-nums">
            {formatMoney(depositDueMinor, store.currency)}
          </Text>
        }
      >
        {`Deposit due now (${depositPercent}%)`}
      </Cell>
    )
  }

  const freeShippingBar =
    freeShippingThreshold !== null ? (
      <div className="flex flex-col gap-1.5 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <TruckIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <Caption
              level="1"
              className={
                freeShippingRemainingMinor === 0
                  ? "hangbong-tma-tone-success tabular-nums"
                  : "tabular-nums"
              }
            >
              {freeShippingRemainingMinor === 0
                ? "Free shipping unlocked"
                : `Add ${formatMoney(freeShippingRemainingMinor ?? 0, store.currency)} more for free shipping`}
            </Caption>
          </div>
          <Caption level="1" className="tabular-nums">
            {freeShippingProgress}%
          </Caption>
        </div>
        <Progress value={freeShippingProgress} />
      </div>
    ) : null

  return (
    <Modal
      dismissible={!submitting}
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next)
      }}
      header={
        <Modal.Header
          after={
            <Modal.Close>
              <IconButton
                type="button"
                mode="plain"
                size="s"
                disabled={submitting}
                aria-label="Close checkout"
              >
                <Icon24Close />
              </IconButton>
            </Modal.Close>
          }
        >
          Confirm order
        </Modal.Header>
      }
    >
      <form
        onSubmit={onSubmit}
        className="mx-auto flex w-full max-w-lg flex-col"
      >
        <div className="hangbong-tma-sheet-scroll flex flex-col gap-4 px-4 pb-5 pt-2">
          <div className="flex flex-col gap-0.5">
            {platform !== "ios" ? (
              <Title level="3" weight="2" Component="h2">
                Confirm order
              </Title>
            ) : null}
            <Caption level="1" className="tabular-nums">
              {cartSummary.count}{" "}
              {cartSummary.count === 1 ? "item" : "items"} ·{" "}
              {formatMoney(cartSummary.totalMinor, store.currency)}
            </Caption>
          </div>

          {!initData ? (
            <Banner
              type="inline"
              before={
                <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="hangbong-tma-tone-warning size-5 shrink-0" />
              }
              header="Open inside Telegram to place an order"
              description="Send /start to the store bot in Telegram, then open the Mini App from the chat menu."
            >
              {startBotUrl ? (
                <Button
                  Component="a"
                  href={startBotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  mode="bezeled"
                  size="s"
                  after={
                    <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                  }
                >
                  Start bot in Telegram
                </Button>
              ) : null}
            </Banner>
          ) : null}

          {pickupEnabled ? (
            <Section header="Fulfillment method">
              <div className="flex flex-col gap-2 px-4 py-3">
                <SegmentedControl>
                  <SegmentedControl.Item
                    type="button"
                    selected={fulfillmentMode === "delivery"}
                    onClick={() => {
                      triggerHaptic("selection")
                      onFulfillmentModeChange("delivery")
                    }}
                  >
                    Delivery
                  </SegmentedControl.Item>
                  <SegmentedControl.Item
                    type="button"
                    selected={fulfillmentMode === "pickup"}
                    onClick={() => {
                      triggerHaptic("selection")
                      onFulfillmentModeChange("pickup")
                    }}
                  >
                    Store pickup
                  </SegmentedControl.Item>
                </SegmentedControl>
                {fulfillmentMode === "pickup" && pickupInstructions ? (
                  <Caption level="1">{pickupInstructions}</Caption>
                ) : null}
              </div>
            </Section>
          ) : null}

          {fulfillmentMode === "delivery" && deliveryRates.length > 1 ? (
            <Section header="Delivery carrier & rate">
              {deliveryRates.map((rate) => {
                const selected = rate.rateId === selectedRate?.rateId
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
                    freeShippingThresholdMinor:
                      rate.freeShippingThresholdMinor,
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
                return (
                  <Cell
                    key={rate.rateId}
                    Component="button"
                    type="button"
                    before={
                      <DeliveryProviderLogo
                        code={rate.providerCode}
                        name={rate.providerName}
                        size="md"
                      />
                    }
                    subtitle={
                      hintParts.length > 0 ? hintParts.join(" · ") : undefined
                    }
                    after={
                      <div className="flex items-center gap-2">
                        {rateQuote.freeShippingApplied ? (
                          <Badge
                            type="number"
                            mode="secondary"
                            className="m-0 shrink-0"
                          >
                            Free
                          </Badge>
                        ) : (
                          <Text className="tabular-nums">
                            {formatMoney(rate.feeMinor, rate.currency)}
                          </Text>
                        )}
                        <span className="flex size-4 shrink-0 items-center justify-center">
                          {selected ? (
                            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                          ) : null}
                        </span>
                      </div>
                    }
                    className="w-full text-left"
                    onClick={() => {
                      triggerHaptic("selection")
                      onSelectRateId(rate.rateId)
                    }}
                  >
                    {rate.providerName} — {rate.name}
                  </Cell>
                )
              })}

              {freeShippingBar}
            </Section>
          ) : fulfillmentMode === "delivery" &&
            deliveryRates.length === 1 &&
            freeShippingBar ? (
            <Section>{freeShippingBar}</Section>
          ) : fulfillmentMode === "delivery" &&
            deliveryRates.length === 0 &&
            deliveryZones.length > 1 ? (
            <Section header="Delivery zone">
              {deliveryZones.map((zone) => {
                const selected = zone.id === selectedZone?.id
                const isFreeForSubtotal =
                  zone.freeShippingThresholdMinor !== null &&
                  cartSummary.subtotalMinor >= zone.freeShippingThresholdMinor
                const thresholdHint =
                  zone.freeShippingThresholdMinor !== null
                    ? `Free over ${formatMoney(zone.freeShippingThresholdMinor, store.currency)}`
                    : "Flat rate"
                return (
                  <Cell
                    key={zone.id}
                    Component="button"
                    type="button"
                    subtitle={
                      zone.nameKm
                        ? `${zone.nameKm} · ${thresholdHint}`
                        : thresholdHint
                    }
                    after={
                      <div className="flex items-center gap-2">
                        {isFreeForSubtotal ? (
                          <Badge
                            type="number"
                            mode="secondary"
                            className="m-0 shrink-0"
                          >
                            Free
                          </Badge>
                        ) : (
                          <Text className="tabular-nums">
                            {formatMoney(zone.feeMinor, store.currency)}
                          </Text>
                        )}
                        <span className="flex size-4 shrink-0 items-center justify-center">
                          {selected ? (
                            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
                          ) : null}
                        </span>
                      </div>
                    }
                    className="w-full text-left"
                    onClick={() => {
                      triggerHaptic("selection")
                      onSelectZoneId(zone.id)
                    }}
                  >
                    {zone.name}
                  </Cell>
                )
              })}

              {selectedZone ? freeShippingBar : null}
            </Section>
          ) : fulfillmentMode === "delivery" &&
            deliveryRates.length === 0 &&
            deliveryZones.length === 1 &&
            selectedZone &&
            freeShippingBar ? (
            <Section>{freeShippingBar}</Section>
          ) : null}

          {paymentChildren.length > 0 ? (
            <Section header="Payment method">{paymentChildren}</Section>
          ) : null}

          {deliveryChildren.length > 0 ? (
            <Section header="Delivery details">{deliveryChildren}</Section>
          ) : null}

          <Section header="Summary">{summaryChildren}</Section>
        </div>

        <div className="hangbong-tma-modal-footer sticky bottom-0 flex items-center gap-2 px-4 pt-3">
          <Button
            type="button"
            mode="gray"
            size="l"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            mode="filled"
            size="l"
            stretched
            disabled={!initData || cartSummary.count === 0}
            loading={submitting}
            before={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />}
            className="tabular-nums"
          >
            {payway.allowDeposits && useDeposit
              ? `Pay deposit · ${formatMoney(dueTodayMinor, store.currency)}`
              : `Place order · ${formatMoney(dueTodayMinor, store.currency)}`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
