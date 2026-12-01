"use client"

import {
  Banner,
  Button,
  Cell,
  Chip,
  IconButton,
  Input,
  Section,
  Title,
} from "@telegram-apps/telegram-ui"
import {
  ExternalLinkIcon,
  MegaphoneIcon,
  SearchIcon,
  XIcon,
} from "lucide-react"

import { LightboxImage } from "@/components/ui/image-lightbox"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { CategoryRecord } from "@/lib/api/schemas"
import type { PublicStorefrontData } from "@/lib/api/storefront"
import { cn } from "@/lib/utils"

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
  const ui = store.uiConfig
  const storeTitle = ui.displayName || store.name
  const hasAnnouncement = Boolean(
    ui.showAnnouncement && ui.announcement.trim()
  )

  return (
    <header className="flex flex-col gap-3">
      {hasAnnouncement ? (
        <Banner
          type="inline"
          before={
            <MegaphoneIcon
              aria-hidden="true"
              className="size-4 shrink-0 hangbong-tma-accent-text"
            />
          }
          header={ui.announcement}
          className="hangbong-tma-banner-flush hangbong-tma-control-radius"
        />
      ) : null}

      <Section>
        <Cell
          Component="div"
          readOnly
          multiline
          before={
            <LightboxImage
              src={logoUrl}
              alt={storeTitle}
              width={44}
              height={44}
              buttonClassName="size-11 shrink-0 overflow-hidden rounded-full hangbong-tma-media-frame"
              className="size-full object-cover"
            />
          }
          subtitle={
            ui.tagline ? (
              <span className={cn(KHMER_SCRIPT_RE.test(ui.tagline) && "leading-relaxed")}>
                {ui.tagline}
              </span>
            ) : undefined
          }
          after={
            startBotUrl && !initData ? (
              <Button
                Component="a"
                href={startBotUrl}
                target="_blank"
                rel="noopener noreferrer"
                mode="bezeled"
                size="s"
                after={<ExternalLinkIcon aria-hidden="true" className="size-3.5" />}
              >
                Open bot
              </Button>
            ) : undefined
          }
        >
          <Title
            level="3"
            weight="2"
            Component="h1"
            className={cn(
              "truncate",
              KHMER_SCRIPT_RE.test(storeTitle) && "leading-relaxed"
            )}
          >
            {storeTitle}
          </Title>
        </Cell>
      </Section>

      <Input
        type="search"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Search products"
        aria-label="Search products"
        before={
          <SearchIcon
            aria-hidden="true"
            className="size-4 shrink-0 hangbong-tma-hint"
          />
        }
        after={
          search ? (
            <IconButton
              type="button"
              mode="plain"
              size="s"
              aria-label="Clear search"
              onClick={() => {
                triggerHaptic("selection")
                onSearchChange("")
              }}
            >
              <XIcon aria-hidden="true" className="size-4" />
            </IconButton>
          ) : undefined
        }
      />

      {categories.length > 0 ? (
        <div
          role="group"
          aria-label="Categories"
          className="hangbong-tma-scroll-rail flex gap-2 overflow-x-auto pb-0.5"
        >
          <Chip
            Component="button"
            type="button"
            mode="outline"
            aria-pressed={activeCategory === "all"}
            onClick={() => {
              triggerHaptic("selection")
              onCategoryChange("all")
            }}
            className={cn(
              "shrink-0 hangbong-tma-chip hangbong-tma-control-radius",
              activeCategory === "all" && "hangbong-tma-chip-active"
            )}
          >
            All
          </Chip>
          {categories.map((category) => {
            const selected = activeCategory === category.id
            return (
              <Chip
                key={category.id}
                Component="button"
                type="button"
                mode="outline"
                aria-pressed={selected}
                onClick={() => {
                  triggerHaptic("selection")
                  onCategoryChange(category.id)
                }}
                className={cn(
                  "shrink-0 hangbong-tma-chip hangbong-tma-control-radius",
                  selected && "hangbong-tma-chip-active"
                )}
              >
                <span
                  className={cn(
                    KHMER_SCRIPT_RE.test(category.name) && "leading-relaxed"
                  )}
                >
                  {category.name}
                </span>
              </Chip>
            )
          })}
        </div>
      ) : null}
    </header>
  )
}
