"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { Input } from "@workspace/ui/components/base/input/input"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { SectionHeading } from "@/components/marketing/marketing-parts"
import type { Locale } from "@/lib/hangbong-types"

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
        className="scroll-mt-24 py-16 text-text-primary sm:py-24"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 text-center sm:px-6">
          <SectionHeading
            id="start-heading"
            line1={copy.headingLine1}
            line2={copy.headingLine2}
            subtitle={copy.subtitle}
            pill={{ lead: copy.pillLead, trail: copy.pillTrail }}
            isKm={isKm}
          />
          <form
            onSubmit={handleSubmit}
            className="mt-8 flex w-full max-w-md flex-col gap-2 sm:flex-row sm:items-start"
          >
            <div className="min-w-0 flex-1">
              <Input
                type="email"
                name="email"
                value={email}
                placeholder={copy.emailPlaceholder}
                aria-label={copy.emailLabel}
                isRequired
                onChange={(value) => setEmail(value)}
              />
            </div>
            <Button
              variant="secondary"
              size="small"
              type="submit"
              className="w-full shrink-0 sm:w-auto"
            >
              {copy.submitCta}
            </Button>
          </form>
        </div>
      </section>

      <footer
        id="footer"
        className="scroll-mt-24 border-t border-separator-border bg-background-full text-text-primary"
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-2 gap-8 py-12 sm:grid-cols-3 md:grid-cols-12">
            <div className="col-span-2 flex flex-col gap-3 sm:col-span-3 md:col-span-6">
              <Link
                href="/"
                aria-label="HangBong home"
                className="inline-flex w-fit items-center outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              >
                <HangBongLogo
                  variant="cobalt"
                  className="h-5 w-auto dark:text-text-primary"
                />
              </Link>
              <p className="max-w-xs text-body-regular text-text-secondary">
                {copy.tagline}
              </p>
            </div>

            {copy.columns.map((column) => (
              <div
                key={column.title}
                className="flex flex-col gap-2.5 md:col-span-2"
              >
                <h3
                  className={cx(
                    "text-body-2-medium text-text-tertiary",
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
                        className="text-body-regular text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus-ring motion-reduce:transition-none"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-4 border-t border-separator-border py-6 text-body-2-regular text-text-tertiary sm:flex-row sm:items-center sm:justify-between">
            <small className="order-2 text-body-2-regular sm:order-1">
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
