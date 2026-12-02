"use client"

import { ArrowRight } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { TRUSTED_MERCHANTS } from "@/components/marketing/demo-data"
import { DitherWave } from "@/components/marketing/dither-wave"

interface Hero31Props {
  signedIn: boolean
  dashboardHref: string
}

const PREVIEW_ORDERS = [
  {
    id: "#HB-2048",
    customer: "Sokha Meas",
    channel: "Telegram Mini App",
    status: "Paid",
    statusTone: "green" as const,
    amount: "$14.50",
  },
  {
    id: "#HB-2047",
    customer: "Dara Pich",
    channel: "Bot checkout",
    status: "Preparing",
    statusTone: "blue" as const,
    amount: "$8.00",
  },
  {
    id: "#HB-2046",
    customer: "Vanna Keo",
    channel: "Telegram Mini App",
    status: "Paid",
    statusTone: "green" as const,
    amount: "$26.00",
  },
  {
    id: "#HB-2045",
    customer: "Nita Chhim",
    channel: "Bot checkout",
    status: "Pending",
    statusTone: "amber" as const,
    amount: "$11.25",
  },
] as const

export function Hero31({ signedIn, dashboardHref }: Hero31Props) {
  const ctaHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const ctaLabel = signedIn ? "Open dashboard" : "Get started free"

  return (
    <section className="bg-bg-base text-text-primary">
      {/* Adaptive atmospheric hero scene */}
      <div className="relative flex min-h-dvh flex-col justify-between overflow-hidden bg-bg-base px-5 pt-24 text-text-primary sm:px-8 sm:pt-32">
        <DitherWave />

        {/* Centered headline & primary CTA */}
        <div className="relative z-10 mx-auto my-auto max-w-2xl py-12 text-center sm:py-14">
          <h1 className="text-4xl leading-tight font-medium tracking-tight text-balance text-text-white sm:text-5xl">
            Sell in Telegram. Settle by KHQR.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-body-regular-regular leading-relaxed text-pretty text-text-white">
            HangBong brings your Telegram Mini App storefront, Bakong KHQR
            verification, and branch inventory into one place your whole team
            can run.
          </p>
          <div className="mt-7 flex items-center justify-center">
            <Button
              mode="secondary"
              size="large"
              href={ctaHref}
              iconEnd={<ArrowRight className="size-4" aria-hidden="true" />}
            >
              {ctaLabel}
            </Button>
          </div>
        </div>

        {/* Framed product preview */}
        <div className="relative z-10 mx-auto w-full max-w-4xl rounded-t-2xl border border-b-0 border-border-gray bg-bg-primary/90 p-2 pb-0 backdrop-blur-md">
          <div className="overflow-hidden rounded-t-xl border border-b-0 border-border-gray bg-bg-base">
            <div className="flex items-center justify-between gap-2 border-b border-border-gray bg-bg-primary px-4 py-3 sm:gap-4">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-body-small-medium text-text-primary">
                  Roast &amp; Co. · BKK1
                </span>
                <span className="hidden truncate text-body-mini-regular text-text-tertiary sm:inline">
                  @roastco_bot
                </span>
              </div>
              <Badge type="green" title="KHQR active" className="shrink-0 rounded-full" />
            </div>

            <div className="divide-y divide-border-gray">
              {PREVIEW_ORDERS.map((order) => (
                <div
                  key={order.id}
                  className="grid grid-cols-12 items-center gap-3 px-4 py-3 text-body-small-regular"
                >
                  <span className="col-span-3 font-medium text-text-primary tabular-nums sm:col-span-2">
                    {order.id}
                  </span>
                  <span className="col-span-5 truncate text-text-secondary sm:col-span-4">
                    {order.customer}
                  </span>
                  <span className="hidden truncate text-text-tertiary sm:col-span-3 sm:block">
                    {order.channel}
                  </span>
                  <span className="col-span-2 hidden justify-end sm:flex">
                    <span
                      className={
                        order.statusTone === "green"
                          ? "rounded-full border border-green-border bg-green-muted-fill px-2 py-0.5 text-body-mini-medium text-green-emphasis"
                          : order.statusTone === "blue"
                            ? "rounded-full border border-blue-border bg-blue-muted-fill px-2 py-0.5 text-body-mini-medium text-blue-emphasis"
                            : "rounded-full border border-amber-border bg-amber-muted-fill px-2 py-0.5 text-body-mini-medium text-amber-emphasis"
                      }
                    >
                      {order.status}
                    </span>
                  </span>
                  <span className="col-span-4 text-right font-medium text-text-primary tabular-nums sm:col-span-1">
                    {order.amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Intro copy */}
      <div className="border-b border-border-gray bg-bg-base px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-xl">
          <Badge
            type="gray"
            title="Intro"
            iconStart={
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-current"
              />
            }
            className="rounded-full border border-border-gray bg-transparent"
          />

          <p className="mt-5 text-lg leading-relaxed tracking-tight text-text-secondary sm:text-xl">
            HangBong is a commerce control panel built for Telegram-first
            merchants. Orders, Bakong KHQR payouts, and stock sit in one place
            under one workspace.
          </p>
          <p className="mt-5 text-lg leading-relaxed tracking-tight text-text-secondary sm:text-xl">
            Every payment slip is verified in seconds and routed straight to
            your counter team. Run bilingual Khmer and English storefronts
            without switching tools.
          </p>

          <div
            aria-label="Merchants running on HangBong"
            className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border-gray pt-6"
          >
            <span className="text-body-mini-medium text-text-tertiary">
              Trusted by
            </span>
            {TRUSTED_MERCHANTS.map((merchant) => (
              <span
                key={merchant}
                className="text-body-small-medium text-text-secondary"
              >
                {merchant}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
