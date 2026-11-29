import { z } from "zod"

import { CURRENCIES, type Currency } from "./money.js"

export const paymentModeSchema = z.enum([
  "static_qr",
  "emvco_khqr",
  "dynamic_qr_api",
])
export const khqrTierSchema = z.enum(["tier1", "tier2"])
export const accountKindSchema = z.enum(["individual", "merchant"])

export const paymentConfigSchema = z.object({
  mode: paymentModeSchema,
  tier: khqrTierSchema,
  accountKind: accountKindSchema,
  bakongAccountId: z.string().trim().max(32),
  merchantName: z.string().trim().min(1).max(25),
  merchantCity: z.string().trim().min(1).max(15),
  merchantId: z.string().trim().max(32).optional(),
  accountInformation: z.string().trim().max(32).optional(),
  acquiringBank: z.string().trim().max(32).optional(),
  staticQrImageUrl: z.string().trim().max(2000).optional(),
  currency: z.enum(CURRENCIES),
  deliveryFeeMinor: z.number().int().nonnegative().max(100_000_000),
})

export type PaymentConfig = z.infer<typeof paymentConfigSchema>
export type PaymentMode = z.infer<typeof paymentModeSchema>
export type KhqrTier = z.infer<typeof khqrTierSchema>

export function defaultPaymentConfig(input: {
  merchantName: string
  currency: Currency
}): PaymentConfig {
  const merchantName = input.merchantName
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 25)
  return {
    mode: "emvco_khqr",
    tier: "tier1",
    accountKind: "individual",
    bakongAccountId: "",
    merchantName: merchantName.length > 0 ? merchantName : "HangBong Store",
    merchantCity: "Phnom Penh",
    currency: input.currency,
    deliveryFeeMinor: 0,
  }
}

export function tierForMode(mode: PaymentMode): KhqrTier {
  return mode === "dynamic_qr_api" ? "tier2" : "tier1"
}
