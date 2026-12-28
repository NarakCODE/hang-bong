import type {
  CreateLiveCaptureBody,
  LiveBuyerMergedCartDto,
  LiveMatchedItem,
} from "@hangbong/contracts"

export function buildLiveBuyerUserId(body: CreateLiveCaptureBody): string {
  const explicit = body.externalUserId?.trim()
  if (explicit) return explicit
  const slug = body.buyerName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u1780-\u17FF]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${body.provider}:${slug || "buyer"}`
}

export function buildLiveCheckoutUrl(input: {
  miniAppBaseUrl: string
  storeSlug: string
  liveSessionId: string | null
  draftId: string | null
  cart?: LiveBuyerMergedCartDto | null
  reservedItems?: readonly LiveMatchedItem[]
}): string {
  const base = `${input.miniAppBaseUrl}/s/${encodeURIComponent(input.storeSlug)}`
  if (!input.draftId) return base
  const params = new URLSearchParams()
  const liveCodes =
    input.cart?.items
      .map((item) => (item.liveCode ? `${item.liveCode}:${item.qty}` : null))
      .filter((entry): entry is string => Boolean(entry)) ??
    input.reservedItems
      ?.filter((item) => item.reservedQty > 0)
      .map((item) => `${item.code}:${item.reservedQty}`) ??
    []
  if (liveCodes.length > 0) {
    params.set("live", liveCodes.join(","))
  } else if (input.liveSessionId) {
    params.set("live", input.liveSessionId)
  }
  params.set("draft", input.draftId)
  return `${base}?${params.toString()}`
}
