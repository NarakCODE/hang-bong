"use client"

import * as React from "react"

import { Tabs } from "@workspace/ui/components/ui/tabs"
import { CambodiaDotMap } from "@/components/brand/cambodia-dot-map"
import type { CambodiaCityId } from "@/components/brand/cambodia-dot-map-data"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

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
      className="scroll-mt-24 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="cambodia-coverage-heading"
            className={cn(
              "text-3xl font-medium tracking-tight text-balance text-text-primary sm:text-5xl",
              isKm && "leading-relaxed"
            )}
          >{copy.heading}</h2>
          <p className="mt-4 text-body-regular leading-relaxed text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            {copy.subtitle}
          </p>
        </div>

        {/* Concentric outer rounded-2xl = p-2 + inner borderless rounded-lg panes */}
        <div className="mt-10 rounded-2xl border border-border-gray bg-bg-secondary p-2">
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-lg bg-bg-base p-2 sm:p-4 lg:col-span-8">
              <CambodiaDotMap
                variant="showcase"
                interactive
                activeCityId={activeCityId}
                onSelectCity={setActiveCityId}
                ariaLabel={copy.hubsLabel}
              />
            </div>

            <div className="flex min-w-0 flex-col justify-between rounded-lg bg-bg-primary p-5 sm:p-6 lg:col-span-4">
              <div>
                <p className="text-body-mini-medium text-text-tertiary">
                  {copy.hubsLabel}
                </p>
                <div className="mt-3 border-s border-fill-quaternary">
                  <Tabs.Root
                    orientation="vertical"
                    value={activeHub.id}
                    onValueChange={(next) =>
                      setActiveCityId(next as CambodiaCityId)
                    }
                  >
                    <Tabs.List
                      aria-label={copy.hubsLabel}
                      className="w-full"
                    >
                      {copy.hubs.map((hub) => {
                        const isActive = hub.id === activeHub.id

                        return (
                          <Tabs.Trigger
                            key={hub.id}
                            value={hub.id}
                            className="w-full justify-between gap-2"
                          >
                            <span className="inline-flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  isActive
                                    ? "bg-blue-base"
                                    : "bg-text-quaternary"
                                )}
                              />
                              <span className="truncate">{hub.name}</span>
                            </span>
                            <span className="hidden font-mono text-body-micro-regular text-text-tertiary tabular-nums sm:inline">
                              {hub.coordinates}
                            </span>
                          </Tabs.Trigger>
                        )
                      })}
                    </Tabs.List>
                  </Tabs.Root>
                </div>
              </div>

              <div
                key={activeHub.id}
                aria-live="polite"
                className="mt-6 border-t border-border-gray pt-5 starting:translate-y-1 starting:opacity-0 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3
                    className={cn(
                      "text-title-mini-medium text-text-primary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {activeHub.name}
                  </h3>
                  <span className="font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                    {activeHub.coordinates}
                  </span>
                </div>

                <p className="mt-1 text-body-mini-medium text-blue-emphasis">
                  {activeHub.specialty}
                </p>

                <p className="mt-2.5 max-w-prose text-body-small-regular text-text-secondary">
                  {activeHub.summary}
                </p>

                <dl className="mt-4 space-y-2 border-t border-border-gray pt-3 text-body-mini-regular">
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
