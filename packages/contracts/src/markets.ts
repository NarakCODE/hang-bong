import { z } from "zod"

import { CURRENCIES, type Currency } from "./money.js"

export const COUNTRY_ACCESS_MODES = ["off", "monitor", "enforce"] as const
export const countryAccessModeSchema = z.enum(COUNTRY_ACCESS_MODES)
export type CountryAccessMode = z.infer<typeof countryAccessModeSchema>

export const COUNTRY_ACCESS_POLICY_SOURCES = ["env", "override"] as const
export const countryAccessPolicySourceSchema = z.enum(
  COUNTRY_ACCESS_POLICY_SOURCES
)
export type CountryAccessPolicySource = z.infer<
  typeof countryAccessPolicySourceSchema
>

export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "Country code must be a 2-letter ISO 3166-1 alpha-2 code")

export interface MarketCapability {
  readonly countryCode: string
  readonly name: string
  readonly defaultCurrency: Currency
  readonly supportedCurrencies: readonly Currency[]
  readonly supportedPaymentRails: readonly string[]
  readonly signupEnabled: boolean
}

export const marketCapabilitySchema = z.object({
  countryCode: z.string(),
  name: z.string(),
  defaultCurrency: z.enum(CURRENCIES),
  supportedCurrencies: z.array(z.enum(CURRENCIES)),
  supportedPaymentRails: z.array(z.string()),
  signupEnabled: z.boolean(),
})

/**
 * Market capabilities, currencies, and payment rails registry separated from
 * @hangbong/location geographic divisions so regional expansion stays config-driven.
 */
export const MARKET_CAPABILITIES: Readonly<Record<string, MarketCapability>> = {
  KH: {
    countryCode: "KH",
    name: "Cambodia",
    defaultCurrency: "USD",
    supportedCurrencies: CURRENCIES,
    supportedPaymentRails: ["khqr_direct", "aba_payway", "cod", "wallet"],
    signupEnabled: true,
  },
}

export function getMarketCapability(
  countryCode: string | null | undefined
): MarketCapability | null {
  if (!countryCode) return null
  const normalized = countryCode.trim().toUpperCase()
  return MARKET_CAPABILITIES[normalized] ?? null
}

export function isSupportedMarketCountry(
  countryCode: string | null | undefined
): boolean {
  return Boolean(getMarketCapability(countryCode))
}

export const countryAccessPolicyOverrideSchema = z.object({
  mode: countryAccessModeSchema.optional(),
  allowedCountries: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .refine(
          (val) => val === "*" || /^[A-Z]{2}$/.test(val),
          "Each entry must be '*' or a 2-letter ISO country code"
        )
    )
    .min(1)
    .max(100)
    .optional(),
})
export type CountryAccessPolicyOverride = z.infer<
  typeof countryAccessPolicyOverrideSchema
>

export const issueGeoVerificationTokenBodySchema = z.object({
  countryCode: countryCodeSchema.optional(),
  ttlSeconds: z.number().int().min(60).max(86_400).default(900),
  note: z.string().trim().max(200).optional(),
})
export type IssueGeoVerificationTokenBody = z.infer<
  typeof issueGeoVerificationTokenBodySchema
>
