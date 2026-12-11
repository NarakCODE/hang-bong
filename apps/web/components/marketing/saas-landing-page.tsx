"use client"

import * as React from "react"
import Link from "next/link"
import { Button } from "@workspace/ui/components/ui/button"

import "@/components/marketing/designs-here.css"
import "@/components/marketing/editorial-motion.css"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { CambodiaCoverage } from "@/components/marketing/cambodia-coverage"
import { FeatureGrid } from "@/components/marketing/feature-grid"
import { FooterGlow } from "@/components/marketing/footer-glow"
import { Hero31 } from "@/components/marketing/hero-31"
import { Pricing } from "@/components/marketing/pricing"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Menu09Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#footer", label: "Contact" },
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
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false)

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
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to main content
      </a>
      {/* Fixed Single-Line Header Using System Surface Tokens */}
      <header
        className={cn(
          "fixed top-0 right-0 left-0 z-40 transition-[background-color,border-color,color] duration-150 ease-out motion-reduce:transition-none",
          scrolled
            ? "border-b border-border-gray bg-bg-header text-text-primary backdrop-blur-md"
            : "dark border-b border-transparent bg-bg-transparent text-text-primary"
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-8">
          <Link
            href="/"
            aria-label="HangBong home"
            className="flex shrink-0 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo className="h-5 w-auto dark:text-text-primary" />
          </Link>

          <nav
            aria-label="Primary"
            className={cn(
              "hidden items-center gap-1 md:flex",
              scrolled
                ? "gap-7"
                : "rounded-full border border-border-gray/25 bg-bg-overlay p-1"
            )}
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn(
                  "text-body-small-medium transition-colors duration-150 ease-out motion-reduce:transition-none",
                  scrolled
                    ? "text-text-secondary hover:text-text-primary"
                    : "rounded-full px-3.5 py-1 text-text-white opacity-85 hover:opacity-100"
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <div className="hidden sm:block">
              <ThemeSwitcher variant="toggle" />
            </div>
            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className={cn(
                "rounded-full md:hidden",
                !scrolled && "text-text-white"
              )}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? (
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
              ) : (
                <HugeiconsIcon icon={Menu09Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
              )}
            </Button>
            {signedIn ? (
              <Button
                mode="secondary"
                size="small"
                href={dashboardHref}
                className="rounded-full"
                iconEnd={<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" aria-hidden="true" />}
              >
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Open dashboard</span>
              </Button>
            ) : (
              <>
                <Link
                  href="/login"
                  className={cn(
                    "hidden px-2.5 text-body-small-medium transition-colors duration-150 ease-out motion-reduce:transition-none sm:inline-flex",
                    scrolled
                      ? "text-text-secondary hover:text-text-primary"
                      : "text-text-white opacity-85 hover:opacity-100"
                  )}
                >
                  Sign in
                </Link>
                <Button
                  mode="secondary"
                  size="small"
                  href="/signup?next=/onboarding"
                  className="rounded-full"
                  iconEnd={<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" aria-hidden="true" />}
                >
                  Get started
                </Button>
              </>
            )}
          </div>
        </div>
        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="flex flex-col gap-1 border-t border-border-gray bg-bg-header px-5 py-3 text-text-primary backdrop-blur-md md:hidden"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-2 py-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none"
              >
                {item.label}
              </a>
            ))}
            {!signedIn ? (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-2 py-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none sm:hidden"
              >
                Sign in
              </Link>
            ) : null}
            <div className="flex items-center justify-between border-t border-border-gray pt-2 mt-1 px-2 sm:hidden">
              <span className="text-body-small-medium text-text-secondary">
                Theme
              </span>
              <ThemeSwitcher variant="toggle" />
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" tabIndex={-1} className="dh-scope outline-none">
        <Hero31 signedIn={signedIn} dashboardHref={dashboardHref} />
        <FeatureGrid />
        <CambodiaCoverage />
        <Pricing />
        <FooterGlow />
      </main>
    </div>
  )
}
