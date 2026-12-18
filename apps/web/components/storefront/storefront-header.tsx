"use client"

import * as React from "react"
import Image from "next/image"
import { Avatar, Button } from "@telegram-apps/telegram-ui"
import {
  MegaphoneIcon
} from "lucide-react"

import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { CategoryRecord } from "@/lib/api/schemas"
import type { PublicStorefrontData } from "@/lib/api/storefront"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { LinkSquare02Icon, SearchIcon, Cancel01Icon } from "@hugeicons/core-free-icons";

interface StorefrontHeaderProps {
  store: PublicStorefrontData["store"]
  logoUrl: string
  startBotUrl: string | null
  initData: string
  categories: readonly CategoryRecord[]
  activeCategory: string
  onCategoryChange: (categoryId: string) => void
  search: string
  onSearchChange: (nextSearch: string) => void
}

const KHMER_SCRIPT_RE = /[\u1780-\u17FF]/

export function StorefrontHeader({
  store,
  logoUrl,
  startBotUrl,
  initData,
  categories,
  activeCategory,
  onCategoryChange,
  search,
  onSearchChange,
}: StorefrontHeaderProps) {
  const [failedCoverSrc, setFailedCoverSrc] = React.useState<string | null>(
    null
  )
  const ui = store.uiConfig
  const storeTitle = ui.displayName || store.name
  const coverUrl = toSafeMediaUrl(ui.coverImageUrl)
  const hasCover = Boolean(coverUrl) && failedCoverSrc !== coverUrl
  const hasAnnouncement = Boolean(
    ui.showAnnouncement && ui.announcement.trim()
  )

  return (
    <>
      <div className="flex flex-col">
        {hasCover && coverUrl ? (
          <div className="relative aspect-3/1 max-h-44 w-full overflow-hidden border-b border-border-gray bg-bg-secondary">
            <Image
              src={coverUrl}
              alt={`${storeTitle} cover`}
              fill
              sizes="100vw"
              priority
              unoptimized
              decoding="async"
              onError={() => setFailedCoverSrc(coverUrl)}
              className="object-cover"
            />
          </div>
        ) : null}

        {!hasCover && hasAnnouncement ? (
          <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-blue-border bg-blue-muted-fill px-3 py-2 text-body-mini-medium text-blue-emphasis">
            <MegaphoneIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span
              className={cn(
                "min-w-0 flex-1",
                KHMER_SCRIPT_RE.test(ui.announcement) && "leading-relaxed"
              )}
            >
              {ui.announcement}
            </span>
          </div>
        ) : null}

        <div
          className={cn(
            "flex items-center justify-between gap-3 px-4 pb-2.5",
            hasCover ? "pt-2.5" : "pt-3"
          )}
        >
          <div
            className={cn(
              "flex min-w-0 gap-3",
              hasCover ? "items-end" : "items-center"
            )}
          >
            {hasCover ? (
              <div className="-mt-8 shrink-0 rounded-full bg-bg-base p-0.5 ring-2 ring-bg-base">
                <Avatar
                  size={48}
                  src={logoUrl}
                  alt={storeTitle}
                  className="shrink-0 ring-1 ring-inset ring-border"
                />
              </div>
            ) : (
              <Avatar
                size={40}
                src={logoUrl}
                alt={storeTitle}
                className="shrink-0 ring-1 ring-inset ring-border"
              />
            )}
            <div className="flex min-w-0 flex-col gap-0.5">
              <h1
                className={cn(
                  "truncate text-title-mini-medium text-text-primary",
                  KHMER_SCRIPT_RE.test(storeTitle) && "leading-relaxed"
                )}
              >
                {storeTitle}
              </h1>
              {ui.tagline ? (
                <p
                  className={cn(
                    "truncate text-body-mini-regular text-text-secondary",
                    KHMER_SCRIPT_RE.test(ui.tagline) && "leading-relaxed"
                  )}
                >
                  {ui.tagline}
                </p>
              ) : null}
            </div>
          </div>

          {startBotUrl && !initData ? (
            <Button
              Component="a"
              href={startBotUrl}
              target="_blank"
              rel="noopener noreferrer"
              mode="bezeled"
              size="s"
              after={<HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />}
            >
              Open bot
            </Button>
          ) : null}
        </div>

        {hasCover && hasAnnouncement ? (
          <div className="mx-4 mb-1.5 flex items-start gap-2 rounded-lg border border-blue-border bg-blue-muted-fill px-3 py-2 text-body-mini-medium text-blue-emphasis">
            <MegaphoneIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span
              className={cn(
                "min-w-0 flex-1",
                KHMER_SCRIPT_RE.test(ui.announcement) && "leading-relaxed"
              )}
            >
              {ui.announcement}
            </span>
          </div>
        ) : null}
      </div>

      <div className="hangbong-tma-sticky-bar flex flex-col gap-2 py-2.5">
        <div className="px-4">
          <div
            onMouseDown={(event) => {
              if (event.button !== 0) return
              const target = event.target
              if (!(target instanceof Element)) return
              if (target.closest("input, button")) return
              const input = event.currentTarget.querySelector("input")
              if (!input) return
              event.preventDefault()
              input.focus()
            }}
            className="flex h-10 cursor-text items-center gap-2 rounded-xl border border-border-control bg-bg-primary px-3 has-[input:focus-visible]:border-ring/70 has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/20"
          >
            <HugeiconsIcon icon={SearchIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
            <input
              type="search"
              enterKeyHint="search"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="min-w-0 flex-1 bg-transparent text-base text-text-primary placeholder:text-text-tertiary outline-none"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  triggerHaptic("selection")
                  onSearchChange("")
                }}
                className="hangbong-tma-pressable inline-flex size-7 shrink-0 items-center justify-center rounded-full text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </div>
        </div>

        {categories.length > 0 ? (() => {
          const rootCategories = categories.filter((c) => !c.parentId)
          const activeCategoryObj = categories.find(
            (c) => c.id === activeCategory
          )
          const selectedRootId =
            activeCategory === "all"
              ? "all"
              : activeCategoryObj?.parentId || activeCategory
          const subCategories =
            selectedRootId !== "all"
              ? categories.filter((c) => c.parentId === selectedRootId)
              : []
          return (
            <div className="flex flex-col gap-1.5">
              <div
                role="group"
                aria-label="Categories"
                className="hangbong-tma-chips hangbong-tma-scroll-rail"
              >
                <button
                  type="button"
                  aria-pressed={activeCategory === "all"}
                  onClick={() => {
                    triggerHaptic("selection")
                    onCategoryChange("all")
                  }}
                  className={cn(
                    "hangbong-tma-pressable inline-flex h-8 shrink-0 items-center rounded-full border px-3.5 text-body-small-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeCategory === "all"
                      ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                      : "border-border-gray bg-bg-primary text-text-secondary"
                  )}
                >
                  All
                </button>
                {rootCategories.map((category) => {
                  const selected = selectedRootId === category.id
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        triggerHaptic("selection")
                        onCategoryChange(category.id)
                      }}
                      className={cn(
                        "hangbong-tma-pressable inline-flex h-8 shrink-0 items-center rounded-full border px-3.5 text-body-small-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                          : "border-border-gray bg-bg-primary text-text-secondary"
                      )}
                    >
                      <span
                        className={cn(
                          "truncate",
                          KHMER_SCRIPT_RE.test(category.name) && "leading-relaxed"
                        )}
                      >
                        {category.name}
                      </span>
                    </button>
                  )
                })}
              </div>
              {subCategories.length > 0 ? (
                <div
                  role="group"
                  aria-label="Sub-categories"
                  className="hangbong-tma-chips hangbong-tma-scroll-rail"
                >
                  <button
                    type="button"
                    aria-pressed={activeCategory === selectedRootId}
                    onClick={() => {
                      triggerHaptic("selection")
                      onCategoryChange(selectedRootId)
                    }}
                    className={cn(
                      "hangbong-tma-pressable inline-flex h-7 shrink-0 items-center rounded-md border px-2.5 text-body-mini-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      activeCategory === selectedRootId
                        ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                        : "border-border-gray bg-bg-secondary text-text-secondary"
                    )}
                  >
                    All
                  </button>
                  {subCategories.map((sub) => {
                    const selected = activeCategory === sub.id
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          triggerHaptic("selection")
                          onCategoryChange(sub.id)
                        }}
                        className={cn(
                          "hangbong-tma-pressable inline-flex h-7 shrink-0 items-center rounded-md border px-2.5 text-body-mini-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                            : "border-border-gray bg-bg-secondary text-text-secondary"
                        )}
                      >
                        <span
                          className={cn(
                            "truncate",
                            KHMER_SCRIPT_RE.test(sub.name) && "leading-relaxed"
                          )}
                        >
                          {sub.name}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : null}
            </div>
          )
        })() : null}
      </div>
    </>
  )
}
