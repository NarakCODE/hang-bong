"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { RiAddLine, RiMegaphoneLine } from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { BroadcastsTab } from "@/components/dashboard/marketing/broadcasts-tab"
import { DraftsTab } from "@/components/dashboard/posts/drafts-tab"
import { productPhoto } from "@/components/dashboard/posts/post-parts"
import { PostedTab } from "@/components/dashboard/posts/posted-tab"
import { PostsCalendar } from "@/components/dashboard/posts/posts-calendar"
import {
  ResourceIndexHeader,
  ResourceIndexPage,
} from "@/components/dashboard/resource-index-layout"
import { ButtonNextLink } from "@/components/ui/links"
import { useCaptionDrafts } from "@/hooks"
import { useIsInBrowser } from "@/hooks/use-is-in-browser"
import { parseDayKey } from "@/lib/content-calendar"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  marketingHref,
  resolveMarketingTab,
  visibleMarketingTabs,
  type MarketingTab,
} from "@/lib/posts"

const TAB_LABELS: Record<MarketingTab, { en: string; km: string }> = {
  calendar: { en: "Calendar", km: "ប្រតិទិន" },
  drafts: { en: "Drafts & Captions", km: "សេចក្តីព្រាង" },
  posted: { en: "Posted", km: "បានផុស" },
  broadcasts: { en: "Broadcasts", km: "សារជាក្រុម" },
}

export default function MarketingPageClient() {
  return useIsInBrowser() ? (
    <MarketingWorkspace />
  ) : (
    <ResourceIndexPage>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-96 w-full rounded-2xl" />
    </ResourceIndexPage>
  )
}

function MarketingWorkspace() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { activeStore, locale, products, role } = useHangBong()
  const impersonationSessionId = useImpersonationSession()?.id
  const isKm = locale === "km"

  const canEditPosts =
    Boolean(impersonationSessionId) || hasStorePermission(role, "catalog:edit")
  const canViewBroadcasts =
    Boolean(impersonationSessionId) ||
    hasStorePermission(role, "broadcasts:view")
  const canSendBroadcasts =
    !impersonationSessionId && hasStorePermission(role, "broadcasts:send")

  const tabs = visibleMarketingTabs({ canEditPosts, canViewBroadcasts })
  const urlTab = resolveMarketingTab(searchParams.get("tab"), tabs)
  const [selectedTab, setSelectedTab] = React.useState<MarketingTab | null>(
    urlTab
  )

  React.useEffect(() => {
    setSelectedTab(urlTab)
  }, [urlTab])

  const activeTab =
    selectedTab && tabs.includes(selectedTab) ? selectedTab : urlTab

  const drafts = useCaptionDrafts(canEditPosts ? activeStore.id : undefined, {
    impersonationSessionId,
  })

  const photos = React.useMemo(
    () =>
      new Map(products.map((product) => [product.id, productPhoto(product)])),
    [products]
  )
  const photoOf = React.useCallback(
    (productId: string | null) => photos.get(productId ?? "") ?? null,
    [photos]
  )
  const shared = { isKm, photoOf, impersonationSessionId }

  if (!activeTab) return null

  const headerAction =
    activeTab === "broadcasts" ? (
      canSendBroadcasts && activeStore.botConnected ? (
        <ButtonNextLink
          leadingIcon={RiMegaphoneLine}
          href="/dashboard/broadcasts/new"
        >
          {isKm ? "បង្កើតសារថ្មី" : "New broadcast"}
        </ButtonNextLink>
      ) : null
    ) : canEditPosts ? (
      <ButtonNextLink leadingIcon={RiAddLine} href="/dashboard/posts/write">
        {isKm ? "ការផុសថ្មី" : "New post"}
      </ButtonNextLink>
    ) : null

  return (
    <ResourceIndexPage>
      <ResourceIndexHeader
        khmer={isKm}
        title={isKm ? "ទីផ្សារ" : "Marketing"}
        actions={headerAction}
      />
      <Tabs
        className="flex flex-col gap-5"
        selectedKey={activeTab}
        onSelectionChange={(key) => {
          const next = resolveMarketingTab(String(key), tabs)
          if (!next) return
          setSelectedTab(next)
          window.history.pushState(null, "", marketingHref(next))
        }}
      >
        <TabList aria-label={isKm ? "ផ្នែកទីផ្សារ" : "Marketing sections"}>
          {tabs.map((tab) => (
            <Tab
              key={tab}
              id={tab}
              count={tab === "drafts" ? drafts.data?.drafts.length : undefined}
            >
              <span className={cx(isKm && "leading-relaxed")}>
                {isKm ? TAB_LABELS[tab].km : TAB_LABELS[tab].en}
              </span>
            </Tab>
          ))}
        </TabList>
        {canEditPosts ? (
          <>
            <TabPanel id="calendar">
              <PostsCalendar
                key={activeStore.id}
                storeId={activeStore.id}
                initialDay={parseDayKey(searchParams.get("date"))}
                initialPostId={searchParams.get("post")}
                onPlan={(day) =>
                  router.push(
                    `/dashboard/posts/write?date=${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`
                  )
                }
                {...shared}
              />
            </TabPanel>
            <TabPanel id="drafts">
              <DraftsTab storeId={activeStore.id} query={drafts} {...shared} />
            </TabPanel>
            <TabPanel id="posted">
              <PostedTab
                key={activeStore.id}
                storeId={activeStore.id}
                currency={activeStore.currency}
                {...shared}
              />
            </TabPanel>
          </>
        ) : null}
        {canViewBroadcasts ? (
          <TabPanel id="broadcasts">
            <BroadcastsTab key={activeStore.id} isKm={isKm} />
          </TabPanel>
        ) : null}
      </Tabs>
    </ResourceIndexPage>
  )
}
