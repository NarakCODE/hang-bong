import { z } from "zod"

export const botMenuActionSchema = z.enum([
  "catalog",
  "orders",
  "wallet",
  "profile",
  "language",
  "transactions",
  "keys",
  "support",
  "miniapp",
  "reply",
  "url",
])

export const botMenuSpanSchema = z.enum(["half", "full"])
export type BotMenuSpan = z.infer<typeof botMenuSpanSchema>

export function isValidBotButtonUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname.includes(".") &&
      !parsed.username &&
      !parsed.password
    )
  } catch {
    return false
  }
}

export const botMenuItemSchema = z
  .object({
    label: z.string().trim().min(1).max(32),
    action: botMenuActionSchema,
    customEmojiId: z.string().trim().regex(/^\d+$/).max(32).optional(),
    span: botMenuSpanSchema.optional(),
    replyText: z.string().trim().max(500).optional(),
    url: z.string().trim().max(500).optional(),
  })
  .superRefine((item, ctx) => {
    if (item.action === "reply" && !item.replyText?.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["replyText"],
        message: "Enter a reply message for this button",
      })
    }
    if (item.action === "url") {
      const raw = item.url?.trim() ?? ""
      if (!raw || !isValidBotButtonUrl(raw)) {
        ctx.addIssue({
          code: "custom",
          path: ["url"],
          message: "Enter a valid http:// or https:// URL",
        })
      }
    }
  })

export type BotMenuItem = z.infer<typeof botMenuItemSchema>

export function layoutBotMenuRows<T extends { span?: BotMenuSpan }>(
  items: readonly T[]
): Array<Array<{ item: T; index: number }>> {
  const rows: Array<Array<{ item: T; index: number }>> = []
  let buffer: Array<{ item: T; index: number }> = []

  items.forEach((item, index) => {
    const span = item.span ?? (index === 0 ? "full" : "half")
    if (span === "full") {
      if (buffer.length > 0) {
        rows.push(buffer)
        buffer = []
      }
      rows.push([{ item, index }])
      return
    }
    buffer.push({ item, index })
    if (buffer.length === 2) {
      rows.push(buffer)
      buffer = []
    }
  })

  if (buffer.length > 0) {
    rows.push(buffer)
  }
  return rows
}

export const catalogViewModeSchema = z.enum(["list", "image"])

export const botCommandSchema = z.object({
  command: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,32}$/),
  description: z.string().trim().min(1).max(256),
})

export const CHECKOUT_FLOW_MODES = ["mini_app", "chat_waiter"] as const
export const checkoutFlowModeSchema = z.enum(CHECKOUT_FLOW_MODES)
export type CheckoutFlowMode = z.infer<typeof checkoutFlowModeSchema>

export const UPSELL_TRIGGER_TYPES = ["any", "category", "product"] as const
export const upsellTriggerTypeSchema = z.enum(UPSELL_TRIGGER_TYPES)
export type UpsellTriggerType = z.infer<typeof upsellTriggerTypeSchema>

export const upsellRuleSchema = z.object({
  id: z.string().trim().min(1).max(64),
  active: z.boolean().default(true),
  triggerType: upsellTriggerTypeSchema.default("any"),
  triggerIds: z.array(z.string().uuid()).max(20).default([]),
  offerVariantId: z.string().uuid(),
  pitchEn: z.string().trim().max(240).optional(),
  pitchKm: z.string().trim().max(240).optional(),
})
export type UpsellRule = z.infer<typeof upsellRuleSchema>

