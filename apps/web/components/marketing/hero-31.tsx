"use client"

import * as React from "react"
import Image from "next/image"
import {
  ArrowRight01Icon,
  Message01Icon,
  QrCodeIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  HERO_CUSTOMER_ROWS,
  HERO_INBOX_THREADS,
} from "@/components/marketing/demo-data"

interface Hero31Props {
  signedIn: boolean
  dashboardHref: string
}

type ShowcaseView = "checkout" | "inbox" | "customers"

const SUPPORTED_CHANNELS = [
  "telegram",
  "messenger",
  "instagram",
  "whatsapp",
] as const

const SHOWCASE_MODES: readonly {
  id: ShowcaseView
  label: string
  mobileLabel: string
  icon: typeof QrCodeIcon
}[] = [
  { id: "checkout", label: "Mini App & KHQR", mobileLabel: "KHQR", icon: QrCodeIcon },
  { id: "inbox", label: "Omnichannel inbox", mobileLabel: "Inbox", icon: Message01Icon },
  { id: "customers", label: "CRM & loyalty", mobileLabel: "CRM", icon: UserGroupIcon },
]

function SampleKhqrMatrix() {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-label="Sample Bakong KHQR code"
      role="img"
      className="size-24 shrink-0 text-text-black"
    >
      <rect width="64" height="64" fill="none" />
      <path
        fill="currentColor"
        d="M4 4h18v18H4V4zm4 4v10h10V8H8zm3 3h4v4h-4v-4zM42 4h18v18H42V4zm4 4v10h10V8H46zm3 3h4v4h-4v-4zM4 42h18v18H4V42zm4 4v10h10V46H8zm3 3h4v4h-4v-4zM26 6h4v4h-4V6zm8 0h4v8h-4V6zm-8 8h4v8h-4v-8zm8 4h4v4h-4v-4zm-4 8h8v4h-8v-4zm12 0h6v4h-6v-4zM6 26h8v4H6v-4zm12 0h4v8h-4v-8zm8 6h6v6h-6v-6zm10-4h4v10h-4V28zm8 0h16v4H44v-4zm0 8h4v12h-4V36zm8 0h8v4h-8v-4zm-26 6h8v4h-8v-4zm-6 8h6v10h-6V50zm10 0h4v4h-4v-4zm8 4h10v6H40v-6zm14-8h6v8h-6v-8zm-10 2h4v4h-4v-4zm10 10h6v2h-6v-2z"
      />
    </svg>
  )
}

const HERO_STACK = [
  {
    src: "/landing/hero-1.jpeg",
    alt: "Merchant packing customer orders at a retail workbench",
  },
  {
    src: "/landing/hero-2.jpeg",
    alt: "Bakong KHQR countertop stand beside printed dispatch receipts",
  },
  {
    src: "/landing/hero-3.jpeg",
    alt: "Evening Cambodian storefront lit inside with hanging merchandise",
  },
] as const

