"use client"

import * as React from "react"
import { DEFAULT_USD_TO_KHR_RATE } from "@hangbong/contracts"
import { CheckIcon } from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { generateQrMatrix } from "@/lib/qr-svg"
import {
  PLAN_CATALOG,
  type BillingCycle,
  type PlanQuotaDefinition,
  type SubscriptionPlanId,
} from "@/lib/static-mvp-helpers"
import { useStaticMvp } from "@/lib/static-mvp-store"
import { cn } from "@/lib/utils"

type PaywayMethodOption = "ABA PayWay KHQR" | "ABA PAY app" | "Card"

const PAYWAY_METHODS: ReadonlyArray<{
  value: PaywayMethodOption
  label: string
  hint: string
}> = [
  {
    value: "ABA PayWay KHQR",
    label: "ABA PayWay KHQR",
    hint: "Scan with ABA Mobile or any Bakong-enabled Cambodian banking app.",
  },
  {
    value: "ABA PAY app",
    label: "ABA PAY app",
    hint: "Approve instant subscription payment via ABA Mobile deeplink.",
  },
  {
    value: "Card",
    label: "Card (Visa / Mastercard)",
    hint: "Pay with domestic or international Visa, Mastercard, or UnionPay.",
  },
]

const SUBSCRIPTION_STATUS_META: Record<
  "active" | "trialing" | "past_due",
  { label: string; type: BadgeType }
> = {
  active: { label: "Active", type: "green" },
  trialing: { label: "Trialing", type: "blue" },
  past_due: { label: "Past due", type: "red" },
}

