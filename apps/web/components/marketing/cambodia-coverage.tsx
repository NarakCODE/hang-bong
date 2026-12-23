"use client"

import * as React from "react"

import { cx } from "@workspace/ui/utils/cx"
import { CambodiaDotMap } from "@/components/brand/cambodia-dot-map"
import type { CambodiaCityId } from "@/components/brand/cambodia-dot-map-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { PickRow, SectionHeading } from "@/components/marketing/marketing-parts"
import type { Locale } from "@/lib/hangbong-types"

/** Interactive Cambodia dot-matrix coverage showcase linking regional hubs to merchant operations. */
export function CambodiaCoverage({ locale = "en" }: { locale?: Locale }) {
  const [activeCityId, setActiveCityId] =
    React.useState<CambodiaCityId>("phnom-penh")

  const isKm = locale === "km"
  const copy = LANDING_COPY[locale].coverage
  const activeHub =
    copy.hubs.find((hub) => hub.id === activeCityId) ?? copy.hubs[0]!

  return (
    <section
      id="coverage"
      aria-labelledby="cambodia-coverage-heading"
      className="scroll-mt-24 py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="cambodia-coverage-heading"
          line1={copy.heading}
          subtitle={copy.subtitle}
          isKm={isKm}
        />

        <div className="mt-10 rounded-3xl border border-border-button-default bg-background-secondary-default p-2">
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl bg-background-full p-2 sm:p-4 lg:col-span-8">
              <CambodiaDotMap
                variant="showcase"
                interactive
                activeCityId={activeCityId}
                onSelectCity={setActiveCityId}
                ariaLabel={copy.hubsLabel}
              />
            </div>

            <div className="flex min-w-0 flex-col justify-between rounded-2xl bg-background-full p-5 sm:p-6 lg:col-span-4">
              <div>
                <p className="text-body-2-medium text-text-tertiary">
                  {copy.hubsLabel}
                </p>
                <ul
                  className="mt-3 flex flex-col gap-1"
                  aria-label={copy.hubsLabel}
                >
                  {copy.hubs.map((hub) => {
                    const isActive = hub.id === activeHub.id
                    return (
                      <li key={hub.id}>
                        <PickRow
                          selected={isActive}
                          onPress={() => setActiveCityId(hub.id)}
                        >
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cx(
                                "size-1.5 shrink-0 rounded-full",
                                isActive ? "bg-accent-600" : "bg-neutral-400"
                              )}
                            />
                            <span className="truncate">{hub.name}</span>
                          </span>
                          <span className="hidden font-mono text-body-2-regular text-text-tertiary tabular-nums sm:inline">
                            {hub.coordinates}
                          </span>
                        </PickRow>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div
                key={activeHub.id}
                aria-live="polite"
                className="mt-6 border-t border-separator-border pt-5 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none starting:translate-y-1 starting:opacity-0 motion-reduce:starting:translate-y-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3
                    className={cx(
                      "text-title-3-medium text-text-primary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {activeHub.name}
                  </h3>
                  <span className="font-mono text-body-2-regular text-text-tertiary tabular-nums">
                    {activeHub.coordinates}
                  </span>
                </div>

                <p className="mt-1 text-body-2-medium text-accent-600">
                  {activeHub.specialty}
                </p>

                <p className="mt-2.5 max-w-prose text-body-regular text-text-secondary">
                  {activeHub.summary}
                </p>

                <dl className="mt-4 space-y-2 border-t border-separator-border pt-3 text-body-2-regular">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="shrink-0 text-text-tertiary">
                      {copy.merchantsLabel}
                    </dt>
                    <dd className="min-w-0 truncate text-end font-medium text-text-primary">
                      {activeHub.merchants}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="shrink-0 text-text-tertiary">
                      {copy.checkoutLabel}
                    </dt>
                    <dd className="min-w-0 truncate text-end text-text-secondary">
                      {activeHub.settlement}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
