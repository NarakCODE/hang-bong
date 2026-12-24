import * as React from "react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import { LANDING_COPY } from "@/components/marketing/landing-copy"

import { QR_PATH, QR_SIZE } from "./qr"

export interface Product {
  id: string
  name: string
  km: string
  price: number
  stock: number
}

/** A made-up shop. Its photos come from the demo shop in the first video. */
export const PRODUCTS: readonly Product[] = [
  { id: "watch", name: "Leather strap watch", km: "នាឡិកាដៃ", price: 45, stock: 12 },
  { id: "headphones", name: "Studio headphones", km: "កាសស្តាប់ត្រចៀក", price: 39, stock: 24 },
  { id: "camera", name: "Compact camera", km: "កាមេរ៉ា", price: 129, stock: 5 },
  { id: "cardholder", name: "Card holder", km: "កាបូបកាត", price: 18, stock: 31 },
  { id: "serum", name: "Amber face serum", km: "សេរ៉ូមលាបមុខ", price: 16, stock: 18 },
  { id: "cream", name: "Daily face cream", km: "ក្រែមលាបមុខ", price: 14, stock: 9 },
]

export const COURIERS = [
  { id: "jnt_express", name: "J&T Express" },
  { id: "vireak_buntham", name: "Vireak Buntham" },
  { id: "grab_express", name: "GrabExpress" },
  { id: "ce_express", name: "CE Express" },
  { id: "kerry_express", name: "Kerry Express" },
  { id: "cambodia_post", name: "Cambodia Post" },
] as const

export const PLANS = LANDING_COPY.en.pricing.tiers

export const FAQS = [
  {
    q: "Do you take a cut of my sales?",
    a: "No. You pay a flat monthly or yearly price and nothing per order. The Free plan costs nothing at all.",
  },
  {
    q: "Which chat apps can I connect?",
    a: "Telegram and Messenger today. Both land in the same inbox. Instagram and WhatsApp are coming soon.",
  },
  {
    q: "Can I show prices in riel and dollars?",
    a: "Yes. Set prices in either currency and show both totals in the shop and on receipts.",
  },
  {
    q: "What stops two people buying the last one?",
    a: "Stock is held for 15 minutes when someone checks out. If they don't pay, it goes back on the shelf by itself.",
  },
  {
    q: "Can my staff see only their own branch?",
    a: "Yes. Give each person a role, such as manager or cashier, and choose the branch they work in.",
  },
  {
    q: "What do I need to start?",
    a: "A Telegram account and a few product photos. You create a bot in Telegram, paste its key into HangBong and add your products.",
  },
] as const

export const photo = (id: string) => `img/${id}.jpg`
export const usd = (n: number) => `$${n.toFixed(2)}`
export const khr = (n: number) => `${(n * 4100).toLocaleString("en-US")} riel`

/** Links that leave the landing page. The prototype says where they go. */
export const LeaveContext = React.createContext<(where: string) => void>(
  () => {}
)
export const useLeave = () => React.useContext(LeaveContext)

export interface VariantProps {
  dark: boolean
  onToggleTheme: () => void
}

export function jump(id: string) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" })
}

/** A plain text link in a header or footer. */
export function TextLink({
  className,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cx(
        "rounded-sm text-body-regular text-text-secondary outline-none transition-colors duration-150 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        className
      )}
      {...props}
    />
  )
}

export type Period = "monthly" | "yearly"

export function PeriodSwitch({
  value,
  onChange,
}: {
  value: Period
  onChange: (next: Period) => void
}) {
  return (
    <SegmentedControl
      aria-label="Billing period"
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [next] = keys
        if (next != null) onChange(next as Period)
      }}
    >
      <SegmentedControlItem id="monthly">Monthly</SegmentedControlItem>
      <SegmentedControlItem id="yearly">Yearly, save 20%</SegmentedControlItem>
    </SegmentedControl>
  )
}

/** KHQR stays dark on white in both themes, so phones can scan it. */
export function KhqrCard({
  amount,
  className,
}: {
  amount: number
  className?: string
}) {
  return (
    <div
      className={cx(
        "overflow-hidden rounded-2xl bg-white text-neutral-950 shadow-md",
        className
      )}
    >
      <div className="flex items-center justify-between bg-[#e1232e] px-4 py-2 text-white">
        <span className="text-body-semibold">KHQR</span>
        <span className="text-caption-1-medium">Demo</span>
      </div>
      <div className="px-4 pt-3">
        <p className="text-caption-1-medium text-neutral-600">Sala Goods</p>
        <p className="text-title-3-semibold tabular-nums">{usd(amount)}</p>
      </div>
      <svg
        viewBox={`0 0 ${QR_SIZE} ${QR_SIZE}`}
        className="mx-auto block w-full p-4"
        shapeRendering="crispEdges"
        role="img"
        aria-label="Demo KHQR code"
      >
        <path d={QR_PATH} fill="#0a0a0a" />
      </svg>
    </div>
  )
}

export function CourierLogo({ id, className }: { id: string; className?: string }) {
  return (
    <img
      src={`couriers/${id}.png`}
      alt=""
      className={cx("size-8 shrink-0 rounded-lg bg-white object-contain", className)}
    />
  )
}

export function StartButton({
  children = "Open your shop",
  ...props
}: Partial<React.ComponentProps<typeof Button>>) {
  const leave = useLeave()
  return (
    <Button onClick={() => leave("sign up")} {...props}>
      {children}
    </Button>
  )
}