function formatUsdMinor(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`
}

function formatKhrEquivalent(usdMinor: number): string {
  const riels = Math.round((usdMinor / 100) * DEFAULT_USD_TO_KHR_RATE)
  return `${riels.toLocaleString("en-US")}៛`
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function planNameById(id: SubscriptionPlanId): string {
  return PLAN_CATALOG.find((plan) => plan.id === id)?.name ?? id
}

export default function BillingPage() {
  const { staff, products, activeStore, locale } = useHangBong()
  const { subscription, activePlanDef, branches, upgradeSubscriptionPlan } =
    useStaticMvp()

  const [selectedCycle, setSelectedCycle] = React.useState<BillingCycle>(
    subscription.billingCycle
  )
  const [checkoutOpen, setCheckoutOpen] = React.useState(false)
  const [checkoutPlan, setCheckoutPlan] =
    React.useState<PlanQuotaDefinition | null>(null)
  const [paymentMethod, setPaymentMethod] =
    React.useState<PaywayMethodOption>("ABA PayWay KHQR")

  const statusMeta = SUBSCRIPTION_STATUS_META[subscription.status]

  const activePriceMinor =
    subscription.billingCycle === "yearly"
      ? activePlanDef.yearlyPriceMinor
      : activePlanDef.monthlyPriceMinor

  const quotaMeters = [
    {
      label: "Stores & branches",
      used: branches.length,
      limit: activePlanDef.maxStores,
      valueText: `${branches.length} / ${activePlanDef.maxStores}`,
      pct: Math.min(
        100,
        Math.round((branches.length / activePlanDef.maxStores) * 100)
      ),
    },
    {
      label: "Staff seats",
      used: staff.length,
      limit: activePlanDef.maxStaffPerStore,
      valueText: `${staff.length} / ${activePlanDef.maxStaffPerStore}`,
      pct: Math.min(
        100,
        Math.round((staff.length / activePlanDef.maxStaffPerStore) * 100)
      ),
    },
    {
      label: "Products per store",
      used: products.length,
      limit: activePlanDef.maxProductsPerStore,
      valueText: `${products.length} / ${activePlanDef.maxProductsPerStore}`,
      pct: Math.min(
        100,
        Math.round((products.length / activePlanDef.maxProductsPerStore) * 100)
      ),
    },
    {
      label: "Monthly broadcasts",
      used: subscription.broadcastsUsedThisMonth,
      limit: activePlanDef.maxBroadcastsPerMonth,
      valueText: `${subscription.broadcastsUsedThisMonth} / ${activePlanDef.maxBroadcastsPerMonth}`,
      pct: Math.min(
        100,
        Math.round(
          (subscription.broadcastsUsedThisMonth /
            activePlanDef.maxBroadcastsPerMonth) *
            100
        )
      ),
    },
  ]

  const checkoutAmountMinor = checkoutPlan
    ? selectedCycle === "yearly"
      ? checkoutPlan.yearlyPriceMinor
      : checkoutPlan.monthlyPriceMinor
    : 0

  const qrMatrix = React.useMemo(() => {
    if (!checkoutPlan) return null
    const payload = `00020101021229400012kh.com.ababank0118HANGBONG_${checkoutPlan.id.toUpperCase()}53038405405${(checkoutAmountMinor / 100).toFixed(2)}5802KH5912HangBong SaaS6010Phnom Penh62140110${activeStore.slug.slice(0, 10) || "store"}6304A1B2`
    return generateQrMatrix(payload)
  }, [checkoutPlan, checkoutAmountMinor, activeStore.slug])

  const openCheckoutDialog = (plan: PlanQuotaDefinition) => {
    setCheckoutPlan(plan)
    setPaymentMethod("ABA PayWay KHQR")
    setCheckoutOpen(true)
  }

  const handleConfirmPayment = () => {
    if (!checkoutPlan) return
    upgradeSubscriptionPlan(checkoutPlan.id, selectedCycle, paymentMethod)
    toast.success({
      heading: "Subscription updated",
      description: `${checkoutPlan.name} (${selectedCycle}) paid via ${paymentMethod}.`,
    })
    setCheckoutOpen(false)
  }

  const primaryUpgradePlanId: SubscriptionPlanId | null =
    subscription.plan === "starter"
      ? "pro"
      : subscription.plan === "pro"
        ? "multi_branch"
        : null

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-1">
          <h1
            className={cn(
              "text-title-mini-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km"
              ? "គម្រោងសេវា និងការទូទាត់"
              : "Subscription & billing"}
          </h1>
          <p className="text-body-mini-regular text-text-secondary tabular-nums">
            Exchange rate: 1 USD ={" "}
            {DEFAULT_USD_TO_KHR_RATE.toLocaleString("en-US")}៛ (ABA PayWay)
          </p>
        </div>

        {/* Current Plan & Plan Quota Meters */}
        <Card className="shadow-none border border-border-gray flex flex-col gap-5 p-4 md:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <h2 className="text-title-mini-medium text-text-primary">
                  {activePlanDef.name} plan
                </h2>
                <Badge
                  title={statusMeta.label}
                  type={statusMeta.type}
                  size="small"
                />
              </div>
              <p className="max-w-prose text-body-small-regular text-text-secondary">
                {activePlanDef.tagline}
              </p>
            </div>

            <div className="flex flex-col items-start gap-0.5 sm:items-end tabular-nums">
              <span className="text-title-small-medium text-text-primary">
                {formatUsdMinor(activePriceMinor)}
                <span className="text-body-mini-regular text-text-tertiary">
                  /{subscription.billingCycle === "yearly" ? "yr" : "mo"}
                </span>
              </span>
              <span className="text-body-mini-regular text-text-tertiary">
                ≈ {formatKhrEquivalent(activePriceMinor)} · Renews{" "}
                {formatDate(subscription.currentPeriodEnd)}
              </span>
            </div>
          </div>

          <Separator />

          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-body-regular-medium text-text-primary">
                Plan quota meters
              </h3>
              <span className="text-body-mini-regular text-text-secondary tabular-nums">
                Inbox retention: {activePlanDef.inboxRetentionDays} days
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {quotaMeters.map((meter) => {
                const isFull = meter.used >= meter.limit
                const isNear = !isFull && meter.pct >= 80
                return (
                  <div key={meter.label} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-body-mini-medium text-text-secondary">
                        {meter.label}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-body-mini-medium tabular-nums",
                          isFull
                            ? "text-red-emphasis"
                            : isNear
                              ? "text-amber-emphasis"
                              : "text-text-primary"
                        )}
                      >
                        {meter.valueText}
                      </span>
                    </div>
                    <LinearProgress
                      value={meter.pct}
                      size="sm"
                      fill={
                        isFull
                          ? "bg-fill-red"
                          : isNear
                            ? "bg-fill-amber"
                            : "bg-fill-primary"
                      }
                      label={meter.label}
                    />
                  </div>
                )
              })}

              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-body-mini-medium text-text-secondary">
                    Inbox retention
                  </span>
                  <span className="shrink-0 text-body-mini-medium text-text-primary tabular-nums">
                    {activePlanDef.inboxRetentionDays} days
                  </span>
                </div>
                <LinearProgress
                  value={Math.min(
                    100,
                    Math.round((activePlanDef.inboxRetentionDays / 365) * 100)
                  )}
                  size="sm"
                  fill="bg-fill-cyan"
                  label="Inbox retention policy"
                />
              </div>
            </div>
          </div>
        </Card>

        {/* Plan Comparison Cards */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-body-regular-medium text-text-primary">
              Available plans
            </h2>

            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="Select billing cycle"
                className="min-w-44 justify-between"
              >
                {selectedCycle === "yearly"
                  ? "Yearly (Save 20%)"
                  : "Monthly"}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={200}>
                <Dropdown.RadioGroup
                  value={selectedCycle}
                  onValueChange={(next) =>
                    setSelectedCycle(next as BillingCycle)
                  }
                >
                  <Dropdown.RadioItem value="monthly">
                    Monthly
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="yearly">
                    Yearly (Save 20%)
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {PLAN_CATALOG.map((plan) => {
              const isCurrentPlan = plan.id === subscription.plan
              const isSamePlanAndCycle =
                isCurrentPlan && selectedCycle === subscription.billingCycle
              const priceMinor =
                selectedCycle === "yearly"
                  ? plan.yearlyPriceMinor
                  : plan.monthlyPriceMinor
              const isPrimaryAction = plan.id === primaryUpgradePlanId

              return (
                <Card
                  key={plan.id}
                  className={cn(
                    "shadow-none flex flex-col justify-between gap-4 border p-5",
                    isCurrentPlan ? "border-blue-border" : "border-border-gray"
                  )}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-body-regular-medium text-text-primary">
                        {plan.name}
                      </h3>
                      {isCurrentPlan ? (
                        <Badge
                          title="Current plan"
                          type="blue"
                          size="small"
                        />
                      ) : null}
                    </div>

                    <p className="text-body-small-regular text-text-secondary">
                      {plan.tagline}
                    </p>

                    <div className="flex flex-col gap-0.5 tabular-nums">
                      <div className="flex items-baseline gap-1">
                        <span className="text-title-small-medium text-text-primary">
                          {formatUsdMinor(priceMinor)}
                        </span>
                        <span className="text-body-mini-regular text-text-tertiary">
                          /{selectedCycle === "yearly" ? "year" : "month"}
                        </span>
                      </div>
                      <span className="text-body-mini-regular text-text-tertiary">
                        ≈ {formatKhrEquivalent(priceMinor)}
                      </span>
                    </div>

                    <Separator />

                    <ul className="flex flex-col gap-2">
                      {plan.features.map((feature) => (
                        <li
                          key={feature}
                          className="flex items-start gap-2 text-body-small-regular text-text-primary"
                        >
                          <CheckIcon
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-blue-base"
                          />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Button
                    type="button"
                    mode={isPrimaryAction ? "primary" : "secondary"}
                    className="w-full"
                    disabled={isSamePlanAndCycle}
                    onClick={() => openCheckoutDialog(plan)}
                  >
                    {isSamePlanAndCycle
                      ? "Current plan"
                      : isCurrentPlan
                        ? `Switch to ${selectedCycle}`
                        : `Switch to ${plan.name}`}
                  </Button>
                </Card>
              )
            })}
          </div>
        </div>

        {/* Billing & Invoice History */}
        <Card className="shadow-none border border-border-gray flex flex-col gap-4 p-4 md:p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-body-regular-medium text-text-primary">
              Billing & invoice history
            </h2>
            <span className="text-body-mini-regular text-text-secondary tabular-nums">
              {subscription.invoices.length}{" "}
              {subscription.invoices.length === 1 ? "invoice" : "invoices"}
            </span>
          </div>

          {subscription.invoices.length === 0 ? (
            <EmptyState
              size="inline"
              icon="wallet-content"
              title="No invoices yet"
              description="Paid subscription invoices from ABA PayWay appear here."
            />
          ) : (
            <>
              <div className="divide-y divide-border-gray sm:hidden">
                {subscription.invoices.map((invoice) => (
                  <div
                    key={invoice.id}
                    className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-body-small-medium text-text-primary tabular-nums">
                        {invoice.invoiceNumber}
                      </span>
                      <Badge
                        title={invoice.status === "paid" ? "Paid" : "Pending"}
                        type={invoice.status === "paid" ? "green" : "amber"}
                        size="small"
                      />
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-body-small-regular">
                      <span className="text-text-primary">
                        {planNameById(invoice.plan)} ({invoice.billingCycle})
                      </span>
                      <span className="font-medium text-text-primary tabular-nums">
                        {formatUsdMinor(invoice.amountMinor)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-body-mini-regular text-text-tertiary tabular-nums">
                      <span>{invoice.paymentMethod}</span>
                      <span>{formatDate(invoice.issuedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full table-fixed border-collapse text-left">
                  <thead>
                    <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                      <th className="w-[16%] px-3 py-2 font-medium">
                        Invoice #
                      </th>
                      <th className="w-[17%] px-3 py-2 font-medium">
                        Plan & cycle
                      </th>
                      <th className="w-[19%] px-3 py-2 font-medium">Method</th>
                      <th className="w-[16%] px-3 py-2 font-medium">Tran ID</th>
                      <th className="w-[12%] px-3 py-2 font-medium">Date</th>
                      <th className="w-[10%] px-3 py-2 text-right font-medium">
                        Amount
                      </th>
                      <th className="w-[10%] px-3 py-2 text-right font-medium">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-gray">
                    {subscription.invoices.map((invoice) => (
                      <tr
                        key={invoice.id}
                        className="transition-none hover:bg-control-hover/40"
                      >
                        <td className="px-3 py-2.5 font-mono text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {invoice.invoiceNumber}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="block truncate text-body-small-regular text-text-primary">
                            {planNameById(invoice.plan)} ({invoice.billingCycle}
                            )
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="block truncate text-body-small-regular text-text-secondary">
                            {invoice.paymentMethod}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                          <span className="block truncate">{invoice.tranId}</span>
                        </td>
                        <td className="px-3 py-2.5 text-body-mini-regular whitespace-nowrap text-text-secondary tabular-nums">
                          {formatDate(invoice.issuedAt)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {formatUsdMinor(invoice.amountMinor)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <Badge
                            title={
                              invoice.status === "paid" ? "Paid" : "Pending"
                            }
                            type={invoice.status === "paid" ? "green" : "amber"}
                            size="small"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Self-Serve ABA PayWay Checkout Dialog */}
      <Dialog open={checkoutOpen} onOpenChange={setCheckoutOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>ABA PayWay plan checkout</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Complete payment to activate{" "}
              {checkoutPlan?.name ?? "selected"} ({selectedCycle}) immediately.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between rounded-lg bg-bg-secondary px-3.5 py-3 tabular-nums">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-medium text-text-primary">
                    {checkoutPlan?.name} plan ({selectedCycle})
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary">
                    1 USD = {DEFAULT_USD_TO_KHR_RATE.toLocaleString("en-US")}៛
                  </span>
                </div>
                <div className="flex flex-col items-end gap-0.5">
                  <span className="text-title-mini-medium text-text-primary">
                    {formatUsdMinor(checkoutAmountMinor)}
                  </span>
                  <span className="text-body-mini-regular text-text-secondary">
                    ≈ {formatKhrEquivalent(checkoutAmountMinor)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Payment method
                </span>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    fullSizeAndButtonWithChevronToTheRight
                    className="w-full"
                  >
                    {PAYWAY_METHODS.find((m) => m.value === paymentMethod)
                      ?.label ?? paymentMethod}
                  </Dropdown.Trigger>
                  <Dropdown.Content fullWidth align="start">
                    <Dropdown.RadioGroup
                      value={paymentMethod}
                      onValueChange={(next) =>
                        setPaymentMethod(next as PaywayMethodOption)
                      }
                    >
                      {PAYWAY_METHODS.map((item) => (
                        <Dropdown.RadioItem key={item.value} value={item.value}>
                          {item.label}
                        </Dropdown.RadioItem>
                      ))}
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
                <p className="text-body-mini-regular text-text-secondary">
                  {PAYWAY_METHODS.find((m) => m.value === paymentMethod)?.hint}
                </p>
              </div>

              {qrMatrix ? (
                <div className="flex flex-col items-center gap-2.5 rounded-xl bg-bg-secondary p-4">
                  <div className="flex w-full max-w-52 flex-col overflow-hidden rounded-lg bg-text-white text-text-black">
                    <div className="flex items-center justify-between bg-red-emphasis px-3 py-1.5 text-body-mini-medium text-text-white dark:text-text-black">
                      <span>KHQR</span>
                      <span>ABA PayWay</span>
                    </div>
                    <div className="flex flex-col items-center gap-2 p-3">
                      <svg
                        viewBox={`-2 -2 ${qrMatrix.size + 4} ${qrMatrix.size + 4}`}
                        role="img"
                        aria-label={`ABA PayWay KHQR for ${checkoutPlan?.name ?? "plan"}`}
                        className="size-40 bg-text-white text-text-black"
                      >
                        {qrMatrix.modules.map((dark, idx) => {
                          if (!dark) return null
                          const x = idx % qrMatrix.size
                          const y = Math.floor(idx / qrMatrix.size)
                          return (
                            <rect
                              key={idx}
                              x={x}
                              y={y}
                              width={1}
                              height={1}
                              fill="currentColor"
                            />
                          )
                        })}
                      </svg>
                      <div className="flex flex-col items-center tabular-nums">
                        <span className="text-body-small-medium text-text-black">
                          {formatUsdMinor(checkoutAmountMinor)}
                        </span>
                        <span className="text-body-micro-regular text-text-black opacity-75">
                          {formatKhrEquivalent(checkoutAmountMinor)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-body-mini-regular text-text-secondary">
                    Scan with ABA Mobile or any KHQR banking app
                  </span>
                </div>
              ) : null}
            </div>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setCheckoutOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              mode="primary"
              onClick={handleConfirmPayment}
            >
              Confirm PayWay payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
