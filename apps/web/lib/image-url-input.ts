import {
  PRODUCT_IMAGE_URL_MAX_LENGTH,
  isTelegramBotTokenUrl,
} from "@hangbong/contracts"

export type ProductImageUrlStatus =
  | "valid"
  | "invalid_url"
  | "insecure_protocol"
  | "forbidden_url"
  | "duplicate"
  | "over_limit"

export interface ParsedProductImageUrlItem {
  lineIndex: number
  raw: string
  url: string
  status: ProductImageUrlStatus
}

const HANGBONG_MEDIA_STORE_RE =
  /\/media\/stores\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i
const HANGBONG_PRIVATE_MEDIA_RE = /\/media\/private\//i

function isForbiddenStoreMediaReference(
  trimmed: string,
  storeId: string
): boolean {
  if (HANGBONG_PRIVATE_MEDIA_RE.test(trimmed)) return true
  const match = HANGBONG_MEDIA_STORE_RE.exec(trimmed)
  return Boolean(
    match?.[1] && match[1].toLowerCase() !== storeId.toLowerCase()
  )
}

function hasWhitespaceOrControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f || /\s/.test(value[i] ?? "")) return true
  }
  return false
}

export function parseProductImageUrlBatch(input: {
  text: string
  existingUrls: readonly string[]
  maxAdd: number
  storeId: string
}): ParsedProductImageUrlItem[] {
  const limit = Math.max(0, input.maxAdd)
  const seen = new Set<string>()
  for (const existing of input.existingUrls) {
    const trimmed = existing.trim()
    if (trimmed) seen.add(trimmed)
  }

  const lines = input.text.split(/\r?\n/)
  const results: ParsedProductImageUrlItem[] = []
  let validCount = 0

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? ""
    const trimmed = raw.trim()
    if (!trimmed) continue

    if (
      trimmed.length > PRODUCT_IMAGE_URL_MAX_LENGTH ||
      isTelegramBotTokenUrl(trimmed) ||
      isForbiddenStoreMediaReference(trimmed, input.storeId)
    ) {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "forbidden_url",
      })
      continue
    }

    if (hasWhitespaceOrControlChar(trimmed)) {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "invalid_url",
      })
      continue
    }

    let parsed: URL
    try {
      parsed = new URL(trimmed)
    } catch {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "invalid_url",
      })
      continue
    }

    if (parsed.username || parsed.password || !parsed.hostname) {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "invalid_url",
      })
      continue
    }

    if (parsed.protocol !== "https:") {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "insecure_protocol",
      })
      continue
    }

    if (seen.has(trimmed)) {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "duplicate",
      })
      continue
    }

    if (validCount >= limit) {
      results.push({
        lineIndex: i,
        raw,
        url: trimmed,
        status: "over_limit",
      })
      continue
    }

    seen.add(trimmed)
    validCount += 1
    results.push({
      lineIndex: i,
      raw,
      url: trimmed,
      status: "valid",
    })
  }

  return results
}

export function removeUrlBatchLine(text: string, lineIndex: number): string {
  const lines = text.split(/\r?\n/)
  if (lineIndex < 0 || lineIndex >= lines.length) return text
  lines.splice(lineIndex, 1)
  return lines.join("\n")
}
