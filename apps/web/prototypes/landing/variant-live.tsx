import * as React from "react"
import {
  RiAddLine,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckLine,
  RiMoonLine,
  RiRestartLine,
  RiSubtractLine,
  RiSunLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip, type ChipColor } from "@workspace/ui/components/base/badges/chip"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import { HangBongLogo } from "@/components/brand/hangbong-logo"

import {
  COURIERS,
  CourierLogo,
  FAQS,
  jump,
  khr,
  KhqrCard,
  PeriodSwitch,
  photo,
  PLANS,
  PRODUCTS,
  StartButton,
  TextLink,
  usd,
  useLeave,
  type Period,
  type VariantProps,
} from "./shared"

type Stage = "shop" | "cart" | "pay" | "paid" | "confirmed" | "sent"
type Cart = Record<string, number>
type Side = "customer" | "shop"

const STATUS: Record<"paid" | "confirmed" | "sent", { label: string; color: ChipColor }> = {
  paid: { label: "New, paid", color: "orange" },
  confirmed: { label: "Packing", color: "blue" },
  sent: { label: "On the way", color: "lime" },
}

const NEXT: Record<Stage, { who: Side; text: string }> = {
  shop: { who: "customer", text: "You are the customer. Add something to the cart." },
  cart: { who: "customer", text: "Check the cart, then pay." },
  pay: { who: "customer", text: "Nothing to scan here. Tap I've paid." },
  paid: { who: "shop", text: "Now you are the shop. Accept the order." },
  confirmed: { who: "shop", text: "Pick a courier and send it." },
  sent: { who: "customer", text: "Done. The customer has the tracking link." },
}

