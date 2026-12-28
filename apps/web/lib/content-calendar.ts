import {
  PLANNED_POST_REPEAT_DAYS,
  type CalendarChannelPostDto,
  type ContentCalendarDto,
  type PlannedPostDto,
  type PlannedPostNetwork,
  type PlannedPostProblem,
  type PlannedPostStatus,
  type PostedPostDto,
  type PostedPostStatsDto,
} from "@hangbong/contracts"

import type { ChipTone } from "@/lib/chip-color"

export type CalendarView = "month" | "week"

export type CalendarItem = {
  key: string
  at: Date
  /** Null when the product was deleted. */
  productId: string | null
  productName: string
  productNameKm: string
  network: PlannedPostNetwork
  status: PlannedPostStatus
  caption: string | null
  trackingToken: string | null
  externalPostId: string | null
  postedStats: PostedPostStatsDto | null
  planned: PlannedPostDto | null
  channelPost: CalendarChannelPostDto | null
}

type Bilingual = { en: string; km: string }

export const NETWORK_LABELS: Record<PlannedPostNetwork, string> = {
  telegram: "Telegram",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
}

export const POST_STATUS: Record<
  PlannedPostStatus,
  Bilingual & { tone: ChipTone }
> = {
  scheduled: { en: "Scheduled", km: "បានកំណត់ពេល", tone: "blue" },
  publishing: { en: "Posting", km: "កំពុងផុស", tone: "blue" },
  published: { en: "Posted", km: "បានផុស", tone: "green" },
  reminded: { en: "Ready to post", km: "ដល់ពេលផុស", tone: "amber" },
  stopped: { en: "Not posted", km: "មិនបានផុស", tone: "red" },
}

export const PROBLEM_LABELS: Record<PlannedPostProblem, Bilingual> = {
  sold_out: {
    en: "The product was sold out. Restock it, then choose a new time.",
    km: "ផលិតផលអស់ស្តុក។ សូមបន្ថែមស្តុក រួចជ្រើសម៉ោងថ្មី។",
  },
  product_hidden: {
    en: "The product was hidden from your shop. Publish it, then choose a new time.",
    km: "ផលិតផលត្រូវបានលាក់ពីហាង។ សូមផ្សាយវា រួចជ្រើសម៉ោងថ្មី។",
  },
  shop_suspended: {
    en: "Your shop was suspended at that time.",
    km: "ហាងរបស់អ្នកត្រូវបានផ្អាកនៅពេលនោះ។",
  },
  missed: {
    en: "HangBong could not post on time, so it did not post late. Choose a new time.",
    km: "HangBong មិនអាចផុសទាន់ពេល ដូច្នេះវាមិនបានផុសយឺតទេ។ សូមជ្រើសម៉ោងថ្មី។",
  },
  bot_missing: {
    en: "Your Telegram bot was not connected. Connect it, then choose a new time.",
    km: "បូត Telegram មិនបានភ្ជាប់។ សូមភ្ជាប់វា រួចជ្រើសម៉ោងថ្មី។",
  },
  channel_missing: {
    en: "Your shop had no Telegram channel. Add it, then choose a new time.",
    km: "ហាងមិនមានឆានែល Telegram ទេ។ សូមបន្ថែមវា រួចជ្រើសម៉ោងថ្មី។",
  },
  refused: {
    en: "Telegram refused the post. Check that your bot is an admin of the channel and can post messages.",
    km: "Telegram បានបដិសេធការផុស។ សូមពិនិត្យថាបូតជាអ្នកគ្រប់គ្រងឆានែល ហើយអាចផុសសារបាន។",
  },
  unavailable: {
    en: "Telegram could not be reached. Choose a new time to try again.",
    km: "មិនអាចភ្ជាប់ទៅ Telegram បានទេ។ សូមជ្រើសម៉ោងថ្មីដើម្បីព្យាយាមម្តងទៀត។",
  },
  unconfirmed: {
    en: "Telegram did not confirm the post. Check your channel before you post it again.",
    km: "Telegram មិនបានបញ្ជាក់ការផុសទេ។ សូមពិនិត្យឆានែល មុនពេលផុសម្តងទៀត។",
  },
}

function pad(value: number): string {
  return String(value).padStart(2, "0")
}

const KHMER_MONTHS = [
  "មករា",
  "កុម្ភៈ",
  "មីនា",
  "មេសា",
  "ឧសភា",
  "មិថុនា",
  "កក្កដា",
  "សីហា",
  "កញ្ញា",
  "តុលា",
  "វិច្ឆិកា",
  "ធ្នូ",
]

const KHMER_WEEKDAYS = ["អាទិត្យ", "ចន្ទ", "អង្គារ", "ពុធ", "ព្រហស្បតិ៍", "សុក្រ", "សៅរ៍"]

type DateStyle = "month" | "weekday" | "short" | "long"

const ENGLISH_DATES: Record<DateStyle, Intl.DateTimeFormat> = {
  month: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }),
  weekday: new Intl.DateTimeFormat("en-US", { weekday: "short" }),
  short: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }),
  long: new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }),
}

