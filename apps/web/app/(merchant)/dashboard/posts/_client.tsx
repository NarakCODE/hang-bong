"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { RiAddLine } from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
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
import { useImpersonationSession } from "@/lib/impersonation-session"
import { postsHref, readPostTab, writePostHref } from "@/lib/posts"

/** Days depend on this device's time zone, which the server doesn't know. */
export default function PostsPageClient() {
  return useIsInBrowser() ? (
    <Posts />
  ) : (
    <ResourceIndexPage>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-96 w-full rounded-2xl" />
    </ResourceIndexPage>
  )
}

function Posts() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { activeStore, locale, products } = useHangBong()
  const impersonationSessionId = useImpersonationSession()?.id
  const isKm = locale === "km"
  const tab = readPostTab(searchParams.get("tab"))
  const drafts = useCaptionDrafts(activeStore.id, { impersonationSessionId })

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

  return (
    <ResourceIndexPage>
      <ResourceIndexHeader
        khmer={isKm}
        title={isKm ? "ការផុស" : "Posts"}
        actions={
          <ButtonNextLink leadingIcon={RiAddLine} href={writePostHref()}>
            {isKm ? "ការផុសថ្មី" : "New post"}
          </ButtonNextLink>
        }
      />
      <Tabs
        className="flex flex-col gap-5"
        selectedKey={tab}
        onSelectionChange={(key) =>
          window.history.pushState(
            null,
            "",
            postsHref(readPostTab(String(key)))
          )
        }
      >
        <TabList aria-label={isKm ? "ផ្នែកនៃការផុស" : "Posts sections"}>
          <Tab id="calendar">{isKm ? "ប្រតិទិន" : "Calendar"}</Tab>
          <Tab id="drafts" count={drafts.data?.drafts.length}>
            {isKm ? "សេចក្តីព្រាង" : "Drafts"}
          </Tab>
          <Tab id="posted">{isKm ? "បានផុស" : "Posted"}</Tab>
        </TabList>
        <TabPanel id="calendar">
          <PostsCalendar
            key={activeStore.id}
            storeId={activeStore.id}
            initialDay={parseDayKey(searchParams.get("date"))}
            initialPostId={searchParams.get("post")}
            onPlan={(day) => router.push(writePostHref({ day }))}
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
      </Tabs>
    </ResourceIndexPage>
  )
}
