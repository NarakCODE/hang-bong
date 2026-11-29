"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"

import "@/components/marketing/editorial-motion.css"
import { DemoBookingDialog } from "@/components/auth/login-social-proof"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { TRUSTED_MERCHANTS } from "@/components/marketing/demo-data"
import { SaasSections } from "@/components/marketing/saas-sections"
import { ModeToggle } from "@/components/mode-toggle"
import { cn } from "@/lib/utils"

const NAV_LINKS = [
  { href: "#architecture", label: "Architecture" },
  { href: "#settlement", label: "Settlement" },
  { href: "#telemetry", label: "Telemetry" },
  { href: "#pricing", label: "Pricing" },
] as const

export function SaasLandingPage({
  signedIn,
  dashboardHref,
  editorialFontClass,
}: {
  signedIn: boolean
  dashboardHref: string
  editorialFontClass: string
}) {
  const [scrolled, setScrolled] = React.useState(false)
  const [demoDialogOpen, setDemoDialogOpen] = React.useState(false)

  React.useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    let rafId = 0

    const targets = prefersReduced
      ? []
      : Array.from(
          document.querySelectorAll<HTMLElement>("[data-parallax='true']")
        ).map((el) => ({
          el,
          depth: Number(el.dataset.parallaxDepth ?? "22"),
        }))

    const updateScroll = () => {
      rafId = 0
      setScrolled(window.scrollY > 24)

      if (targets.length === 0) return
      const viewportHeight = window.innerHeight
      const viewportHalf = viewportHeight / 2
      const updates: { el: HTMLElement; shift: number }[] = []

      for (const { el, depth } of targets) {
        const rect = el.getBoundingClientRect()
        if (rect.bottom < -120 || rect.top > viewportHeight + 120) continue
        const centerOffset =
          (rect.top + rect.height / 2 - viewportHalf) / viewportHeight
        const shift = Math.max(-depth, Math.min(depth, centerOffset * depth))
        updates.push({ el, shift })
      }

      for (const { el, shift } of updates) {
        el.style.setProperty("--py", `${shift.toFixed(1)}px`)
      }
    }

    const onScroll = () => {
      if (rafId !== 0) return
      rafId = window.requestAnimationFrame(updateScroll)
    }

    updateScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
      if (rafId !== 0) window.cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div
      className={cn(
        "relative min-h-screen overflow-x-clip bg-bg-base text-text-primary",
        editorialFontClass
      )}
    >
      <div
        aria-hidden="true"
        className="editorial-surface-noise pointer-events-none fixed inset-0 z-30"
      />
      {/* Fixed Single-Line Header Bleeding Cleanly Over Dark Hero Photography */}
      <header
        className={cn(
          "fixed top-0 right-0 left-0 z-40 transition-[background-color,border-color,color] duration-150 ease-out motion-reduce:transition-none",
          scrolled
            ? "border-b border-border-gray bg-bg-header text-text-primary backdrop-blur-md"
            : "border-b border-transparent bg-bg-transparent text-text-white"
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            aria-label="HangBong home"
            className="flex shrink-0 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo
              className={cn(
                "h-5 w-auto",
                scrolled ? "dark:text-text-primary" : "text-text-white"
              )}
            />
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 md:flex"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn(
                  "text-body-small-medium transition-opacity duration-150 ease-out hover:opacity-75 motion-reduce:transition-none",
                  scrolled
                    ? "text-text-secondary hover:text-text-primary"
                    : "text-text-white"
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ModeToggle
              className={cn(
                !scrolled &&
                  "text-text-white hover:bg-bg-tooltip hover:text-text-white"
              )}
            />
            {signedIn ? (
              <Link
                href={dashboardHref}
                className={cn(
                  "inline-flex h-8 items-center justify-center rounded-full px-4 text-body-small-medium transition-opacity duration-150 ease-out hover:opacity-90 motion-reduce:transition-none",
                  scrolled
                    ? "bg-fill-primary text-text-inverse"
                    : "bg-text-white text-text-black"
                )}
              >
                Open dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className={cn(
                    "hidden px-2 text-body-small-medium transition-opacity duration-150 ease-out hover:opacity-75 motion-reduce:transition-none sm:inline-flex",
                    scrolled
                      ? "text-text-secondary hover:text-text-primary"
                      : "text-text-white"
                  )}
                >
                  Sign in
                </Link>
                <Link
                  href="/onboarding"
                  className={cn(
                    "inline-flex h-8 items-center justify-center rounded-full px-4 text-body-small-medium transition-opacity duration-150 ease-out hover:opacity-90 motion-reduce:transition-none",
                    scrolled
                      ? "bg-fill-primary text-text-inverse"
                      : "bg-text-white text-text-black"
                  )}
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Band 1: Full-Viewport Evening Storefront Hero with Film-Grain Noise */}
        <section className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-text-black pt-16">
          <Image
            src="/editorial/hero-storefront.jpg"
            alt="Evening retail storefront promenade with shoppers carrying bags and parcels past a lit pickup locker"
            fill
            priority
            sizes="100vw"
            data-parallax="true"
            data-parallax-depth="24"
            className="editorial-parallax object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-text-black/45"
          />
          <div
            aria-hidden="true"
            className="editorial-hero-noise pointer-events-none absolute inset-0"
          />

          <div className="relative z-10 mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
            <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
              <h1 className="editorial-serif text-5xl leading-none font-normal tracking-tight text-text-white sm:text-6xl lg:text-7xl">
                Sell in Telegram.
                <br />
                Settle by KHQR.
              </h1>

              <p className="mt-5 max-w-prose text-base text-text-white">
                Run bilingual Khmer and English Telegram storefronts with
                instant Bakong settlement and live branch inventory.
              </p>

              <div className="mt-8 flex items-center justify-center">
                <Link
                  href={signedIn ? dashboardHref : "/onboarding"}
                  className="inline-flex h-11 items-center justify-center rounded-full bg-text-white px-6 text-body-small-medium text-text-black transition-opacity duration-150 ease-out hover:opacity-90 motion-reduce:transition-none"
                >
                  {signedIn ? "Open your dashboard" : "Start your store"}
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Deep Dark Merchant Strip Anchoring Hero Bottom */}
        <section
          aria-label="Merchants running on HangBong"
          className="w-full bg-text-black py-9 text-text-white"
        >
          <div className="mx-auto grid w-full max-w-6xl grid-cols-2 items-center gap-6 px-5 text-center sm:grid-cols-3 sm:px-8 lg:grid-cols-6">
            {TRUSTED_MERCHANTS.map((merchant) => (
              <span
                key={merchant}
                className="text-body-small-medium tracking-tight text-text-white"
              >
                {merchant}
              </span>
            ))}
          </div>
        </section>

        <SaasSections onBookDemo={() => setDemoDialogOpen(true)} />
      </main>

      <DemoBookingDialog
        open={demoDialogOpen}
        onOpenChange={setDemoDialogOpen}
      />
    </div>
  )
}
