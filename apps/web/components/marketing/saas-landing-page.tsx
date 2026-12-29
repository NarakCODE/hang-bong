"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { SKY_COPY, SKY_COURIERS, SKY_CUSTOMERS, SKY_NAV_IDS, SKY_PRICES, SKY_STOCK } from "@/components/marketing/sky-data"
import { SkyClouds } from "@/components/marketing/sky-clouds"
import type { Locale } from "@/lib/hangbong-types"
import {
  applyLocaleToDocument,
  resolveSupportedLocale,
  setLocaleCookie,
} from "@/src/i18n/config"

const ICON_PATHS = {
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m6 6 12 12M6 18 18 6",
  down: "m6 9 6 6 6-6",
  bag: "M5 7h14l1.5 13q0 1-1.5 1H5q-1.5 0-1.5-1ZM9 10V6a3 3 0 0 1 6 0v4",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  box: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  users:
    "M15 21v-2q0-4-4-4H6q-4 0-4 4v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4c4 1 4 6 0 7M18 15q4 .5 4 5v1",
  chat: "M21 11a9 9 0 0 1-12 9l-6 1 1-6a9 9 0 1 1 17-4ZM8 10h8M8 14h5",
  calendar:
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
  shrink: "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
  cash: "M2 6h20v12H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 12h.1M19 12h.1",
  check: "m4 12 5 5L20 6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  trend: "m3 17 6-6 4 4 8-9m-7 0h7v7",
  shop: "M4 11v10h16V11M5 3h14l3 6a3.33 3.33 0 0 1-6.66 0 3.34 3.34 0 0 1-6.68 0A3.33 3.33 0 0 1 2 9zM9 21v-6h6v6",
  truck:
    "M2 17V5h12v12H8m6-9h4l4 5v4h-2m-6 0h2M8 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m0-3v.1M14 18v3h3m4 0v-.1",
  play: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8.6v6.8l5.5-3.4z",
} as const

type IconName = keyof typeof ICON_PATHS

type DemoOrder = {
  id: number
  name: string
  i: number
  qty: number
  total: number
  state: number
  courier?: string
}

const SPARK_CURVES: readonly (readonly number[])[] = [
  [10, 13, 23, 20, 22, 15, 20, 28, 36, 31, 25, 28, 25, 36, 49, 45, 49, 56],
  [8, 17, 15, 26, 20, 14, 19, 16, 30, 39, 32, 26, 35, 47, 43, 42, 53, 51],
  [11, 9, 15, 26, 19, 26, 24, 20, 35, 40, 31, 33, 44, 51, 46, 42, 54, 59],
]

const OVERVIEW_DATA: readonly [string, string, string, string, string, string][] = [
  ["$12,480", "348", "216", "24.8", "18.2", "12.5"],
  ["$46,920", "1,326", "854", "19.8", "15.3", "9.6"],
  ["$128,630", "3,686", "2,131", "28.1", "23.6", "21.2"],
]

const SITE_URL = "https://hangbong.shop"
const DEFAULT_COURIERS = ["J&T Express", "GrabExpress", "Vireak Buntham"] as const
const BRANCHES = ["BKK 1", "Toul Kork", "Siem Reap"] as const
const BRANCH_STOCK = [9, 6, 15] as const
const CHANNELS = ["Telegram", "Messenger", "Instagram"] as const
const CUSTOMER_ORDERS = [3, 5, 2, 4, 6, 2] as const

function LineIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

function PlaneIcon() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M2.3 10.8 20 4c1.3-.5 2.1.1 1.8 1.6L19 19c-.2 1.2-1 1.5-2.1.8l-6.4-4.6q-1.2-.9.1-2l6.5-6c.4-.4.1-.6-.4-.3l-9 5.8c-.7.5-1.2.5-2.1.2l-3.3-1q-1.8-.5 0-1.1" />
    </svg>
  )
}

function SketchArrow() {
  return (
    <svg viewBox="0 0 50 34" width={50} height={34} aria-hidden="true">
      <path
        d="M3 4Q14 25 43 24M36 19l8 5-6 5"
        stroke="currentColor"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={0.7}
      />
    </svg>
  )
}

function BrandMark() {
  return (
    <span className="brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/hangbong/hangbong-mark.svg" alt="" width={28} height={28} />
      <span>HangBong</span>
    </span>
  )
}

function PhotoTile({ index }: { index: number }) {
  const x = (index % 3) * 50
  const y = Math.floor(index / 3) * 100
  return (
    <span
      className="photo"
      style={{ backgroundPosition: `${x}% ${y}%` }}
      aria-hidden="true"
    />
  )
}

