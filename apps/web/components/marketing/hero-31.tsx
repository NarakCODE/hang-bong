"use client"
import {
  ASCIIShaderBackground,
  ASCII_SHADER_HANGBONG_PALETTE,
} from "@workspace/ui/components/ui/ascii-shader-background"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { TRUSTED_MERCHANTS } from "@/components/marketing/demo-data"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";

interface Hero31Props {
  signedIn: boolean
  dashboardHref: string
}

const HERO_METRICS = [
  {
    value: "< 3s",
    label: "KHQR slip verification",
  },
  {
    value: "24/7",
    label: "Telegram Mini App checkout",
  },
  {
    value: "0%",
    label: "Fee on Bakong payouts",
  },
] as const

export function Hero31({ signedIn, dashboardHref }: Hero31Props) {
  const ctaHref = signedIn ? dashboardHref : "/signup?next=/onboarding"
  const ctaLabel = signedIn ? "Open dashboard" : "Start selling"

  return (
    <section className="bg-bg-base text-text-primary">
      <ASCIIShaderBackground
        appearance="dark"
        palette={ASCII_SHADER_HANGBONG_PALETTE}
        characterSize={16}
        asciiIntensity={0.86}
        imageBlur={0.65}
        animationSpeed={1}
        noiseIntensity={0.08}
        bloomIntensity={0.55}
        distortionStrength={0.42}
        parallaxStrength={0.35}
        showGrid
        className="min-h-dvh border-b border-border-gray"
        contentClassName="mx-auto flex min-h-dvh max-w-6xl flex-col justify-between px-5 pt-24 pb-8 sm:px-8 sm:pt-28 sm:pb-10"
      >
        <div className="my-auto grid grid-cols-1 items-center gap-10 py-10 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-border-gray/25 bg-bg-tooltip py-1 pr-3 pl-1 backdrop-blur-sm">
              <span className="rounded-full bg-text-white px-2 py-0.5 text-body-micro-medium text-text-black">
                New
              </span>
              <span className="text-body-mini-regular text-text-white">
                HangBong 2.0 is out now
              </span>
            </div>

            <h1 className="font-mono text-3xl font-normal tracking-tight text-balance text-text-white sm:text-4xl">
              Sell in Telegram. Settle{" "}
              <span className="opacity-55">by</span> KHQR.
            </h1>

            <p className="max-w-prose text-body-regular-regular text-pretty text-text-white opacity-80">
              HangBong brings your Telegram Mini App storefront, Bakong KHQR
              verification, and branch inventory into one workspace your whole
              team can run.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                mode="primary"
                href={ctaHref}
                className="rounded-full px-5"
                iconEnd={<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4" aria-hidden="true" />}
              >
                {ctaLabel}
              </Button>
              <Button
                mode="secondary"
                href="#features"
                className="rounded-full px-4"
              >
                Explore features
              </Button>
            </div>
          </div>

          <div className="hidden lg:col-span-5 lg:block" aria-hidden="true" />

          <aside
            aria-label="HangBong platform highlights"
            className="grid grid-cols-3 gap-4 lg:col-span-3 lg:grid-cols-1 lg:gap-8 lg:pl-8"
          >
            {HERO_METRICS.map((metric) => (
              <div key={metric.label} className="space-y-1">
                <p className="font-mono text-title-small-medium font-normal text-text-white tabular-nums">
                  {metric.value}
                </p>
                <p className="text-body-mini-regular text-text-white opacity-75">
                  {metric.label}
                </p>
              </div>
            ))}
          </aside>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-body-mini-regular text-text-white">
          <span className="opacity-75">
            Telegram Mini App · Bakong KHQR · Multi-branch stock
          </span>
          <span className="opacity-75">Bilingual Khmer &amp; English</span>
        </div>
      </ASCIIShaderBackground>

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
