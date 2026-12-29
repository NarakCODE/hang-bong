import { z } from "zod"

import { businessTypeSchema } from "./business-presets.js"

const currencyCodeSchema = z.enum(["USD", "KHR"])

export const KEYWORD_MATCH_TYPES = ["contains", "exact", "regex"] as const
export const keywordMatchTypeSchema = z.enum(KEYWORD_MATCH_TYPES)
export type KeywordMatchType = z.infer<typeof keywordMatchTypeSchema>

const UNSAFE_REGEX_FEATURES = /\\(?:[1-9]|k<)|\(\?[=!<]/

/**
 * Rejects regex patterns prone to catastrophic backtracking (ReDoS):
 * backreferences, lookarounds, adjacent quantifiers, and quantified groups
 * that contain inner quantifiers or alternations.
 */
export function isSafeKeywordRegex(pattern: string): boolean {
  const candidate = pattern.trim()
  if (!candidate || candidate.length > 64) return false
  if (UNSAFE_REGEX_FEATURES.test(candidate)) return false

  let inClass = false
  let escaped = false
  let prevWasQuantifier = false
  const groupStack: Array<{ hasQuantifier: boolean; hasAlternation: boolean }> = []

  for (let i = 0; i < candidate.length; i += 1) {
    const ch = candidate[i]!
    if (escaped) {
      escaped = false
      prevWasQuantifier = false
      continue
    }
    if (ch === "\\") {
      escaped = true
      prevWasQuantifier = false
      continue
    }
    if (inClass) {
      if (ch === "]") inClass = false
      continue
    }
    if (ch === "[") {
      inClass = true
      prevWasQuantifier = false
      continue
    }
    if (ch === "(") {
      groupStack.push({ hasQuantifier: false, hasAlternation: false })
      prevWasQuantifier = false
      continue
    }
    if (ch === "|") {
      const top = groupStack[groupStack.length - 1]
      if (top) top.hasAlternation = true
      prevWasQuantifier = false
      continue
    }
    if (ch === ")") {
      const popped = groupStack.pop()
      const next = candidate[i + 1]
      const groupIsQuantified =
        next === "+" || next === "*" || next === "{"
      if (popped && groupIsQuantified && (popped.hasQuantifier || popped.hasAlternation)) {
        return false
      }
      if (popped && groupStack.length > 0) {
        const parent = groupStack[groupStack.length - 1]!
        if (popped.hasQuantifier || groupIsQuantified) {
          parent.hasQuantifier = true
        }
        if (popped.hasAlternation) {
          parent.hasAlternation = true
        }
      }
      prevWasQuantifier = false
      continue
    }
    if (ch === "+" || ch === "*" || ch === "{") {
      if (prevWasQuantifier) return false
      prevWasQuantifier = true
      const top = groupStack[groupStack.length - 1]
      if (top) top.hasQuantifier = true
      continue
    }
    if (ch === "?") {
      prevWasQuantifier = false
      continue
    }
    prevWasQuantifier = false
  }

  try {
    new RegExp(candidate, "i")
    return true
  } catch {
    return false
  }
}

export const keywordRuleSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    enabled: z.boolean().default(true),
    matchType: keywordMatchTypeSchema.default("contains"),
    keywords: z.array(z.string().trim().min(1).max(64)).min(1).max(20),
    replyText: z.string().trim().min(1).max(1500),
    productId: z.string().uuid().nullable().default(null),
    attachStorefrontButton: z.boolean().default(false),
    externalPostId: z.string().trim().max(128).nullable().optional(),
    plannedPostId: z.uuid().nullable().optional(),
  })
  .superRefine((rule, ctx) => {
    if (rule.matchType !== "regex") return
    rule.keywords.forEach((kw, idx) => {
      if (!isSafeKeywordRegex(kw)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["keywords", idx],
          message: "Regex pattern is invalid or too complex",
        })
      }
    })
  })
export const keywordAutoReplyRuleSchema = keywordRuleSchema
export type KeywordRule = z.infer<typeof keywordRuleSchema>

export const unpaidReminderConfigSchema = z.object({
  enabled: z.boolean().default(false),
  delayMinutes: z.number().int().min(5).max(1440).default(30),
  messageTemplate: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .default(
      "Hi {{name}}, your order {{orderNumber}} ({{total}}) is still awaiting payment. Complete your payment before it expires."
    ),
})
export type UnpaidReminderConfig = z.infer<typeof unpaidReminderConfigSchema>

