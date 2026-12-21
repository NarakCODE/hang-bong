import {
  formatMinor,
  type Currency,
  type PublicStoreDelivery,
  type StructuredLocationSnapshotDto,
} from "@hangbong/contracts"

import { escapeHtml } from "../lib/html.js"

import type { BotLanguage } from "./state-pure.js"

const KHMER_CHAR_RE = /[\u1780-\u17FF]/

export const FALLBACK_MENU_COOLDOWN_SECONDS = 300

export function fallbackMenuCooldownRedisKey(
  storeId: string,
  chatId: number
): string {
  return `bot:fallback_cd:${storeId}:${chatId}`
}

export type IntentCatalogProduct = {
  id: string
  name: string
  nameKm: string
  fulfillmentType: "physical" | "digital_key" | "service"
  variants: ReadonlyArray<{
    id: string
    title: string
    priceMinor: number
    availableQty: number
  }>
}

export type BotIntentResult =
  | { kind: "acknowledgement"; locale: BotLanguage }
  | { kind: "greeting"; locale: BotLanguage }
  | { kind: "orders"; locale: BotLanguage }
  | { kind: "support"; locale: BotLanguage }
  | { kind: "delivery"; locale: BotLanguage }
  | { kind: "location"; locale: BotLanguage }
  | { kind: "language"; locale: BotLanguage }
  | { kind: "catalog_browse"; locale: BotLanguage }
  | {
      kind: "product_query"
      locale: BotLanguage
      matches: IntentCatalogProduct[]
    }
  | { kind: "unknown"; locale: BotLanguage }

export function resolveReplyLocaleFromText(
  text: string,
  fallbackLocale: BotLanguage
): BotLanguage {
  return KHMER_CHAR_RE.test(text) ? "km" : fallbackLocale
}

