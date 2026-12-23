import Image from "next/image"

import { cx } from "@workspace/ui/utils/cx"
import { COURIER_PARTNERS } from "@/components/marketing/demo-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { SectionHeading } from "@/components/marketing/marketing-parts"
import type { Locale } from "@/lib/hangbong-types"

export function FeatureGrid({ locale = "en" }: { locale?: Locale }) {
  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].features

  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="scroll-mt-24 py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="features-heading"
          line1={copy.headingLine1}
          line2={copy.headingLine2}
          subtitle={copy.subtitle}
          isKm={isKm}
        />

        <div className="mt-12 border-t border-separator-border pt-10">
          <ul className="columns-1 gap-x-8 text-body-regular sm:columns-2 lg:columns-4">
            {copy.capabilities.map((item) => (
              <li
                key={item.name}
                className="flex break-inside-avoid items-baseline justify-between gap-3 py-2"
              >
                <span className="truncate text-text-primary">{item.name}</span>
                <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
                  {item.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-separator-border pt-8 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-body-regular text-text-secondary">
            {copy.courierHeading}
          </p>
          <ul className="flex flex-wrap items-center gap-2.5">
            {COURIER_PARTNERS.map((partner) => (
              <li
                key={partner.name}
                className="inline-flex items-center gap-2 rounded-lg bg-background-secondary-default px-2.5 py-1.5"
              >
                <span className="relative size-5 shrink-0 overflow-hidden rounded-sm border border-border-button-default bg-white">
                  <Image
                    src={partner.logoSrc}
                    alt={partner.name}
                    fill
                    sizes="20px"
                    className="block object-contain p-0.5"
                  />
                </span>
                <span className="text-body-2-medium text-text-secondary">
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