export function Hero31({ signedIn, dashboardHref }: Hero31Props) {
  const [activeView, setActiveView] = React.useState<ShowcaseView>("checkout")
  const ctaHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const ctaLabel = signedIn ? "Open dashboard" : "Start selling"

  return (
    <section className="relative min-h-dvh overflow-hidden border-b border-border-gray bg-bg-base text-text-primary">
      {/* Full-viewport background triptych on desktop, featured storefront photo on mobile */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid grid-cols-1 md:grid-cols-3"
      >
        {HERO_STACK.map((image, index) => (
          <div
            key={image.src}
            className={
              index === 2
                ? "relative min-h-0"
                : "relative hidden min-h-0 md:block"
            }
          >
            <Image
              src={image.src}
              alt=""
              fill
              priority={index === 2 || index === 0}
              sizes="(max-width: 767px) 100vw, 34vw"
              className="object-cover"
            />
          </div>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-text-black/65"
      />

      <div className="relative mx-auto grid min-h-dvh w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 pt-24 pb-16 sm:px-8 sm:pt-28 sm:pb-20 lg:grid-cols-12 lg:gap-12">
        <div className="dark flex min-w-0 flex-col items-start gap-6 lg:col-span-5">
          <div className="flex flex-col gap-4">
            <h1 className="text-4xl font-medium tracking-tight text-balance text-text-white sm:text-5xl">
              Run your Telegram store from one console
            </h1>
            <p className="max-w-prose text-body-regular leading-relaxed text-pretty text-text-white opacity-85 sm:text-title-mini-regular sm:leading-relaxed">
              Customers browse your bilingual Khmer and English Mini App and
              pay with Bakong KHQR. Your team manages omnichannel chat,
              customers, stock, and couriers together.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              mode="primary"
              size="large"
              href={ctaHref}
              iconEnd={
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  strokeWidth={2}
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
              }
            >
              {ctaLabel}
            </Button>
            <Button mode="secondary" size="large" href="#features">
              Explore platform
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-2">
              {SUPPORTED_CHANNELS.map((provider) => (
                <ChannelProviderIcon
                  key={provider}
                  provider={provider}
                  className="size-4"
                />
              ))}
            </div>
            <span className="text-body-mini-regular text-text-white opacity-80">
              Telegram Mini App, Messenger, Instagram, WhatsApp & Bakong KHQR
            </span>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7">
          {/* Concentric shell: outer rounded-2xl (18px) = p-2 (8px) + inner rounded-lg (10px) */}
          <div className="rounded-2xl border border-border-gray bg-bg-secondary p-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-1 pb-2.5">
              <SegmentedTabs.Root
                size="small"
                value={activeView}
                onValueChange={(next) => setActiveView(next as ShowcaseView)}
                className="max-w-full"
              >
                <SegmentedTabs.List aria-label="Product workflow preview">
                  {SHOWCASE_MODES.map((mode) => (
                    <SegmentedTabs.Trigger
                      key={mode.id}
                      value={mode.id}
                      className="gap-1.5"
                    >
                      <HugeiconsIcon
                        icon={mode.icon}
                        strokeWidth={2}
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      <span className="sm:hidden">{mode.mobileLabel}</span>
                      <span className="hidden sm:inline">{mode.label}</span>
                    </SegmentedTabs.Trigger>
                  ))}
                </SegmentedTabs.List>
              </SegmentedTabs.Root>

              <span className="hidden font-mono text-body-micro-regular text-text-tertiary tabular-nums sm:inline">
                @roastbkk1_bot
              </span>
            </div>

            {activeView === "checkout" ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <div className="flex flex-col justify-between gap-4 rounded-lg bg-bg-primary p-4 sm:col-span-7">
                  <div className="flex items-center gap-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-md">
                      <Image
                        src="/landing/hero-1.jpeg"
                        alt="Packaged coffee bags and artisan goods prepared at counter"
                        fill
                        sizes="56px"
                        className="object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-body-regular-medium text-text-primary">
                          Roast & Co. BKK1
                        </p>
                        <Badge title="Mini App" type="blue" size="small" />
                      </div>
                      <p className="truncate text-body-mini-regular text-text-secondary">
                        Bilingual catalog · 15 min hold
                      </p>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-2.5 text-body-small-regular">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-text-primary">
                        Mondulkiri roast · 250g × 2
                      </span>
                      <span className="shrink-0 text-text-primary tabular-nums">
                        $18.00
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-text-secondary">
                        Iced latte box · BKK1 pickup
                      </span>
                      <span className="shrink-0 text-text-secondary tabular-nums">
                        $6.50
                      </span>
                    </div>
                  </div>

                  <Separator />

                  <div className="flex items-baseline justify-between gap-3">
                    <div>
                      <p className="text-body-mini-regular text-text-tertiary">
                        Order #1048 total
                      </p>
                      <p className="text-title-mini-medium text-text-primary tabular-nums">
                        $24.50
                      </p>
                    </div>
                    <p className="text-body-small-regular text-text-secondary tabular-nums">
                      100,450 ៛
                    </p>
                  </div>
                </div>

                {/* Dark-on-light QR block stays scannable in both light and dark modes */}
                <div className="flex flex-col items-center justify-between gap-3 rounded-lg bg-bg-primary p-4 sm:col-span-5">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-body-mini-medium text-text-primary">
                      Bakong KHQR
                    </span>
                    <Badge title="Paid · 1.4s" type="green" size="small" />
                  </div>

                  <div className="rounded-md bg-text-white p-2.5 text-text-black outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10">
                    <SampleKhqrMatrix />
                  </div>

                  <div className="w-full text-center">
                    <p className="text-body-mini-medium text-text-primary">
                      ABA · ACLEDA · Wing
                    </p>
                    <p className="text-body-micro-regular text-text-tertiary">
                      Verified automatically
                    </p>
                  </div>
                </div>
              </div>
            ) : null}

            {activeView === "inbox" ? (
              <div className="overflow-hidden rounded-lg bg-bg-primary">
                <div className="flex items-center justify-between gap-3 border-b border-border-gray px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      Unified inbox queue
                    </span>
                    <Badge title="3 active" type="blue" size="small" />
                  </div>
                  <span className="text-body-mini-regular text-text-tertiary">
                    Auto-linked to orders
                  </span>
                </div>

                <ul className="divide-y divide-border-gray">
                  {HERO_INBOX_THREADS.map((thread) => (
                    <li
                      key={thread.id}
                      className="flex items-start gap-3 px-4 py-3.5"
                    >
                      <div className="mt-0.5 shrink-0">
                        <ChannelProviderIcon
                          provider={thread.channel}
                          className="size-4"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-body-small-medium text-text-primary">
                            {thread.customer}
                          </span>
                          <div className="flex items-center gap-2 text-body-mini-regular tabular-nums">
                            <span className="text-text-tertiary">
                              {thread.orderRef}
                            </span>
                            <span className="font-medium text-text-primary">
                              {thread.amount}
                            </span>
                            <span className="text-text-tertiary">
                              {thread.time}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 truncate text-body-small-regular text-text-secondary">
                          {thread.message}
                        </p>
                      </div>
                      <Badge
                        title={thread.status}
                        type={thread.status === "Paid" ? "green" : "gray"}
                        size="small"
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {activeView === "customers" ? (
              <div className="overflow-hidden rounded-lg bg-bg-primary">
                <div className="flex items-center justify-between gap-3 border-b border-border-gray px-4 py-3">
                  <span className="text-body-small-medium text-text-primary">
                    Bot & Mini App buyers
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                    Captured automatically on /start
                  </span>
                </div>

                <table className="w-full table-fixed text-left">
                  <thead className="border-b border-border-gray text-body-mini-medium text-text-tertiary">
                    <tr>
                      <th className="w-5/12 px-4 py-2.5 font-medium">
                        Customer
                      </th>
                      <th className="w-4/12 px-3 py-2.5 font-medium sm:w-3/12">
                        Segment
                      </th>
                      <th className="hidden w-2/12 px-3 py-2.5 text-right font-medium sm:table-cell">
                        Points
                      </th>
                      <th className="w-3/12 px-4 py-2.5 text-right font-medium sm:w-2/12">
                        Spent
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-gray text-body-small-regular">
                    {HERO_CUSTOMER_ROWS.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3">
                          <p className="truncate font-medium text-text-primary">
                            {row.name}
                          </p>
                          <p className="truncate text-body-mini-regular text-text-tertiary">
                            {row.handle}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <Badge title={row.segment} type="gray" size="small" />
                        </td>
                        <td className="hidden px-3 py-3 text-right text-text-secondary tabular-nums sm:table-cell">
                          {row.points}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-text-primary tabular-nums">
                          {row.spent}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