export const liveCommentCaptureConfigSchema = z.object({
  enabled: z.boolean().default(false),
  autoHidePhoneComments: z.boolean().default(true),
  autoReplyOnComment: z.boolean().default(true),
  publicReplyTemplate: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .default("Thanks! We sent your checkout link in Messenger."),
  sendPrivateDm: z.boolean().default(true),
  replyTemplate: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .default(
      "Got your order {{itemsSummary}}! Tap the link below to confirm quantity and pay quickly."
    ),
  replyToKeywordComments: z.boolean().default(true),
  replyToAllComments: z.boolean().default(false),
  surfaceUnmatchedComments: z.boolean().default(true),
  defaultReplyTemplate: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .default("Thanks for commenting! Please check your inbox for details."),
})
export type LiveCommentCaptureConfig = z.infer<
  typeof liveCommentCaptureConfigSchema
>

export type KhmerBuyingIntentPreset = KeywordRule & {
  name: string
  nameKm: string
}

export const KHMER_BUYING_INTENT_PRESETS: readonly KhmerBuyingIntentPreset[] = [
  {
    id: "kh-price-inquiry",
    name: "Price Inquiry",
    nameKm: "សួរតម្លៃ",
    enabled: true,
    matchType: "contains",
    keywords: ["តម្លៃ", "ប៉ុន្មាន", "price", "how much"],
    replyText:
      "សួស្តីបង! សូមចុចតំណខាងក្រោមដើម្បីមើលតម្លៃ និងទំហំលម្អិត។ Hi! Tap below to view exact pricing and variants.",
    productId: null,
    attachStorefrontButton: true,
    externalPostId: null,
    plannedPostId: null,
  },
  {
    id: "kh-order-intent",
    name: "Order Intent",
    nameKm: "ចង់កម្មង់",
    enabled: true,
    matchType: "contains",
    keywords: ["យក", "កម្មង់", "order", "buy"],
    replyText:
      "អរគុណបង! សូមផ្ញើកូដទំនិញ ឬចុចតំណខាងក្រោមដើម្បីកម្មង់ភ្លាមៗ។ Thank you! Tap below or reply with the item code to order.",
    productId: null,
    attachStorefrontButton: true,
    externalPostId: null,
    plannedPostId: null,
  },
  {
    id: "kh-stock-check",
    name: "Stock Check",
    nameKm: "សួរស្តុក",
    enabled: true,
    matchType: "contains",
    keywords: ["មានស្តុក", "នៅសល់", "stock", "available"],
    replyText:
      "មានស្តុកបង! សូមចុចតំណខាងក្រោមដើម្បីពិនិត្យចំនួនស្តុកផ្ទាល់។ In stock now — tap below to check live availability.",
    productId: null,
    attachStorefrontButton: true,
    externalPostId: null,
    plannedPostId: null,
  },
  {
    id: "kh-delivery-info",
    name: "Delivery Info",
    nameKm: "ព័ត៌មានដឹកជញ្ជូន",
    enabled: true,
    matchType: "contains",
    keywords: ["ដឹកជញ្ជូន", "delivery", "shipping"],
    replyText:
      "ខាងហាងដឹកជញ្ជូនទូទាំងប្រទេស (ភ្នំពេញថ្ងៃតែមួយ និងតាមខេត្ត 1-2 ថ្ងៃ)។ Same-day delivery in Phnom Penh & 1-2 days nationwide.",
    productId: null,
    attachStorefrontButton: false,
    externalPostId: null,
    plannedPostId: null,
  },
]

function matchesKeywordRule(
  rule: KeywordRule,
  trimmed: string,
  lower: string
): boolean {
  if (!rule.enabled || rule.keywords.length === 0) return false
  for (const kw of rule.keywords) {
    const candidate = kw.trim()
    if (!candidate) continue
    if (rule.matchType === "exact") {
      if (lower === candidate.toLowerCase()) return true
    } else if (rule.matchType === "contains") {
      if (lower.includes(candidate.toLowerCase())) return true
    } else if (rule.matchType === "regex") {
      if (!isSafeKeywordRegex(candidate)) continue
      try {
        const re = new RegExp(candidate, "i")
        if (re.test(trimmed.slice(0, 512))) return true
      } catch {
        // Ignore malformed user regex patterns safely.
      }
    }
  }
  return false
}

