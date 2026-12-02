"use client"

import * as React from "react"
import {
  Banner,
  Button,
  Caption,
  Cell,
  IconButton,
  Input,
  Modal,
  Section,
  SegmentedControl,
  Skeleton,
  Text,
  Textarea,
  Title,
} from "@telegram-apps/telegram-ui"
import {
  AlertTriangleIcon,
  CheckIcon,
  ExternalLinkIcon,
  MinusIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"

import {
  triggerHaptic,
  useTelegramBackButton,
} from "@/components/storefront/telegram-webapp"
import type { PublicStorefrontData, WalletSummary } from "@/lib/api/storefront"
import { formatMoney } from "@/lib/hangbong-types"
import type { CartSummary, TelegramPlatform } from "@/lib/storefront-helpers"

interface CheckoutModalProps {
  open: boolean
  onOpenChange: (next: boolean) => void
  store: PublicStorefrontData["store"]
  platform: TelegramPlatform
  inTelegram: boolean
  initData: string
  startBotUrl: string | null
  cartSummary: CartSummary
  paymentMethod: "khqr_direct" | "wallet"
  onPaymentMethodChange: (method: "khqr_direct" | "wallet") => void
  wallet: WalletSummary | null
  walletLoading: boolean
  walletError: string | null
  onRetryWallet: () => void
  toppingUpAmount: number | null
  onStaticTopup: (amountMinor: number) => void
  phone: string
  onPhoneChange: (next: string) => void
  address: string
  onAddressChange: (next: string) => void
  note: string
  onNoteChange: (next: string) => void
  submitting: boolean
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
  onSubmit: (event: React.FormEvent) => void
}

export function CheckoutModal({
  open,
  onOpenChange,
  store,
  platform,
  inTelegram,
  initData,
  startBotUrl,
  cartSummary,
  paymentMethod,
  onPaymentMethodChange,
  wallet,
  walletLoading,
  walletError,
  onRetryWallet,
  toppingUpAmount,
  onStaticTopup,
  phone,
  onPhoneChange,
  address,
  onAddressChange,
  note,
  onNoteChange,
  submitting,
  onUpdateCart,
  onSubmit,
}: CheckoutModalProps) {
  const ui = store.uiConfig
  const topupOptions = store.currency === "KHR" ? [40_000, 200_000] : [1000, 5000]

  useTelegramBackButton(
    open && !submitting,
    () => onOpenChange(false),
    inTelegram
  )

  const paymentChildren: React.ReactElement[] = [
    <div key="method" className="px-4 py-3">
      <SegmentedControl>
        <SegmentedControl.Item
          type="button"
          selected={paymentMethod === "wallet"}
          onClick={() => {
            triggerHaptic("selection")
            onPaymentMethodChange("wallet")
          }}
        >
          Wallet
        </SegmentedControl.Item>
        <SegmentedControl.Item
          type="button"
          selected={paymentMethod === "khqr_direct"}
          onClick={() => {
            triggerHaptic("selection")
            onPaymentMethodChange("khqr_direct")
          }}
        >
          KHQR
        </SegmentedControl.Item>
      </SegmentedControl>
    </div>,
  ]

  if (paymentMethod === "wallet" && initData) {
    paymentChildren.push(
      <div
        key="wallet"
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
      >
        {walletError ? (
          <div className="flex items-center gap-2">
            <Caption level="1" className="text-red-emphasis">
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
            <Caption level="1" className="hangbong-tma-hint">
              Wallet balance
            </Caption>
            <Skeleton visible={walletLoading}>
              <Text weight="2" className="tabular-nums">
                {wallet?.balanceLabel ?? formatMoney(0, store.currency)}
              </Text>
            </Skeleton>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {topupOptions.map((amt) => (
            <Button
              key={amt}
              type="button"
              mode="bezeled"
              size="s"
              disabled={
                walletLoading ||
                (toppingUpAmount !== null && toppingUpAmount !== amt)
              }
              loading={toppingUpAmount === amt}
              className="tabular-nums"
              onClick={() => {
                triggerHaptic("light")
                onStaticTopup(amt)
              }}
            >
              +{formatMoney(amt, store.currency)}
            </Button>
          ))}
        </div>
      </div>
    )
  }

  const deliveryChildren: React.ReactElement[] = []
  if (ui.checkoutFields.phone) {
    deliveryChildren.push(
      <Input
        key="phone"
        type="tel"
        header="Phone number"
        aria-label="Phone number"
        placeholder="Phone number (e.g. 012 345 678)"
        value={phone}
        onChange={(event) => onPhoneChange(event.target.value)}
      />
    )
  }
  if (ui.checkoutFields.address) {
    deliveryChildren.push(
      <Input
        key="address"
        header="Delivery address"
        aria-label="Delivery address"
        placeholder="Delivery address (Street, Sangkat, Phnom Penh)"
        value={address}
        onChange={(event) => onAddressChange(event.target.value)}
      />
    )
  }
  if (ui.checkoutFields.note) {
    deliveryChildren.push(
      <Textarea
        key="note"
        header="Order note"
        aria-label="Order note"
        rows={2}
        placeholder="Order note (optional delivery instructions)"
        value={note}
        onChange={(event) => onNoteChange(event.target.value)}
      />
    )
  }

  const summaryChildren: React.ReactElement[] = [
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
  if (cartSummary.deliveryFeeMinor > 0) {
    summaryChildren.push(
      <Cell
        key="delivery"
        Component="div"
        readOnly
        after={
          <Text className="tabular-nums">
            {formatMoney(cartSummary.deliveryFeeMinor, store.currency)}
          </Text>
        }
      >
        Delivery fee
      </Cell>
    )
  }
  summaryChildren.push(
    <Cell
      key="total"
      Component="div"
      readOnly
      after={
        <Text weight="2" className="tabular-nums">
          {formatMoney(cartSummary.totalMinor, store.currency)}
        </Text>
      }
    >
      Total
    </Cell>
  )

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
                <XIcon aria-hidden="true" className="size-5" />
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
        <div className="flex flex-col gap-4 px-4 pb-5 pt-2">
          <div className="flex flex-col gap-0.5">
            {platform !== "ios" ? (
              <Title level="3" weight="2" Component="h2">
                Confirm order
              </Title>
            ) : null}
            <Caption level="1" className="hangbong-tma-hint tabular-nums">
              {cartSummary.count}{" "}
              {cartSummary.count === 1 ? "item" : "items"} ·{" "}
              {formatMoney(cartSummary.totalMinor, store.currency)}
            </Caption>
          </div>

          {!initData ? (
            <Banner
              type="inline"
              before={
                <AlertTriangleIcon
                  aria-hidden="true"
                  className="size-5 shrink-0 text-amber-emphasis"
                />
              }
              header="Open inside Telegram to place an order"
              description="Send /start to the store bot in Telegram, then open the Mini App from the chat menu."
              className="hangbong-tma-banner-warning hangbong-tma-control-radius"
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
                    <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                  }
                >
                  Start bot in Telegram
                </Button>
              ) : null}
            </Banner>
          ) : null}

          {cartSummary.items.length > 0 ? (
            <Section header="Order items">
              {cartSummary.items.map((item) => (
                <Cell
                  key={item.variantId}
                  Component="div"
                  readOnly
                  multiline
                  subtitle={
                    <span className="tabular-nums">
                      {item.variantTitle} ·{" "}
                      {formatMoney(item.priceMinor, store.currency)}
                    </span>
                  }
                  after={
                    <div className="flex items-center gap-1.5">
                      <IconButton
                        type="button"
                        mode="gray"
                        size="s"
                        disabled={submitting}
                        aria-label={`Decrease ${item.productName}`}
                        onClick={() => {
                          triggerHaptic("light")
                          onUpdateCart(item.variantId, -1, item.availableQty)
                        }}
                      >
                        <MinusIcon aria-hidden="true" className="size-3.5" />
                      </IconButton>
                      <Text
                        weight="2"
                        className="min-w-5 text-center tabular-nums"
                      >
                        {item.qty}
                      </Text>
                      <IconButton
                        type="button"
                        mode="bezeled"
                        size="s"
                        disabled={submitting || item.qty >= item.availableQty}
                        aria-label={`Increase ${item.productName}`}
                        onClick={() => {
                          triggerHaptic("light")
                          onUpdateCart(item.variantId, 1, item.availableQty)
                        }}
                      >
                        <PlusIcon aria-hidden="true" className="size-3.5" />
                      </IconButton>
                    </div>
                  }
                >
                  {item.productName}
                </Cell>
              ))}
            </Section>
          ) : null}

          {store.walletEnabled ? (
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
            disabled={
              !initData ||
              toppingUpAmount !== null ||
              cartSummary.count === 0
            }
            loading={submitting}
            before={<CheckIcon aria-hidden="true" className="size-4" />}
            className="tabular-nums"
          >
            Place order · {formatMoney(cartSummary.totalMinor, store.currency)}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