export const botUiConfigSchema = z.object({
  language: z.enum(["en", "km", "both"]),
  welcomeText: z.string().trim().min(1).max(1000),
  welcomeTextKm: z.string().trim().max(1000).optional(),
  inputPlaceholder: z.string().trim().min(1).max(64),
  persistentMenu: z.array(botMenuItemSchema).min(1).max(8),
  customEmojis:
    z
      .record(
        z.string().trim().min(1).max(32),
        z.string().trim().regex(/^\d+$/).max(32)
      )
      .optional(),
  catalogPageSize: z.number().int().min(1).max(20),
  catalogView: catalogViewModeSchema.optional(),
  commands: z.array(botCommandSchema).min(1).max(20),
  menuButtonText: z.string().trim().min(1).max(30),
  supportText: z.string().trim().max(500).optional(),
  checkoutFlowMode: checkoutFlowModeSchema.optional(),
  googleMapsReviewUrl: z
    .string()
    .trim()
    .max(500)
    .refine(isValidBotButtonUrl, "Enter a valid http:// or https:// URL")
    .nullable()
    .optional(),
  reviewPromptDelayMinutes: z.number().int().min(1).max(10_080).optional(),
  reviewCooldownDays: z.number().int().min(1).max(365).optional(),
  upsellRules: z.array(upsellRuleSchema).max(20).optional(),
})

export function resolveEffectiveCheckoutFlowMode(
  config?: Partial<BotUiConfig> | null
): CheckoutFlowMode {
  return config?.checkoutFlowMode ?? "mini_app"
}

export function resolveReviewConfig(config?: Partial<BotUiConfig> | null): {
  googleMapsReviewUrl: string | null
  delayMinutes: number
  cooldownDays: number
} {
  const url = config?.googleMapsReviewUrl?.trim() || null
  return {
    googleMapsReviewUrl: url && isValidBotButtonUrl(url) ? url : null,
    delayMinutes: config?.reviewPromptDelayMinutes ?? 30,
    cooldownDays: config?.reviewCooldownDays ?? 30,
  }
}

export type BotUiConfig = z.infer<typeof botUiConfigSchema>
export type BotMenuAction = z.infer<typeof botMenuActionSchema>
export type CatalogViewMode = z.infer<typeof catalogViewModeSchema>

export const DEPRECATED_BOT_MENU_ACTIONS = [
  "wallet",
  "transactions",
  "keys",
] as const

export function isDeprecatedBotMenuAction(action: BotMenuAction): boolean {
  return (DEPRECATED_BOT_MENU_ACTIONS as readonly string[]).includes(action)
}

export function stripDeprecatedBotMenuItems(
  items: readonly BotMenuItem[]
): BotMenuItem[] {
  const filtered = items.filter((item) => !isDeprecatedBotMenuAction(item.action))
  return filtered.length > 0
    ? filtered
    : [{ label: "🛒 Products", action: "catalog" }]
}

export function sanitizeBotUiConfig(config: BotUiConfig): BotUiConfig {
  return {
    ...config,
    persistentMenu: stripDeprecatedBotMenuItems(config.persistentMenu),
  }
}

export function defaultBotUiConfig(storeName: string): BotUiConfig {
  return {
    language: "both",
    welcomeText: `Welcome to ${storeName}. Browse our menu, track your order, or message our team.`,
    welcomeTextKm: `សូមស្វាគមន៍មកកាន់ ${storeName}។ មើលម៉ឺនុយ តាមដានការកម្មង់ ឬជជែកជាមួយក្រុមការងារយើង។`,
    inputPlaceholder: "Message the store",
    persistentMenu: [
      { label: "View Menu", action: "miniapp", span: "full" },
      { label: "Track My Order", action: "orders", span: "full" },
      { label: "Talk to Team", action: "support", span: "full" },
    ],
    catalogPageSize: 10,
    catalogView: "list",
    commands: [
      { command: "start", description: "Open store menu" },
      { command: "products", description: "Browse products" },
      { command: "orders", description: "View my orders" },
    ],
    menuButtonText: "View Menu",
    supportText: "Send a message here and the store will reply in this chat.",
    checkoutFlowMode: "chat_waiter",
    googleMapsReviewUrl: null,
    reviewPromptDelayMinutes: 30,
    reviewCooldownDays: 30,
    upsellRules: [],
  }
}
