import * as React from "react"
import {
  RiArrowLeftLine,
  RiBankCardLine,
  RiMoonLine,
  RiPriceTag3Line,
  RiQuestionLine,
  RiSunLine,
  RiTeamLine,
  RiTruckLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { HangBongLogo, HangBongMark } from "@/components/brand/hangbong-logo"

import {
  COURIERS,
  CourierLogo,
  FAQS,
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

type ThreadId = "hangbong" | "shop" | "pricing" | "payments" | "delivery" | "team" | "questions"

type Say = string | { card: React.ReactNode }
interface Reply {
  label: string
  /** Node to say next, in this chat. */
  to?: string
  /** Another chat to open. */
  open?: ThreadId
}
interface Node {
  say: readonly Say[]
  replies: readonly Reply[]
}
interface Thread {
  id: ThreadId
  name: string
  about: string
  preview: string
  time: string
  icon?: RemixiconComponentType
  nodes: Record<string, Node>
}

const START: Reply = { label: "Open my shop" }
const watch = PRODUCTS[0]!

const planNode = (id: string, extra: string): Node => ({
  say: [extra, { card: <PlanCard id={id} /> }],
  replies: [
    { label: "Show every plan", to: "all" },
    { label: "Do you take a cut?", to: "cut" },
    { label: "Ask again", to: "start" },
  ],
})

const THREADS: readonly Thread[] = [
  {
    id: "hangbong",
    name: "HangBong",
    about: "Usually replies right away",
    preview: "I put your shop inside Telegram.",
    time: "now",
    nodes: {
      start: {
        say: [
          "Hi! I put your shop inside Telegram, right where your customers already chat.",
          "They browse, order and pay by KHQR without leaving the app. You run it all from one dashboard.",
          { card: <ShopCard /> },
          "What would you like to see?",
        ],
        replies: [
          { label: "Let me try a shop", open: "shop" },
          { label: "What does it cost?", open: "pricing" },
          { label: "How do I start?", to: "setup" },
        ],
      },
      setup: {
        say: [
          "Three steps, and you can do them on your phone:",
          { card: <SetupCard /> },
          "Then share your shop link anywhere you talk to customers.",
        ],
        replies: [
          { label: "What does it cost?", open: "pricing" },
          { label: "Who else can use it?", open: "team" },
        ],
      },
    },
  },
  {
    id: "shop",
    name: "Sala Goods",
    about: "A sample shop. You are the customer",
    preview: "Hello! Here is what's new this week.",
    time: "2 min",
    nodes: {
      start: {
        say: ["Hello! Welcome to Sala Goods. Here is what's new this week:", { card: <ProductStrip /> }],
        replies: [
          { label: "I'll take the watch", to: "pay" },
          { label: "Is it in stock?", to: "stock" },
        ],
      },
      stock: {
        say: [`Yes, ${watch.stock} left at our BKK1 branch. We hold one for 15 minutes while you pay.`],
        replies: [{ label: "I'll take the watch", to: "pay" }],
      },
      pay: {
        say: [`That's ${usd(watch.price)}, or ${khr(watch.price)}. Scan to pay:`, { card: <KhqrCard amount={watch.price} className="w-60" /> }],
        replies: [{ label: "I've paid", to: "paid" }],
      },
      paid: {
        say: [
          "Payment received, thank you! Order #1048 is being packed.",
          { card: <TrackCard /> },
        ],
        replies: [
          { label: "What did the shop see?", to: "behind" },
          { label: "Start again", to: "start" },
        ],
      },
      behind: {
        say: [
          "A paid order at the top of their dashboard, with stock already counted down. They accepted it, picked a courier, and the tracking message went out by itself.",
        ],
        replies: [
          { label: "What does it cost?", open: "pricing" },
          { label: "Start again", to: "start" },
        ],
      },
    },
  },
  {
    id: "pricing",
    name: "Pricing",
    about: "Four plans, from free",
    preview: "Free for up to 20 products.",
    time: "5 min",
    icon: RiPriceTag3Line,
    nodes: {
      start: {
        say: ["Let's find your plan. How many products do you sell?"],
        replies: [
          { label: "20 or fewer", to: "free" },
          { label: "Up to 100", to: "starter" },
          { label: "Up to 500", to: "growth" },
          { label: "More than that", to: "pro" },
        ],
      },
      free: planNode("free", "Then you can start for nothing."),
      starter: planNode("starter", "Starter fits a busy single shop."),
      growth: planNode("growth", "Growth covers that, and up to three branches."),
      pro: planNode("pro", "Pro goes up to 5,000 products and 15 branches."),
      all: {
        say: [{ card: <AllPlans /> }],
        replies: [
          { label: "Do you take a cut?", to: "cut" },
          { label: "Help me choose", to: "start" },
        ],
      },
      cut: {
        say: ["No. The price is flat, with nothing per order on any plan."],
        replies: [
          { label: "How do I get paid?", open: "payments" },
          { label: "Show every plan", to: "all" },
        ],
      },
    },
  },
  {
    id: "payments",
    name: "Getting paid",
    about: "KHQR, dollars and riel",
    preview: "Customers scan KHQR with their bank app.",
    time: "12 min",
    icon: RiBankCardLine,
    nodes: {
      start: {
        say: [
          "Each order comes with its own KHQR code. Customers scan it with the banking app they already have.",
          { card: <KhqrCard amount={18} className="w-60" /> },
        ],
        replies: [
          { label: "Riel or dollars?", to: "currency" },
          { label: "What if they don't pay?", to: "unpaid" },
        ],
      },
      currency: {
        say: ["Either. Set your prices in one, and the shop and the receipt show both."],
        replies: [
          { label: "What if they don't pay?", to: "unpaid" },
          { label: "And delivery?", open: "delivery" },
        ],
      },
      unpaid: {
        say: ["The item goes back on the shelf after 15 minutes. You can send a reminder about the cart they left."],
        replies: [
          { label: "Riel or dollars?", to: "currency" },
          { label: "And delivery?", open: "delivery" },
        ],
      },
    },
  },
  {
    id: "delivery",
    name: "Delivery",
    about: "Six Cambodian couriers",
    preview: "J&T, Vireak Buntham, GrabExpress and more.",
    time: "20 min",
    icon: RiTruckLine,
    nodes: {
      start: {
        say: ["Keep the couriers you already use:", { card: <CourierCard /> }],
        replies: [
          { label: "What does the customer get?", to: "track" },
          { label: "Can they pick it up?", to: "pickup" },
        ],
      },
      track: {
        say: ["A message like this one, in the same chat they ordered from:", { card: <TrackCard /> }],
        replies: [
          { label: "Can they pick it up?", to: "pickup" },
          { label: "Try a shop", open: "shop" },
        ],
      },
      pickup: {
        say: ["Yes. They choose a branch, and that branch sees the order."],
        replies: [
          { label: "I have several branches", open: "team" },
          { label: "Try a shop", open: "shop" },
        ],
      },
    },
  },
  {
    id: "team",
    name: "Staff and branches",
    about: "Everyone sees their own work",
    preview: "Give each person a role and a branch.",
    time: "1 h",
    icon: RiTeamLine,
    nodes: {
      start: {
        say: [
          "Give each person a role, such as manager or cashier, and the branch they work in. They see that branch and nothing else.",
          "Every branch keeps its own stock count, and you can move stock between them.",
        ],
        replies: [
          { label: "Which chat apps can we answer from?", to: "inbox" },
          { label: "Which plan has branches?", open: "pricing" },
        ],
      },
      inbox: {
        say: ["Telegram and Messenger, together in one inbox. Instagram and WhatsApp are coming soon."],
        replies: [
          { label: "Which plan has branches?", open: "pricing" },
          { label: "Try a shop", open: "shop" },
        ],
      },
    },
  },
  {
    id: "questions",
    name: "Questions",
    about: "Short answers",
    preview: "Do you take a cut of my sales? No.",
    time: "3 h",
    icon: RiQuestionLine,
    nodes: Object.fromEntries([
      ["start", { say: ["Ask away. These come up most:"], replies: FAQS.slice(0, 4).map((f, i) => ({ label: f.q, to: `q${i}` })) }],
      ...FAQS.map((f, i) => [
        `q${i}`,
        {
          say: [f.a],
          replies: [1, 2, 3].map((n) => (i + n) % FAQS.length).map((j) => ({ label: FAQS[j]!.q, to: `q${j}` })),
        },
      ]),
    ]) as Record<string, Node>,
  },
]

interface Item {
  key: number
  own: boolean
  say: Say
}
interface Log {
  items: readonly Item[]
  node: string
  typing: boolean
}

let nextKey = 1
const asItems = (say: readonly Say[], own = false): Item[] =>
  say.map((s) => ({ key: nextKey++, own, say: s }))

const OpenThread = React.createContext<(id: ThreadId) => void>(() => {})

/** Chats shown when the window is a section of a longer page. Pricing and
 * questions have sections of their own there. */
const DEMO_IDS: readonly ThreadId[] = ["shop", "hangbong", "payments", "delivery", "team"]
const DEMO_THREADS = DEMO_IDS.map((id) => THREADS.find((t) => t.id === id)!)

/** The whole page as a chat. */
export function ChatVariant({ dark, onToggleTheme }: VariantProps) {
  const leave = useLeave()
  return (
    <div className="flex h-dvh flex-col bg-accent-100 text-text-primary dark:bg-neutral-950">
      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 md:p-5 md:pb-0">
        <ChatWindow
          threads={THREADS}
          first="hangbong"
          className="md:rounded-3xl md:shadow-lg"
          intro={
            <>
              <div className="flex h-16 shrink-0 items-center justify-between px-5">
                <HangBongLogo />
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="small" iconOnly leadingIcon={dark ? RiSunLine : RiMoonLine} aria-label={dark ? "Use light mode" : "Use dark mode"} onClick={onToggleTheme} />
                  <Button variant="secondary" size="small" onClick={() => leave("sign in")}>Sign in</Button>
                </div>
              </div>
              <div className="shrink-0 px-5 pt-2 pb-5">
                <h1 className="text-title-1-semibold tracking-tight">
                  Your shop, one message away
                </h1>
                <p className="mt-2 mb-4 text-body-regular text-text-secondary">
                  HangBong puts it inside Telegram. Ask us about it the way your
                  customers will ask you.
                </p>
                <StartButton className="w-full">Open your shop free</StartButton>
              </div>
            </>
          }
        />
      </div>
      <footer className="mx-auto flex h-19 w-full max-w-7xl shrink-0 items-start justify-between bg-background-full px-5 pt-1 text-body-2-regular text-text-secondary md:bg-transparent md:px-7 md:pt-6">
        <span className="hidden sm:inline">© 2026 HangBong, Phnom Penh</span>
        <span className="hidden gap-5 sm:flex">
          <TextLink onClick={() => leave("the privacy page")}>Privacy</TextLink>
          <TextLink onClick={() => leave("the terms page")}>Terms</TextLink>
        </span>
      </footer>
    </div>
  )
}

/** The chat as a demo inside another page. It opens in the sample shop. */
export function ChatDemo({ onPricing }: { onPricing: () => void }) {
  return (
    <ChatWindow
      threads={DEMO_THREADS}
      first="shop"
      startOpen
      onElsewhere={onPricing}
      className="h-[min(680px,calc(100svh-120px))] min-h-[500px] md:min-h-[460px] rounded-3xl md:h-[min(680px,calc(100svh-300px))] ring-1 ring-white/10"
      intro={
        <p className="flex h-16 shrink-0 items-center px-5 text-headline-semibold">Chats</p>
      }
    />
  )
}

function ChatWindow({
  threads,
  first,
  startOpen = false,
  onElsewhere,
  intro,
  className,
}: {
  threads: readonly Thread[]
  first: ThreadId
  /** On a phone, start in the first chat instead of the list. */
  startOpen?: boolean
  /** Called for a chat that this window leaves out. */
  onElsewhere?: () => void
  intro: React.ReactNode
  className?: string
}) {
  const [active, setActive] = React.useState<ThreadId>(first)
  /** On a phone, the list comes first and a chat covers it. */
  const [showChat, setShowChat] = React.useState(startOpen)
  const [logs, setLogs] = React.useState<Partial<Record<ThreadId, Log>>>(() => ({
    [first]: { items: asItems(threads.find((t) => t.id === first)!.nodes.start!.say), node: "start", typing: false },
  }))
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([])
  const scroller = React.useRef<HTMLDivElement>(null)
  const last = React.useRef<HTMLDivElement>(null)
  const leave = useLeave()

  React.useEffect(() => {
    const all = timers.current
    return () => all.forEach(clearTimeout)
  }, [])

  const thread = THREADS.find((t) => t.id === active)!
  const log = logs[active]!
  const replies = thread.nodes[log.node]!.replies

  function open(id: ThreadId) {
    if (!threads.some((t) => t.id === id)) return onElsewhere?.()
    setLogs((l) =>
      l[id]
        ? l
        : { ...l, [id]: { items: asItems(THREADS.find((t) => t.id === id)!.nodes.start!.say), node: "start", typing: false } }
    )
    setActive(id)
    setShowChat(true)
  }

  function send(reply: Reply) {
    if (reply.open) return open(reply.open)
    const to = reply.to
    if (!to) return leave("sign up")
    const id = active
    setLogs((l) => ({
      ...l,
      [id]: { ...l[id]!, items: [...l[id]!.items, ...asItems([reply.label], true)], typing: true },
    }))
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
    timers.current.push(
      setTimeout(
        () =>
          setLogs((l) => ({
            ...l,
            [id]: { items: [...l[id]!.items, ...asItems(thread.nodes[to]!.say)], node: to, typing: false },
          })),
        calm ? 0 : 450
      )
    )
  }

  // A new message scrolls in. A newly opened chat starts at its top.
  const latest = `${log.items.at(-1)?.key}-${log.typing}`
  const untouched = log.items.length === thread.nodes.start!.say.length
  const seen = React.useRef({ active, latest })
  React.useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (seen.current.active !== active) {
      el.scrollTop = untouched ? 0 : el.scrollHeight
    } else if (seen.current.latest !== latest && last.current) {
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
      el.scrollTo({ top: last.current.offsetTop - 16, behavior: calm ? "auto" : "smooth" })
    }
    seen.current = { active, latest }
  }, [active, latest, untouched])

  // The last thing the visitor said stays in view with its answer below it.
  const lastOwn = log.items.map((i) => i.own).lastIndexOf(true)

  return (
    <OpenThread.Provider value={open}>
      <div className={cx("flex min-h-0 w-full overflow-hidden bg-background-full text-text-primary", className)}>
            <aside className={cx("w-full flex-col border-separator-border md:flex md:w-[360px] md:shrink-0 md:border-e", showChat ? "hidden" : "flex")}>
              {intro}
              <nav aria-label="Chats" className="scrollbar-custom min-h-0 flex-1 overflow-y-auto px-2 pb-3">
                <ul>
                  {threads.map((t) => {
                    const on = t.id === active
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          aria-current={on ? "true" : undefined}
                          onClick={() => open(t.id)}
                          className={cx(
                            "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                            on ? "md:bg-accent-600 md:text-white" : "hover:bg-background-secondary-default"
                          )}
                        >
                          <Avatar thread={t} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-body-semibold">{t.name}</span>
                              <span className={cx("text-caption-1-regular text-text-secondary", on && "md:text-white/80")}>{t.time}</span>
                            </span>
                            <span className={cx("block truncate text-body-regular text-text-secondary", on && "md:text-white/85")}>
                              {t.preview}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            </aside>

            <div className={cx("min-w-0 flex-1 flex-col md:flex", showChat ? "flex" : "hidden")}>
              <div className="flex h-16 shrink-0 items-center gap-3 border-b border-separator-border px-4 md:px-6">
                <Button className="md:hidden" variant="ghost" iconOnly leadingIcon={RiArrowLeftLine} aria-label="All chats" onClick={() => setShowChat(false)} />
                <Avatar thread={thread} small />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-body-semibold">{thread.name}</h2>
                  <p className="truncate text-body-2-regular text-text-secondary">{log.typing ? "typing…" : thread.about}</p>
                </div>
                <StartButton size="small" className="md:hidden">Open my shop</StartButton>
              </div>

              <div ref={scroller} className="chat-wall relative min-h-0 flex-1 overflow-y-auto">
                <div role="log" aria-label={`Chat with ${thread.name}`} className="mx-auto flex min-h-full max-w-2xl flex-col justify-end gap-2 px-4 py-5">
                  {log.items.map((item, i) => (
                    <div key={item.key} ref={i === lastOwn ? last : undefined} className={cx("flex", item.own && "justify-end")}>
                      <Message item={item} delay={i > lastOwn ? (i - lastOwn - 1) * 50 : 0} />
                    </div>
                  ))}
                  {log.typing ? (
                    <div className="hb-bubble flex h-10 w-fit items-center gap-1 rounded-2xl rounded-bl-xs bg-background-full px-4" aria-hidden>
                      {[0, 1, 2].map((n) => (
                        <span key={n} className="hb-dot size-1.5 rounded-full bg-text-secondary" style={{ animationDelay: `${n * 140}ms` }} />
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="shrink-0 border-t border-separator-border bg-background-full px-4 py-3">
                <div className={cx("mx-auto flex max-w-2xl flex-wrap justify-center gap-2 transition-opacity duration-150", log.typing && "pointer-events-none opacity-40")}>
                  {replies.map((r) => (
                    <Button key={r.label} variant="secondary" disabled={log.typing} onClick={() => send(r)}>
                      {r.label}
                    </Button>
                  ))}
                  <Button className="hidden md:inline-flex" disabled={log.typing} onClick={() => send(START)}>
                    {START.label}
                  </Button>
                </div>
              </div>
            </div>
      </div>
    </OpenThread.Provider>
  )
}

function Avatar({ thread, small }: { thread: Thread; small?: boolean }) {
  const size = small ? "size-9" : "size-12"
  if (thread.id === "hangbong") return <HangBongMark className={size} />
  if (thread.id === "shop")
    return <img src={photo("logo")} alt="" className={cx(size, "shrink-0 rounded-full object-cover")} />
  const Icon = thread.icon!
  return (
    <span className={cx(size, "flex shrink-0 items-center justify-center rounded-full bg-accent-100 text-accent-700")}>
      <Icon aria-hidden className={small ? "size-5" : "size-6"} />
    </span>
  )
}

function Message({ item, delay }: { item: Item; delay: number }) {
  const style = { animationDelay: `${delay}ms` }
  if (typeof item.say !== "string")
    return (
      <div className="hb-bubble max-w-full min-w-0" style={style}>
        {item.say.card}
      </div>
    )
  return (
    <div
      data-own={item.own ? "" : undefined}
      style={style}
      className={cx(
        "hb-bubble w-fit max-w-[88%] rounded-2xl px-4 py-2.5 text-headline-regular sm:max-w-[78%]",
        item.own ? "rounded-br-xs bg-accent-600 text-white" : "rounded-bl-xs bg-background-full"
      )}
    >
      {item.say}
    </div>
  )
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cx("overflow-hidden rounded-2xl bg-background-full", className)}>{children}</div>
  )
}

function ShopCard() {
  const open = React.useContext(OpenThread)
  return (
    <Card className="w-80 max-w-full">
      <div className="grid h-44 grid-cols-[1.6fr_1fr] gap-0.5">
        <img src={photo("watch")} alt="" className="size-full min-h-0 object-cover" />
        <div className="grid min-h-0 grid-rows-2 gap-0.5">
          <img src={photo("headphones")} alt="" className="size-full min-h-0 object-cover" />
          <img src={photo("serum")} alt="" className="size-full min-h-0 object-cover" />
        </div>
      </div>
      <div className="p-3">
        <p className="px-1 text-body-semibold">Sala Goods</p>
        <p className="px-1 pb-3 text-body-regular text-text-secondary">A sample shop with six products</p>
        <Button variant="secondary" className="w-full" onClick={() => open("shop")}>
          Step inside
        </Button>
      </div>
    </Card>
  )
}

function SetupCard() {
  return (
    <Card className="w-96 max-w-full px-4 py-1">
      <ol className="divide-y divide-separator-border">
        {[
          ["Create a bot", "Telegram's BotFather makes one for you."],
          ["Paste its key into HangBong", "That connects the two."],
          ["Add your products", "A photo, a price and how many you have."],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3 py-3">
            <span className="w-4 text-headline-semibold text-accent-600 tabular-nums">{i + 1}</span>
            <span>
              <span className="block text-headline-medium">{t}</span>
              <span className="block text-body-regular text-text-secondary">{d}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function ProductStrip() {
  return (
    <ul className="grid w-md max-w-full grid-cols-3 gap-2">
      {PRODUCTS.map((p) => (
        <li key={p.id} className="overflow-hidden rounded-2xl bg-background-full">
          <img src={photo(p.id)} alt="" className="aspect-square w-full object-cover" />
          <div className="px-2.5 pt-1.5 pb-2">
            <p className="truncate text-body-2-medium">{p.name}</p>
            <p className="text-body-2-regular text-text-secondary tabular-nums">{usd(p.price)}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function TrackCard() {
  return (
    <Card className="flex w-80 max-w-full items-center gap-3 p-3">
      <CourierLogo id="jnt_express" className="size-11" />
      <div>
        <p className="text-body-semibold">Order #1048 is on its way</p>
        <p className="text-body-regular text-text-secondary">J&T Express, tracking link inside</p>
      </div>
    </Card>
  )
}

function CourierCard() {
  return (
    <Card className="w-96 max-w-full p-4">
      <ul className="grid grid-cols-2 gap-x-3 gap-y-3.5">
        {COURIERS.map((c) => (
          <li key={c.id} className="flex items-center gap-2.5 text-body-medium">
            <CourierLogo id={c.id} />
            {c.name}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function PlanCard({ id }: { id: string }) {
  const [period, setPeriod] = React.useState<Period>("yearly")
  const leave = useLeave()
  const plan = PLANS.find((p) => p.id === id)!
  return (
    <Card className="w-80 max-w-full p-4">
      {plan.monthlyUsd ? <PeriodSwitch value={period} onChange={setPeriod} /> : null}
      <p className="mt-3 text-headline-medium">{plan.name}</p>
      <p className="flex items-baseline gap-1.5">
        <span className="text-display-4-semibold tabular-nums">${period === "yearly" ? plan.yearlyUsd : plan.monthlyUsd}</span>
        <span className="text-body-regular text-text-secondary">a month</span>
      </p>
      <ul className="mt-2 mb-4 space-y-1.5 text-body-regular text-text-secondary">
        {plan.features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <Button className="w-full" onClick={() => leave(`sign up on the ${plan.name} plan`)}>
        {plan.ctaLabel}
      </Button>
    </Card>
  )
}

function AllPlans() {
  const leave = useLeave()
  return (
    <Card className="w-md max-w-full px-4 py-1">
      <ul className="divide-y divide-separator-border">
        {PLANS.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-headline-medium">{p.name}</p>
              <p className="text-body-regular text-text-secondary">{p.features.slice(0, 2).join(", ")}</p>
            </div>
            <p className="shrink-0 text-headline-semibold tabular-nums">${p.monthlyUsd}</p>
            <Button size="small" variant="secondary" onClick={() => leave(`sign up on the ${p.name} plan`)}>
              Choose
            </Button>
          </li>
        ))}
      </ul>
      <p className="border-t border-separator-border py-3 text-body-regular text-text-secondary">
        Per month. Paying yearly saves 20%.
      </p>
    </Card>
  )
}
