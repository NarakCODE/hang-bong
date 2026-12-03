"use client"

import {
  Avatar,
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
              className="size-5 shrink-0"
            />
          }
          header={ui.announcement}
        />
      ) : null}

      <Section>
        <Cell
          Component="div"
          readOnly
          multiline
          before={<Avatar size={48} src={logoUrl} alt={storeTitle} />}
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
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Search products"
        aria-label="Search products"
        before={<SearchIcon aria-hidden="true" className="size-4 shrink-0" />}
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
          role="tablist"
          aria-label="Categories"
          className="hangbong-tma-chips hangbong-tma-scroll-rail"
        >
          <Chip
            Component="button"
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            mode={activeCategory === "all" ? "mono" : "outline"}
            className="max-w-48"
            onClick={() => {
              triggerHaptic("selection")
              onCategoryChange("all")
            }}
          >
            All
          </Chip>
          {categories.map((category) => (
            <Chip
              key={category.id}
              Component="button"
              type="button"
              role="tab"
              aria-selected={activeCategory === category.id}
              mode={activeCategory === category.id ? "mono" : "outline"}
              className="max-w-48"
              onClick={() => {
                triggerHaptic("selection")
                onCategoryChange(category.id)
              }}
            >
              <span
                className={cn(
                  "truncate",
                  KHMER_SCRIPT_RE.test(category.name) && "leading-relaxed"
                )}
              >
                {category.name}
              </span>
            </Chip>
          ))}
        </div>
      ) : null}
    </header>
  )
}
