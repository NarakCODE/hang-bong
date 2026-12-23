"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { RiArrowRightSLine, RiCloseLine, RiMenuLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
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
import {
  applyLocaleToDocument,
  resolveSupportedLocale,
  setLocaleCookie,
} from "@/src/i18n/config"
import { BoardUIScope } from "@/components/ui/boardui-scope"
import { ButtonNextLink } from "@/components/ui/links"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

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
    <BoardUIScope>
      <div
        className={cx(
          "relative flex min-h-dvh flex-col bg-background-full text-text-primary",
          isKm && "leading-relaxed"
        )}
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-md focus:border focus:border-border-button-default focus:bg-background-full focus:px-3 focus:py-2 focus:text-body-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          {copy.nav.skipToMain}
        </a>

        <header
          data-floating-header="true"
          className="pointer-events-none fixed top-0 right-0 left-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4"
        >
          <div className="pointer-events-auto mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 rounded-2xl border border-border-button-default bg-background-full/80 px-4 text-text-primary shadow-dropdown backdrop-blur-xl sm:px-6">
            <Link
              href="/"
              aria-label="HangBong home"
              className="flex shrink-0 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <HangBongLogo
                variant="cobalt"
                className="h-5 w-auto dark:text-text-primary"
              />
            </Link>

            <nav
              aria-label="Primary"
              className="hidden items-center gap-6 md:flex"
            >
              {navLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className={cx(
                    "rounded-sm text-body-medium whitespace-nowrap text-text-secondary transition-colors duration-150 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
                    isKm && "leading-relaxed"
                  )}
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Button
                variant="secondary"
                size="small"
                type="button"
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

              <IconButton
                icon={mobileMenuOpen ? RiCloseLine : RiMenuLine}
                type="button"
                aria-label={
                  mobileMenuOpen ? copy.nav.closeMenu : copy.nav.openMenu
                }
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="md:hidden"
              />

              {signedIn ? (
                <ButtonNextLink
                  variant="secondary"
                  size="small"
                  trailingIcon={RiArrowRightSLine}
                  href={dashboardHref}
                >
                  <span className="sm:hidden">{copy.nav.dashboard}</span>
                  <span className="hidden sm:inline">
                    {copy.nav.openDashboard}
                  </span>
                </ButtonNextLink>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="hidden rounded-sm px-2.5 py-1.5 text-body-medium whitespace-nowrap text-text-secondary transition-colors duration-150 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none sm:inline-flex"
                  >
                    {copy.nav.signIn}
                  </Link>
                  <ButtonNextLink
                    variant="secondary"
                    size="small"
                    href="/signup?next=/onboarding"
                  >
                    {copy.nav.getStarted}
                  </ButtonNextLink>
                </>
              )}
            </div>
          </div>

          {mobileMenuOpen ? (
            <nav
              aria-label="Mobile navigation"
              className="pointer-events-auto mx-auto mt-2 flex max-h-[calc(100dvh-5rem)] w-full max-w-6xl flex-col gap-1 overflow-y-auto overscroll-contain rounded-2xl border border-border-button-default bg-background-full/80 px-4 py-3 text-text-primary shadow-dropdown backdrop-blur-xl md:hidden"
            >
              {navLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cx(
                    "rounded-lg px-3 py-2 text-body-medium text-text-secondary transition-colors duration-150 hover:bg-background-secondary-default hover:text-text-primary motion-reduce:transition-none",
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
                  className="rounded-lg px-3 py-2 text-body-medium text-text-secondary transition-colors duration-150 hover:bg-background-secondary-default hover:text-text-primary motion-reduce:transition-none sm:hidden"
                >
                  {copy.nav.signIn}
                </Link>
              ) : null}
              <div className="mt-1 flex items-center justify-between border-t border-separator-border px-3 pt-2 sm:hidden">
                <span className="text-body-medium text-text-secondary">
                  {copy.nav.language}
                </span>
                <Button
                  variant="secondary"
                  size="small"
                  type="button"
                  aria-label={copy.nav.switchLanguageAria}
                  onClick={handleToggleLocale}
                >
                  <span className={isKm ? "leading-relaxed" : undefined}>
                    {copy.nav.languageButtonLabel}
                  </span>
                </Button>
              </div>
              <div className="flex items-center justify-between px-3 pt-1 sm:hidden">
                <span className="text-body-medium text-text-secondary">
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
    </BoardUIScope>
  )
}
