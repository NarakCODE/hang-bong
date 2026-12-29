import type { TmaAdminOrderItem } from "@/lib/api/tma-admin"

export interface TmaActivityBucket {
  index: number
  startHour: number
  rangeLabel: string
  orderCount: number
  totalMinor: number
  totalLabel: string
  heightPercent: number
}

const SLOT_LABELS = [
  "12–2 AM",
  "2–4 AM",
  "4–6 AM",
  "6–8 AM",
  "8–10 AM",
  "10a–12p",
  "12–2 PM",
  "2–4 PM",
  "4–6 PM",
  "6–8 PM",
  "8–10 PM",
  "10p–12a",
] as const

export function formatMinorCompact(
  minor: number,
  currency: "USD" | "KHR"
): string {
  if (currency === "KHR") {
    return `${Math.round(minor).toLocaleString("en-US")} ៛`
  }
  const dollars = minor / 100
  return `$${dollars.toLocaleString("en-US", {
    minimumFractionDigits: dollars % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function buildTodayActivityBuckets(
  orders: readonly TmaAdminOrderItem[],
  currency: "USD" | "KHR",
  now: Date = new Date()
): { buckets: TmaActivityBucket[]; defaultIndex: number; todayOrderCount: number } {
  const counts = Array.from({ length: 12 }, () => 0)
  const totals = Array.from({ length: 12 }, () => 0)
  const year = now.getFullYear()
  const month = now.getMonth()
  const day = now.getDate()
  let todayOrderCount = 0

  for (const order of orders) {
    if (order.status === "rejected" || order.status === "cancelled") continue
    const parsed = new Date(order.createdAt)
    if (Number.isNaN(parsed.getTime())) continue
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month ||
      parsed.getDate() !== day
    ) {
      continue
    }
    const slot = Math.min(11, Math.max(0, Math.floor(parsed.getHours() / 2)))
    counts[slot] = (counts[slot] ?? 0) + 1
    totals[slot] = (totals[slot] ?? 0) + order.totalMinor
    todayOrderCount += 1
  }

  const maxTotal = Math.max(...totals, 0)
  const maxCount = Math.max(...counts, 0)
  let peakIndex = -1
  let peakValue = 0

  const buckets: TmaActivityBucket[] = SLOT_LABELS.map((rangeLabel, index) => {
    const orderCount = counts[index] ?? 0
    const totalMinor = totals[index] ?? 0
    const score = maxTotal > 0 ? totalMinor / maxTotal : maxCount > 0 ? orderCount / maxCount : 0
    if (totalMinor > peakValue || (peakValue === 0 && orderCount > 0 && peakIndex === -1)) {
      peakValue = totalMinor
      peakIndex = index
    }
    return {
      index,
      startHour: index * 2,
      rangeLabel,
      orderCount,
      totalMinor,
      totalLabel: formatMinorCompact(totalMinor, currency),
      heightPercent: orderCount === 0 ? 14 : Math.max(26, Math.round(score * 100)),
    }
  })

  const currentSlot = Math.min(11, Math.max(0, Math.floor(now.getHours() / 2)))
  return {
    buckets,
    defaultIndex: peakIndex >= 0 ? peakIndex : currentSlot,
    todayOrderCount,
  }
}
