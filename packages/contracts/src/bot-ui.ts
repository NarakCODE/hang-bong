import { z } from "zod"

export const botMenuActionSchema = z.enum([
  "catalog",
  "orders",
  "wallet",
  "transactions",
  "keys",
  "support",
  "miniapp",
])

export const botCommandSchema = z.object({
  command: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,32}$/),
  description: z.string().trim().min(1).max(256),
})

export const botUiConfigSchema = z.object({
  language: z.enum(["en", "km", "both"]),
  welcomeText: z.string().trim().min(1).max(1000),
  welcomeTextKm: z.string().trim().max(1000).optional(),
  inputPlaceholder: z.string().trim().min(1).max(64),
  persistentMenu: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(32),
        action: botMenuActionSchema,
      })
    )
    .min(1)
    .max(6),
  catalogPageSize: z.number().int().min(1).max(20),
  commands: z.array(botCommandSchema).min(1).max(20),
  menuButtonText: z.string().trim().min(1).max(30),
  supportText: z.string().trim().max(500).optional(),
})

export type BotUiConfig = z.infer<typeof botUiConfigSchema>
export type BotMenuAction = z.infer<typeof botMenuActionSchema>

export function defaultBotUiConfig(storeName: string): BotUiConfig {
  return {
    language: "both",
    welcomeText: `Welcome to ${storeName}. Browse products, check your orders, or pay with Wallet & KHQR.`,
    welcomeTextKm: `សូមស្វាគមន៍មកកាន់ ${storeName}។ មើលទំនិញ ពិនិត្យការបញ្ជាទិញ ឬទូទាត់តាមកាបូប និង KHQR។`,
    inputPlaceholder: "Message the store",
    persistentMenu: [
      { label: "🛍 Shop", action: "catalog" },
      { label: "📦 Orders", action: "orders" },
      { label: "👛 Wallet", action: "wallet" },
      { label: "💬 Support", action: "support" },
    ],
    catalogPageSize: 10,
    commands: [
      { command: "start", description: "Open store menu" },
      { command: "catalog", description: "Browse products" },
      { command: "orders", description: "View my orders" },
    ],
    menuButtonText: "Open shop",
    supportText: "Send a message here and the store will reply in this chat.",
  }
}
