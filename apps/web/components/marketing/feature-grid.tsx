import Image from "next/image"

import { COURIER_PARTNERS } from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export function FeatureGrid({ locale = "en" }: { locale?: Locale }) {
  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].features

  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="scroll-mt-24 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="features-heading"
            className={cn(
              "text-3xl font-medium tracking-tight text-balance sm:text-5xl",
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
          <p className="mt-4 text-body-regular leading-relaxed text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            {copy.subtitle}
          </p>
        </div>

        <div className="mt-12 border-t border-border-gray pt-10">
          <ul className="columns-1 gap-x-8 text-body-small-regular sm:columns-2 lg:columns-4">
            {copy.capabilities.map((item) => (
              <li
                key={item.name}
                className="flex break-inside-avoid items-baseline justify-between gap-3 py-2"
              >
                <span className="truncate text-text-primary">{item.name}</span>
                <span className="shrink-0 font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                  {item.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-border-gray pt-8 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-body-small-regular text-text-secondary">
            {copy.courierHeading}
          </p>
          <ul className="flex flex-wrap items-center gap-2.5">
            {COURIER_PARTNERS.map((partner) => (
              <li
                key={partner.name}
                className="inline-flex items-center gap-2 rounded-lg bg-bg-secondary px-2.5 py-1.5"
              >
                <span className="relative size-5 shrink-0 overflow-hidden rounded-sm border border-border-gray bg-text-white">
                  <Image
                    src={partner.logoSrc}
                    alt={partner.name}
                    fill
                    sizes="20px"
                    className="block object-contain p-0.5"
                  />
                </span>
                <span className="text-body-mini-medium text-text-secondary">
                  {partner.name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
