import Image from "next/image"

import { Button } from "@workspace/ui/components/ui/button"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

interface Hero31Props {
  signedIn: boolean
  dashboardHref: string
}

const HERO_STACK = [
  "/landing/hero-1.jpeg",
  "/landing/hero-2.jpeg",
  "/landing/hero-3.jpeg",
] as const

const SIDES = [
  {
    id: "a",
    title: "Side A",
    label: "Customer",
    items: [
      {
        title: "Bilingual Mini App",
        detail: "Storefront inside Telegram",
      },
      {
        title: "Checkout in Telegram",
        detail: "Direct order routing",
      },
    ],
  },
  {
    id: "b",
    title: "Side B",
    label: "Merchant",
    items: [
      {
        title: "Take orders",
        detail: "One control panel",
      },
      {
        title: "Verify Bakong KHQR",
        detail: "Instant payment verification",
      },
      {
        title: "Multi-branch stock",
        detail: "Synced across locations",
      },
    ],
  },
] as const

export function Hero31({ signedIn, dashboardHref }: Hero31Props) {
  const ctaHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const ctaLabel = signedIn ? "Open dashboard" : "Start selling"

  return (
    <section className="bg-bg-base text-text-primary">
      <div className="dark relative min-h-dvh overflow-hidden border-b border-border-gray">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid grid-cols-3"
        >
          {HERO_STACK.map((src, index) => (
            <div key={src} className="relative min-h-0">
              <Image
                src={src}
                alt=""
                fill
                priority={index === 0}
                sizes="100vw"
                className="object-cover"
              />
            </div>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-text-black/55"
        />
        <div className="relative mx-auto flex min-h-dvh max-w-6xl flex-col justify-center gap-12 px-5 py-24 sm:px-8 sm:py-28">
          <div className="flex max-w-2xl flex-col items-start gap-5">
            <h1 className="text-5xl font-medium tracking-tight text-balance text-text-primary sm:text-6xl">
              One workspace for Telegram commerce
            </h1>
            <p className="max-w-prose text-title-mini-regular text-pretty text-text-secondary">
              Customers browse a bilingual Khmer and English Mini App and check
              out inside Telegram. Your team verifies Bakong KHQR and tracks
              multi-branch stock from one control panel.
            </p>
            <Button
              mode="primary"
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
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
            {SIDES.map((side) => (
              <div key={side.id} className="flex min-w-0 flex-col gap-4">
                <div className="flex min-w-0 items-baseline justify-between gap-3">
                  <h2 className="text-title-small-medium text-text-primary">
                    {side.title}
                  </h2>
                  <span className="shrink-0 text-body-small-regular text-text-secondary">
                    {side.label}
                  </span>
                </div>
                <ul className="flex flex-col gap-4">
                  {side.items.map((item) => (
                    <li key={item.title} className="flex min-w-0 flex-col gap-1">
                      <span className="text-title-mini-medium text-text-primary">
                        {item.title}
                      </span>
                      <span className="text-body-regular-spaced text-text-secondary">
                        {item.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
