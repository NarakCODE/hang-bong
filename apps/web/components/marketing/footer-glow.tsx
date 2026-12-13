"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { HangBongLogo } from "@/components/brand/hangbong-logo"

const FOOTER_COLUMNS = [
  {
    title: "Platform",
    links: [
      { label: "Live workflow", href: "#demo" },
      { label: "Modules", href: "#features" },
      { label: "Channels", href: "#channels" },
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
    <>
      <section
        id="start"
        aria-labelledby="start-heading"
        className="scroll-mt-20 bg-bg-base py-16 text-text-primary sm:py-24"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 text-center sm:px-6">
          <Tag className="gap-2 border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-secondary">
            <span className="font-medium text-text-primary">Free to start</span>
            <span>No per-order commission</span>
          </Tag>

          <h2
            id="start-heading"
            className="mt-6 max-w-xl text-3xl font-medium tracking-tight text-balance sm:text-5xl"
          >
            <span className="block text-text-primary">
              Start with HangBong.
            </span>
            <span className="block text-text-secondary">
              Launch in minutes.
            </span>
          </h2>

          <p className="mt-4 max-w-md text-body-regular leading-relaxed text-text-secondary">
            Connect your Telegram bot, upload Khmer and English products, and
            accept Bakong KHQR across every branch.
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
      </section>

      <footer
        id="footer"
        className="scroll-mt-20 border-t border-border-gray bg-bg-base text-text-primary"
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
                Telegram Mini App storefronts, omnichannel chat, and Bakong
                KHQR settlement for Cambodian merchants.
              </p>
            </div>

            {FOOTER_COLUMNS.map((column) => (
              <div
                key={column.title}
                className="flex flex-col gap-2.5 md:col-span-2"
              >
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

          <div className="flex flex-col gap-4 border-t border-border-gray py-6 text-body-mini-regular text-text-tertiary sm:flex-row sm:items-center sm:justify-between">
            <small className="order-2 text-body-mini-regular sm:order-1">
              Copyright 2026 HangBong. All rights reserved.
            </small>
            <nav
              aria-label="Footer links"
              className="order-1 flex items-center gap-5 sm:order-2"
            >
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
    </>
  )
}