/** Khmer names are written here because many browsers don't have them. */
export function formatCalendarDate(
  date: Date,
  style: DateStyle,
  isKm: boolean
): string {
  if (!isKm) return ENGLISH_DATES[style].format(date)
  const month = KHMER_MONTHS[date.getMonth()]
  const weekday = KHMER_WEEKDAYS[date.getDay()]
  switch (style) {
    case "month":
      return `${month} ${date.getFullYear()}`
    case "weekday":
      return weekday!
    case "short":
      return `${date.getDate()} ${month}`
    case "long":
      return `ថ្ងៃ${weekday} ទី${date.getDate()} ខែ${month}`
  }
}

/** `09:00`, on a 24-hour clock. */
export function formatPostTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatPostDateTime(date: Date, isKm: boolean): string {
  return `${formatCalendarDate(date, "short", isKm)}, ${formatPostTime(date)}`
}

/** `2026-12-28`, in this device's time zone. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function parseDayKey(value: string | null): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "")
  if (!match) return null
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  )
  return dayKey(date) === value ? date : null
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function startOfWeek(date: Date): Date {
  // Weeks start on Monday.
  return addDays(date, -((date.getDay() + 6) % 7))
}

/** The days on screen. A month also shows the ends of its first and last week. */
export function calendarDays(anchor: Date, view: CalendarView): Date[] {
  const first =
    view === "week"
      ? startOfWeek(anchor)
      : startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const last =
    view === "week" ? addDays(first, 6) : addDays(startOfWeek(lastOfMonth), 6)
  const days: Date[] = []
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day)
  return days
}

export function shiftAnchor(
  anchor: Date,
  view: CalendarView,
  step: 1 | -1
): Date {
  return view === "week"
    ? addDays(anchor, step * 7)
    : new Date(anchor.getFullYear(), anchor.getMonth() + step, 1)
}

/** One entry for each post: a planned post and its channel post are the same. */
export function mergeCalendar(
  data: Pick<ContentCalendarDto, "planned" | "channelPosts">
): CalendarItem[] {
  const channelPosts = new Map(data.channelPosts.map((post) => [post.id, post]))
  const items = data.planned.map((planned): CalendarItem => {
    const channelPost = planned.channelPostId
      ? (channelPosts.get(planned.channelPostId) ?? null)
      : null
    if (channelPost) channelPosts.delete(channelPost.id)
    return {
      key: planned.id,
      at: new Date(channelPost?.postedAt ?? planned.scheduledAt),
      productId: planned.productId,
      productName: planned.productName,
      productNameKm: planned.productNameKm,
      network: planned.network,
      status: planned.status,
      caption: planned.caption,
      trackingToken: planned.trackingToken,
      externalPostId: planned.externalPostId,
      postedStats: null,
      planned,
      channelPost,
    }
  })
  for (const post of channelPosts.values()) {
    items.push({
      key: post.id,
      at: new Date(post.postedAt),
      productId: post.productId,
      productName: post.productName,
      productNameKm: post.productNameKm,
      network: "telegram",
      status: "published",
      caption: post.caption,
      trackingToken: null,
      externalPostId: null,
      postedStats: null,
      planned: null,
      channelPost: post,
    })
  }
  return items.sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** A row of the posted list, in the shape that the post dialog shows. */
export function postedItem(post: PostedPostDto): CalendarItem {
  return {
    key: post.id,
    at: new Date(post.postedAt),
    productId: post.productId,
    productName: post.productName,
    productNameKm: post.productNameKm,
    network: post.network,
    status: "published",
    caption: post.caption,
    trackingToken: post.trackingToken,
    externalPostId: post.externalPostId,
    postedStats: post.stats,
    planned: null,
    channelPost: post,
  }
}

export function groupByDay(
  items: readonly CalendarItem[]
): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>()
  for (const item of items) {
    const key = dayKey(item.at)
    const day = days.get(key)
    if (day) day.push(item)
    else days.set(key, [item])
  }
  return days
}

/** The days to load to find repeats of a post at this time. */
export function repeatRange(at: Date): { from: string; to: string } {
  return {
    from: addDays(at, -PLANNED_POST_REPEAT_DAYS).toISOString(),
    to: addDays(at, PLANNED_POST_REPEAT_DAYS + 1).toISOString(),
  }
}

/** The closest post of this product on this network, if it is within days. */
export function findRepeat(
  items: readonly CalendarItem[],
  post: {
    productId: string
    network: PlannedPostNetwork
    at: Date
    ignorePlannedId?: string
  }
): CalendarItem | null {
  const distance = (item: CalendarItem) =>
    Math.abs(item.at.getTime() - post.at.getTime())
  const limit = PLANNED_POST_REPEAT_DAYS * 86_400_000
  return (
    items
      .filter(
        (item) =>
          item.productId === post.productId &&
          item.network === post.network &&
          item.status !== "stopped" &&
          (!item.planned || item.planned.id !== post.ignorePlannedId) &&
          distance(item) <= limit
      )
      .sort((a, b) => distance(a) - distance(b))[0] ?? null
  )
}

/** 9:00 on that day, or the next full hour when that has passed. */
export function defaultPostTime(day: Date | null, now = new Date()): Date {
  const nextHour = new Date(now)
  nextHour.setHours(now.getHours() + 1, 0, 0, 0)
  if (!day) return nextHour
  const morning = new Date(day)
  morning.setHours(9, 0, 0, 0)
  return morning > now ? morning : nextHour
}
