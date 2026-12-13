"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export function FooterGlow({ locale = "en" }: { locale?: Locale }) {
  const router = useRouter()
  const [email, setEmail] = React.useState("")

  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].footer

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = email.trim()
    const target = trimmed
      ? `/signup?next=/onboarding&email=${encodeURIComponent(trimmed)}`
      : "/signup?next=/onboarding"
    router.push(target)
  }

  return (
    <>
      <section
        id="start"
        aria-labelledby="start-heading"
        className="scroll-mt-24 bg-bg-base py-16 text-text-primary sm:py-24"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 text-center sm:px-6">
          <span
            className={cn(
              "inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            <span className="font-medium text-text-primary">
              {copy.pillLead}
            </span>
            <span>{copy.pillTrail}</span>
          </span>

          <h2
            id="start-heading"
            className={cn(
              "mt-6 max-w-xl text-3xl font-medium tracking-tight text-balance sm:text-5xl",
              isKm && "leading-relaxed"
            )}
          >
            <span className="block text-text-primary">
              {copy.headingLine1}
            </span>
            <span className="block text-text-secondary">
              {copy.headingLine2}
            </span>
          </h2>

          <p className="mt-4 max-w-md text-body-regular leading-relaxed text-text-secondary">
            {copy.subtitle}
          </p>

          <form
            onSubmit={handleSubmit}
            className="mt-8 flex w-full max-w-md flex-col gap-2 sm:flex-row sm:items-start"
          >
            <div className="min-w-0 flex-1">
              <Input
                type="email"
                name="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={copy.emailPlaceholder}
                aria-label={copy.emailLabel}
                reserveFeedbackSpace={false}
                required
              />
            </div>
            <Button
              type="submit"
              mode="secondary"
              className="w-full shrink-0 sm:w-auto"
            >
              {copy.submitCta}
            </Button>
          </form>
        </div>
      </section>

      <footer
        id="footer"
        className="scroll-mt-24 border-t border-border-gray bg-bg-base text-text-primary"
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-2 gap-8 py-12 sm:grid-cols-3 md:grid-cols-12">
            <div className="col-span-2 flex flex-col gap-3 sm:col-span-3 md:col-span-6">
              <Link
                href="/"
                aria-label="HangBong home"
                className="inline-flex w-fit items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <HangBongLogo
                  variant="cobalt"
                  className="h-5 w-auto dark:text-text-primary"
                />
              </Link>
              <p className="max-w-xs text-body-small-regular text-text-secondary">
                {copy.tagline}
              </p>
            </div>

            {copy.columns.map((column) => (
              <div
                key={column.title}
                className="flex flex-col gap-2.5 md:col-span-2"
              >
                <h3
                  className={cn(
                    "text-body-mini-medium text-text-tertiary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {column.title}
                </h3>
                <ul className="flex flex-col gap-2">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        href={link.href}
                        className="text-body-small-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-4 border-t border-border-gray py-6 text-body-mini-regular text-text-tertiary sm:flex-row sm:items-center sm:justify-between">
            <small className="order-2 text-body-mini-regular sm:order-1">
              {copy.copyright}
            </small>
            <nav
              aria-label="Footer links"
              className="order-1 flex items-center gap-5 sm:order-2"
            >
              <Link
                href="/privacy"
                className="transition-colors duration-150 ease-out hover:text-text-primary"
              >
                {copy.privacy}
              </Link>
              <Link
                href="/terms"
                className="transition-colors duration-150 ease-out hover:text-text-primary"
              >
                {copy.terms}
              </Link>
              <Link
                href="/login"
                className="transition-colors duration-150 ease-out hover:text-text-primary"
              >
                {copy.signIn}
              </Link>
            </nav>
          </div>
        </div>
      </footer>
    </>
  )
}