export function matchKeywordAutoReply(
  rules: readonly KeywordRule[],
  text: string,
  context?: { externalPostId?: string | null }
): KeywordRule | null {
  const trimmed = text.trim()
  if (!trimmed || rules.length === 0) return null
  const lower = trimmed.toLowerCase()
  const contextPostId = context?.externalPostId?.trim() || null

  if (contextPostId) {
    for (const rule of rules) {
      if (rule.externalPostId?.trim() === contextPostId) {
        if (matchesKeywordRule(rule, trimmed, lower)) return rule
      }
    }
  }

  for (const rule of rules) {
    if (rule.externalPostId?.trim()) continue
    if (matchesKeywordRule(rule, trimmed, lower)) return rule
  }
  return null
}

export const securityAlertsConfigSchema = z.object({
  notifyOnLogin: z.boolean().default(false),
})
export type SecurityAlertsConfig = z.infer<typeof securityAlertsConfigSchema>

export const storeGrowthConfigSchema = z.object({
  autoPrint80mmOnPaid: z.boolean().default(false),
  unpaidReminder: unpaidReminderConfigSchema.default(() => ({
    enabled: false,
    delayMinutes: 30,
    messageTemplate:
      "Hi {{name}}, your order {{orderNumber}} ({{total}}) is still awaiting payment. Complete your payment before it expires.",
  })),
  liveCommentCapture: liveCommentCaptureConfigSchema.default(() => ({
    enabled: false,
    autoHidePhoneComments: true,
    autoReplyOnComment: true,
    publicReplyTemplate: "Thanks! We sent your checkout link in Messenger.",
    sendPrivateDm: true,
    replyTemplate:
      "Got your order {{itemsSummary}}! Tap the link below to confirm quantity and pay quickly.",
    replyToKeywordComments: true,
    replyToAllComments: false,
    surfaceUnmatchedComments: true,
    defaultReplyTemplate:
      "Thanks for commenting! Please check your inbox for details.",
  })),
  securityAlerts: securityAlertsConfigSchema.default(() => ({
    notifyOnLogin: false,
  })),
  keywordRules: z.array(keywordRuleSchema).max(50).default([]),
})
export type StoreGrowthConfig = z.infer<typeof storeGrowthConfigSchema>

export function defaultGrowthConfig(): StoreGrowthConfig {
  return storeGrowthConfigSchema.parse({})
}

export const updateStoreGrowthConfigBodySchema = z
  .object({
    autoPrint80mmOnPaid: z.boolean().optional(),
    unpaidReminder: unpaidReminderConfigSchema.partial().optional(),
    liveCommentCapture: liveCommentCaptureConfigSchema.partial().optional(),
    securityAlerts: securityAlertsConfigSchema.partial().optional(),
    keywordRules: z.array(keywordRuleSchema).max(50).optional(),
  })
  .strict()
export type UpdateStoreGrowthConfigBody = z.infer<
  typeof updateStoreGrowthConfigBodySchema
>

export const botFlowTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameKm: z.string(),
  businessType: businessTypeSchema,
  summary: z.string(),
  welcomeMessage: z.string(),
  keywordRules: z.array(keywordRuleSchema),
})
export type BotFlowTemplate = z.infer<typeof botFlowTemplateSchema>