export function LiveVariant({ dark, onToggleTheme }: VariantProps) {
  const leave = useLeave()
  return (
    <div className="min-h-dvh bg-background-full text-text-primary">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <HangBongLogo />
        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          <TextLink onClick={() => jump("live-tools")}>What you get</TextLink>
          <TextLink onClick={() => jump("live-pricing")}>Pricing</TextLink>
          <TextLink onClick={() => jump("live-faq")}>Questions</TextLink>
        </nav>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="small"
            iconOnly
            leadingIcon={dark ? RiSunLine : RiMoonLine}
            aria-label={dark ? "Use light mode" : "Use dark mode"}
            onClick={onToggleTheme}
          />
          <Button
            variant="secondary"
            size="small"
            onClick={() => leave("sign in")}
          >
            Sign in
          </Button>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-end gap-5 px-4 pt-6 pb-8 sm:px-6 lg:grid-cols-[1.35fr_1fr] lg:gap-12 lg:pt-8">
          <h1 className="text-display-3-semibold tracking-tight sm:text-display-2-semibold">
            Place an order. Watch the shop receive it.
          </h1>
          <div>
            <p className="text-headline-regular text-text-secondary">
              HangBong puts your shop inside Telegram. Customers order in the
              chat, and your team handles it from one dashboard.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <StartButton>Open your shop</StartButton>
              <span className="text-body-regular text-text-secondary">
                Free for up to 20 products
              </span>
            </div>
          </div>
        </section>

        <LiveStage />
        <Tools />
        <LivePricing />

        <section id="live-faq" className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_2fr] lg:py-24">
          <h2 className="text-display-4-semibold tracking-tight">Before you ask</h2>
          <div className="border-t border-separator-border">
            {FAQS.map((item) => (
              <details key={item.q} className="group border-b border-separator-border">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 text-headline-medium outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <RiAddLine
                    aria-hidden
                    className="size-5 shrink-0 text-text-secondary transition-transform duration-150 ease-out group-open:rotate-45 motion-reduce:transition-none"
                  />
                </summary>
                <p className="max-w-xl pb-5 text-headline-regular text-text-secondary">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-accent-600 text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center">
            <h2 className="max-w-xl text-display-4-semibold tracking-tight">
              The next order could be a real one.
            </h2>
            <StartButton variant="secondary" trailingIcon={RiArrowRightLine}>
              Open your shop
            </StartButton>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 pt-8 pb-24 text-body-regular text-text-secondary sm:px-6">
        <span>© 2026 HangBong, Phnom Penh</span>
        <span className="flex gap-6">
          <TextLink onClick={() => leave("the privacy page")}>Privacy</TextLink>
          <TextLink onClick={() => leave("the terms page")}>Terms</TextLink>
          <TextLink onClick={() => leave("sign in")}>Sign in</TextLink>
        </span>
      </footer>
    </div>
  )
}

function LiveStage() {
  const [stage, setStage] = React.useState<Stage>("shop")
  const [cart, setCart] = React.useState<Cart>({})
  const [courier, setCourier] = React.useState<string>("jnt_express")
  const [side, setSide] = React.useState<Side>("customer")

  const lines = PRODUCTS.filter((p) => cart[p.id]).map((p) => ({
    ...p,
    qty: cart[p.id]!,
  }))
  const total = lines.reduce((sum, l) => sum + l.price * l.qty, 0)
  const next = NEXT[stage]

  function change(id: string, by: number) {
    setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(9, (c[id] ?? 0) + by)) }))
  }
  function restart() {
    setCart({})
    setStage("shop")
    setSide("customer")
  }

  return (
    <section aria-label="Try an order" className="bg-accent-600">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:py-6">
        <div className="mb-4 flex min-h-10 items-center justify-between gap-3 text-white">
          <p role="status" className="min-w-0 text-headline-medium">
            {next.text}
          </p>
          {stage !== "shop" ? (
            <Button variant="secondary" size="small" className="shrink-0" leadingIcon={RiRestartLine} onClick={restart}>
              Start over
            </Button>
          ) : null}
        </div>

        <div className="mb-4 flex items-center lg:hidden">
          <SegmentedControl
            aria-label="Side to show"
            selectedKeys={[side]}
            onSelectionChange={(keys) => {
              const [k] = keys
              if (k != null) setSide(k as Side)
            }}
          >
            <SegmentedControlItem id="customer">Customer's phone</SegmentedControlItem>
            <SegmentedControlItem id="shop" className="gap-1.5">
              Your dashboard
              {next.who === "shop" && side !== "shop" ? (
                <span className="size-2 rounded-full bg-orange-500" aria-label="needs you" />
              ) : null}
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        <div className="grid items-stretch gap-5 lg:grid-cols-[340px_1fr]">
          <div className={cx("lg:block", side === "customer" ? "block" : "hidden")}>
            <Phone
              stage={stage}
              cart={cart}
              lines={lines}
              total={total}
              courier={courier}
              onChange={change}
              onStage={setStage}
            />
          </div>
          <div className={cx("min-w-0 lg:block", side === "shop" ? "block" : "hidden")}>
            <Dashboard
              stage={stage}
              lines={lines}
              total={total}
              courier={courier}
              onCourier={setCourier}
              onStage={setStage}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

type Line = (typeof PRODUCTS)[number] & { qty: number }

function Phone({
  stage,
  cart,
  lines,
  total,
  courier,
  onChange,
  onStage,
}: {
  stage: Stage
  cart: Cart
  lines: Line[]
  total: number
  courier: string
  onChange: (id: string, by: number) => void
  onStage: (s: Stage) => void
}) {
  const ordered = stage === "paid" || stage === "confirmed" || stage === "sent"
  const courierName = COURIERS.find((c) => c.id === courier)!.name

  return (
    <div className="mx-auto w-full max-w-[340px] rounded-[44px] bg-neutral-950 p-2.5 shadow-xl">
      <div className="flex h-[560px] flex-col overflow-hidden rounded-[34px] bg-background-secondary-default">
        <div className="flex h-14 shrink-0 items-center gap-2.5 bg-background-full px-4">
          {stage === "cart" || stage === "pay" ? (
            <Button
              variant="ghost"
              size="small"
              iconOnly
              leadingIcon={RiArrowLeftLine}
              aria-label="Back"
              onClick={() => onStage(stage === "pay" ? "cart" : "shop")}
            />
          ) : (
            <img src={photo("logo")} alt="" className="size-8 rounded-full object-cover" />
          )}
          <div className="min-w-0">
            <p className="text-body-semibold">Sala Goods</p>
            <p className="text-caption-1-regular text-text-secondary">
              {ordered ? "Telegram chat" : "Telegram Mini App"}
            </p>
          </div>
        </div>

        {stage === "shop" ? (
          <>
            <ul className="scrollbar-custom grid flex-1 auto-rows-max grid-cols-2 content-start gap-2 overflow-y-auto p-2">
              {PRODUCTS.map((p) => {
                const qty = cart[p.id] ?? 0
                return (
                  <li key={p.id} className="overflow-hidden rounded-2xl bg-background-full">
                    <div className="relative">
                      <img src={photo(p.id)} alt="" className="aspect-[1/0.86] w-full object-cover" />
                      <Button
                        size="small"
                        iconOnly
                        variant={qty ? "primary" : "secondary"}
                        leadingIcon={qty ? RiCheckLine : RiAddLine}
                        aria-label={qty ? `Remove ${p.name}` : `Add ${p.name}`}
                        className="absolute end-2 bottom-2"
                        onClick={() => onChange(p.id, qty ? -qty : 1)}
                      />
                    </div>
                    <div className="px-2.5 pt-2 pb-2.5">
                      <p className="truncate text-body-2-medium">{p.name}</p>
                      <p className="truncate text-caption-1-regular leading-relaxed text-text-secondary" lang="km">
                        {p.km}
                      </p>
                      <p className="mt-0.5 text-body-semibold tabular-nums">{usd(p.price)}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="shrink-0 bg-background-full p-3">
              <Button className="w-full" disabled={!lines.length} onClick={() => onStage("cart")}>
                {lines.length ? `View cart, ${usd(total)}` : "Your cart is empty"}
              </Button>
            </div>
          </>
        ) : null}

        {stage === "cart" ? (
          <>
            <ul className="flex-1 space-y-2 overflow-y-auto p-2">
              {lines.map((l) => (
                <li key={l.id} className="flex items-center gap-3 rounded-2xl bg-background-full p-2">
                  <img src={photo(l.id)} alt="" className="size-14 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-2-medium">{l.name}</p>
                    <p className="text-body-2-regular text-text-secondary tabular-nums">{usd(l.price)}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="xs" variant="secondary" iconOnly leadingIcon={RiSubtractLine} aria-label={`One less ${l.name}`} onClick={() => onChange(l.id, -1)} />
                    <span className="w-4 text-center text-body-medium tabular-nums">{l.qty}</span>
                    <Button size="xs" variant="secondary" iconOnly leadingIcon={RiAddLine} aria-label={`One more ${l.name}`} onClick={() => onChange(l.id, 1)} />
                  </div>
                </li>
              ))}
              {!lines.length ? (
                <li className="p-6 text-center text-body-regular text-text-secondary">
                  Your cart is empty. Go back and pick something.
                </li>
              ) : null}
            </ul>
            <div className="shrink-0 bg-background-full p-3">
              <div className="mb-3 flex items-baseline justify-between px-1">
                <span className="text-body-regular text-text-secondary tabular-nums">{khr(total)}</span>
                <span className="text-title-3-semibold tabular-nums">{usd(total)}</span>
              </div>
              <Button className="w-full" disabled={!lines.length} onClick={() => onStage("pay")}>
                Pay with KHQR
              </Button>
            </div>
          </>
        ) : null}

        {stage === "pay" ? (
          <>
            <div className="flex flex-1 items-center justify-center p-5">
              <KhqrCard amount={total} className="w-56" />
            </div>
            <div className="shrink-0 bg-background-full p-3">
              <Button className="w-full" onClick={() => onStage("paid")}>
                I've paid
              </Button>
            </div>
          </>
        ) : null}

        {ordered ? (
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
            <ShopBubble>
              <span className="block text-body-semibold">Order #1048 received</span>
              {lines.map((l) => (
                <span key={l.id} className="flex justify-between gap-3 text-body-regular text-text-secondary">
                  <span className="min-w-0 truncate">{l.name} × {l.qty}</span>
                  <span className="tabular-nums">{usd(l.price * l.qty)}</span>
                </span>
              ))}
              <span className="mt-1 block text-body-regular">Paid {usd(total)} by KHQR. Thank you!</span>
            </ShopBubble>
            {stage !== "paid" ? <ShopBubble>We're packing your order now.</ShopBubble> : null}
            {stage === "sent" ? (
              <ShopBubble>
                <span className="flex items-center gap-2.5">
                  <CourierLogo id={courier} />
                  <span>
                    <span className="block text-body-medium">On its way with {courierName}</span>
                    <span className="block text-body-regular text-accent-600">Track order #1048</span>
                  </span>
                </span>
              </ShopBubble>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ShopBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="hb-bubble w-fit max-w-[92%] min-w-40 rounded-2xl rounded-bl-xs bg-background-full px-3.5 py-2.5 text-body-regular">
      {children}
    </div>
  )
}

const OLDER = [
  { no: "#1047", name: "Dara Sok", total: 18, status: "Packing", color: "blue" as ChipColor },
  { no: "#1046", name: "Vanna Lim", total: 61, status: "On the way", color: "lime" as ChipColor },
  { no: "#1045", name: "Sreymom Keo", total: 32, status: "Delivered", color: "neutral" as ChipColor },
  { no: "#1044", name: "Rithy Heng", total: 45, status: "Delivered", color: "neutral" as ChipColor },
  { no: "#1043", name: "Bopha Nhem", total: 30, status: "Delivered", color: "neutral" as ChipColor },
]

function Dashboard({
  stage,
  lines,
  total,
  courier,
  onCourier,
  onStage,
}: {
  stage: Stage
  lines: Line[]
  total: number
  courier: string
  onCourier: (id: string) => void
  onStage: (s: Stage) => void
}) {
  const live = stage === "paid" || stage === "confirmed" || stage === "sent" ? stage : null
  const base = 186
  return (
    <div className="flex h-full min-h-[560px] flex-col overflow-hidden rounded-3xl bg-background-full shadow-xl">
      <div className="flex items-center justify-between gap-4 border-b border-separator-border px-5 py-4">
        <div>
          <p className="text-headline-semibold">Orders</p>
          <p className="text-body-regular text-text-secondary">Sala Goods, BKK1 branch</p>
        </div>
        <div className="text-end">
          <p key={live ? "a" : "b"} className="hb-in text-headline-semibold tabular-nums">
            {usd(base + (live ? total : 0))}
          </p>
          <p className="text-body-regular text-text-secondary">Sales today</p>
        </div>
      </div>

      <ul className="px-2 py-2">
        {live ? (
          <li className="hb-in flex items-center gap-3 rounded-xl bg-accent-50 px-3 py-2.5">
            <OrderRow no="#1048" name="You" total={total} status={STATUS[live].label} color={STATUS[live].color} />
          </li>
        ) : null}
        {OLDER.map((o) => (
          <li key={o.no} className="flex items-center gap-3 px-3 py-2.5">
            <OrderRow {...o} />
          </li>
        ))}
      </ul>

      <div className="mt-auto border-t border-separator-border p-5">
        {live ? (
          <div key="detail" className="hb-in grid gap-5 sm:grid-cols-[1fr_1.15fr]">
            <div>
              <p className="text-body-semibold">Stock updated</p>
              <ul className="mt-2 space-y-1.5">
                {lines.map((l) => (
                  <li key={l.id} className="flex justify-between gap-3 text-body-regular">
                    <span className="min-w-0 truncate text-text-secondary">{l.name}</span>
                    <span className="shrink-0 tabular-nums">
                      <span className="text-text-secondary">{l.stock} →</span> {Math.max(0, l.stock - l.qty)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              {live === "paid" ? (
                <>
                  <p className="text-body-semibold">Paid by KHQR</p>
                  <p className="mt-1 mb-3 text-body-regular text-text-secondary">
                    {usd(total)}, or {khr(total)}. The customer hears back the moment you accept.
                  </p>
                  <Button onClick={() => onStage("confirmed")}>Accept order</Button>
                </>
              ) : null}
              {live === "confirmed" ? (
                <>
                  <p className="text-body-semibold">Send with</p>
                  <div role="radiogroup" aria-label="Courier" className="mt-2 mb-3 flex flex-wrap gap-2">
                    {COURIERS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={courier === c.id}
                        aria-label={c.name}
                        title={c.name}
                        onClick={() => onCourier(c.id)}
                        className={cx(
                          "rounded-xl p-1 outline-none transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                          courier === c.id ? "ring-2 ring-accent-600" : "ring-1 ring-border-button-default"
                        )}
                      >
                        <CourierLogo id={c.id} />
                      </button>
                    ))}
                  </div>
                  <Button onClick={() => onStage("sent")}>
                    Hand to {COURIERS.find((c) => c.id === courier)!.name}
                  </Button>
                </>
              ) : null}
              {live === "sent" ? (
                <>
                  <p className="text-body-semibold">Tracking link sent</p>
                  <p className="mt-1 text-body-regular text-text-secondary">
                    That was the whole job: one tap to accept, one to send.
                  </p>
                </>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="text-body-regular text-text-secondary">
            Your order will appear at the top of this list as soon as it is paid.
          </p>
        )}
      </div>
    </div>
  )
}

function OrderRow({ no, name, total, status, color }: { no: string; name: string; total: number; status: string; color: ChipColor }) {
  return (
    <>
      <span className="w-12 shrink-0 text-body-medium tabular-nums">{no}</span>
      <span className="min-w-0 flex-1 truncate text-body-regular text-text-secondary">{name}</span>
      <Chip variant="bold" color={color}>{status}</Chip>
      <span className="w-16 shrink-0 text-end text-body-medium tabular-nums">{usd(total)}</span>
    </>
  )
}

function Tools() {
  return (
    <section id="live-tools" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 lg:pt-24">
      <h2 className="max-w-2xl text-display-4-semibold tracking-tight sm:text-display-3-semibold">
        Behind that order, the rest of the shop was keeping up
      </h2>
      <div className="mt-10 divide-y divide-separator-border border-y border-separator-border">
        <ToolRow title="Every chat in one inbox" body="Answer Telegram and Messenger side by side, with the customer's past orders next to the conversation.">
          <div className="space-y-2">
            {[
              { ch: "telegram", n: "Sophea Chan", t: "Is the watch still in stock?", m: "2 min" },
              { ch: "messenger", n: "Dara Sok", t: "Please send it to Toul Kork.", m: "9 min" },
            ].map((r) => (
              <div key={r.n} className="flex items-center gap-3 rounded-2xl bg-background-secondary-default px-4 py-3">
                <img src={`img/${r.ch}.svg`} alt={r.ch} className="size-6" />
                <div className="min-w-0 flex-1">
                  <p className="text-body-medium">{r.n}</p>
                  <p className="truncate text-body-regular text-text-secondary">{r.t}</p>
                </div>
                <span className="text-body-2-regular text-text-secondary">{r.m}</span>
              </div>
            ))}
          </div>
        </ToolRow>
        <ToolRow title="One stock count per branch" body="Items are held for 15 minutes at checkout, so two people never buy the last one. Move stock between branches when one runs low.">
          <dl className="grid grid-cols-3 gap-2">
            {[["BKK1", 12], ["Toul Kork", 4], ["Siem Reap", 27]].map(([b, n]) => (
              <div key={b} className="rounded-2xl bg-background-secondary-default px-4 py-3">
                <dt className="truncate text-body-regular text-text-secondary">{b}</dt>
                <dd className="text-title-2-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        </ToolRow>
        <ToolRow title="The couriers you already use" body="Set delivery prices once. The tracking link goes back to the customer in the same chat.">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {COURIERS.map((c) => (
              <li key={c.id} className="flex items-center gap-2.5 text-body-medium">
                <CourierLogo id={c.id} />
                {c.name}
              </li>
            ))}
          </ul>
        </ToolRow>
        <ToolRow title="Reasons to come back" body="Remind people about an unpaid cart, send a new arrival to past buyers, or give points on every order.">
          <div className="flex items-end gap-3">
            <img src={photo("camera")} alt="" className="size-24 rounded-2xl object-cover" />
            <div className="max-w-xs rounded-2xl rounded-bl-xs bg-background-secondary-default px-4 py-3 text-body-regular">
              The compact camera is back in stock. Want us to hold one for you?
            </div>
          </div>
        </ToolRow>
      </div>
    </section>
  )
}

function ToolRow({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-6 py-8 md:grid-cols-2 md:gap-16">
      <div>
        <h3 className="text-title-2-semibold">{title}</h3>
        <p className="mt-2 max-w-md text-headline-regular text-text-secondary">{body}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function LivePricing() {
  const [period, setPeriod] = React.useState<Period>("yearly")
  const leave = useLeave()
  return (
    <section id="live-pricing" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6 lg:pt-24">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <h2 className="max-w-xl text-display-4-semibold tracking-tight sm:text-display-3-semibold">
          A flat price. Nothing per order.
        </h2>
        <PeriodSwitch value={period} onChange={setPeriod} />
      </div>
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan) => (
          <article key={plan.id} className="flex flex-col rounded-3xl bg-background-secondary-default p-5">
            <h3 className="text-headline-medium">{plan.name}</h3>
            <p className="mt-3 flex items-baseline gap-1.5">
              <span className="text-display-4-semibold tabular-nums">
                ${period === "yearly" ? plan.yearlyUsd : plan.monthlyUsd}
              </span>
              <span className="text-body-regular text-text-secondary">a month</span>
            </p>
            <ul className="mt-4 mb-6 space-y-2 text-body-regular text-text-secondary">
              {plan.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <Button
              className="mt-auto w-full"
              variant={plan.recommended ? "primary" : "secondary"}
              onClick={() => leave(`sign up on the ${plan.name} plan`)}
            >
              {plan.ctaLabel}
            </Button>
          </article>
        ))}
      </div>
    </section>
  )
}
