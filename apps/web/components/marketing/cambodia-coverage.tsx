"use client"

import * as React from "react"

import { Tabs } from "@workspace/ui/components/ui/tabs"
import { CambodiaDotMap } from "@/components/brand/cambodia-dot-map"
import type { CambodiaCityId } from "@/components/brand/cambodia-dot-map-data"
import { CAMBODIA_HUBS } from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

/** Interactive Cambodia dot-matrix coverage showcase linking regional hubs to merchant operations. */
export function CambodiaCoverage() {
  const [activeCityId, setActiveCityId] =
    React.useState<CambodiaCityId>("phnom-penh")

  const activeHub =
    CAMBODIA_HUBS.find((hub) => hub.id === activeCityId) ?? CAMBODIA_HUBS[0]!

  return (
    <section
      id="coverage"
      aria-labelledby="cambodia-coverage-heading"
      className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-8 sm:py-20"
    >
      <div className="max-w-xl">
        <h2
          id="cambodia-coverage-heading"
          className="text-title-small-medium tracking-tight text-text-primary sm:text-3xl"
        >
          Built for Cambodia commerce
        </h2>
        <p className="mt-2 max-w-prose text-body-regular-regular text-text-secondary">
          From Phnom Penh coffee bars to coastal Kampot kitchens, branches stay
          in sync over Telegram and Bakong KHQR.
        </p>
      </div>

      <div className="mt-8 overflow-hidden rounded-2xl border border-border-gray bg-bg-primary">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="flex flex-col justify-between bg-bg-base p-2 sm:p-4 lg:col-span-8">
            <CambodiaDotMap
              variant="showcase"
              interactive
              activeCityId={activeCityId}
              onSelectCity={setActiveCityId}
              ariaLabel="Cambodia merchant hub map"
            />
          </div>

          <div className="flex flex-col justify-between border-t border-border-gray bg-bg-secondary p-5 sm:p-6 lg:col-span-4 lg:border-t-0 lg:border-l">
            <div>
              <p className="text-body-mini-medium text-text-tertiary">
                Active commerce hubs
              </p>
              <Tabs.Root
                orientation="vertical"
                value={activeHub.id}
                onValueChange={(next) =>
                  setActiveCityId(next as CambodiaCityId)
                }
                className="mt-3"
              >
                <Tabs.List
                  aria-label="Select Cambodian city hub"
                  className="w-full border-l border-fill-quaternary"
                >
                  {CAMBODIA_HUBS.map((hub) => {
                    const isActive = hub.id === activeHub.id

                    return (
                      <Tabs.Trigger
                        key={hub.id}
                        value={hub.id}
                        className="w-full justify-between gap-2"
                      >
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              isActive ? "bg-blue-base" : "bg-text-quaternary"
                            )}
                          />
                          <span>{hub.name}</span>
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

            <div
              key={activeHub.id}
              aria-live="polite"
              className="mt-6 border-t border-border-gray pt-5 starting:translate-y-1 starting:opacity-0 starting:blur-xs transition-[opacity,filter,transform] duration-200 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-title-mini-medium text-text-primary">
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
                  <dt className="text-text-tertiary">Merchants</dt>
                  <dd className="text-right font-medium text-text-primary">
                    {activeHub.merchants}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-text-tertiary">Checkout</dt>
                  <dd className="text-right text-text-secondary">
                    {activeHub.settlement}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
