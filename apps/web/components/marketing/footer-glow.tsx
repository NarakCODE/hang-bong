"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { HangBongLogo } from "@/components/brand/hangbong-logo"

const FOOTER_COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "Coverage", href: "#coverage" },
      { label: "Pricing", href: "#pricing" },
    ],
  },
  {
    title: "Merchant",
    links: [
      { label: "Store setup", href: "/onboarding" },
      { label: "Dashboard", href: "/dashboard" },
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/signup" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy policy", href: "/privacy" },
      { label: "Terms of service", href: "/terms" },
      { label: "Reset password", href: "/forgot-password" },
    ],
  },
] as const

export function FooterGlow() {
  const router = useRouter()
  const [email, setEmail] = React.useState("")

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = email.trim()
    const target = trimmed
      ? `/signup?next=/onboarding&email=${encodeURIComponent(trimmed)}`
      : "/signup?next=/onboarding"
    router.push(target)
  }

  return (
    <footer
      id="footer"
      className="scroll-mt-20 border-t border-border-gray bg-bg-secondary text-text-primary"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-8 sm:py-16">
        <div className="flex flex-col items-start justify-between gap-6 border-b border-border-gray pb-12 md:flex-row md:items-center">
          <div className="max-w-lg">
            <h2 className="text-title-small-medium tracking-tight text-text-primary">
              Launch your Telegram store in minutes
            </h2>
            <p className="mt-1.5 text-body-small-regular text-text-secondary">
              Connect your bot, upload products, and start accepting Bakong KHQR.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex w-full max-w-md flex-col gap-2 sm:flex-row sm:items-start"
          >
            <div className="min-w-0 flex-1">
              <Input
                type="email"
                name="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Work email"
                aria-label="Work email"
                reserveFeedbackSpace={false}
                required
              />
            </div>
            <Button
              type="submit"
              mode="secondary"
              className="w-full shrink-0 sm:w-auto"
              iconEnd={
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  strokeWidth={2}
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
              }
            >
              Get started
            </Button>
          </form>
        </div>

        <div className="grid grid-cols-2 gap-8 py-12 md:grid-cols-12">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-6">
            <Link
              href="/"
              aria-label="HangBong home"
              className="inline-flex w-fit items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HangBongLogo className="h-5 w-auto dark:text-text-primary" />
            </Link>
            <p className="max-w-xs text-body-small-regular text-text-secondary">
              Telegram Mini App storefronts, omnichannel chat, and Bakong KHQR
              settlement for Cambodian merchants.
            </p>
          </div>

          {FOOTER_COLUMNS.map((column) => (
            <div key={column.title} className="flex flex-col gap-2.5 md:col-span-2">
              <h3 className="text-body-mini-medium text-text-tertiary">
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

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-gray pt-6 text-body-mini-regular text-text-tertiary">
          <small className="text-body-mini-regular">
            Copyright 2026 HangBong. All rights reserved.
          </small>
          <nav aria-label="Footer links" className="flex items-center gap-5">
            <Link
              href="/privacy"
              className="transition-colors duration-150 ease-out hover:text-text-primary"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="transition-colors duration-150 ease-out hover:text-text-primary"
            >
              Terms
            </Link>
            <Link
              href="/login"
              className="transition-colors duration-150 ease-out hover:text-text-primary"
            >
              Sign in
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  )
}
