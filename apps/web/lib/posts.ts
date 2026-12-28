import type {
  ChannelPostStatsDto,
  StoreCaptionDraftDto,
} from "@hangbong/contracts"

import { resolveClientAppOrigin } from "@/lib/app-url"
import { dayKey } from "@/lib/content-calendar"
import { formatMoney, type Currency } from "@/lib/hangbong-types"

export const POST_TABS = ["calendar", "drafts", "posted"] as const
export type PostTab = (typeof POST_TABS)[number]

export function readPostTab(value: string | null): PostTab {
  return POST_TABS.find((tab) => tab === value) ?? "calendar"
}

export function postsHref(tab: PostTab, day?: Date): string {
  if (tab !== "calendar") return `/dashboard/posts?tab=${tab}`
  return day ? `/dashboard/posts?date=${dayKey(day)}` : "/dashboard/posts"
}

/** The form for a new post, a draft, or a post on the calendar. */
export function writePostHref(
  options: {
    productId?: string | null
    day?: Date | null
    plannedId?: string
    /** Starts from the text kept with `keepPostCopy`. */
    isCopy?: boolean
  } = {}
): string {
  const params = new URLSearchParams()
  if (options.productId) params.set("product", options.productId)
  if (options.day) params.set("date", dayKey(options.day))
  if (options.plannedId) params.set("planned", options.plannedId)
  if (options.isCopy) params.set("copy", "1")
  const query = params.toString()
  return query ? `/dashboard/posts/write?${query}` : "/dashboard/posts/write"
}

export function storeProductLink(storeSlug: string, productId: string): string {
  return `${resolveClientAppOrigin()}/s/${encodeURIComponent(storeSlug)}?product=${productId}`
}

export function storeTrackedPostLink(
  storeSlug: string,
  trackingToken: string
): string {
  return `${resolveClientAppOrigin()}/s/${encodeURIComponent(storeSlug)}?post=${encodeURIComponent(trackingToken)}`
}

export function formatConversionRate(pct: number): string {
  const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0
  return `${safe.toFixed(1)}%`
}

const COPY_KEY = "hangbong:post-copy"

/** Keeps an old post's text for the form: it is too long for the address. */
export function keepPostCopy(caption: string): void {
  try {
    window.sessionStorage.setItem(COPY_KEY, caption)
  } catch {
    // Storage is off: the form opens with the product only.
  }
}

export function readPostCopy(): string {
  try {
    return window.sessionStorage.getItem(COPY_KEY) ?? ""
  } catch {
    return ""
  }
}

export function searchDrafts(
  drafts: readonly StoreCaptionDraftDto[],
  search: string
): StoreCaptionDraftDto[] {
  const words = search.trim().toLowerCase()
  return drafts.filter((draft) =>
    [draft.caption, draft.productName, draft.productNameKm].some((text) =>
      text.toLowerCase().includes(words)
    )
  )
}

export function formatPaidRevenue(
  revenue: ChannelPostStatsDto["paidRevenue"],
  currency: Currency
): string {
  return revenue.length > 0
    ? revenue
        .map((entry) => formatMoney(entry.amountMinor, entry.currency))
        .join(" + ")
    : formatMoney(0, currency)
}
