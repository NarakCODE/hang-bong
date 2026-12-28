"use client"

import * as React from "react"
import Image from "next/image"
import { RiExternalLinkLine, RiMegaphoneLine } from "@remixicon/react"

import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { cx } from "@workspace/ui/utils/cx"
import { StoreLogo } from "@/components/brand/store-logo"
import { khmerLeading } from "@/components/storefront/shop-parts"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { CategoryRecord } from "@/lib/api/schemas"
import type { PublicStorefrontData } from "@/lib/api/storefront"
import { toSafeMediaUrl } from "@/lib/media-url"

interface StorefrontHeaderProps {
  store: PublicStorefrontData["store"]
  startBotUrl: string | null
  initData: string
  categories: readonly CategoryRecord[]
  activeCategory: string
  onCategoryChange: (categoryId: string) => void
  search: string
  onSearchChange: (nextSearch: string) => void
}

function CategoryRow({
  label,
  size,
  options,
  selectedId,
  onSelect,
}: {
  label: string
  size: "small" | "medium"
  options: readonly { id: string; name: string }[]
  selectedId: string
  onSelect: (id: string) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="tma-rail snap-x scroll-px-4 gap-2 px-4 py-1"
    >
      {options.map((option) => {
        const selected = option.id === selectedId
        return (
          <Button
            key={option.id}
            size={size}
            variant={selected ? "ghost" : "secondary"}
            aria-pressed={selected}
            onClick={() => {
              triggerHaptic("selection")
              onSelect(option.id)
            }}
            className="max-w-48 shrink-0 snap-start justify-start rounded-full px-3 shadow-none"
          >
            <span
              className={cx("max-w-40 truncate", khmerLeading(option.name))}
            >
              {option.name}
            </span>
          </Button>
        )
      })}
    </div>
  )
}

export function StorefrontHeader({
  store,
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
  const hasAnnouncement = Boolean(ui.showAnnouncement && ui.announcement.trim())

  const rootCategories = categories.filter((category) => !category.parentId)
  const selectedRootId =
    activeCategory === "all"
      ? "all"
      : categories.find((category) => category.id === activeCategory)
          ?.parentId || activeCategory
  const subCategories =
    selectedRootId === "all"
      ? []
      : categories.filter((category) => category.parentId === selectedRootId)

  return (
    <>
      <header className="flex flex-col gap-3 pb-2">
        {hasCover && coverUrl ? (
          <div className="relative aspect-3/1 max-h-44 w-full overflow-hidden bg-background-secondary-default">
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

        <div
          className={cx(
            "flex items-center justify-between gap-3 px-4",
            !hasCover && "pt-3"
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <StoreLogo
              name={storeTitle}
              src={store.logoUrl}
              size={hasCover ? "xl" : "lg"}
              className={cx(
                hasCover &&
                  "relative -mt-8 self-end ring-4 ring-background-full"
              )}
            />
            <div className="flex min-w-0 flex-col">
              <h1
                className={cx(
                  "truncate text-title-3-medium text-text-primary",
                  khmerLeading(storeTitle)
                )}
              >
                {storeTitle}
              </h1>
              {ui.tagline ? (
                <p
                  className={cx(
                    "truncate text-body-2-regular text-text-secondary",
                    khmerLeading(ui.tagline)
                  )}
                >
                  {ui.tagline}
                </p>
              ) : null}
            </div>
          </div>

          {startBotUrl && !initData ? (
            <ButtonLink
              href={startBotUrl}
              target="_blank"
              rel="noopener noreferrer"
              variant="secondary"
              size="small"
              trailingIcon={RiExternalLinkLine}
              className="shrink-0"
            >
              Open bot
            </ButtonLink>
          ) : null}
        </div>

        {hasAnnouncement ? (
          <p
            className={cx(
              "mx-4 flex items-start gap-2 rounded-xl bg-button-ghost-background px-3 py-2 text-body-regular text-button-ghost-foreground",
              khmerLeading(ui.announcement)
            )}
          >
            <RiMegaphoneLine
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span className="min-w-0 flex-1">{ui.announcement}</span>
          </p>
        ) : null}
      </header>

      <div className="sticky top-(--tma-safe-top) z-20 flex flex-col gap-1 border-b border-separator-border bg-background-full py-2">
        <SearchField
          value={search}
          onChange={onSearchChange}
          placeholder="Search products"
          aria-label="Search products"
          enterKeyHint="search"
          autoCorrect="off"
          spellCheck="false"
          className="px-4"
        />

        {categories.length > 0 ? (
          <CategoryRow
            label="Categories"
            size="medium"
            options={[{ id: "all", name: "All" }, ...rootCategories]}
            selectedId={selectedRootId}
            onSelect={onCategoryChange}
          />
        ) : null}
        <div
          className={cx(
            "grid transition-[grid-template-rows,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
            subCategories.length > 0
              ? "grid-rows-[1fr] opacity-100"
              : "pointer-events-none grid-rows-[0fr] opacity-0"
          )}
          aria-hidden={subCategories.length === 0 || undefined}
          inert={subCategories.length === 0 || undefined}
        >
          <div className="min-h-0 overflow-hidden">
            {subCategories.length > 0 ? (
              <CategoryRow
                label="Subcategories"
                size="small"
                options={[
                  { id: selectedRootId, name: "All" },
                  ...subCategories,
                ]}
                selectedId={activeCategory}
                onSelect={onCategoryChange}
              />
            ) : null}
          </div>
        </div>
      </div>
    </>
  )
}
