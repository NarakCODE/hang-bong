"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowRight01Icon,
  Cancel01Icon,
  Menu09Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { CambodiaCoverage } from "@/components/marketing/cambodia-coverage"
import { FeatureGrid } from "@/components/marketing/feature-grid"
import { FooterGlow } from "@/components/marketing/footer-glow"
import { Hero31 } from "@/components/marketing/hero-31"
import { Pricing } from "@/components/marketing/pricing"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { cn } from "@/lib/utils"

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#coverage", label: "Coverage" },
  { href: "#pricing", label: "Pricing" },
] as const

export function SaasLandingPage({
  signedIn,
  dashboardHref,
}: {
  signedIn: boolean
  dashboardHref: string
}) {
  const [scrolled, setScrolled] = React.useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false)

  React.useEffect(() => {
    const updateScroll = () => {
      setScrolled(window.scrollY > 12)
    }
    updateScroll()
    window.addEventListener("scroll", updateScroll, { passive: true })
    return () => window.removeEventListener("scroll", updateScroll)
  }, [])

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg-base text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to main content
      </a>

      <header
        className={cn(
          "fixed top-0 right-0 left-0 z-40 border-b transition-[background-color,border-color] duration-150 ease-out motion-reduce:transition-none",
          scrolled
            ? "border-border-gray bg-bg-base text-text-primary"
            : "dark border-transparent bg-bg-transparent text-text-white"
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link
            href="/"
            aria-label="HangBong home"
            className="flex shrink-0 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo
              className={cn(
                "h-5 w-auto",
                scrolled
                  ? "dark:text-text-primary"
                  : "text-text-white"
              )}
            />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn(
                  "text-body-small-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                  scrolled
                    ? "text-text-secondary hover:text-text-primary"
                    : "text-text-white opacity-85 hover:opacity-100"
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden sm:block">
              <ThemeSwitcher variant="toggle" />
            </div>

            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className="md:hidden"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? (
                <HugeiconsIcon
                  icon={Cancel01Icon}
                  strokeWidth={2}
                  className="size-4"
                  aria-hidden="true"
                />
              ) : (
                <HugeiconsIcon
                  icon={Menu09Icon}
                  strokeWidth={2}
                  className="size-4"
                  aria-hidden="true"
                />
              )}
            </Button>

            {signedIn ? (
              <Button
                mode="secondary"
                size="small"
                href={dashboardHref}
                iconEnd={
                  <HugeiconsIcon
                    icon={ArrowRight01Icon}
                    strokeWidth={2}
                    className="size-3.5"
                    aria-hidden="true"
                  />
                }
              >
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Open dashboard</span>
              </Button>
            ) : (
              <>
                <Link
                  href="/login"
                  className={cn(
                    "hidden px-2.5 py-1.5 text-body-small-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:inline-flex",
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
                  iconEnd={
                    <HugeiconsIcon
                      icon={ArrowRight01Icon}
                      strokeWidth={2}
                      className="size-3.5"
                      aria-hidden="true"
                    />
                  }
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
            className="flex max-h-[calc(100dvh-4rem)] flex-col gap-1 overflow-y-auto overscroll-contain border-t border-border-gray bg-bg-base px-4 py-3 text-text-primary md:hidden"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none"
              >
                {item.label}
              </a>
            ))}
            {!signedIn ? (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none sm:hidden"
              >
                Sign in
              </Link>
            ) : null}
            <div className="mt-1 flex items-center justify-between border-t border-border-gray px-3 pt-2 sm:hidden">
              <span className="text-body-small-medium text-text-secondary">
                Theme
              </span>
              <ThemeSwitcher variant="toggle" />
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" tabIndex={-1} className="outline-none">
        <Hero31 signedIn={signedIn} dashboardHref={dashboardHref} />
        <FeatureGrid />
        <CambodiaCoverage />
        <Pricing />
        <FooterGlow />
      </main>
    </div>
  )
}