export const BOT_FLOW_TEMPLATES: readonly BotFlowTemplate[] = [
  {
    id: "cafe_bakery",
    name: "Cafe & Bakery",
    nameKm: "ហាងកាហ្វេ និងនំបុ័ង",
    businessType: "food_beverage",
    summary: "Quick menu browsing, iced drink customization info, and pickup hours.",
    welcomeMessage:
      "Welcome! Tap Browse Catalog to see today's fresh drinks and pastries, or reply with your question.",
    keywordRules: [
      {
        id: "tpl-cafe-menu",
        enabled: true,
        matchType: "contains",
        keywords: ["menu", "price", "drink", "coffee", "ម៉ឺនុយ", "តម្លៃ"],
        replyText:
          "Browse our full drink & bakery menu anytime using the store button below.",
        productId: null,
        attachStorefrontButton: true,
      },
      {
        id: "tpl-cafe-hours",
        enabled: true,
        matchType: "contains",
        keywords: ["open", "hours", "location", "address", "ម៉ោង", "ទីតាំង"],
        replyText:
          "We are open daily from 7:00 AM – 8:00 PM for pickup and local delivery in Phnom Penh.",
        productId: null,
        attachStorefrontButton: false,
      },
    ],
  },
  {
    id: "fashion_boutique",
    name: "Fashion & Apparel",
    nameKm: "ហាងសម្លៀកបំពាក់",
    businessType: "clothing_fashion",
    summary: "Size guide replies, live sale code instructions, and nationwide shipping.",
    welcomeMessage:
      "Welcome to our boutique! Browse new arrivals below or send size/delivery questions here.",
    keywordRules: [
      {
        id: "tpl-fashion-size",
        enabled: true,
        matchType: "contains",
        keywords: ["size", "fit", "measure", "ទំហំ"],
        replyText:
          "Sizes run S (45–52kg), M (53–60kg), L (61–70kg). Tap the catalog below to pick your variant.",
        productId: null,
        attachStorefrontButton: true,
      },
      {
        id: "tpl-fashion-delivery",
        enabled: true,
        matchType: "contains",
        keywords: ["delivery", "ship", "province", "ដឹកជញ្ជូន"],
        replyText:
          "Same-day delivery in Phnom Penh and 24–48h provincial shipping via Virak Buntham / J&T.",
        productId: null,
        attachStorefrontButton: false,
      },
    ],
  },
  {
    id: "beauty_cosmetics",
    name: "Skincare & Beauty",
    nameKm: "គ្រឿងសម្អាង និងថែរក្សាស្បែក",
    businessType: "beauty_skincare",
    summary: "Authenticity guarantee, bundle recommendations, and skin consultations.",
    welcomeMessage:
      "Hi! 100% authentic skincare & cosmetics. Browse bestsellers below or ask for routine tips.",
    keywordRules: [
      {
        id: "tpl-beauty-auth",
        enabled: true,
        matchType: "contains",
        keywords: ["original", "authentic", "fake", "ពិត", "សុទ្ធ"],
        replyText:
          "Every item is 100% sealed & verified authentic with batch codes available upon request.",
        productId: null,
        attachStorefrontButton: true,
      },
      {
        id: "tpl-beauty-cod",
        enabled: true,
        matchType: "contains",
        keywords: ["cod", "pay", "aba", "khqr", "បង់ប្រាក់"],
        replyText:
          "We accept instant Bakong KHQR (ABA/Wing/Acleda) and Cash on Delivery.",
        productId: null,
        attachStorefrontButton: false,
      },
    ],
  },
  {
    id: "electronics_gadgets",
    name: "Electronics & Accessories",
    nameKm: "គ្រឿងអេឡិចត្រូនិច",
    businessType: "electronics_gadgets",
    summary: "Warranty terms, stock inquiry prompt, and fast dispatch details.",
    welcomeMessage:
      "Welcome! Check live stock counts in our Mini App below with instant warranty coverage.",
    keywordRules: [
      {
        id: "tpl-elec-warranty",
        enabled: true,
        matchType: "contains",
        keywords: ["warranty", "guarantee", "return", "ធានា"],
        replyText:
          "All official hardware includes a 7-day replacement guarantee plus manufacturer warranty.",
        productId: null,
        attachStorefrontButton: true,
      },
      {
        id: "tpl-elec-stock",
        enabled: true,
        matchType: "contains",
        keywords: ["stock", "available", "instock", "ស្តុក"],
        replyText:
          "Stock updates in real time inside our shop below — tap to check exact variant availability.",
        productId: null,
        attachStorefrontButton: true,
      },
    ],
  },
  {
    id: "digital_topup",
    name: "Digital Keys & Vouchers",
    nameKm: "កូដហ្គេម និងប័ណ្ណឌីជីថល",
    businessType: "digital_goods",
    summary: "Instant automated key delivery after KHQR confirmation.",
    welcomeMessage:
      "Instant digital delivery 24/7! Pay via KHQR and receive your code automatically in chat.",
    keywordRules: [
      {
        id: "tpl-digital-how",
        enabled: true,
        matchType: "contains",
        keywords: ["how", "instant", "fast", "យូរទេ", "របៀប"],
        replyText:
          "Orders deliver automatically to this Telegram chat within seconds after KHQR payment confirms.",
        productId: null,
        attachStorefrontButton: true,
      },
    ],
  },
]

export const applyBotFlowTemplateBodySchema = z.object({
  templateId: z.string().trim().min(1).max(64),
  overwriteRules: z.boolean().default(false),
  updateWelcomeMessage: z.boolean().default(true),
})
export type ApplyBotFlowTemplateBody = z.infer<
  typeof applyBotFlowTemplateBodySchema
>

export const STORE_WEBHOOK_EVENTS = [
  "order.created",
  "order.paid",
  "order.fulfilled",
  "order.cancelled",
  "customer.created",
  "customer.updated",
] as const
export const storeWebhookEventSchema = z.enum(STORE_WEBHOOK_EVENTS)
export type StoreWebhookEvent = z.infer<typeof storeWebhookEventSchema>

