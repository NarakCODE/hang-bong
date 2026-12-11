const KHMER_DIGITS: Record<string, string> = {
  "០": "0",
  "១": "1",
  "២": "2",
  "៣": "3",
  "៤": "4",
  "៥": "5",
  "៦": "6",
  "៧": "7",
  "៨": "8",
  "៩": "9",
}

/** Convert Khmer numerals (០-៩) and fullwidth ASCII digits to ASCII 0-9. */
export function normalizeKhmerDigits(input: string): string {
  return input
    .replace(/[០-៩]/g, (ch) => KHMER_DIGITS[ch] ?? ch)
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
}

const KH_PHONE_CANDIDATE_RE =
  /(?<![A-Za-z0-9])(?:\+?855[\s.-]?|0)[1-9](?:[\s.-]?\d){7,8}\b/

/** Detect Cambodia phone numbers inside live-sale comments (including Khmer digits). */
export function containsPhoneNumber(input: string): boolean {
  const normalized = normalizeKhmerDigits(input)
  if (!KH_PHONE_CANDIDATE_RE.test(normalized)) return false
  const compact = normalized.replace(/[\s().-]/g, "")
  return /(?:855|0)[1-9]\d{7,8}/.test(compact)
}

export function extractFirstPhoneNumber(input: string): string | null {
  const normalized = normalizeKhmerDigits(input)
  const match = normalized.match(KH_PHONE_CANDIDATE_RE)
  if (!match) return null
  const digits = match[0].replace(/[^+\d]/g, "")
  return digits.length >= 9 ? digits : null
}

export type ParsedLiveCommentItem = {
  code: string
  quantity: number
}

export type ParsedLiveCommentOrder = {
  items: ParsedLiveCommentItem[]
  phone: string | null
  hasPhone: boolean
  hasOrderIntent: boolean
}

const SEGMENT_CODE_RE =
  /^[^A-Za-z0-9#]*#?([A-Za-z]{0,4}\d{1,5}[A-Za-z]?|\d{2,5})(?:\s*(?:[*x×=:]|\bqty\b)\s*(\d{1,2})|\s+(\d{1,2})(?:\b|$)|(\d{1,2})(?=\s*(?:ដប|ឈុត|កែវ|ប្រអប់|គូ|pcs|pc|box|set|bottle)))?/i

const INLINE_CODE_RE =
  /(?:^|\s)#?([A-Za-z]{0,4}\d{1,5}[A-Za-z]?|\d{2,5})(?:\s*(?:[*x×=:]|\bqty\b)\s*(\d{1,2})|\s+(\d{1,2})(?=\s|$|[a-zA-Z\u1780-\u17FF])|(\d{1,2})(?=\s*(?:ដប|ឈុត|កែវ|ប្រអប់|គូ|pcs|pc|box|set|bottle)))?(?=\s|$|[a-zA-Z\u1780-\u17FF])/gi

/**
 * Parse Cambodian live-stream order comments such as:
 * "A01 x2", "111 2", "B12 ២ឈុត", "111២ដប", "take A01, B02 x3 012345678".
 */
export function parseLiveCommentOrder(input: string): ParsedLiveCommentOrder {
  // Separate directly-adjacent ASCII live codes and Khmer quantities (e.g. "111២ដប" -> "111 ២ដប").
  const scriptSeparated = input.replace(/([A-Za-z0-9])([០-៩])/g, "$1 $2")
  const normalized = normalizeKhmerDigits(scriptSeparated).trim()
  const phone = extractFirstPhoneNumber(normalized)
  const hasPhone = containsPhoneNumber(normalized)

  // Strip phone tokens before parsing item codes so phone digits aren't read as SKU codes.
  const withoutPhone = normalized
    .replace(new RegExp(KH_PHONE_CANDIDATE_RE.source, "g"), " ")
    .trim()

  const aggregated = new Map<string, number>()
  const segments = withoutPhone
    .split(/[,;\n/+]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  for (const segment of segments) {
    INLINE_CODE_RE.lastIndex = 0
    let matchedInSeg = false
    let match: RegExpExecArray | null
    while ((match = INLINE_CODE_RE.exec(segment)) !== null) {
      matchedInSeg = true
      const rawCode = match[1]?.toUpperCase()
      if (!rawCode || /^\d$/.test(rawCode)) continue
      const qtyRaw = match[2] ?? match[3] ?? match[4] ?? "1"
      const qty = Math.min(99, Math.max(1, Number.parseInt(qtyRaw, 10) || 1))
      aggregated.set(rawCode, Math.min(99, (aggregated.get(rawCode) ?? 0) + qty))
    }
    if (!matchedInSeg) {
      const segMatch = SEGMENT_CODE_RE.exec(segment)
      const rawCode = segMatch?.[1]?.toUpperCase()
      if (rawCode && !/^\d$/.test(rawCode)) {
        const qtyRaw = segMatch?.[2] ?? segMatch?.[3] ?? segMatch?.[4] ?? "1"
        const qty = Math.min(99, Math.max(1, Number.parseInt(qtyRaw, 10) || 1))
        aggregated.set(rawCode, Math.min(99, (aggregated.get(rawCode) ?? 0) + qty))
      }
    }
  }

  const items = Array.from(aggregated.entries()).map(([code, quantity]) => ({
    code,
    quantity,
  }))

  return {
    items,
    phone,
    hasPhone,
    hasOrderIntent: items.length > 0,
  }
}
