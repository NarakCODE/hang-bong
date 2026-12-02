"use client"

import * as React from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { CambodiaDotMap } from "@/components/brand/cambodia-dot-map"
import type { CambodiaCityId } from "@/components/brand/cambodia-dot-map-data"

import { cn } from "@/lib/utils"

export interface AuthStory {
  id: string
  cityId: CambodiaCityId
  cityLabel: string
  quote: string
  author: string
  role: string
  initials: string
}

export const AUTH_STORIES: readonly AuthStory[] = [
  {
    id: "roast-co-bkk1",
    cityId: "phnom-penh",
    cityLabel: "Phnom Penh",
    quote:
      "Our team stays close to regulars without chasing payment screenshots. HangBong keeps Telegram orders, Bakong KHQR verification, and bar tickets in one workspace.",
    author: "Sophea Meas",
    role: "Co-founder, Roast & Co. BKK1",
    initials: "SM",
  },
  {
    id: "krama-atelier",
    cityId: "siem-reap",
    cityLabel: "Siem Reap",
    quote:
      "Bilingual Khmer and English menus let customers browse and pay inside Telegram without installing another app, while stock holds prevent overselling.",
    author: "Channary Pich",
    role: "Founder, Krama Atelier",
    initials: "CP",
  },
  {
    id: "otres-bay-coffee",
    cityId: "sihanoukville",
    cityLabel: "Sihanoukville",
    quote:
      "Coastal pickup and port delivery slips clear over Bakong KHQR in seconds while stock syncs straight back to our main fulfillment queue.",
    author: "Rithy Sok",
    role: "Operations Lead, Otres Bay Coffee",
    initials: "RS",
  },
] as const

function QuoteMarkGlyph() {
  return (
    <svg
      viewBox="0 0 24 18"
      fill="currentColor"
      aria-hidden="true"
      className="mb-5 h-4 w-auto text-text-quaternary"
    >
      <path d="M8.5 2C4.6 3.5 2 6.8 2 11V16H9V9.5H5.4C5.7 7.1 7.1 5.3 9.5 4.2L8.5 2Z" />
      <path d="M20.5 2C16.6 3.5 14 6.8 14 11V16H21V9.5H17.4C17.7 7.1 19.1 5.3 21.5 4.2L20.5 2Z" />
    </svg>
  )
}

/** Editorial aside panel for authentication screens displaying merchant stories. */
export function AuthAside() {
  const [activeIndex, setActiveIndex] = React.useState(0)

  const story = AUTH_STORIES[activeIndex] ?? AUTH_STORIES[0]!
  const canPrev = activeIndex > 0
  const canNext = activeIndex < AUTH_STORIES.length - 1

  const handlePrev = () => {
    if (!canPrev) return
    setActiveIndex((prev) => Math.max(0, prev - 1))
  }

  const handleNext = () => {
    if (!canNext) return
    setActiveIndex((prev) => Math.min(AUTH_STORIES.length - 1, prev + 1))
  }

  return (
    <aside
      aria-label="Merchant stories"
      className="relative hidden min-h-screen flex-col overflow-hidden bg-bg-primary px-12 py-12 lg:col-span-7 lg:flex lg:px-16 xl:col-span-8"
    >
      <CambodiaDotMap variant="backdrop" activeCityId={story.cityId} />

      <div className="relative z-10 flex w-full flex-1 flex-col justify-between">
        <div>
          <Link
            href="/"
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo className="h-5 w-auto text-text-primary" />
          </Link>
        </div>

        <div className="my-auto pt-28 pb-6">
          <div
            role="group"
            aria-label="Cambodia merchant hubs"
            className="mb-6 flex flex-wrap items-center gap-1.5"
          >
            {AUTH_STORIES.map((item, idx) => {
              const isSelected = idx === activeIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveIndex(idx)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-body-mini-medium transition-colors duration-150 ease-out active:scale-[0.97] focus-visible:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                    isSelected
                      ? "bg-control-selected text-text-primary"
                      : "text-text-tertiary hover:bg-control-hover hover:text-text-primary"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      isSelected ? "bg-blue-base" : "bg-text-quaternary"
                    )}
                  />
                  <span>{item.cityLabel}</span>
                </button>
              )
            })}
          </div>

          <QuoteMarkGlyph />

          <div
            key={story.id}
            aria-live="polite"
            className="min-h-28 starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none"
          >
            <blockquote className="max-w-prose text-title-mini-medium leading-7 text-text-primary">
              {story.quote}
            </blockquote>
          </div>

          <div className="mt-8 flex items-center justify-between gap-4">
            <div
              key={`${story.id}-author`}
              className="flex min-w-0 items-center gap-3 starting:opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none"
            >
              <Avatar
                size={40}
                fallbackText={story.author}
                className="rounded-full ring-1 ring-border-gray"
                fallback={
                  <span className="flex size-full items-center justify-center bg-bg-tertiary text-body-small-medium text-text-primary">
                    {story.initials}
                  </span>
                }
              />
              <div className="min-w-0">
                <p className="truncate text-body-small-medium text-text-primary">
                  {story.author}
                </p>
                <p className="truncate text-body-mini-regular text-text-secondary">
                  {story.role}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                mode="ghost"
                size="icon"
                aria-label="Previous merchant story"
                disabled={!canPrev}
                onClick={handlePrev}
                className="rounded-full border border-border-gray bg-bg-secondary text-text-secondary hover:bg-control-hover hover:text-text-primary disabled:bg-transparent disabled:text-text-quaternary disabled:opacity-50"
                iconStart={<ChevronLeft className="size-4" />}
              />
              <Button
                mode="ghost"
                size="icon"
                aria-label="Next merchant story"
                disabled={!canNext}
                onClick={handleNext}
                className="rounded-full border border-border-gray bg-bg-secondary text-text-secondary hover:bg-control-hover hover:text-text-primary disabled:bg-transparent disabled:text-text-quaternary disabled:opacity-50"
                iconStart={<ChevronRight className="size-4" />}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <Separator decorative />
          <p className="text-body-mini-regular text-text-tertiary">
            Telegram storefronts, Bakong KHQR, and fulfillment. All in one
            workspace.
          </p>
        </div>
      </div>
    </aside>
  )
}
