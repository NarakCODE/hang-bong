import type {
  ConversationStatus,
  InboxConversationCustomer,
} from "@hangbong/contracts"

import type { BadgeType } from "@workspace/ui/components/ui/badge"
import { getUserAvatarUrl } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

export const CONVERSATION_STATUS_META: Record<
  ConversationStatus,
  { label: string; labelKm: string; badgeType: BadgeType }
> = {
  open: { label: "Open", labelKm: "បើក", badgeType: "blue" },
  pending: { label: "Pending", labelKm: "រង់ចាំ", badgeType: "amber" },
  resolved: { label: "Resolved", labelKm: "បានដោះស្រាយ", badgeType: "green" },
}

export function formatCustomerName(
  customer: Pick<
    InboxConversationCustomer,
    "firstName" | "lastName" | "telegramUsername" | "telegramUserId"
  >
): string {
  const full = [customer.firstName, customer.lastName]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ")
  if (full) return full
  if (customer.telegramUsername?.trim()) {
    const clean = customer.telegramUsername.trim().replace(/^@+/, "")
    return `@${clean}`
  }
  if (customer.telegramUserId !== null) {
    return `Customer ${customer.telegramUserId}`
  }
  return "Customer"
}

export function formatTelegramHandle(username?: string | null): string | null {
  const clean = username?.trim().replace(/^@+/, "")
  return clean ? `@${clean}` : null
}

export function safeCustomerAvatar(
  url?: string | null,
  seed?: string | number | null
): string | undefined {
  const safe = toSafeMediaUrl(url)
  if (safe) return safe
  if (seed === null || seed === undefined) return undefined
  const normalized = String(seed).trim()
  return normalized ? getUserAvatarUrl(normalized) : undefined
}

const KHMER_CHAR_RE = /[\u1780-\u17FF]/

export function containsKhmer(text?: string | null): boolean {
  return Boolean(text && KHMER_CHAR_RE.test(text))
}

export function formatInboxRelativeTime(
  iso: string | null | undefined,
  nowMs: number | null
): string {
  if (!iso) return ""
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ""
  if (nowMs === null) return ""
  const diffSeconds = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSeconds < 60) return "Now"
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes}m`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d`
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })
}

export function formatMessageTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  })
}

export type InboxImageMime = "image/jpeg" | "image/png" | "image/webp"

const MAX_ATTACHMENT_BYTES = 3_200_000
const COMPRESS_THRESHOLD_BYTES = 2_000_000
const MAX_DIMENSION_PX = 1600

export function resolveInboxImageMime(file: File): InboxImageMime | null {
  const raw = file.type.trim().toLowerCase()
  if (raw === "image/jpg" || raw === "image/jpeg") return "image/jpeg"
  if (raw === "image/png") return "image/png"
  if (raw === "image/webp") return "image/webp"
  const ext = file.name.split(".").pop()?.trim().toLowerCase()
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg"
  if (ext === "png") return "image/png"
  if (ext === "webp") return "image/webp"
  return null
}

function readBlobBase64(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        resolve(null)
        return
      }
      const commaIdx = reader.result.indexOf(",")
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result)
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

async function compressImageIfNeeded(
  file: File,
  mime: InboxImageMime
): Promise<{ blob: Blob; contentType: InboxImageMime }> {
  if (
    file.size <= COMPRESS_THRESHOLD_BYTES ||
    typeof document === "undefined" ||
    typeof createImageBitmap !== "function"
  ) {
    return { blob: file, contentType: mime }
  }
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(file)
    const longest = Math.max(bitmap.width, bitmap.height)
    const scale = longest > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longest : 1
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return { blob: file, contentType: mime }
    ctx.drawImage(bitmap, 0, 0, width, height)
    const targetType: InboxImageMime =
      mime === "image/png" ? "image/png" : "image/jpeg"
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (out) => resolve(out),
        targetType,
        targetType === "image/jpeg" ? 0.85 : undefined
      )
    })
    if (blob && blob.size > 0) {
      return { blob, contentType: targetType }
    }
    return { blob: file, contentType: mime }
  } catch {
    return { blob: file, contentType: mime }
  } finally {
    bitmap?.close()
  }
}

export async function prepareInboxAttachmentPayload(file: File): Promise<
  | {
      ok: true
      imageBase64: string
      contentType: InboxImageMime
      previewUrl: string
    }
  | { ok: false; message: string }
> {
  const mime = resolveInboxImageMime(file)
  if (!mime) {
    return { ok: false, message: "Use JPG, PNG, or WebP images." }
  }
  const { blob, contentType } = await compressImageIfNeeded(file, mime)
  if (blob.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, message: "Image exceeds the 3.2 MB upload limit." }
  }
  const imageBase64 = await readBlobBase64(blob)
  if (!imageBase64) {
    return { ok: false, message: "Could not read the selected image." }
  }
  const previewUrl = `data:${contentType};base64,${imageBase64}`
  return { ok: true, imageBase64, contentType, previewUrl }
}