function normalizeText(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function stripPunctuationAndEmoji(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/[!?.,;:…"'`~()[\]{}<>@#$%^&*+=_|/\\។៕៖ៗ៚]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const ACK_PHRASES = new Set([
  "ok",
  "okay",
  "okey",
  "okie",
  "k",
  "kk",
  "yes",
  "yep",
  "yup",
  "yeah",
  "sure",
  "got it",
  "noted",
  "alright",
  "aight",
  "fine",
  "cool",
  "nice",
  "great",
  "good",
  "awesome",
  "thanks",
  "thank you",
  "thank u",
  "thank",
  "thx",
  "tnx",
  "ty",
  "tysm",
  "appreciate it",
  "no thanks",
  "no thank you",
  "never mind",
  "nevermind",
  "nvm",
  "bye",
  "goodbye",
  "see you",
  "later",
  "done",
  "បាទ",
  "ចាស",
  "ចា៎",
  "ចា",
  "បាទអរគុណ",
  "ចាសអរគុណ",
  "អរគុណ",
  "អរគុណច្រើន",
  "យល់ហើយ",
  "ទទួលបាន",
  "ល្អ",
  "មិនអីទេ",
  "អត់អីទេ",
  "ជម្រាបលា",
  "លាហើយ",
  "bat",
  "baat",
  "chas",
  "jaa",
  "orkun",
  "arkun",
  "okun",
  "orkun chreoun",
  "yol hz",
  "yol haey",
  "min ey te",
  "ot ey te",
  "chumreap lea",
])

const GREETING_EXACT_RE =
  /^(hi+|hey+|hello+|helo+|yo|hola|sup|gm|ge|start|good\s+(morning|afternoon|evening)|hello\s+there|hi\s+(there|shop|store|team|admin|bong|sir|miss)|hey\s+(there|bong)|are\s+you\s+open|anyone\s+(here|there)|soursdey|suosdey|soursdei|suosdei|chumreap\s+suor|jumreap\s+suor|arun\s+soursdey|alo|bong|oun|សួស្តី|សួស្ដី|ជម្រាបសួរ|ជំរាបសួរ|អរុណសួស្តី|ទិវាសួស្តី|សាយ័ណ្ហសួស្តី|អាឡូ|ហាឡូ|បង|អូន)(\s+(bong|oun|shop|store|team|sir|បង|អូន))?$/i

const ORDERS_RE =
  /\b(where(?:'s| is) my order|my orders?|order status|track(?:ing)?(?: my| an)? order|track(?:ing)?|check(?: my)? order|order history|did you ship|when will (?:it|my order) arrive|status of my order|kammong|kamong|tamdan|order robos khnhom|dik dol na)\b|(តាមដាន|ការកម្មង់|ការបញ្ជាទិញ|បញ្ជាទិញរបស់ខ្ញុំ|កម្មង់របស់ខ្ញុំ|ប្រវត្តិបញ្ជាទិញ|ផ្ញើហើយឬនៅ|ដឹកដល់ណាហើយ)/i

const SUPPORT_STRONG_RE =
  /\b(admin|human|staff|agent|operator|manager|owner|live chat|customer service|support|talk to (?:someone|a? ?person|team|human|admin|staff)|speak to (?:someone|a? ?person|team|admin|staff)|refund|return|exchange|complaint|wrong item|damaged|broken|scam|problem with|issue with|bokkolik|mchas hang|chub bokkolik|song prak)\b|(ជំនួយ|បុគ្គលិក|អេដមីន|ម្ចាស់ហាង|ជួបបុគ្គលិក|និយាយជាមួយ|សងប្រាក់|ប្តូរទំនិញ|ទំនិញខូច|ទំនិញខុស|មានបញ្ហា)/i

const SUPPORT_HELP_ONLY_RE =
  /^(help|help me|need help|can you help|pls help|please help|chuoy|chuey|juey|jouy|ជួយ|ជួយផង|សុំជួយ)$/i

const DELIVERY_RE =
  /\b(deliver(?:y|ing|s)?|shipping|ship(?:ping fee)?|delivery fee|free delivery|free shipping|pick\s?up|self[- ]?pickup|cash on delivery|cod|courier|j&t|vireak buntham|vet|dik\s*jenh\s*jun|thlai\s*dik|tlay\s*dik|seva\s*dik|dik\s*ot|mean\s*dik|mok\s*yok|yok\s*phtol)\b|(ដឹកជញ្ជូន|ថ្លៃដឹក|សេវាដឹក|ដឹកអត់|មានដឹក|មកយក|យកផ្ទាល់|បង់ប្រាក់ពេលដឹក|ផ្ញើខេត្ត|ដឹកទៅខេត្ត)/i

const LOCATION_RE =
  /\b(location|address|where are you|where(?:'s| is) (?:the|your) (?:store|shop)|store location|shop location|google maps?|directions?|branch(?:es)?|find you|titang|ti tang|asayathan|nov na|hang nov na|sakha)\b|(ទីតាំង|អាសយដ្ឋាន|នៅណា|ហាងនៅណា|សាខា|ផែនទី)/i

const LANGUAGE_RE =
  /^(language|change language|switch language|english|khmer|speak khmer|speak english|en\/km|km\/en|pisa|pheasa|bdo pisa|ភាសា|ប្តូរភាសា|ភាសាខ្មែរ|ភាសាអង់គ្លេស)$/i

const CATALOG_BROWSE_RE =
  /^(menu|shop|store|catalog|catalogue|products?|all products?|show (?:me )?(?:the )?(?:menu|products?|catalog|shop)|view menu|see menu|browse|what do you sell|what do you have|what(?:'s| is) (?:in stock|available)|price ?list|buy|order|minuy|tumninh|merl menu|merl tumninh|lork ey|mean ey|chong tinh|ម៉ឺនុយ|ទំនិញ|ផលិតផល|មើលទំនិញ|មើលម៉ឺនុយ|បញ្ជីតម្លៃ|លក់អ្វីខ្លះ|មានអ្វីខ្លះ|ចង់ទិញ)$/i

const NUANCE_QUALIFIER_RE =
  /\b(less sweet|no ice|without|instead|allerg(?:y|ic)|gluten|dairy|vegan|halal|tomorrow|tonight|yesterday|discount|wholesale|bulk|custom|recommend|suggest|compare|difference between|vs|refund|cancel|change my order|edit order)\b|(ផ្អែមតិច|អត់ទឹកកក|បន្ថែម|បញ្ចុះតម្លៃ|បោះដុំ|ណែនាំ|ប្រៀបធៀប)/i

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "do",
  "does",
  "did",
  "you",
  "your",
  "have",
  "has",
  "got",
  "is",
  "are",
  "was",
  "it",
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "with",
  "my",
  "me",
  "i",
  "we",
  "can",
  "could",
  "would",
  "please",
  "pls",
  "want",
  "need",
  "buy",
  "order",
  "get",
  "how",
  "much",
  "what",
  "whats",
  "price",
  "prices",
  "cost",
  "stock",
  "available",
  "still",
  "any",
  "some",
  "this",
  "that",
  "there",
  "hi",
  "hello",
  "hey",
  "bong",
  "oun",
  "sir",
  "miss",
  "shop",
  "store",
  "default",
  "standard",
  "regular",
  "tlay",
  "thlai",
  "ponman",
  "mean",
  "ot",
  "at",
  "chong",
  "tinh",
  "som",
  "តម្លៃ",
  "ប៉ុន្មាន",
  "មាន",
  "អត់",
  "ទេ",
  "សុំ",
  "ចង់",
  "ទិញ",
  "បង",
  "អូន",
  "អាហ្នឹង",
  "នេះ",
  "នោះ",
  "មួយ",
  "ពីរ",
  "ឬ",
])

const PRICE_OR_AVAIL_HINT_RE =
  /\b(how much|price|cost|available|in stock|have|got|want|buy|order|tlay|thlai|ponman)\b|(តម្លៃ|ប៉ុន្មាន|មានអត់|មាន|ចង់ទិញ|លក់អត់)/i

function tokenizeQuery(clean: string): string[] {
  const parts = clean.split(" ").filter(Boolean)
  const out: string[] = []
  for (const part of parts) {
    if (STOPWORDS.has(part)) continue
    if (KHMER_CHAR_RE.test(part)) {
      if (part.length >= 2) out.push(part)
    } else if (part.length >= 3) {
      out.push(part)
    }
  }
  return Array.from(new Set(out))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function matchesToken(haystack: string, token: string): boolean {
  if (!haystack || !token) return false
  if (KHMER_CHAR_RE.test(token)) {
    return haystack.includes(token)
  }
  const re = new RegExp(`\\b${escapeRegExp(token)}\\b`, "i")
  return re.test(haystack)
}

export function filterAvailableIntentProducts(
  products: readonly IntentCatalogProduct[]
): IntentCatalogProduct[] {
  const available: IntentCatalogProduct[] = []
  for (const product of products) {
    if (product.fulfillmentType === "service") {
      if (product.variants.length > 0) available.push(product)
      continue
    }
    const inStockVariants = product.variants.filter((v) => v.availableQty > 0)
    if (inStockVariants.length === 0) continue
    available.push(
      inStockVariants.length === product.variants.length
        ? product
        : { ...product, variants: inStockVariants }
    )
  }
  return available
}

export function matchProductsForIntent(
  text: string,
  catalogProducts: readonly IntentCatalogProduct[]
): IntentCatalogProduct[] {
  const availableProducts = filterAvailableIntentProducts(catalogProducts)
  if (availableProducts.length === 0) return []
  const clean = stripPunctuationAndEmoji(normalizeText(text))
  if (!clean) return []
  if (NUANCE_QUALIFIER_RE.test(clean)) return []

  const tokens = tokenizeQuery(clean)
  if (tokens.length === 0 || tokens.length > 8) return []
  const hasPriceHint = PRICE_OR_AVAIL_HINT_RE.test(clean)

  const scored: Array<{ product: IntentCatalogProduct; score: number }> = []
  for (const product of availableProducts) {
    const nameEn = normalizeText(product.name)
    const nameKm = normalizeText(product.nameKm)
    const variantTitles = product.variants
      .map((v) => normalizeText(v.title))
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    const haystack = [nameEn, nameKm, ...variantTitles].filter(Boolean).join(" ")

    let score = 0
    if (nameEn.length >= 3 && matchesToken(clean, nameEn)) {
      score += 10
    }
    if (nameKm.length >= 2 && clean.includes(nameKm)) {
      score += 10
    }
    for (const vTitle of variantTitles) {
      if (matchesToken(clean, vTitle)) {
        score += 6
      }
    }

    let matchedTokenCount = 0
    for (const token of tokens) {
      if (matchesToken(haystack, token)) {
        matchedTokenCount += 1
        score += 3
      }
    }

    const coversQuery = matchedTokenCount >= Math.ceil(tokens.length / 2)
    const isStrongMatch =
      score >= 6 || (score >= 3 && coversQuery && (tokens.length === 1 || hasPriceHint))

    if (isStrongMatch) {
      scored.push({ product, score })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .slice(0, 3)
    .map((entry) => entry.product)
}

export function classifyBotIntent(input: {
  text: string | null | undefined
  fallbackLocale: BotLanguage
  catalogProducts?: readonly IntentCatalogProduct[]
  supportSessionActive?: boolean
}): BotIntentResult {
  const raw = input.text?.trim() ?? ""
  const locale = resolveReplyLocaleFromText(raw, input.fallbackLocale)
  if (!raw) return { kind: "unknown", locale }

  const normalized = normalizeText(raw)
  const clean = stripPunctuationAndEmoji(normalized)

  if (!clean) {
    return input.supportSessionActive
      ? { kind: "unknown", locale }
      : { kind: "acknowledgement", locale }
  }

  if (!input.supportSessionActive && ACK_PHRASES.has(clean)) {
    return { kind: "acknowledgement", locale }
  }

  if (ORDERS_RE.test(clean)) {
    return { kind: "orders", locale }
  }

  if (SUPPORT_STRONG_RE.test(clean) || SUPPORT_HELP_ONLY_RE.test(clean)) {
    return { kind: "support", locale }
  }

  if (LOCATION_RE.test(clean) && !NUANCE_QUALIFIER_RE.test(clean)) {
    return { kind: "location", locale }
  }

  if (DELIVERY_RE.test(clean) && !NUANCE_QUALIFIER_RE.test(clean)) {
    return { kind: "delivery", locale }
  }

  if (LANGUAGE_RE.test(clean)) {
    return { kind: "language", locale }
  }

  if (CATALOG_BROWSE_RE.test(clean)) {
    return { kind: "catalog_browse", locale }
  }

  if (GREETING_EXACT_RE.test(clean)) {
    return { kind: "greeting", locale }
  }

  if (input.catalogProducts && input.catalogProducts.length > 0) {
    const matches = matchProductsForIntent(raw, input.catalogProducts)
    if (matches.length > 0) {
      return { kind: "product_query", locale, matches }
    }
  }

  return { kind: "unknown", locale }
}

export function formatDeliverySummaryHtml(input: {
  storeName: string
  delivery: PublicStoreDelivery
  currency: Currency
  locale: BotLanguage
}): string {
  const km = input.locale === "km"
  const lines: string[] = [
    km
      ? `<b>🛵 ព័ត៌មានដឹកជញ្ជូន — ${escapeHtml(input.storeName)}</b>`
      : `<b>🛵 Delivery & Pickup — ${escapeHtml(input.storeName)}</b>`,
    "",
  ]

  const activeRates = input.delivery.providers.flatMap((provider) =>
    provider.rates.map((rate) => ({ provider, rate }))
  )

  if (activeRates.length > 0) {
    for (const { provider, rate } of activeRates.slice(0, 6)) {
      const label = km && rate.nameKm ? rate.nameKm : rate.name
      const feeText =
        rate.feeMinor === 0
          ? km
            ? "ឥតគិតថ្លៃ"
            : "Free"
          : formatMinor(rate.feeMinor, input.currency)
      const thresholdText =
        rate.freeShippingThresholdMinor != null
          ? km
            ? ` (ឥតគិតថ្លៃលើស ${formatMinor(rate.freeShippingThresholdMinor, input.currency)})`
            : ` (free over ${formatMinor(rate.freeShippingThresholdMinor, input.currency)})`
          : ""
      const codNote = provider.supportsCod
        ? km
          ? " · COD"
          : " · COD"
        : ""
      lines.push(`• ${escapeHtml(label)}: <b>${escapeHtml(feeText)}</b>${escapeHtml(thresholdText)}${escapeHtml(codNote)}`)
    }
  } else if (input.delivery.zones.length > 0) {
    for (const zone of input.delivery.zones.slice(0, 6)) {
      const label = km && zone.nameKm ? zone.nameKm : zone.name
      const feeText =
        zone.feeMinor === 0
          ? km
            ? "ឥតគិតថ្លៃ"
            : "Free"
          : formatMinor(zone.feeMinor, input.currency)
      const thresholdText =
        zone.freeShippingThresholdMinor != null
          ? km
            ? ` (ឥតគិតថ្លៃលើស ${formatMinor(zone.freeShippingThresholdMinor, input.currency)})`
            : ` (free over ${formatMinor(zone.freeShippingThresholdMinor, input.currency)})`
          : ""
      lines.push(`• ${escapeHtml(label)}: <b>${escapeHtml(feeText)}</b>${escapeHtml(thresholdText)}`)
    }
  } else {
    const flatFee = input.delivery.settings.fallbackFlatFeeMinor
    const flatText =
      flatFee === 0
        ? km
          ? "ឥតគិតថ្លៃ"
          : "Free"
        : formatMinor(flatFee, input.currency)
    lines.push(
      km
        ? `• ថ្លៃដឹកជញ្ជូនទូទៅ: <b>${escapeHtml(flatText)}</b>`
        : `• Standard delivery: <b>${escapeHtml(flatText)}</b>`
    )
  }

  lines.push("")
  if (input.delivery.settings.pickupEnabled) {
    lines.push(
      km
        ? "🏪 មកយកផ្ទាល់នៅហាង: <b>អាចមកយកបាន (ឥតគិតថ្លៃ)</b>"
        : "🏪 Store pickup: <b>Available (Free)</b>"
    )
    const instructions = input.delivery.settings.pickupInstructions?.trim()
    if (instructions) {
      lines.push(escapeHtml(instructions))
    }
  } else {
    lines.push(
      km
        ? "🏪 មកយកផ្ទាល់នៅហាង: <b>មិនទាន់បើកទេ</b>"
        : "🏪 Store pickup: <b>Not available</b>"
    )
  }

  return lines.join("\n")
}

export function formatLocationSummaryHtml(input: {
  storeName: string
  location: string | null | undefined
  locationDetail: StructuredLocationSnapshotDto | null | undefined
  locale: BotLanguage
}): { html: string; mapUrl: string | null } {
  const km = input.locale === "km"
  const formatted =
    (km
      ? input.locationDetail?.formattedKm?.trim()
      : input.locationDetail?.formattedEn?.trim()) ||
    input.locationDetail?.formattedEn?.trim() ||
    input.location?.trim() ||
    ""

  const coords = input.locationDetail?.coordinates
  const mapUrl =
    coords &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
      ? `https://maps.google.com/?q=${coords.lat},${coords.lng}`
      : null

  const lines: string[] = [
    km
      ? `<b>📍 ទីតាំងហាង — ${escapeHtml(input.storeName)}</b>`
      : `<b>📍 Store location — ${escapeHtml(input.storeName)}</b>`,
    "",
  ]

  if (formatted) {
    lines.push(escapeHtml(formatted))
  } else {
    lines.push(
      km
        ? "ហាងមិនទាន់បានកំណត់អាសយដ្ឋានលម្អិតទេ។ សូមជជែកជាមួយបុគ្គលិកដើម្បីសួរទីតាំង។"
        : "Store address is not listed yet. Message our team for exact directions."
    )
  }

  return { html: lines.join("\n"), mapUrl }
}

export function formatProductMatchesHtml(input: {
  matches: readonly IntentCatalogProduct[]
  currency: Currency
  locale: BotLanguage
}): string {
  const km = input.locale === "km"
  const availableMatches = filterAvailableIntentProducts(input.matches)
  if (availableMatches.length === 0) {
    return km
      ? "<b>មិនមានទំនិញដែលអាចកម្មង់បាននៅពេលនេះទេ</b>\nសូមចុច «មើលម៉ឺនុយ» ដើម្បីពិនិត្យជម្រើសដែលមានក្នុង Mini App។"
      : "<b>No matching options are currently available</b>\nTap View menu to browse available items in the Mini App."
  }
  const lines: string[] = [
    km
      ? "<b>🔍 ជម្រើសដែលមាន</b>"
      : "<b>🔍 Available options</b>",
    "",
  ]

  for (const product of availableMatches) {
    const label = km && product.nameKm?.trim() ? product.nameKm.trim() : product.name
    const prices = product.variants.map((v) => v.priceMinor)
    const minPrice = prices.length ? Math.min(...prices) : 0
    const maxPrice = prices.length ? Math.max(...prices) : 0
    const priceText =
      minPrice === maxPrice
        ? formatMinor(minPrice, input.currency)
        : `${formatMinor(minPrice, input.currency)}–${formatMinor(maxPrice, input.currency)}`

    lines.push(`• <b>${escapeHtml(label)}</b> — ${escapeHtml(priceText)}`)
  }

  lines.push(
    "",
    km
      ? "ចុច «មើលម៉ឺនុយ» ដើម្បីមើលព័ត៌មានលម្អិត ជ្រើសចំនួន និងកម្មង់ក្នុង Mini App។"
      : "Tap View menu to see full details, choose quantity, and order in the Mini App."
  )

  return lines.join("\n")
}