function Sparkline({
  id,
  curveIndex,
}: {
  id: string
  curveIndex: number
}) {
  const values = SPARK_CURVES[curveIndex % SPARK_CURVES.length] ?? SPARK_CURVES[0]!
  let d = `M0 ${65 - (values[0] ?? 0)}`
  for (let j = 1; j < values.length; j++) {
    const x = (j - 0.5) * 8
    const prev = values[j - 1] ?? 0
    const cur = values[j] ?? 0
    d += `C${x} ${65 - prev} ${x} ${65 - cur} ${8 * j} ${65 - cur}`
  }

  return (
    <svg
      className="spark"
      aria-hidden="true"
      viewBox="0 0 136 66"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x2={0} y2={1}>
          <stop stopColor="currentColor" stopOpacity={0.27} />
          <stop offset={1} stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${d}V66H0Z`} fill={`url(#${id})`} />
      <path
        d={d}
        stroke="currentColor"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        fill="none"
      />
    </svg>
  )
}

function PartnerGroup() {
  return (
    <div className="channels">
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/brand/telegram.svg" alt="" width={24} height={24} />
        Telegram
      </span>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/brand/messenger.svg" alt="" width={24} height={24} />
        Messenger
      </span>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/brand/instagram.svg" alt="" width={24} height={24} />
        Instagram
      </span>
      <span>
        <b className="khqr">KHQR</b>
      </span>
      <span className="jt">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/couriers/jnt_express.png" alt="" width={24} height={24} />
        J&amp;T Express
      </span>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/couriers/vireak_buntham.png" alt="" width={24} height={24} />
        Vireak Buntham
      </span>
      <span className="grab">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/couriers/grab_express.png" alt="" width={24} height={24} />
        GrabExpress
      </span>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/couriers/cambodia_post.png" alt="" width={24} height={24} />
        Cambodia Post
      </span>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="partnerLogo" src="/couriers/capitol_express.png" alt="" width={24} height={24} />
        Capitol Express
      </span>
    </div>
  )
}

export function SaasLandingPage({
  signedIn,
  dashboardHref,
  initialLocale = "en",
}: {
  signedIn: boolean
  dashboardHref: string
  initialLocale?: Locale
}) {
  const router = useRouter()
  const [localeOverride, setLocaleOverride] = React.useState<Locale | null>(null)
  const locale: Locale = localeOverride ?? resolveSupportedLocale(initialLocale)
  const copy = SKY_COPY[locale]

  const startHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const startLabel = signedIn ? copy.openDashboard : copy.tryFree

  const [menuOpen, setMenuOpen] = React.useState(false)
  const [floating, setFloating] = React.useState(false)
  const [activeNav, setActiveNav] = React.useState("")

  const [showDesk, setShowDesk] = React.useState(false)
  const [expanded, setExpanded] = React.useState(false)
  const [cycling, setCycling] = React.useState(true)
  const [viewTab, setViewTab] = React.useState(0)
  const [period, setPeriod] = React.useState(0)
  const [filter, setFilter] = React.useState(-1)
  const [query, setQuery] = React.useState("")
  const [chosenId, setChosenId] = React.useState(1048)

  const [activeStep, setActiveStep] = React.useState(0)
  const [yearly, setYearly] = React.useState(true)
  const [copied, setCopied] = React.useState(false)

  const [purchases, setPurchases] = React.useState<DemoOrder[]>([])
  const [selectedProduct, setSelectedProduct] = React.useState(0)
  const [qty, setQty] = React.useState(1)
  const [awaitingKhqr, setAwaitingKhqr] = React.useState(false)
  const [activeOrderId, setActiveOrderId] = React.useState<number | null>(null)
  const [announcement, setAnnouncement] = React.useState("")

  const windowRef = React.useRef<HTMLElement>(null)
  const walkthroughRef = React.useRef<HTMLElement>(null)
  const buyerRef = React.useRef<HTMLElement>(null)
  const sellerRef = React.useRef<HTMLElement>(null)
  const courierRef = React.useRef<HTMLSelectElement>(null)
  const againRef = React.useRef<HTMLButtonElement>(null)
  const searchInputRef = React.useRef<HTMLInputElement>(null)
  const expandBtnRef = React.useRef<HTMLButtonElement>(null)
  const manualStepRef = React.useRef(false)
  const lastScrollRef = React.useRef(0)
  const copyLinkRef = React.useRef<HTMLAnchorElement>(null)

  const activeOrder = React.useMemo(
    () =>
      activeOrderId == null
        ? null
        : (purchases.find((o) => o.id === activeOrderId) ?? null),
    [activeOrderId, purchases]
  )

  const allOrders = React.useMemo<DemoOrder[]>(
    () => [
      ...purchases.map((p) => ({ ...p, name: copy.sampleCustomer })),
      ...SKY_CUSTOMERS.map((name, i) => ({
        id: 1048 - i,
        name,
        i,
        qty: 1,
        total: SKY_PRICES[i] ?? 0,
        state: i % 3,
      })),
    ],
    [purchases, copy.sampleCustomer]
  )

  const matchedOrders = React.useMemo(() => {
    const q = query.toLowerCase().trim()
    return allOrders.filter((o) => {
      if (filter !== -1 && o.state !== filter) return false
      if (!q) return true
      return [o.name, copy.goods[o.i] ?? "", `#${o.id}`]
        .join(" ")
        .toLowerCase()
        .includes(q)
    })
  }, [allOrders, copy.goods, filter, query])

  const selectedOrder =
    matchedOrders.find((o) => o.id === chosenId) ?? matchedOrders[0] ?? null

  const recentDemoOrders = React.useMemo<DemoOrder[]>(
    () =>
      [
        ...purchases.filter((p) => p.id !== activeOrderId),
        ...[0, 1, 2].map((i) => ({
          id: 1048 - i,
          name: SKY_CUSTOMERS[i] ?? "",
          i,
          qty: 1,
          total: SKY_PRICES[i] ?? 0,
          state: i,
        })),
      ].slice(0, 3),
    [activeOrderId, purchases]
  )

  const overviewStats = React.useMemo(() => {
    const base = [...(OVERVIEW_DATA[period] ?? OVERVIEW_DATA[0]!)]
    if (purchases.length > 0) {
      const salesNum =
        Number(base[0].replace(/[$,]/g, "")) +
        purchases.reduce((sum, p) => sum + p.total, 0)
      const ordNum = Number(base[1].replace(/,/g, "")) + purchases.length
      base[0] = `$${salesNum.toLocaleString("en-US")}`
      base[1] = ordNum.toLocaleString("en-US")
    }
    return base
  }, [period, purchases])

  React.useEffect(() => {
    applyLocaleToDocument(locale)
  }, [locale])

  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCycling(false)
    }
  }, [])

  React.useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      setFloating(y > 32)
      let current = ""
      for (const id of SKY_NAV_IDS) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) {
          current = id
        }
      }
      setActiveNav(current)

      if (Math.abs(y - lastScrollRef.current) > 80) {
        manualStepRef.current = false
      }
      const track = walkthroughRef.current
      if (
        track &&
        !manualStepRef.current &&
        window.matchMedia(
          "(min-width:901px) and (min-height:740px) and (prefers-reduced-motion:no-preference)"
        ).matches
      ) {
        const r = track.getBoundingClientRect()
        const denom = Math.max(1, (r.height - window.innerHeight) / 3)
        const nextStep = Math.max(0, Math.min(2, Math.floor((55 - r.top) / denom)))
        setActiveStep(nextStep)
      }
    }

    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [])

  React.useEffect(() => {
    if (!cycling || showDesk) return
    const timer = window.setInterval(() => {
      const win = windowRef.current
      if (
        !win ||
        document.hidden ||
        win.matches(":hover") ||
        win.matches(":has(:focus-visible:not([data-cycle]))") ||
        win.getBoundingClientRect().bottom < 70
      ) {
        return
      }
      const ids = matchedOrders.slice(0, 3).map((o) => o.id)
      if (ids.length < 2) return
      setChosenId((cur) => {
        const idx = ids.indexOf(cur)
        return ids[(idx + 1) % ids.length] ?? cur
      })
    }, 5200)
    return () => window.clearInterval(timer)
  }, [cycling, matchedOrders, showDesk])

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (menuOpen) setMenuOpen(false)
        if (expanded) setExpanded(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [expanded, menuOpen])

  function handleToggleLocale() {
    const nextLocale: Locale = locale === "en" ? "km" : "en"
    setLocaleOverride(nextLocale)
    setLocaleCookie(nextLocale)
    applyLocaleToDocument(nextLocale)
    router.refresh()
  }

  function handleAnchorClick(
    e: React.MouseEvent<HTMLAnchorElement>,
    id: string
  ) {
    const target = document.getElementById(id)
    if (!target) return
    e.preventDefault()
    setMenuOpen(false)
    setActiveNav(id)
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    const scrollMargin =
      parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0
    const top = Math.max(
      0,
      target.getBoundingClientRect().top + window.scrollY - scrollMargin
    )
    window.scrollTo({
      top,
      behavior: reduced ? "auto" : "smooth",
    })
    window.history.replaceState(null, "", `#${id}`)
  }

  function scrollToElement(el: HTMLElement | null) {
    if (!el) return
    const narrow = window.matchMedia("(max-width:800px)").matches
    const r = el.getBoundingClientRect()
    if (narrow || r.top < 0 || r.bottom > window.innerHeight) {
      el.scrollIntoView({ block: "center" })
    }
  }

  function handlePlaceDemoOrder() {
    if (activeOrder) return
    setCycling(false)
    setAwaitingKhqr(true)
  }

  function handleConfirmKhqrPaid() {
    if (activeOrder) return
    setCycling(false)
    setAwaitingKhqr(false)
    const unitPrice = SKY_PRICES[selectedProduct] ?? 0
    const nextOrder: DemoOrder = {
      id: 1049 + purchases.length,
      name: copy.sampleCustomer,
      i: selectedProduct,
      qty,
      total: unitPrice * qty,
      state: 0,
      courier: SKY_COURIERS[0],
    }
    setPurchases((prev) => [nextOrder, ...prev])
    setActiveOrderId(nextOrder.id)
    setViewTab(0)
    setChosenId(nextOrder.id)
    setQuery("")
    setFilter(-1)
    setAnnouncement(copy.announcePaid)
    requestAnimationFrame(() => {
      scrollToElement(sellerRef.current)
      courierRef.current?.focus({ preventScroll: true })
    })
  }

  function handleShipDemoOrder() {
    if (!activeOrder || activeOrder.state === 2) return
    setPurchases((prev) =>
      prev.map((o) => (o.id === activeOrder.id ? { ...o, state: 2 } : o))
    )
    setAnnouncement(copy.announceShipped)
    requestAnimationFrame(() => {
      scrollToElement(buyerRef.current)
      againRef.current?.focus({ preventScroll: true })
    })
  }

  function handleCopyUrl() {
    navigator.clipboard
      ?.writeText(SITE_URL)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      })
      .catch(() => {
        const node = copyLinkRef.current
        if (!node) return
        const range = document.createRange()
        range.selectNodeContents(node)
        const sel = window.getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
      })
  }

  function openDashboardOrders() {
    setCycling(false)
    setShowDesk(true)
    setViewTab(1)
    if (expanded) setExpanded(false)
    windowRef.current?.scrollIntoView({ block: "center" })
  }

  const basketTotal = qty * (SKY_PRICES[selectedProduct] ?? 0)

  const renderOrderRow = (o: DemoOrder, keyPrefix: string) => (
    <div key={`${keyPrefix}-${o.id}`} className="row">
      <PhotoTile index={o.i} />
      <div>
        {copy.goods[o.i]}
        {o.qty > 1 ? ` × ${o.qty}` : ""}
        <small>#{o.id}</small>
      </div>
      <span className="person">{o.name}</span>
      <span className={`state state${o.state}`}>{copy.states[o.state]}</span>
      <b>${o.total}.00</b>
    </div>
  )

  return (
    <div
      className={`hb-sky${expanded ? " has-big" : ""}`}
      data-lang={locale}
    >
      <a href="#main-content" className="skip">
        {copy.skip}
      </a>

      <header className={`wrap${floating ? " floating" : ""}`} id="mast">
        <Link href="/" aria-label="HangBong home">
          <BrandMark />
        </Link>
        <nav
          id="nav"
          aria-label="Primary"
          className={menuOpen ? "open" : undefined}
        >
          {SKY_NAV_IDS.map((id, i) => (
            <a
              key={id}
              href={`#${id}`}
              className={activeNav === id ? "highlight" : undefined}
              onClick={(e) => handleAnchorClick(e, id)}
            >
              {copy.nav[i]}
            </a>
          ))}
        </nav>
        <div className="actions">
          <button
            type="button"
            className="lang"
            aria-label={copy.langAria}
            onClick={handleToggleLocale}
          >
            {copy.langButton}
          </button>
          <Link
            className="btn login"
            href={signedIn ? dashboardHref : "/login"}
          >
            {signedIn ? copy.openDashboard : copy.logIn}
          </Link>
          <button
            type="button"
            className="menu"
            aria-expanded={menuOpen}
            aria-controls="nav"
            aria-label="Menu"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <LineIcon name={menuOpen ? "close" : "menu"} size={22} />
          </button>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <div id="top">
          <SkyClouds count={6} />
          <section className="hero">
            <h1>
              {copy.heroLine1}
              <br />
              {copy.heroLine2} <span className="matrix">Telegram</span>
            </h1>
            <p>{copy.heroSubtitle}</p>
            <div className="cta">
              <Link className="btn primary" href={startHref}>
                {startLabel}
                <LineIcon name="down" size={14} />
              </Link>
              <a
                className="btn"
                href="#how"
                onClick={(e) => handleAnchorClick(e, "how")}
              >
                {copy.tryDemo}
              </a>
            </div>
            <p className="heroTrust">{copy.heroTrust}</p>
          </section>

          <section
            id="preview"
            ref={windowRef}
            className={`window${expanded ? " big" : ""}`}
            aria-label={copy.previewLabel}
          >
            <div className="note first" aria-hidden="true">
              {copy.noteFirst[0]}
              <br />
              {copy.noteFirst[1]}
              <SketchArrow />
            </div>
            <div className="note second" aria-hidden="true">
              {copy.noteSecond[0]}
              <br />
              {copy.noteSecond[1]}
              <SketchArrow />
            </div>

            <div className="shell">
              <div className="chrome">
                <div className="dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
                <div className="previewTools">
                  {!showDesk ? (
                    <button
                      type="button"
                      data-cycle="true"
                      aria-label={cycling ? copy.pauseAnim : copy.playAnim}
                      onClick={() => setCycling((prev) => !prev)}
                    >
                      {cycling ? (
                        <b aria-hidden="true">Ⅱ</b>
                      ) : (
                        <LineIcon name="play" size={16} />
                      )}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    ref={expandBtnRef}
                    aria-label={expanded ? copy.shrinkDash : copy.expandDash}
                    onClick={() => {
                      setCycling(false)
                      setExpanded((prev) => !prev)
                    }}
                  >
                    <LineIcon name={expanded ? "shrink" : "expand"} size={15} />
                  </button>
                </div>
              </div>

              <div className="crumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/hangbong/hangbong-mark.svg" alt="" width={19} height={19} />
                <span>/</span> HangBong <span>/</span> Sala Goods
                <button
                  type="button"
                  className="switchView"
                  onClick={() => {
                    setCycling(false)
                    setShowDesk((prev) => !prev)
                  }}
                >
                  <i aria-hidden="true">S</i>
                  {showDesk ? copy.orderPreview : copy.dashboard}
                  <LineIcon name="down" size={12} />
                </button>
              </div>

              {!showDesk ? (
                <div className="orderPreview">
                  <div className="storebar">
                    <span>
                      <LineIcon name="shop" size={14} /> {copy.store}
                    </span>
                    Sala Goods <small>{copy.demo}</small>
                    <em>
                      <PlaneIcon /> Telegram · KHQR
                    </em>
                  </div>
                  <p>{copy.previewSubtitle}</p>
                  <div className="panes">
                    <div className="queue">
                      <div className="queuetop">
                        {copy.tabs[1]} <small>{6 + purchases.length}</small>
                        <div className="filters">
                          {[
                            { label: copy.all, value: -1 },
                            { label: copy.states[0], value: 0 },
                            { label: copy.states[2], value: 2 },
                          ].map((f) => (
                            <button
                              key={f.value}
                              type="button"
                              aria-pressed={filter === f.value}
                              onClick={() => {
                                setCycling(false)
                                setFilter(f.value)
                              }}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="findorder">
                        <svg
                          width={14}
                          height={14}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          aria-hidden="true"
                        >
                          <circle cx={10} cy={10} r={6} />
                          <path d="M15 15l6 6" />
                        </svg>
                        <input
                          ref={searchInputRef}
                          type="search"
                          value={query}
                          aria-label={copy.searchOrders}
                          placeholder={copy.searchPlaceholder}
                          onChange={(e) => {
                            setCycling(false)
                            setQuery(e.target.value)
                          }}
                        />
                      </label>
                      <div className="orderList">
                        {matchedOrders.length > 0 ? (
                          matchedOrders.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              aria-pressed={selectedOrder?.id === o.id}
                              onClick={() => {
                                setCycling(false)
                                setChosenId(o.id)
                              }}
                            >
                              <span>
                                {o.name}
                                <small>
                                  #{o.id} {copy.goods[o.i]}
                                </small>
                              </span>
                              <span className={`state state${o.state}`}>
                                {copy.states[o.state]}
                              </span>
                            </button>
                          ))
                        ) : (
                          <p>{copy.noMatchingOrders}</p>
                        )}
                      </div>
                    </div>

                    <div className="info">
                      {selectedOrder ? (
                        <>
                          <div className="infotop">
                            <b>{copy.orderDetails}</b>
                            <span>#{selectedOrder.id}</span>
                          </div>
                          <div className="productrow">
                            <PhotoTile index={selectedOrder.i} />
                            <div>
                              {copy.goods[selectedOrder.i]} × {selectedOrder.qty}
                              <small>{selectedOrder.name} · Telegram</small>
                            </div>
                            <button type="button" onClick={openDashboardOrders}>
                              {copy.viewOrders}
                            </button>
                          </div>
                          <div className="preline">
                            <LineIcon name="cash" size={16} /> {copy.payment}{" "}
                            <span>KHQR</span>
                            <b className="state state0">{copy.states[0]}</b>
                          </div>
                          <div className="preline">
                            <LineIcon name="truck" size={16} /> {copy.delivery}{" "}
                            <span>
                              {selectedOrder.courier ??
                                DEFAULT_COURIERS[selectedOrder.i % 3]}
                            </span>
                            {selectedOrder.state === 2
                              ? copy.states[2]
                              : selectedOrder.state === 1
                                ? copy.states[1]
                                : copy.toPack}
                          </div>
                          <div className="preline">
                            <LineIcon name="bag" size={16} /> {copy.total}{" "}
                            <span>
                              {(selectedOrder.total * 4100).toLocaleString(
                                "en-US"
                              )}{" "}
                              ៛
                            </span>
                            <b>${selectedOrder.total}.00</b>
                          </div>
                          <a
                            href="#how"
                            className="more"
                            onClick={() => {
                              if (expanded) setExpanded(false)
                            }}
                          >
                            {copy.trySampleOrder}
                          </a>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setFilter(-1)
                            setQuery("")
                            searchInputRef.current?.focus()
                          }}
                        >
                          {copy.clearFilters}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="desk">
                  <aside>
                    <div className="sidebrand">
                      <BrandMark />
                    </div>
                    <div className="sidenav">
                      {copy.tabs.map((label, i) => (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={i === viewTab}
                          onClick={() => setViewTab(i)}
                        >
                          <LineIcon
                            name={
                              (
                                ["grid", "bag", "box", "users", "chat"] as const
                              )[i] ?? "grid"
                            }
                            size={17}
                          />
                          {label}
                          {i === 4 ? <small>3</small> : null}
                        </button>
                      ))}
                    </div>
                    <span className="sample">
                      <LineIcon name="shop" size={16} /> {copy.demoStore}
                    </span>
                  </aside>

                  <div className="workspace">
                    <div className="bar">
                      <h3>{copy.tabs[viewTab]}</h3>
                      {viewTab === 0 ? (
                        <label className="range">
                          <LineIcon name="calendar" size={15} />
                          {copy.periods[period]}
                          <LineIcon name="down" size={14} />
                          <select
                            aria-label={copy.dateRange}
                            value={period}
                            onChange={(e) => setPeriod(Number(e.target.value))}
                          >
                            {copy.periods.map((label, i) => (
                              <option key={label} value={i}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <span className="meta">{copy.sampleData}</span>
                      )}
                    </div>

                    {viewTab === 0 ? (
                      <>
                        <div className="metrics">
                          {copy.stats.map((label, i) => (
                            <div key={label} className={`stat s${i}`}>
                              <div>
                                <LineIcon
                                  name={
                                    (["cash", "bag", "users"] as const)[i] ??
                                    "cash"
                                  }
                                  size={17}
                                />
                                {label}
                              </div>
                              <strong>{overviewStats[i]}</strong>
                              <span>
                                <LineIcon name="trend" size={14} />{" "}
                                {overviewStats[i + 3]}%
                              </span>
                              <Sparkline
                                id={`hb-spark-${i}`}
                                curveIndex={i + period}
                              />
                            </div>
                          ))}
                        </div>
                        <div className="ordersCard">
                          <div className="cardtitle">
                            {copy.recentOrders}
                            <button
                              type="button"
                              onClick={() => setViewTab(1)}
                            >
                              {copy.viewAll}
                            </button>
                          </div>
                          <div className="list">
                            {allOrders
                              .slice(0, 3)
                              .map((o) => renderOrderRow(o, "ov"))}
                          </div>
                        </div>
                      </>
                    ) : viewTab === 1 ? (
                      <div className="list">
                        {allOrders
                          .slice(0, 6)
                          .map((o) => renderOrderRow(o, "full"))}
                      </div>
                    ) : viewTab === 2 ? (
                      <div className="catalog">
                        {copy.goods.map((name, i) => (
                          <div key={name}>
                            <PhotoTile index={i} />
                            <b>{name}</b>
                            <small>
                              ${SKY_PRICES[i]} · {SKY_STOCK[i]} {copy.inStock}
                            </small>
                          </div>
                        ))}
                      </div>
                    ) : viewTab === 3 ? (
                      <div className="list">
                        {SKY_CUSTOMERS.map((name, i) => (
                          <div key={name} className="row customer">
                            <i>{name[0]}</i>
                            <b>{name}</b>
                            <span>{CHANNELS[i % 3]}</span>
                            <span>
                              {CUSTOMER_ORDERS[i]} {copy.tabs[1]}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="list">
                        {SKY_CUSTOMERS.slice(0, 3).map((name, i) => (
                          <div key={name} className="message">
                            <b>{name}</b>
                            <small>{CHANNELS[i]}</small>
                            <p>{copy.inboxPreviews[i]}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="partners">
          <p>{copy.partnersLead}</p>
          <div className="belt">
            <PartnerGroup />
            <div aria-hidden="true">
              <PartnerGroup />
            </div>
          </div>
        </div>

        <section id="how-it-works" ref={walkthroughRef}>
          <div className="stepstage wrap">
            <h2>
              {copy.walkthroughTitle[0]}
              <br />
              {copy.walkthroughTitle[1]}
            </h2>
            <p className="lead">{copy.walkthroughLead}</p>
            <div className="walk">
              {copy.steps.map((step, i) => {
                const current = activeStep === i
                return (
                  <article
                    key={step.short}
                    className={`step${current ? " current" : ""}`}
                  >
                    <button
                      type="button"
                      className="rail"
                      aria-label={step.title}
                      aria-expanded={current}
                      onClick={() => {
                        lastScrollRef.current = window.scrollY
                        manualStepRef.current = true
                        setActiveStep(i)
                      }}
                    >
                      <small>0{i + 1}</small>
                      <span>
                        <LineIcon name="plus" size={14} /> {step.short}
                      </span>
                    </button>
                    <div className="stepbody" aria-hidden={!current}>
                      <div>
                        <h3>{step.title}</h3>
                        <p>{step.copy}</p>
                      </div>
                      {i === 0 ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src="/landing/sky/telegram.webp"
                          loading="lazy"
                          alt="Telegram"
                        />
                      ) : i === 1 ? (
                        <div className="stepart">
                          <div className="paydemo">
                            <b>KHQR</b>
                            <strong>$45.00</strong>
                            <span>184,500 ៛</span>
                            <LineIcon name="qr" size={82} />
                            <small>{copy.samplePayment}</small>
                          </div>
                        </div>
                      ) : (
                        <div className="stepart">
                          <div className="chatlog">
                            <div className="bubble">
                              <div className="checkline">
                                <LineIcon name="check" size={16} />
                                {copy.paymentReceived}
                              </div>
                              <div className="past">
                                <PhotoTile index={0} />
                                <div>
                                  {copy.goods[0]} × 1
                                  <small>#1048 · $45.00 · KHQR</small>
                                </div>
                              </div>
                              <p>{copy.paymentThanks}</p>
                            </div>
                            <div className="bubble">
                              <div className="checkline">
                                <LineIcon name="truck" size={16} />
                                {copy.onTheWay}
                              </div>
                              <p>
                                {copy.orderWord}1048 {copy.hasShippedWith}{" "}
                                J&amp;T Express.
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        <section className="section wrap" aria-labelledby="shop-types-heading">
          <h2 id="shop-types-heading">
            {copy.shopTypesTitle[0]}
            <br />
            {copy.shopTypesTitle[1]}
          </h2>
          <p className="lead">{copy.shopTypesLead}</p>
          <div className="shopTypesGrid">
            {copy.shopTypes.map((item, idx) => {
              const media = (
                [
                  { src: "/editorial/auth-aside-cafe.jpg", pos: "56% 42%" },
                  { src: "/editorial/auth-aside-boutique.jpg", pos: "62% 52%" },
                  { src: "/editorial/auth-aside-beauty.jpg", pos: "50% 56%" },
                  { src: "/editorial/auth-aside-digital.jpg", pos: "52% 62%" },
                ] as const
              )[idx]
              return (
                <article key={media?.src ?? idx} className="shopTypeCard">
                  {media ? (
                    <img
                      src={media.src}
                      alt=""
                      width={864}
                      height={1152}
                      loading="lazy"
                      decoding="async"
                      style={{ objectPosition: media.pos }}
                    />
                  ) : null}
                  <div className="shopTypeBody">
                    <h3>{item.title}</h3>
                    <p>{item.copy}</p>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        <section id="features" className="section wrap">
          <h2>
            {copy.featuresTitle[0]}
            <br />
            {copy.featuresTitle[1]}
          </h2>
          <p className="lead">{copy.featuresLead}</p>
          <div className="bento">
            <article>
              <h3>{copy.bentoCards[0].title}</h3>
              <p>{copy.bentoCards[0].copy}</p>
              <div className="minipane">
                {SKY_CUSTOMERS.slice(0, 3).map((name, j) => (
                  <div key={name} className="featureline">
                    <PhotoTile index={j} />
                    <span>
                      {name}
                      <small>{copy.inboxPreviews[j]}</small>
                    </span>
                    <small>{CHANNELS[j]}</small>
                  </div>
                ))}
              </div>
            </article>

            <article className="darkCard">
              <h3>{copy.bentoSalesTitle}</h3>
              <p>{copy.bentoSalesCopy}</p>
              <div className="measure">
                $12,480 <small>{copy.sampleSales}</small>
              </div>
              <div className="report">
                <Sparkline id="hb-sales-curve" curveIndex={0} />
                <div>
                  {copy.periods.map((label) => (
                    <span key={label}>{label}</span>
                  ))}
                </div>
              </div>
            </article>

            <article>
              <h3>{copy.bentoCards[1].title}</h3>
              <p>{copy.bentoCards[1].copy}</p>
              <div className="minipane">
                {BRANCHES.map((branch, j) => (
                  <div key={branch} className="featureline">
                    <PhotoTile index={0} />
                    <span>
                      {branch}
                      <small>{copy.goods[0]}</small>
                    </span>
                    <small>
                      {BRANCH_STOCK[j]} {copy.inStock}
                    </small>
                  </div>
                ))}
              </div>
            </article>

            <article>
              <h3>{copy.bentoCards[2].title}</h3>
              <p>{copy.bentoCards[2].copy}</p>
              <div className="minipane">
                <div className="featureline">
                  <PhotoTile index={0} />
                  <span>
                    {copy.goods[0]}
                    <small>#1048 · J&amp;T Express</small>
                  </span>
                </div>
                {copy.states.map((st) => (
                  <div key={st} className="tick">
                    <LineIcon name="check" size={16} />
                    {st}
                  </div>
                ))}
              </div>
            </article>
          </div>
          <div className="bentoSpotlight">
            <article>
              <span className="spotBadge">{copy.bentoExtra.slipBadge}</span>
              <h3>{copy.bentoExtra.slipTitle}</h3>
              <p>{copy.bentoExtra.slipCopy}</p>
              <div className="slipList">
                {copy.bentoExtra.slipRows.map((row) => (
                  <div key={row} className="slipRow">
                    <LineIcon name="check" size={16} />
                    <span>{row}</span>
                  </div>
                ))}
              </div>
            </article>
            <article className="mobileCard">
              <div className="mobileCardHead">
                <img
                  src="/brand/hangbong/hangbong-icon.svg"
                  alt=""
                  width={56}
                  height={56}
                  className="mobileAppIcon"
                  loading="lazy"
                  decoding="async"
                />
                <div className="mobileCardMeta">
                  <span className="spotBadge">
                    {copy.bentoExtra.mobileBadge}
                  </span>
                  <h3>{copy.bentoExtra.mobileTitle}</h3>
                </div>
              </div>
              <p>{copy.bentoExtra.mobileCopy}</p>
              <ul className="mobileFeatureList">
                {copy.bentoExtra.mobileItems.map((label, idx) => (
                  <li key={idx}>{label}</li>
                ))}
              </ul>
            </article>
          </div>
        </section>

        <section className="section wrap" id="how" aria-labelledby="demoTitle">
          <h2 id="demoTitle">{copy.demoTitle}</h2>
          <p className="guide">{copy.demoLead}</p>
          <div className="showcase">
            <section
              className="screen"
              id="buyer"
              ref={buyerRef}
              aria-labelledby="buyerLabel"
            >
              <div className="screen-title">
                <i className="tg">
                  <PlaneIcon />
                </i>
                <h3>Telegram</h3>
                <span id="buyerLabel">{copy.customerView}</span>
              </div>
              <div className="paneBody">
                <div className="store-name">
                  Sala Goods <span>{copy.miniApp}</span>
                </div>

                {activeOrder ? (
                  <>
                    <div className="chatlog">
                      <div className="bubble">
                        <div className="checkline">
                          <LineIcon name="check" size={16} />
                          {copy.paymentReceived}
                        </div>
                        <div className="past">
                          <PhotoTile index={activeOrder.i} />
                          <div>
                            {copy.goods[activeOrder.i]} × {activeOrder.qty}
                            <small>
                              #{activeOrder.id} · ${activeOrder.total}.00 · KHQR
                            </small>
                          </div>
                        </div>
                        <p>{copy.paymentThanks}</p>
                      </div>
                      {activeOrder.state === 2 ? (
                        <div className="bubble">
                          <div className="checkline">
                            <LineIcon name="truck" size={16} />
                            {copy.onTheWay}
                          </div>
                          <p>
                            {copy.orderWord}
                            {activeOrder.id} {copy.hasShippedWith}{" "}
                            {activeOrder.courier ?? SKY_COURIERS[0]}.
                          </p>
                        </div>
                      ) : null}
                    </div>
                    {activeOrder.state === 2 ? (
                      <button
                        type="button"
                        ref={againRef}
                        className="btn fullBtn"
                        onClick={() => {
                          setActiveOrderId(null)
                          setQty(1)
                        }}
                      >
                        {copy.tryAnotherOrder}
                      </button>
                    ) : (
                      <p className="hint">{copy.chooseCourierHint}</p>
                    )}
                  </>
                ) : awaitingKhqr ? (
                  <div className="khqrPayPanel">
                    <div className="khqrBox">
                      <span className="khqrHeader">KHQR</span>
                      <LineIcon name="qr" size={118} />
                      <strong>${basketTotal}.00</strong>
                      <span>
                        {(basketTotal * 4100).toLocaleString("en-US")} ៛
                      </span>
                    </div>
                    <p className="fineprint">{copy.khqrPayTitle}</p>
                    <div className="khqrActions">
                      <button
                        type="button"
                        className="btn cancelBtn"
                        onClick={() => setAwaitingKhqr(false)}
                      >
                        {copy.khqrCancel}
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        onClick={handleConfirmKhqrPaid}
                      >
                        <LineIcon name="check" size={16} />
                        {copy.khqrConfirmPaid}
                      </button>
                    </div>
                    <div className="fineprint">{copy.khqrSimNote}</div>
                  </div>
                ) : (
                  <>
                    <div
                      className="pick"
                      role="group"
                      aria-label={copy.chooseProduct}
                    >
                      {copy.shortGoods.map((name, i) => (
                        <button
                          key={name}
                          type="button"
                          aria-label={`${copy.goods[i]}, $${SKY_PRICES[i]}`}
                          aria-pressed={selectedProduct === i}
                          onClick={() => {
                            if (selectedProduct !== i) setQty(1)
                            setSelectedProduct(i)
                          }}
                        >
                          <PhotoTile index={i} />
                          <i>
                            <LineIcon name="check" size={14} />
                          </i>
                          <span>{name}</span>
                          <b>${SKY_PRICES[i]}</b>
                        </button>
                      ))}
                    </div>
                    <div className="basket">
                      <div className="adjust">
                        <button
                          type="button"
                          disabled={qty <= 1}
                          aria-label={copy.decreaseQty}
                          onClick={() => setQty((n) => Math.max(1, n - 1))}
                        >
                          <LineIcon name="minus" size={16} />
                        </button>
                        <b>{qty}</b>
                        <button
                          type="button"
                          disabled={qty >= 9}
                          aria-label={copy.increaseQty}
                          onClick={() => setQty((n) => Math.min(9, n + 1))}
                        >
                          <LineIcon name="plus" size={16} />
                        </button>
                      </div>
                      <div
                        className="subtotal"
                        aria-live="polite"
                        aria-atomic="true"
                      >
                        <strong>${basketTotal}.00</strong>
                        <span>
                          {(basketTotal * 4100).toLocaleString("en-US")} ៛
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn primary fullBtn"
                      onClick={handlePlaceDemoOrder}
                    >
                      <LineIcon name="qr" size={19} /> {copy.placeDemoOrder}
                    </button>
                    <div className="fineprint">{copy.khqrSimNote}</div>
                  </>
                )}
              </div>
            </section>

            <section
              className="screen"
              id="seller"
              ref={sellerRef}
              aria-labelledby="sellerLabel"
            >
              <div className="screen-title">
                <BrandMark />
                <span id="sellerLabel">{copy.sellerView}</span>
              </div>
              <div className="paneBody">
                <div className="store-name">
                  {copy.tabs[1]}
                  <button type="button" onClick={openDashboardOrders}>
                    {copy.viewDashboard}
                  </button>
                </div>
                {activeOrder ? (
                  <div className="packing">
                    <div className="checkline">
                      <LineIcon name="bag" size={16} />
                      {copy.orderWord}
                      {activeOrder.id}
                      <span className={`state state${activeOrder.state}`}>
                        {copy.states[activeOrder.state]}
                      </span>
                    </div>
                    <div className="past">
                      <PhotoTile index={activeOrder.i} />
                      <div>
                        {copy.goods[activeOrder.i]} × {activeOrder.qty}
                        <small>
                          ${activeOrder.total}.00 ·{" "}
                          {(activeOrder.total * 4100).toLocaleString("en-US")} ៛
                          · KHQR
                        </small>
                      </div>
                    </div>
                    {activeOrder.state === 2 ? (
                      <div className="checkline sent">
                        <LineIcon name="check" size={16} />
                        {copy.customerNotified}
                      </div>
                    ) : (
                      <div className="sendrow">
                        <label>
                          <LineIcon name="truck" size={17} />
                          <select
                            ref={courierRef}
                            aria-label={copy.deliveryCompany}
                            value={activeOrder.courier ?? SKY_COURIERS[0]}
                            onChange={(e) => {
                              const nextCourier = e.target.value
                              setPurchases((prev) =>
                                prev.map((o) =>
                                  o.id === activeOrder.id
                                    ? { ...o, courier: nextCourier }
                                    : o
                                )
                              )
                            }}
                          >
                            {SKY_COURIERS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <LineIcon name="down" size={15} />
                        </label>
                        <button
                          type="button"
                          className="btn primary"
                          onClick={handleShipDemoOrder}
                        >
                          {copy.markAsShipped}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="waiting">
                    <i>
                      <LineIcon name="bag" size={28} />
                    </i>
                    <b>{copy.waitingTitle}</b>
                    <p>{copy.waitingCopy}</p>
                  </div>
                )}

                <div className="history">
                  <h4>{copy.recentOrders}</h4>
                  {recentDemoOrders.map((p) => (
                    <div key={`demo-${p.id}`} className="past">
                      <PhotoTile index={p.i} />
                      <div>
                        {copy.goods[p.i]}
                        <small>
                          #{p.id} · ${p.total}.00
                        </small>
                      </div>
                      <span className={`state state${p.state}`}>
                        {copy.states[p.state]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
          <div className="sr" role="status">
            {announcement}
          </div>
        </section>

        <section className="section wrap" id="pricing">
          <h2>
            {copy.pricingTitle[0]}
            <br />
            {copy.pricingTitle[1]}
          </h2>
          <div className="switch">
            <button
              type="button"
              aria-pressed={!yearly}
              onClick={() => setYearly(false)}
            >
              {copy.monthly}
            </button>
            <button
              type="button"
              aria-pressed={yearly}
              onClick={() => setYearly(true)}
            >
              {copy.yearly} <span>−20%</span>
            </button>
          </div>
          <div className="plans">
            {copy.plans.map((plan) => {
              const annualSaving = (plan.monthlyUsd - plan.yearlyUsd) * 12
              return (
                <article key={plan.id}>
                  <div className="planHead">
                    <h3>{plan.name}</h3>
                    {plan.id === "growth" ? (
                      <span className="popularTag">{copy.popularBadge}</span>
                    ) : null}
                  </div>
                  <div className="price">
                    ${yearly ? plan.yearlyUsd : plan.monthlyUsd}{" "}
                    <small>{copy.perMonth}</small>
                  </div>
                  <small>
                    {plan.id === "free"
                      ? copy.freePlanLabel
                      : yearly
                        ? copy.billedYearly
                        : copy.billedMonthly}
                    {yearly && annualSaving > 0 ? (
                      <span className="saveTag">
                        {copy.savePrefix}
                        {annualSaving}
                        {copy.saveSuffix}
                      </span>
                    ) : null}
                  </small>
                  <ul>
                    {plan.features.map((feat) => (
                      <li key={feat}>
                        <LineIcon name="check" size={16} />
                        {feat}
                      </li>
                    ))}
                  </ul>
                  <Link
                    className={`btn${plan.id === "growth" ? " primary" : ""}`}
                    href={`/signup?next=/onboarding&plan=${plan.id}&billing=${yearly ? "yearly" : "monthly"}`}
                  >
                    {plan.id === "free"
                      ? copy.startFree
                      : `${copy.choosePrefix}${plan.name}`}
                  </Link>
                </article>
              )
            })}
          </div>
          <p className="pricingNote">{copy.pricingNote}</p>
        </section>

        <section className="section wrap" id="faq">
          <h2>
            {copy.faqTitle[0]}
            <br />
            {copy.faqTitle[1]}
          </h2>
          <p className="lead">{copy.faqLead}</p>
          {copy.faq.map((item, i) => (
            <details key={item.question} name="faq" open={i === 0}>
              <summary>
                {item.question}
                <LineIcon name="plus" size={21} />
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </section>

        <section className="end wrap">
          <SkyClouds count={2} />
          <h2>{copy.endTitle}</h2>
          <p>{copy.endSubtitle}</p>
          <Link className="btn primary" href={startHref}>
            {startLabel}
          </Link>
        </section>
      </main>

      <footer id="contact">
        <SkyClouds count={6} />
        <div className="wrap footnav">
          <div>
            <a href="#top">
              <BrandMark />
            </a>
            <p>{copy.footerTagline}</p>
            <div className="copyline">
              <a ref={copyLinkRef} href={SITE_URL}>
                hangbong.shop
              </a>
              <button type="button" onClick={handleCopyUrl}>
                <LineIcon name="box" size={13} />{" "}
                {copied ? copy.copied : copy.copy}
              </button>
            </div>
            <small>© 2026 HangBong</small>
          </div>
          <div>
            <h3>{copy.productLabel}</h3>
            {SKY_NAV_IDS.map((id, i) => (
              <a key={id} href={`#${id}`}>
                {copy.nav[i]}
              </a>
            ))}
          </div>
          <div>
            <h3>{copy.accountLabel}</h3>
            <Link href={startHref}>
              {signedIn ? copy.openDashboard : copy.openShop}
            </Link>
            {!signedIn ? <Link href="/login">{copy.logIn}</Link> : null}
          </div>
          <div>
            <h3>{copy.companyLabel}</h3>
            <Link href="/privacy">{copy.privacy}</Link>
            <Link href="/terms">{copy.terms}</Link>
          </div>
        </div>
        <div className="wordmark" aria-hidden="true">
          HangBong
        </div>
      </footer>
    </div>
  )
}
