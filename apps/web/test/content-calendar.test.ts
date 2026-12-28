import assert from "node:assert/strict"
import test from "node:test"

import type {
  CalendarChannelPostDto,
  PlannedPostDto,
} from "@hangbong/contracts"

import {
  calendarDays,
  dayKey,
  defaultPostTime,
  findRepeat,
  formatCalendarDate,
  formatPostDateTime,
  groupByDay,
  mergeCalendar,
  parseDayKey,
  shiftAnchor,
} from "@/lib/content-calendar"

const planned = (patch: Partial<PlannedPostDto>): PlannedPostDto => ({
  id: "p1",
  productId: "scarf",
  productName: "Scarf",
  productNameKm: "",
  network: "telegram",
  caption: "Hi",
  goal: null,
  status: "scheduled",
  problem: null,
  scheduledAt: new Date(2026, 11, 30, 9).toISOString(),
  publishedAt: null,
  channelPostId: null,
  trackingToken: "tok_abc123",
  externalPostId: null,
  ...patch,
})
const channelPost = (
  patch: Partial<CalendarChannelPostDto>
): CalendarChannelPostDto => ({
  id: "c1",
  productId: "scarf",
  productName: "Scarf",
  productNameKm: "",
  postUrl: null,
  postedAt: new Date(2026, 11, 28, 9).toISOString(),
  caption: null,
  stats: null,
  ...patch,
})

test("a month shows whole weeks from Monday, and a week seven days", () => {
  const month = calendarDays(new Date(2026, 11, 28), "month")
  assert.equal(dayKey(month[0]!), "2026-11-30")
  assert.equal(dayKey(month.at(-1)!), "2027-01-03")
  assert.equal(month.length, 35)
  const week = calendarDays(new Date(2027, 0, 3), "week")
  assert.equal(dayKey(week[0]!), "2026-12-28")
  assert.equal(week.length, 7)
  // The longest month grid must fit in one request.
  assert.equal(calendarDays(new Date(2026, 7, 1), "month").length, 42)
  assert.equal(
    dayKey(shiftAnchor(new Date(2026, 0, 31), "month", 1)),
    "2026-02-01"
  )
})

test("only real days are read from a link", () => {
  assert.equal(dayKey(parseDayKey("2026-12-28")!), "2026-12-28")
  assert.equal(parseDayKey("2026-02-31"), null)
  assert.equal(parseDayKey("tomorrow"), null)
  assert.equal(parseDayKey(null), null)
})

test("a planned post and its channel post are one entry", () => {
  const items = mergeCalendar({
    planned: [planned({ status: "published", channelPostId: "c1" })],
    channelPosts: [
      channelPost({}),
      channelPost({ id: "c2", postedAt: new Date(2026, 11, 27).toISOString() }),
    ],
  })
  assert.deepEqual(
    items.map((item) => [item.key, dayKey(item.at), item.status]),
    [
      ["c2", "2026-12-27", "published"],
      ["p1", "2026-12-28", "published"],
    ]
  )
  assert.equal(groupByDay(items).get("2026-12-28")?.length, 1)
})

test("a repeat is the same product on the same network within three days", () => {
  const items = mergeCalendar({
    planned: [
      planned({}),
      planned({ id: "p2", network: "facebook" }),
      planned({ id: "p3", status: "stopped" }),
    ],
    channelPosts: [channelPost({})],
  })
  const at = new Date(2026, 11, 31, 9)
  const post = { productId: "scarf", network: "telegram" as const, at }
  assert.equal(findRepeat(items, post)?.key, "p1")
  assert.equal(findRepeat(items, { ...post, ignorePlannedId: "p1" })?.key, "c1")
  assert.equal(findRepeat(items, { ...post, network: "tiktok" }), null)
  assert.equal(findRepeat(items, { ...post, productId: "hat" }), null)
  assert.equal(findRepeat(items, { ...post, at: new Date(2027, 0, 5) }), null)
})

test("a new post starts in the morning, or in the next hour", () => {
  const now = new Date(2026, 11, 28, 14, 20)
  assert.equal(
    defaultPostTime(new Date(2026, 11, 30), now).getTime(),
    new Date(2026, 11, 30, 9).getTime()
  )
  for (const day of [null, new Date(2026, 11, 28)]) {
    assert.equal(
      defaultPostTime(day, now).getTime(),
      new Date(2026, 11, 28, 15).getTime()
    )
  }
})

test("dates have Khmer names in every browser", () => {
  const at = new Date(2026, 11, 28, 9, 5)
  assert.equal(formatCalendarDate(at, "month", true), "ធ្នូ 2026")
  assert.equal(formatCalendarDate(at, "long", true), "ថ្ងៃចន្ទ ទី28 ខែធ្នូ")
  assert.equal(formatPostDateTime(at, true), "28 ធ្នូ, 09:05")
  assert.equal(formatPostDateTime(at, false), "Dec 28, 09:05")
})
