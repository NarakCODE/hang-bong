"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { RiArrowRightLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { ChatDemo } from "@/components/marketing/chat-demo"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import {
  COURIERS,
  CourierLogo,
  LandingHeading,
  motionVars,
  Photo,
} from "@/components/marketing/landing-parts"
import { LandingStory } from "@/components/marketing/landing-story"
import { Pricing } from "@/components/marketing/pricing"
import { ButtonNextLink } from "@/components/ui/links"
import type { Locale } from "@/lib/hangbong-types"
import {
  applyLocaleToDocument,
  resolveSupportedLocale,
  setLocaleCookie,
} from "@/src/i18n/config"

const QUIET_LINK =
  "rounded-sm text-body-regular text-white/80 outline-none transition-colors duration-150 hover:text-white focus-visible:ring-2 focus-visible:ring-border-focus-ring"

/** Always dark: the photographs set the light, in either theme. */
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
  const [localeOverride, setLocaleOverride] = React.useState<Locale | null>(
    null
  )
  const locale: Locale = localeOverride ?? resolveSupportedLocale(initialLocale)
  const copy = LANDING_COPY[locale]
  const isKm = locale === "km"
  const startHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const startLabel = signedIn ? copy.nav.openDashboard : copy.openShop
  const body = cx("text-headline-regular", isKm && "leading-relaxed")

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
    <div className="dark min-h-dvh bg-neutral-950 text-white [color-scheme:dark]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-background-full focus:px-3 focus:py-2 focus:text-body-medium focus:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        {copy.nav.skipToMain}
      </a>

      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            aria-label="HangBong home"
            className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
          >
            <HangBongLogo />
          </Link>
          <nav
            aria-label="Primary"
            className="flex items-center gap-5 whitespace-nowrap sm:gap-6"
          >
            <a href="#demo" className={cx(QUIET_LINK, "max-md:hidden")}>
              {copy.nav.tryIt}
            </a>
            <a href="#pricing" className={cx(QUIET_LINK, "max-sm:hidden")}>
              {copy.nav.pricing}
            </a>
            <a href="#faq" className={cx(QUIET_LINK, "max-md:hidden")}>
              {copy.nav.faq}
            </a>
            <button
              type="button"
              aria-label={copy.nav.switchLanguageAria}
              onClick={handleToggleLocale}
              className={cx(QUIET_LINK, "leading-relaxed")}
            >
              {copy.nav.languageButtonLabel}
            </button>
            <Link
              href={signedIn ? dashboardHref : "/login"}
              className={QUIET_LINK}
            >
              {signedIn ? copy.nav.openDashboard : copy.nav.signIn}
            </Link>
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="overflow-x-clip outline-none"
      >
        <section className="relative flex min-h-[max(100svh,640px)] items-end overflow-hidden">
          <Photo
            id="shophouse"
            alt={copy.hero.photoAlt}
            sizes="100vw"
            priority
            className="absolute inset-0 size-full object-[50%_60%] md:object-[50%_72%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-t from-neutral-950 via-neutral-950/65 via-45% to-neutral-950/30 md:via-neutral-950/40"
          />
          <div className="relative mx-auto grid w-full max-w-7xl items-end gap-6 px-5 pb-14 sm:px-8 md:grid-cols-[1.6fr_1fr] md:gap-16 md:pb-16">
            <h1
              style={motionVars({
                "--enter-y": "14px",
                "--enter-dur": "540ms",
                "--delay": "0ms",
              })}
              className={cx(
                "landing-enter font-medium",
                isKm
                  ? "text-[clamp(2.1rem,5vw,4rem)] leading-normal"
                  : "text-[clamp(2.75rem,7vw,5.75rem)] leading-[1.02] tracking-[-0.035em]"
              )}
            >
              {copy.hero.heading}
            </h1>
            <div>
              <p
                style={motionVars({
                  "--enter-y": "8px",
                  "--enter-dur": "450ms",
                  "--delay": "90ms",
                })}
                className={cx(body, "landing-enter text-white/85")}
              >
                {copy.hero.subtitle}
              </p>
              <div
                style={motionVars({
                  "--enter-y": "4px",
                  "--enter-dur": "390ms",
                  "--delay": "150ms",
                })}
                className="landing-enter mt-5 flex flex-wrap items-center gap-5"
              >
                <ButtonNextLink
                  href={startHref}
                  trailingIcon={RiArrowRightLine}
                >
                  {startLabel}
                </ButtonNextLink>
                <a href="#demo" className={QUIET_LINK}>
                  {copy.hero.trySample}
                </a>
              </div>
            </div>
          </div>
        </section>

        <LandingStory copy={copy.story} isKm={isKm} />

        <section
          id="demo"
          aria-labelledby="demo-heading"
          className="mx-auto max-w-7xl px-3 pt-16 sm:px-8 lg:pt-24"
        >
          <div className="grid items-end gap-4 px-2 sm:px-0 md:grid-cols-[1.25fr_1fr] md:gap-16">
            <LandingHeading id="demo-heading" isKm={isKm}>
              {copy.demo.heading}
            </LandingHeading>
            <p className={cx(body, "text-white/75")}>{copy.demo.subtitle}</p>
          </div>
          <div className="mt-8 lg:mt-10">
            <ChatDemo
              key={locale}
              locale={locale}
              startHref={startHref}
              startLabel={startLabel}
            />
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:py-36">
          <LandingHeading isKm={isKm}>{copy.everything.heading}</LandingHeading>
          <ul
            className={cx(
              "mt-8 grid gap-x-16 gap-y-4 text-title-3-medium text-white/85 md:grid-cols-2",
              isKm && "leading-relaxed"
            )}
          >
            {copy.everything.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <ul className="mt-12 flex flex-wrap gap-x-8 gap-y-5 border-t border-white/15 pt-8">
            {COURIERS.map((courier) => (
              <li
                key={courier.id}
                className="flex items-center gap-3 text-body-medium text-white/85"
              >
                <CourierLogo id={courier.id} />
                {courier.name}
              </li>
            ))}
          </ul>
        </section>

        <Pricing copy={copy.pricing} isKm={isKm} />

        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:py-36"
        >
          <LandingHeading id="faq-heading" isKm={isKm}>
            {copy.faq.heading}
          </LandingHeading>
          <dl className="mt-10 grid gap-x-16 gap-y-10 md:grid-cols-2">
            {copy.faq.items.map((item) => (
              <div
                key={item.question}
                className="border-t border-white/15 pt-5"
              >
                <dt
                  className={cx(
                    "text-headline-medium",
                    isKm && "leading-relaxed"
                  )}
                >
                  {item.question}
                </dt>
                <dd className={cx(body, "mt-2 max-w-lg text-white/70")}>
                  {item.answer}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="relative overflow-hidden">
          <Photo
            id="cafe"
            alt={copy.closing.photoAlt}
            sizes="100vw"
            className="absolute inset-0 size-full object-[50%_58%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-r from-neutral-950/90 via-neutral-950/50 to-neutral-950/10"
          />
          <div className="relative mx-auto flex min-h-140 max-w-7xl flex-col items-start justify-center px-5 py-20 sm:px-8">
            <h2
              className={cx(
                "max-w-2xl font-medium",
                isKm
                  ? "text-[clamp(2rem,4.4vw,3.5rem)] leading-normal"
                  : "text-[clamp(2.25rem,5.5vw,4.5rem)] leading-[1.05] tracking-[-0.035em]"
              )}
            >
              {copy.closing.heading}
            </h2>
            <p className={cx(body, "mt-4 max-w-md text-white/85")}>
              {copy.closing.subtitle}
            </p>
            <ButtonNextLink href={startHref} className="mt-6">
              {startLabel}
            </ButtonNextLink>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-5 py-8 text-body-regular text-white/65 sm:px-8">
        <span>{copy.footer.copyright}</span>
        <span className="flex gap-6">
          <Link href="/privacy" className={QUIET_LINK}>
            {copy.footer.privacy}
          </Link>
          <Link href="/terms" className={QUIET_LINK}>
            {copy.footer.terms}
          </Link>
        </span>
      </footer>
    </div>
  )
}
