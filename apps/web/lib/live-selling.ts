import type {
  LiveBuyerMergedCartDto,
  LiveCaptureStatus,
  LiveCommentCaptureDto,
  LiveSessionDetailDto,
  LiveSessionDto,
  LiveSessionPlatform,
  LiveSessionVariantStockDto,
} from "@hangbong/contracts"

import type { ChipTone } from "@/lib/chip-color"
import { formatMoney } from "@/lib/hangbong-types"

export const LIVE_CAPTURE_FILTER_TABS = [
  "captured",
  "waitlisted",
  "unmatched",
  "all",
] as const
export type LiveCaptureFilterTab = (typeof LIVE_CAPTURE_FILTER_TABS)[number]

export const LIVE_PLATFORM_LABELS: Record<
  LiveSessionPlatform,
  { en: string; km: string }
> = {
  facebook: { en: "Facebook Live", km: "Facebook ផ្សាយផ្ទាល់" },
  instagram: { en: "Instagram Live", km: "Instagram ផ្សាយផ្ទាល់" },
  telegram: { en: "Telegram", km: "Telegram" },
}

export const LIVE_CAPTURE_STATUS_META: Record<
  LiveCaptureStatus,
  { en: string; km: string; tone: ChipTone }
> = {
  captured: { en: "Captured", km: "បានចាប់យក", tone: "green" },
  waitlisted: { en: "Waitlisted", km: "រង់ចាំស្តុក", tone: "amber" },
  unmatched: { en: "Unmatched", km: "មិនទាន់ផ្គូផ្គង", tone: "red" },
  keyword_replied: { en: "Auto-replied", km: "បានឆ្លើយតប", tone: "blue" },
  converted: { en: "Converted", km: "បានបញ្ជាទិញ", tone: "green" },
  dismissed: { en: "Dismissed", km: "បានបោះបង់", tone: "gray" },
}

export function filterLiveCaptures(
  captures: readonly LiveCommentCaptureDto[],
  tab: LiveCaptureFilterTab
): LiveCommentCaptureDto[] {
  switch (tab) {
    case "captured":
      return captures.filter(
        (c) => c.status === "captured" || c.status === "converted"
      )
    case "waitlisted":
      return captures.filter((c) => c.status === "waitlisted")
    case "unmatched":
      return captures.filter(
        (c) => c.status === "unmatched" || c.status === "keyword_replied"
      )
    case "all":
      return [...captures]
  }
}

export function countLiveCapturesByTab(
  captures: readonly LiveCommentCaptureDto[]
): Record<LiveCaptureFilterTab, number> {
  return {
    captured: filterLiveCaptures(captures, "captured").length,
    waitlisted: filterLiveCaptures(captures, "waitlisted").length,
    unmatched: filterLiveCaptures(captures, "unmatched").length,
    all: captures.length,
  }
}

/** Formats remaining stock-hold TTL as `14m 05s` or `Expired` / `ផុតកំណត់`. */
export function formatHoldRemaining(
  holdExpiresAt: string | null,
  nowMs: number,
  isKm: boolean
): { label: string; expired: boolean } | null {
  if (!holdExpiresAt) return null
  const expiresMs = Date.parse(holdExpiresAt)
  if (!Number.isFinite(expiresMs)) return null
  const diffSec = Math.floor((expiresMs - nowMs) / 1000)
  if (diffSec <= 0) {
    return { label: isKm ? "ផុតកំណត់" : "Expired", expired: true }
  }
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  const formatted = `${mins}m ${String(secs).padStart(2, "0")}s`
  return {
    label: isKm ? `រក្សាទុក ${formatted}` : `Hold ${formatted}`,
    expired: false,
  }
}

/** Builds a copy-ready pinned comment sheet listing active live codes and prices. */
export function buildPinnedLiveCodeSheet(
  variants: readonly LiveSessionVariantStockDto[],
  isKm: boolean
): string {
  const active = variants.filter((v) => v.liveCode.trim().length > 0)
  if (active.length === 0) return ""
  const header = isKm
    ? "🛍️ របៀបកម្មង់៖ ខមិន កូដ + ចំនួន (ឧ. A01 1)"
    : "🛍️ How to order: Comment CODE + QTY (e.g. A01 1)"
  const lines = active.map((v) => {
    const name = (isKm && v.productNameKm) || v.productName
    const variantSuffix =
      v.variantTitle && v.variantTitle.toLowerCase() !== "default"
        ? ` (${v.variantTitle})`
        : ""
    const price = formatMoney(v.priceMinor, v.currency)
    const stockNote =
      v.availableQty <= 0
        ? isKm
          ? " — អស់ស្តុក"
          : " — Sold out"
        : ""
    return `• ${v.liveCode.trim()} — ${name}${variantSuffix} · ${price}${stockNote}`
  })
  return [header, "", ...lines].join("\n")
}

/** Merges an incoming SSE `live.comment.captured` event into session detail state. */
export function applyLiveCaptureToDetail(
  detail: LiveSessionDetailDto,
  capture: LiveCommentCaptureDto,
  cart?: LiveBuyerMergedCartDto | null
): LiveSessionDetailDto {
  const withoutOldCapture = detail.captures.filter((c) => c.id !== capture.id)
  const nextCaptures = [capture, ...withoutOldCapture].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  )

  let nextCarts = detail.carts
  if (cart) {
    const withoutOldCart = detail.carts.filter((c) => c.draftId !== cart.draftId)
    nextCarts = [cart, ...withoutOldCart].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    )
  }

  return {
    ...detail,
    captures: nextCaptures,
    carts: nextCarts,
  }
}

/** Updates a session list with an incoming SSE `live.session.updated` snapshot. */
export function applyLiveSessionUpdate(
  sessions: readonly LiveSessionDto[],
  updated: LiveSessionDto
): LiveSessionDto[] {
  const exists = sessions.some((s) => s.id === updated.id)
  const next = exists
    ? sessions.map((s) => (s.id === updated.id ? updated : s))
    : [updated, ...sessions]
  return [...next].sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1
    return Date.parse(b.startedAt) - Date.parse(a.startedAt)
  })
}
