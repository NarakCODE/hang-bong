"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight01Icon,
  Cancel01Icon,
  Menu09Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { BentoShowcase } from "@/components/marketing/bento-showcase"
import { CambodiaCoverage } from "@/components/marketing/cambodia-coverage"
import { ChannelConnect } from "@/components/marketing/channel-connect"
import { FaqSection } from "@/components/marketing/faq-section"
import { FeatureGrid } from "@/components/marketing/feature-grid"
import { FooterGlow } from "@/components/marketing/footer-glow"
import { Hero31 } from "@/components/marketing/hero-31"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { Pricing } from "@/components/marketing/pricing"
import { ThemeSwitcher } from "@/components/theme-switcher"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import {
  applyLocaleToDocument,
  resolveSupportedLocale,
  setLocaleCookie,
} from "@/src/i18n/config"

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
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false)
  const [localeOverride, setLocaleOverride] = React.useState<Locale | null>(
    null
  )

  const locale: Locale = localeOverride ?? resolveSupportedLocale(initialLocale)
  const copy = LANDING_COPY[locale]
  const isKm = locale === "km"

  const navLinks = React.useMemo(
    () =>
      [
        { href: "#demo", label: copy.nav.workflow },
        { href: "#features", label: copy.nav.modules },
        { href: "#channels", label: copy.nav.channels },
        { href: "#coverage", label: copy.nav.coverage },
        { href: "#pricing", label: copy.nav.pricing },
        { href: "#faq", label: copy.nav.faq },
      ] as const,
    [copy]
  )

  React.useEffect(() => {
    applyLocaleToDocument(locale)
  }, [locale])

  function handleToggleLocale() {
    const nextLocale: Locale = locale === "en" ? "km" : "en"
    setLocaleOverride(nextLocale)
    setLocaleCookie(nextLocale)
    applyLocaleToDocument(nextLocale)
    router.refresh()
  }

  return (
    <div
      className={cn(
        "relative flex min-h-dvh flex-col bg-bg-base text-text-primary",
        isKm && "leading-relaxed"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-md focus:border focus:border-border-gray focus:bg-bg-primary focus:px-3 focus:py-2 focus:text-body-small-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {copy.nav.skipToMain}
      </a>

      <header
        data-floating-header="true"
        className="pointer-events-none fixed top-0 right-0 left-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4"
      >
        <div className="floating-glass-nav pointer-events-auto mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 rounded-2xl border border-border-gray px-4 text-text-primary transition-[background-color,border-color] duration-150 ease-out motion-reduce:transition-none sm:px-6">
          <Link
            href="/"
            aria-label="HangBong home"
            className="flex shrink-0 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo
              variant="cobalt"
              className="h-5 w-auto dark:text-text-primary"
            />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn(
                  "whitespace-nowrap text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                  isKm && "leading-relaxed"
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              type="button"
              mode="ghost"
              size="small"
              aria-label={copy.nav.switchLanguageAria}
              onClick={handleToggleLocale}
              className="hidden w-12 justify-center sm:inline-flex"
            >
              <span className={isKm ? "leading-relaxed" : undefined}>
                {copy.nav.languageButtonLabel}
              </span>
            </Button>

            <div className="hidden sm:block">
              <ThemeSwitcher variant="toggle" />
            </div>

            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label={
                mobileMenuOpen ? copy.nav.closeMenu : copy.nav.openMenu
              }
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
                <span className="sm:hidden">{copy.nav.dashboard}</span>
                <span className="hidden sm:inline">
                  {copy.nav.openDashboard}
                </span>
              </Button>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden whitespace-nowrap px-2.5 py-1.5 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:inline-flex"
                >
                  {copy.nav.signIn}
                </Link>
                <Button
                  mode="secondary"
                  size="small"
                  href="/signup?next=/onboarding"
                >
                  {copy.nav.getStarted}
                </Button>
              </>
            )}
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="floating-glass-nav pointer-events-auto mx-auto mt-2 flex max-h-[calc(100dvh-5rem)] w-full max-w-6xl flex-col gap-1 overflow-y-auto overscroll-contain rounded-2xl border border-border-gray px-4 py-3 text-text-primary md:hidden"
          >
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "rounded-lg px-3 py-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none",
                  isKm && "leading-relaxed"
                )}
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
                {copy.nav.signIn}
              </Link>
            ) : null}
            <div className="mt-1 flex items-center justify-between border-t border-border-gray px-3 pt-2 sm:hidden">
              <span className="text-body-small-medium text-text-secondary">
                {copy.nav.language}
              </span>
              <Button
                type="button"
                mode="ghost"
                size="small"
                aria-label={copy.nav.switchLanguageAria}
                onClick={handleToggleLocale}
              >
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {copy.nav.languageButtonLabel}
                </span>
              </Button>
            </div>
            <div className="flex items-center justify-between px-3 pt-1 sm:hidden">
              <span className="text-body-small-medium text-text-secondary">
                {copy.nav.theme}
              </span>
              <ThemeSwitcher variant="toggle" />
            </div>
          </nav>
        ) : null}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 scroll-mt-24 overflow-x-clip outline-none"
      >
        <Hero31
          signedIn={signedIn}
          dashboardHref={dashboardHref}
          locale={locale}
        />
        <BentoShowcase locale={locale} />
        <FeatureGrid locale={locale} />
        <ChannelConnect locale={locale} />
        <CambodiaCoverage locale={locale} />
        <Pricing locale={locale} />
        <FaqSection locale={locale} />
        <FooterGlow locale={locale} />
      </main>
    </div>
  )
}
