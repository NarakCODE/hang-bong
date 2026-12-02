"use client"

import {
  Avatar,
  Banner,
  Button,
  Cell,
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
import { Tabs } from "@workspace/ui/components/ui/tabs"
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
        <Tabs.Root
          value={activeCategory}
          onValueChange={(next) => {
            triggerHaptic("selection")
            onCategoryChange(next)
          }}
        >
          <Tabs.List
            aria-label="Categories"
            className="hangbong-tma-scroll-rail w-full overflow-x-auto border-b border-fill-quaternary pb-px"
          >
            <Tabs.Trigger value="all" className="h-10 shrink-0">
              All
            </Tabs.Trigger>
            {categories.map((category) => (
              <Tabs.Trigger
                key={category.id}
                value={category.id}
                className="h-10 shrink-0"
              >
                <span
                  className={cn(
                    KHMER_SCRIPT_RE.test(category.name) && "leading-relaxed"
                  )}
                >
                  {category.name}
                </span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs.Root>
      ) : null}
    </header>
  )
}