export const createStoreWebhookBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  url: z
    .string()
    .trim()
    .url()
    .max(500)
    .refine((v) => v.startsWith("https://") || v.startsWith("http://"), {
      message: "Webhook URL must use http:// or https://",
    }),
  events: z.array(storeWebhookEventSchema).min(1).max(10),
  enabled: z.boolean().default(true),
})
export type CreateStoreWebhookBody = z.infer<
  typeof createStoreWebhookBodySchema
>

export const updateStoreWebhookBodySchema = createStoreWebhookBodySchema
  .partial()
  .strict()
export type UpdateStoreWebhookBody = z.infer<
  typeof updateStoreWebhookBodySchema
>

export const storeWebhookDtoSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  name: z.string(),
  url: z.string(),
  events: z.array(storeWebhookEventSchema),
  enabled: z.boolean(),
  secretHint: z.string(),
  lastDeliveredAt: z.string().nullable(),
  lastStatusCode: z.number().int().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type StoreWebhookDto = z.infer<typeof storeWebhookDtoSchema>

export const storeWebhookCreatedDtoSchema = storeWebhookDtoSchema.extend({
  signingSecret: z.string(),
})
export type StoreWebhookCreatedDto = z.infer<
  typeof storeWebhookCreatedDtoSchema
>

export const storeWebhookDeliveryDtoSchema = z.object({
  id: z.string().uuid(),
  webhookId: z.string().uuid(),
  eventType: storeWebhookEventSchema,
  status: z.enum(["pending", "delivered", "failed"]),
  attempts: z.number().int().nonnegative(),
  responseStatus: z.number().int().nullable(),
  errorMessage: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  createdAt: z.string(),
})
export type StoreWebhookDeliveryDto = z.infer<
  typeof storeWebhookDeliveryDtoSchema
>

export const publicOrderTrackingDtoSchema = z.object({
  trackingToken: z.string(),
  orderNumber: z.string(),
  status: z.string(),
  paymentStatus: z.string(),
  fulfillmentStatus: z.string(),
  fulfillmentMode: z.enum(["delivery", "pickup", "digital"]),
  currency: currencyCodeSchema,
  subtotalMinor: z.number().int().nonnegative(),
  deliveryFeeMinor: z.number().int().nonnegative(),
  discountMinor: z.number().int().nonnegative(),
  totalMinor: z.number().int().nonnegative(),
  totalLabel: z.string(),
  trackingNumber: z.string().nullable(),
  trackingUrl: z.string().nullable(),
  deliveryProviderName: z.string().nullable(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  updatedAt: z.string(),
  store: z.object({
    name: z.string(),
    slug: z.string(),
    logoUrl: z.string().nullable(),
    supportHandle: z.string().nullable(),
  }),
  items: z.array(
    z.object({
      name: z.string(),
      variantTitle: z.string(),
      quantity: z.number().int().positive(),
      unitPriceMinor: z.number().int().nonnegative(),
      lineTotalMinor: z.number().int().nonnegative(),
    })
  ),
  timeline: z.array(
    z.object({
      status: z.string(),
      at: z.string(),
    })
  ),
})
export type PublicOrderTrackingDto = z.infer<
  typeof publicOrderTrackingDtoSchema
>

export const customerAcquisitionDtoSchema = z.object({
  totalCustomers: z.number().int().nonnegative(),
  newLast7Days: z.number().int().nonnegative(),
  newLast30Days: z.number().int().nonnegative(),
  repeatBuyers: z.number().int().nonnegative(),
  byChannel: z.array(
    z.object({
      channel: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
  bySource: z.array(
    z.object({
      source: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
  dailyGrowth: z.array(
    z.object({
      date: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
})
export type CustomerAcquisitionDto = z.infer<
  typeof customerAcquisitionDtoSchema
>

export const tmaAdminVerifySlipBodySchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(240).optional(),
  transactionRef: z.string().trim().max(120).optional(),
})
export type TmaAdminVerifySlipBody = z.infer<
  typeof tmaAdminVerifySlipBodySchema
>

export const tmaAdminFulfillOrderBodySchema = z.object({
  trackingNumber: z.string().trim().max(120).optional(),
  trackingUrl: z.string().trim().url().max(500).optional(),
})
export type TmaAdminFulfillOrderBody = z.infer<
  typeof tmaAdminFulfillOrderBodySchema
>
