import * as React from "react"
import { RiAddLine, RiArrowRightLine, RiCheckLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { HangBongLogo } from "@/components/brand/hangbong-logo"

import {
  COURIERS,
  CourierLogo,
  FAQS,
  jump,
  khr,
  PeriodSwitch,
  photo,
  PLANS,
  StartButton,
  TextLink,
  useLeave,
  type Period,
  type VariantProps,
} from "./shared"
import { ChatDemo } from "./variant-chat"

const CHAPTERS = [
  {
    id: "city",
    time: "8:40 pm",
    title: "Someone finds you in Telegram",
    body: "They tap your link on the way home. Your shop opens inside the chat, with photos, prices and what is left in stock. There is no app to install.",
    pos: "70% 50%",
    piece: <PieceShop />,
  },
  {
    id: "khqr",
    time: "8:43 pm",
    title: "They order and pay by KHQR",
    body: "The total shows in dollars and riel. They scan with their own banking app, and HangBong takes no cut of the sale.",
    pos: "50% 60%",
    piece: <PiecePaid />,
  },
  {
    id: "packing",
    time: "7:30 am",
    title: "You wake up to a packing list",
    body: "Every night order is waiting, already checked against your stock. Tick off each one and the customer hears from you in the same chat.",
    pos: "50% 80%",
    piece: <PiecePack />,
  },
  {
    id: "parcels",
    time: "9:15 am",
    title: "The courier takes it from here",
    body: "Choose J&T, Vireak Buntham, GrabExpress or another courier you already use. The tracking link goes out by itself.",
    pos: "50% 50%",
    piece: <PieceCourier />,
  },
] as const

/** Always dark: the photographs set the light, in either theme. */
export function EveningVariant(_: VariantProps) {
  return <Evening />
}

/** Evening, with the chat as its demo, right after the story. */
export function MergedVariant(_: VariantProps) {
  return <Evening demo />
}

function Evening({ demo = false }: { demo?: boolean }) {
  const leave = useLeave()
  return (
    <div className="dark min-h-dvh bg-neutral-950 text-white [color-scheme:dark]">
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">
          <HangBongLogo />
          <div className="flex items-center gap-6">
            {demo ? (
              <TextLink className="hidden text-white/80 hover:text-white sm:block" onClick={() => jump("eve-demo")}>
                Try it
              </TextLink>
            ) : null}
            <TextLink className="hidden text-white/80 hover:text-white sm:block" onClick={() => jump("eve-pricing")}>
              Pricing
            </TextLink>
            <TextLink className="hidden text-white/80 hover:text-white sm:block" onClick={() => jump("eve-faq")}>
              Questions
            </TextLink>
            <TextLink className="text-white/80 hover:text-white" onClick={() => leave("sign in")}>
              Sign in
            </TextLink>
          </div>
        </div>
      </header>

      <main>
        <section className="relative flex min-h-[max(100svh,640px)] items-end overflow-hidden">
          <img
            src={photo("shophouse")}
            alt="A Cambodian shophouse at dusk with its lights on"
            className="absolute inset-0 size-full object-cover object-[50%_60%] md:object-[50%_72%]"
          />
          <div aria-hidden className="absolute inset-0 bg-linear-to-t from-neutral-950 via-neutral-950/65 via-45% md:via-neutral-950/40 to-neutral-950/30" />
          <div className="relative mx-auto grid w-full max-w-7xl items-end gap-6 px-5 pb-28 sm:px-8 md:grid-cols-[1.6fr_1fr] md:gap-16 md:pb-24">
            <h1 className="hb-in text-[clamp(2.75rem,7vw,5.75rem)] leading-[1.02] font-medium tracking-[-0.035em]">
              Closed at six. Still selling at nine.
            </h1>
            <div className="hb-in" style={{ "--d": "60ms" } as React.CSSProperties}>
              <p className="text-headline-regular text-white/85">
                HangBong keeps your shop open inside Telegram. Customers browse,
                order and pay by KHQR, and you pack in the morning.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-5">
                <StartButton trailingIcon={RiArrowRightLine}>Open your shop</StartButton>
                <TextLink className="text-white/85 hover:text-white" onClick={() => jump(demo ? "eve-demo" : "eve-story")}>
                  {demo ? "Try a sample shop" : "Follow one order"}
                </TextLink>
              </div>
            </div>
          </div>
        </section>

        <Story />

        {demo ? (
          <section id="eve-demo" className="-scroll-mt-8 lg:-scroll-mt-20 mx-auto max-w-7xl px-3 pt-16 sm:px-8 lg:pt-28">
            <div className="grid items-end gap-4 px-2 sm:px-0 md:grid-cols-[1.25fr_1fr] md:gap-16">
              <h2 className="text-[clamp(2rem,4.5vw,3.5rem)] leading-tight font-medium tracking-[-0.03em]">
                Now you be the customer
              </h2>
              <p className="text-headline-regular text-white/75">
                This is Sala Goods, the shop from that evening. Buy the watch, or
                open another chat and ask how it all works.
              </p>
            </div>
            <div className="mt-8 lg:mt-10">
              <ChatDemo onPricing={() => jump("eve-pricing")} />
            </div>
          </section>
        ) : null}

        <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:py-36">
          <h2 className="text-[clamp(2rem,4.5vw,3.5rem)] leading-tight font-medium tracking-[-0.03em]">
            One quiet place for the whole shop
          </h2>
          <ul className="mt-8 grid gap-x-16 gap-y-4 text-title-3-medium text-white/85 md:grid-cols-2">
            <li>Telegram and Messenger in one inbox</li>
            <li>A stock count for every branch</li>
            <li>Staff who see only their own work</li>
            <li>Coupons, points and cart reminders</li>
          </ul>
          <ul className="mt-12 flex flex-wrap gap-x-8 gap-y-5 border-t border-white/15 pt-8">
            {COURIERS.map((c) => (
              <li key={c.id} className="flex items-center gap-3 text-body-medium text-white/85">
                <CourierLogo id={c.id} />
                {c.name}
              </li>
            ))}
          </ul>
        </section>

        <EveningPricing />

        <section id="eve-faq" className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:py-36">
          <h2 className="text-[clamp(2rem,4.5vw,3.5rem)] leading-tight font-medium tracking-[-0.03em]">
            Questions shop owners ask
          </h2>
          <dl className="mt-10 grid gap-x-16 gap-y-10 md:grid-cols-2">
            {FAQS.map((f) => (
              <div key={f.q} className="border-t border-white/15 pt-5">
                <dt className="text-headline-medium">{f.q}</dt>
                <dd className="mt-2 max-w-lg text-headline-regular text-white/70">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="relative overflow-hidden">
          <img src={photo("cafe")} alt="A café owner preparing a drink behind the counter" loading="lazy" className="absolute inset-0 size-full object-cover object-[50%_58%]" />
          <div aria-hidden className="absolute inset-0 bg-linear-to-r from-neutral-950/90 via-neutral-950/50 to-neutral-950/10" />
          <div className="relative mx-auto flex min-h-[560px] max-w-7xl flex-col items-start justify-center px-5 py-20 sm:px-8">
            <h2 className="max-w-2xl text-[clamp(2.25rem,5.5vw,4.5rem)] leading-[1.05] font-medium tracking-[-0.035em]">
              Leave the lights on tonight.
            </h2>
            <p className="mt-4 max-w-md text-headline-regular text-white/85">
              Start on the Free plan with one branch, 20 products and two staff.
            </p>
            <StartButton className="mt-6">Open your shop</StartButton>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-5 pt-8 pb-28 text-body-regular text-white/65 sm:px-8">
        <span>© 2026 HangBong, Phnom Penh</span>
        <span className="flex gap-6">
          <TextLink className="text-white/65 hover:text-white" onClick={() => leave("the privacy page")}>Privacy</TextLink>
          <TextLink className="text-white/65 hover:text-white" onClick={() => leave("the terms page")}>Terms</TextLink>
        </span>
      </footer>
    </div>
  )
}

/** Desktop: the photo stays while the text scrolls. Phone: photo, then text. */
function Story() {
  const [active, setActive] = React.useState(0)
  const refs = React.useRef<(HTMLElement | null)[]>([])

  React.useEffect(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setActive(refs.current.indexOf(e.target as HTMLElement))
      },
      { rootMargin: "-50% 0px -50% 0px" }
    )
    for (const el of refs.current) if (el) watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <section id="eve-story" aria-label="One order, from evening to morning" className="relative md:grid md:grid-cols-[1.25fr_1fr]">
      <div className="sticky top-0 hidden h-dvh overflow-hidden md:block" aria-hidden>
        {CHAPTERS.map((c, i) => (
          <img
            key={c.id}
            src={photo(c.id)}
            alt=""
            style={{ objectPosition: c.pos }}
            className={cx(
              "absolute inset-0 size-full object-cover transition-opacity duration-300 ease-out",
              i === active ? "opacity-100" : "opacity-0"
            )}
          />
        ))}
        <div className="absolute inset-0 bg-linear-to-t from-neutral-950/80 to-transparent to-40%" />
        <div key={active} className="hb-in absolute bottom-24 left-8 w-80">
          {CHAPTERS[active]!.piece}
        </div>
      </div>
      <div>
        {CHAPTERS.map((c, i) => (
          <article
            key={c.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            className="flex flex-col justify-center md:min-h-[90vh] md:px-12 lg:px-20"
          >
            <div className="relative md:hidden">
              <img src={photo(c.id)} alt="" loading="lazy" style={{ objectPosition: c.pos }} className="aspect-4/5 w-full object-cover" />
              <div aria-hidden className="absolute inset-0 bg-linear-to-t from-neutral-950 to-transparent to-50%" />
              <div className="absolute inset-x-5 bottom-0">{c.piece}</div>
            </div>
            <div className="px-5 pt-7 pb-16 md:p-0">
              <p className="text-title-3-medium text-[#ffc46b] tabular-nums">{c.time}</p>
              <h2 className="mt-3 text-[clamp(1.9rem,3.4vw,3rem)] leading-[1.1] font-medium tracking-[-0.03em]">
                {c.title}
              </h2>
              <p className="mt-4 max-w-md text-headline-regular text-white/75">{c.body}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function Piece({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-3xl bg-neutral-900 p-4 text-white shadow-xl ring-1 ring-white/10">
      {children}
    </div>
  )
}

function PieceShop() {
  return (
    <Piece>
      <div className="flex items-center gap-3">
        <img src={photo("logo")} alt="" className="size-10 rounded-full object-cover" />
        <div>
          <p className="text-body-semibold">Sala Goods</p>
          <p className="text-body-regular text-white/65">Opened in Telegram</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {["watch", "headphones", "camera"].map((id) => (
          <img key={id} src={photo(id)} alt="" className="aspect-square w-full rounded-xl object-cover" />
        ))}
      </div>
    </Piece>
  )
}

function PiecePaid() {
  return (
    <Piece>
      <div className="flex items-center justify-between">
        <p className="text-body-semibold">Order #1048</p>
        <Chip variant="bold" color="lime">Paid</Chip>
      </div>
      <p className="mt-3 text-title-1-semibold tabular-nums">$45.00</p>
      <p className="text-body-regular text-white/65 tabular-nums">{khr(45)}, by KHQR</p>
    </Piece>
  )
}

function PiecePack() {
  const [done, setDone] = React.useState<readonly string[]>(["#1046"])
  return (
    <Piece>
      <ul className="-my-1">
        {[["#1046", "Card holder"], ["#1047", "Face serum × 2"], ["#1048", "Leather strap watch"]].map(([no, item]) => {
          const on = done.includes(no!)
          return (
            <li key={no}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setDone((d) => (on ? d.filter((x) => x !== no) : [...d, no!]))}
                className="flex w-full items-center gap-3 rounded-lg py-2 text-start text-body-regular outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              >
                <span className={cx("flex size-5 items-center justify-center rounded-md ring-1 transition-colors duration-150", on ? "bg-accent-600 ring-accent-600" : "ring-white/35")}>
                  {on ? <RiCheckLine aria-hidden className="size-4" /> : null}
                </span>
                <span className="w-12 tabular-nums">{no}</span>
                <span className="text-white/70">{item}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Piece>
  )
}

function PieceCourier() {
  return (
    <Piece>
      <div className="flex items-center gap-3">
        <CourierLogo id="jnt_express" className="size-10" />
        <div>
          <p className="text-body-semibold">Order #1048 is on its way</p>
          <p className="text-body-regular text-white/65">Tracking link sent to Sophea</p>
        </div>
      </div>
    </Piece>
  )
}

function EveningPricing() {
  const [period, setPeriod] = React.useState<Period>("yearly")
  const [open, setOpen] = React.useState<string>("growth")
  const leave = useLeave()
  return (
    <section id="eve-pricing" className="border-y border-white/15">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="text-[clamp(2rem,4.5vw,3.5rem)] leading-tight font-medium tracking-[-0.03em]">
            Pay for the plan, not the sale
          </h2>
          <PeriodSwitch value={period} onChange={setPeriod} />
        </div>
        <div className="mt-10">
          {PLANS.map((plan) => {
            const isOpen = plan.id === open
            return (
              <div key={plan.id} className="border-t border-white/15">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? "" : plan.id)}
                  className="flex w-full items-center gap-4 rounded-sm py-6 text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  <span className="flex-1 text-title-1-medium sm:text-display-4-medium">{plan.name}</span>
                  <span className="text-title-1-medium tabular-nums sm:text-display-4-medium">
                    ${period === "yearly" ? plan.yearlyUsd : plan.monthlyUsd}
                  </span>
                  <span className="hidden w-20 text-body-regular text-white/65 sm:block">a month</span>
                  <RiAddLine aria-hidden className={cx("size-6 text-white/65 transition-transform duration-200 ease-out motion-reduce:transition-none", isOpen && "rotate-45")} />
                </button>
                <div
                  inert={!isOpen}
                  className={cx(
                    "grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                    isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="flex flex-wrap items-end justify-between gap-6 pb-8">
                      <ul className="grid gap-x-12 gap-y-2 text-headline-regular text-white/75 sm:grid-cols-2">
                        {plan.features.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                      <Button onClick={() => leave(`sign up on the ${plan.name} plan`)}>{plan.ctaLabel}</Button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
