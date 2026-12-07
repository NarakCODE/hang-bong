import { z } from "zod"

import { deliveryZoneCoverageSchema } from "./location.js"
import { CURRENCIES, type Currency } from "./money.js"
import { convertMinorWithRate } from "./payway.js"

export const DELIVERY_FEE_COLLECTION_MODES = [
  "included_in_order",
  "pay_to_courier",
] as const
export const deliveryFeeCollectionModeSchema = z.enum(
  DELIVERY_FEE_COLLECTION_MODES
)
export type DeliveryFeeCollectionMode = z.infer<
  typeof deliveryFeeCollectionModeSchema
>

export const ORDER_FULFILLMENT_MODES = ["delivery", "pickup"] as const
export const orderFulfillmentModeSchema = z.enum(ORDER_FULFILLMENT_MODES)
export type OrderFulfillmentMode = z.infer<typeof orderFulfillmentModeSchema>

export const DELIVERY_FEE_SOURCES = [
  "pickup",
  "rate",
  "rate_free_threshold",
  "zone",
  "zone_free_threshold",
  "manual_override",
  "store_fallback",
] as const
export const deliveryFeeSourceSchema = z.enum(DELIVERY_FEE_SOURCES)
export type DeliveryFeeSource = z.infer<typeof deliveryFeeSourceSchema>

export const DELIVERY_CUSTOM_PROVIDER_CODE = "custom" as const

export const deliveryProviderCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{1,47}$/, "Invalid delivery provider code")

export interface DeliveryProviderPreset {
  readonly code: string
  readonly name: string
  readonly nameKm: string
  readonly description: string
  readonly supportsCodDefault: boolean
  readonly defaultCollectionMode: DeliveryFeeCollectionMode
  readonly isCustom: boolean
  readonly trackingUrlTemplate: string | null
  readonly suggestedRates: ReadonlyArray<{
    readonly name: string
    readonly nameKm: string
    readonly estimatedEta: string
  }>
}

export const DELIVERY_PROVIDER_PRESETS: readonly DeliveryProviderPreset[] = [
  {
    code: "vireak_buntham",
    name: "Vireak Buntham (VET Express)",
    nameKm: "វីរៈ ប៊ុនថាំ (VET Express)",
    description:
      "Nationwide provincial branch and doorstep parcel courier across Cambodia.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "Same day – 1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: "jnt_express",
    name: "J&T Express",
    nameKm: "ជេ អិន ធី អិចប្រេស",
    description:
      "Nationwide parcel courier with COD and door-to-door e-commerce delivery.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "Same day – 1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: "capitol_express",
    name: "Capitol Express",
    nameKm: "កាពីតូល អិចប្រេស",
    description:
      "Inter-provincial bus and cargo parcel service for branch or doorstep pickup.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: "zto_express",
    name: "ZTO Express",
    nameKm: "ZTO អិចប្រេស",
    description: "Domestic e-commerce express parcel delivery with COD support.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 3 days",
      },
    ],
  },
  {
    code: "kerry_express",
    name: "Kerry Express",
    nameKm: "ខឺរី អិចប្រេស",
    description: "Standard urban and provincial parcel express delivery.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: "ce_express",
    name: "Cambodian Express (CE Express)",
    nameKm: "ខេមបូឌាន អិចប្រេស (CE)",
    description: "Local Phnom Penh and provincial express parcel courier.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "Same day – 1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: "grab_express",
    name: "GrabExpress",
    nameKm: "GrabExpress",
    description:
      "On-demand same-day rider delivery in Phnom Penh, Siem Reap, and Sihanoukville.",
    supportsCodDefault: false,
    defaultCollectionMode: "pay_to_courier",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Same-day city rider",
        nameKm: "ដឹកភ្លាមៗក្នុងក្រុង",
        estimatedEta: "30 – 90 mins",
      },
    ],
  },
  {
    code: "l192_express",
    name: "L192 Express",
    nameKm: "L192 អិចប្រេស",
    description: "E-commerce city and provincial parcel courier with COD.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "Same day – 1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: "cambodia_post",
    name: "Cambodia Post (EMS)",
    nameKm: "ប្រៃសណីយ៍កម្ពុជា (EMS)",
    description: "National postal and EMS domestic and international shipping.",
    supportsCodDefault: false,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Domestic EMS",
        nameKm: "សេវា EMS ក្នុងប្រទេស",
        estimatedEta: "1 – 3 days",
      },
    ],
  },
  {
    code: "tl_express",
    name: "TL Express",
    nameKm: "ធីអិល អិចប្រេស",
    description: "Local and provincial parcel courier across Cambodia.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: false,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Phnom Penh",
        nameKm: "ភ្នំពេញ",
        estimatedEta: "1 day",
      },
      {
        name: "Provincial",
        nameKm: "តាមខេត្ត",
        estimatedEta: "1 – 2 days",
      },
    ],
  },
  {
    code: DELIVERY_CUSTOM_PROVIDER_CODE,
    name: "Custom provider",
    nameKm: "សេវាដឹកជញ្ជូនផ្ទាល់ខ្លួន",
    description:
      "In-house store rider, private taxi/van, or other custom courier.",
    supportsCodDefault: true,
    defaultCollectionMode: "included_in_order",
    isCustom: true,
    trackingUrlTemplate: null,
    suggestedRates: [
      {
        name: "Standard delivery",
        nameKm: "ដឹកជញ្ជូនស្តង់ដារ",
        estimatedEta: "Same day",
      },
    ],
  },
] as const

const PRESETS_BY_CODE = new Map<string, DeliveryProviderPreset>(
  DELIVERY_PROVIDER_PRESETS.map((preset) => [preset.code, preset])
)

export function getDeliveryProviderPreset(
  code: string
): DeliveryProviderPreset | undefined {
  return PRESETS_BY_CODE.get(code.trim().toLowerCase())
}

export function isKnownDeliveryPresetCode(code: string): boolean {
  return PRESETS_BY_CODE.has(code.trim().toLowerCase())
}

export const deliveryProviderPresetSchema = z.object({
  code: deliveryProviderCodeSchema,
  name: z.string(),
  nameKm: z.string(),
  description: z.string(),
  supportsCodDefault: z.boolean(),
  defaultCollectionMode: deliveryFeeCollectionModeSchema,
  isCustom: z.boolean(),
  trackingUrlTemplate: z.string().nullable(),
  suggestedRates: z.array(
    z.object({
      name: z.string(),
      nameKm: z.string(),
      estimatedEta: z.string(),
    })
  ),
})

export const deliveryRateSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  providerId: z.uuid(),
  zoneId: z.uuid().nullable(),
  zoneName: z.string().nullable().default(null),
  name: z.string(),
  nameKm: z.string(),
  currency: z.enum(CURRENCIES),
  feeMinor: z.number().int().nonnegative(),
  freeShippingThresholdMinor: z.number().int().nonnegative().nullable(),
  feeCollectionMode: deliveryFeeCollectionModeSchema,
  estimatedEta: z.string(),
  version: z.number().int().positive(),
  sortOrder: z.number().int(),
  active: z.boolean(),
  isDefault: z.boolean().default(false),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type DeliveryRateDto = z.infer<typeof deliveryRateSchema>

export const deliveryProviderSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  code: deliveryProviderCodeSchema,
  name: z.string(),
  nameKm: z.string(),
  description: z.string(),
  supportsCod: z.boolean(),
  trackingUrlTemplate: z.string().nullable(),
  sortOrder: z.number().int(),
  active: z.boolean(),
  isDefault: z.boolean().default(false),
  archivedAt: z.string().nullable(),
  rates: z.array(deliveryRateSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type DeliveryProviderDto = z.infer<typeof deliveryProviderSchema>

export const storeDeliverySettingsDtoSchema = z.object({
  storeId: z.uuid(),
  pickupEnabled: z.boolean(),
  pickupInstructions: z.string(),
  allowStaffManualOverride: z.boolean(),
  fallbackFlatFeeMinor: z.number().int().nonnegative(),
  fallbackCurrency: z.enum(CURRENCIES),
  defaultProviderId: z.uuid().nullable(),
  defaultRateId: z.uuid().nullable(),
  quoteVersion: z.number().int().positive(),
  updatedAt: z.string(),
})
export type StoreDeliverySettingsDto = z.infer<
  typeof storeDeliverySettingsDtoSchema
>

export const deliveryZoneItemSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  name: z.string(),
  nameKm: z.string(),
  currency: z.enum(CURRENCIES).nullable().optional(),
  feeMinor: z.number().int().nonnegative(),
  freeShippingThresholdMinor: z.number().int().nonnegative().nullable(),
  coverage: deliveryZoneCoverageSchema.nullable().default(null),
  sortOrder: z.number().int(),
  active: z.boolean(),
  archivedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const storeDeliverySettingsBundleSchema = z.object({
  settings: storeDeliverySettingsDtoSchema,
  providers: z.array(deliveryProviderSchema),
  zones: z.array(deliveryZoneItemSchema),
  presets: z.array(deliveryProviderPresetSchema),
})
export type StoreDeliverySettingsBundle = z.infer<
  typeof storeDeliverySettingsBundleSchema
>

export const publicStoreDeliverySchema = z.object({
  settings: storeDeliverySettingsDtoSchema.omit({
    allowStaffManualOverride: true,
    updatedAt: true,
  }),
  providers: z.array(deliveryProviderSchema),
  zones: z.array(deliveryZoneItemSchema),
})
export type PublicStoreDelivery = z.infer<typeof publicStoreDeliverySchema>

export const patchDeliverySettingsBodySchema = z
  .object({
    pickupEnabled: z.boolean().optional(),
    pickupInstructions: z.string().trim().max(400).optional(),
    allowStaffManualOverride: z.boolean().optional(),
    fallbackFlatFeeMinor: z
      .number()
      .int()
      .nonnegative()
      .max(100_000_000_000)
      .optional(),
    defaultProviderId: z.uuid().nullable().optional(),
    defaultRateId: z.uuid().nullable().optional(),
  })
  .refine(
    (data) =>
      data.pickupEnabled !== undefined ||
      data.pickupInstructions !== undefined ||
      data.allowStaffManualOverride !== undefined ||
      data.fallbackFlatFeeMinor !== undefined ||
      data.defaultProviderId !== undefined ||
      data.defaultRateId !== undefined,
    { message: "At least one field must be provided" }
  )
export type PatchDeliverySettingsBody = z.infer<
  typeof patchDeliverySettingsBodySchema
>

export const inlineDeliveryRateInputSchema = z.object({
  zoneId: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(120),
  nameKm: z.string().trim().max(120).default(""),
  currency: z.enum(CURRENCIES).optional(),
  feeMinor: z.number().int().nonnegative().max(100_000_000_000),
  freeShippingThresholdMinor: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000_000)
    .nullable()
    .optional(),
  feeCollectionMode:
    deliveryFeeCollectionModeSchema.default("included_in_order"),
  estimatedEta: z.string().trim().max(80).default(""),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
  setAsDefault: z.boolean().optional(),
})

export const createDeliveryProviderBodySchema = z.object({
  code: deliveryProviderCodeSchema.default(DELIVERY_CUSTOM_PROVIDER_CODE),
  name: z.string().trim().min(1).max(120),
  nameKm: z.string().trim().max(120).default(""),
  description: z.string().trim().max(400).default(""),
  supportsCod: z.boolean().default(true),
  trackingUrlTemplate: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) =>
        value.length === 0 ||
        value.startsWith("https://") ||
        value.startsWith("http://"),
      { message: "Tracking URL template must start with http:// or https://" }
    )
    .nullable()
    .optional(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
  setAsDefault: z.boolean().optional(),
  rates: z.array(inlineDeliveryRateInputSchema).max(20).optional(),
})
export type CreateDeliveryProviderBody = z.infer<
  typeof createDeliveryProviderBodySchema
>

export const patchDeliveryProviderBodySchema = createDeliveryProviderBodySchema
  .omit({ code: true, rates: true })
  .partial()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.nameKm !== undefined ||
      data.description !== undefined ||
      data.supportsCod !== undefined ||
      data.trackingUrlTemplate !== undefined ||
      data.sortOrder !== undefined ||
      data.active !== undefined ||
      data.setAsDefault !== undefined,
    { message: "At least one field must be provided" }
  )
export type PatchDeliveryProviderBody = z.infer<
  typeof patchDeliveryProviderBodySchema
>

export const createDeliveryRateBodySchema = inlineDeliveryRateInputSchema.extend({
  providerId: z.uuid(),
})
export type CreateDeliveryRateBody = z.infer<
  typeof createDeliveryRateBodySchema
>

export const patchDeliveryRateBodySchema = inlineDeliveryRateInputSchema
  .partial()
  .refine(
    (data) =>
      data.zoneId !== undefined ||
      data.name !== undefined ||
      data.nameKm !== undefined ||
      data.currency !== undefined ||
      data.feeMinor !== undefined ||
      data.freeShippingThresholdMinor !== undefined ||
      data.feeCollectionMode !== undefined ||
      data.estimatedEta !== undefined ||
      data.sortOrder !== undefined ||
      data.active !== undefined ||
      data.setAsDefault !== undefined,
    { message: "At least one field must be provided" }
  )
export type PatchDeliveryRateBody = z.infer<typeof patchDeliveryRateBodySchema>

export const deliveryQuoteExpectationSchema = z.object({
  quoteVersion: z.number().int().positive().optional(),
  rateId: z.uuid().nullable().optional(),
  rateVersion: z.number().int().positive().nullable().optional(),
  zoneId: z.uuid().nullable().optional(),
  fulfillmentMode: orderFulfillmentModeSchema.optional(),
  feeCollectionMode: deliveryFeeCollectionModeSchema.optional(),
  currency: z.enum(CURRENCIES).optional(),
  chargedFeeMinor: z.number().int().nonnegative().optional(),
  courierPayableFeeMinor: z.number().int().nonnegative().optional(),
})
export type DeliveryQuoteExpectation = z.infer<
  typeof deliveryQuoteExpectationSchema
>

export interface CalculateDeliveryFeeInput {
  orderCurrency: Currency
  subtotalMinor: number
  discountMinor?: number
  usdToKhrRate: number
  fulfillmentMode: OrderFulfillmentMode
  settings: {
    pickupEnabled: boolean
    allowStaffManualOverride: boolean
    fallbackFlatFeeMinor: number
    fallbackCurrency?: Currency | null
    quoteVersion: number
  }
  provider?: {
    id: string
    code: string
    name: string
    nameKm: string
    supportsCod: boolean
    active: boolean
    archivedAt?: string | null
  } | null
  rate?: {
    id: string
    providerId: string
    zoneId?: string | null
    name: string
    nameKm: string
    currency: Currency
    feeMinor: number
    freeShippingThresholdMinor: number | null
    feeCollectionMode: DeliveryFeeCollectionMode
    version: number
    active: boolean
    archivedAt?: string | null
  } | null
  zone?: {
    id: string
    name: string
    nameKm?: string
    currency?: Currency | null
    feeMinor: number
    freeShippingThresholdMinor: number | null
    active: boolean
    archivedAt?: string | null
  } | null
  staffOverride?: {
    freeShipping?: boolean
    manualFeeMinor?: number | null
    canOverridePermission: boolean
  } | null
}

export interface DeliveryFeeQuoteResult {
  fulfillmentMode: OrderFulfillmentMode
  feeCollectionMode: DeliveryFeeCollectionMode
  feeSource: DeliveryFeeSource
  orderCurrency: Currency
  rateCurrency: Currency
  rateAmountMinor: number
  chargedFeeMinor: number
  courierPayableFeeMinor: number
  freeShippingApplied: boolean
  freeShippingThresholdMinor: number | null
  freeShippingRemainingMinor: number | null
  providerId: string | null
  providerCode: string | null
  providerName: string | null
  providerNameKm: string | null
  rateId: string | null
  rateVersion: number | null
  rateName: string | null
  rateNameKm: string | null
  zoneId: string | null
  zoneName: string | null
  quoteVersion: number
  exchangeRateKhr: number
}

export function normalizeAmountToOrderCurrency(
  amountMinor: number,
  sourceCurrency: Currency,
  orderCurrency: Currency,
  usdToKhrRate: number
): number {
  if (sourceCurrency === orderCurrency) {
    return Math.max(0, amountMinor)
  }
  return Math.max(
    0,
    convertMinorWithRate(amountMinor, sourceCurrency, usdToKhrRate).amountMinor
  )
}

export function resolveOrderTrackingUrl(
  template: string | null | undefined,
  trackingNumber: string | null | undefined
): string | null {
  const num = trackingNumber?.trim()
  if (!num) return null
  const tpl = template?.trim()
  if (!tpl) return null
  const encoded = encodeURIComponent(num)
  const resolved = tpl.includes("{tracking_number}")
    ? tpl.replaceAll("{tracking_number}", encoded)
    : tpl.includes("{trackingNumber}")
      ? tpl.replaceAll("{trackingNumber}", encoded)
      : `${tpl}${encoded}`
  return resolved.startsWith("https://") || resolved.startsWith("http://")
    ? resolved
    : null
}

export function calculateOrderDeliveryFee(
  input: CalculateDeliveryFeeInput
): DeliveryFeeQuoteResult {
  if (!Number.isSafeInteger(input.subtotalMinor) || input.subtotalMinor < 0) {
    throw new Error("subtotalMinor must be a non-negative safe integer")
  }
  const discountMinor = input.discountMinor ?? 0
  if (!Number.isSafeInteger(discountMinor) || discountMinor < 0) {
    throw new Error("discountMinor must be a non-negative safe integer")
  }
  if (!Number.isFinite(input.usdToKhrRate) || input.usdToKhrRate <= 0) {
    throw new Error("usdToKhrRate must be greater than zero")
  }

  const effectiveSubtotalMinor = Math.max(0, input.subtotalMinor - discountMinor)
  const quoteVersion = Math.max(1, Math.trunc(input.settings.quoteVersion || 1))
  const baseResult = {
    orderCurrency: input.orderCurrency,
    quoteVersion,
    exchangeRateKhr: input.usdToKhrRate,
  } as const

  if (input.fulfillmentMode === "pickup") {
    return {
      ...baseResult,
      fulfillmentMode: "pickup",
      feeCollectionMode: "included_in_order",
      feeSource: "pickup",
      rateCurrency: input.orderCurrency,
      rateAmountMinor: 0,
      chargedFeeMinor: 0,
      courierPayableFeeMinor: 0,
      freeShippingApplied: true,
      freeShippingThresholdMinor: null,
      freeShippingRemainingMinor: null,
      providerId: null,
      providerCode: null,
      providerName: null,
      providerNameKm: null,
      rateId: null,
      rateVersion: null,
      rateName: null,
      rateNameKm: null,
      zoneId: null,
      zoneName: null,
    }
  }

  const provider = input.provider ?? null
  const rate = input.rate ?? null
  const zone = input.zone ?? null

  const overrideRequested = Boolean(
    input.staffOverride?.freeShipping ||
      (input.staffOverride?.manualFeeMinor !== undefined &&
        input.staffOverride?.manualFeeMinor !== null)
  )
  const overrideAllowed = Boolean(
    input.staffOverride?.canOverridePermission &&
      input.settings.allowStaffManualOverride
  )

  if (overrideRequested && !overrideAllowed) {
    throw new Error("Manual delivery fee override is disabled or not permitted")
  }

  if (overrideRequested && overrideAllowed && input.staffOverride) {
    const manualMinor = input.staffOverride.freeShipping
      ? 0
      : Math.max(0, input.staffOverride.manualFeeMinor ?? 0)
    return {
      ...baseResult,
      fulfillmentMode: "delivery",
      feeCollectionMode: "included_in_order",
      feeSource: "manual_override",
      rateCurrency: input.orderCurrency,
      rateAmountMinor: manualMinor,
      chargedFeeMinor: manualMinor,
      courierPayableFeeMinor: 0,
      freeShippingApplied: manualMinor === 0,
      freeShippingThresholdMinor: null,
      freeShippingRemainingMinor: null,
      providerId: provider?.id ?? null,
      providerCode: provider?.code ?? null,
      providerName: provider?.name ?? null,
      providerNameKm: provider?.nameKm ?? null,
      rateId: rate?.id ?? null,
      rateVersion: rate?.version ?? null,
      rateName: rate?.name ?? null,
      rateNameKm: rate?.nameKm ?? null,
      zoneId: zone?.id ?? rate?.zoneId ?? null,
      zoneName: zone?.name ?? null,
    }
  }

  if (rate) {
    if (!provider || rate.providerId !== provider.id) {
      throw new Error("Delivery rate does not belong to selected provider")
    }
    if (
      !provider.active ||
      provider.archivedAt ||
      !rate.active ||
      rate.archivedAt
    ) {
      throw new Error("Delivery rate or provider is unavailable")
    }
    if (zone && (!zone.active || zone.archivedAt)) {
      throw new Error("Linked delivery zone is unavailable")
    }

    const rateAmountInOrderCurrency = normalizeAmountToOrderCurrency(
      rate.feeMinor,
      rate.currency,
      input.orderCurrency,
      input.usdToKhrRate
    )
    const thresholdInOrderCurrency =
      rate.freeShippingThresholdMinor !== null
        ? normalizeAmountToOrderCurrency(
            rate.freeShippingThresholdMinor,
            rate.currency,
            input.orderCurrency,
            input.usdToKhrRate
          )
        : null
    const freeShippingApplied =
      thresholdInOrderCurrency !== null &&
      effectiveSubtotalMinor >= thresholdInOrderCurrency
    const freeShippingRemainingMinor =
      thresholdInOrderCurrency === null
        ? null
        : Math.max(0, thresholdInOrderCurrency - effectiveSubtotalMinor)

    const chargedFeeMinor = freeShippingApplied
      ? 0
      : rate.feeCollectionMode === "included_in_order"
        ? rateAmountInOrderCurrency
        : 0
    const courierPayableFeeMinor = freeShippingApplied
      ? 0
      : rate.feeCollectionMode === "pay_to_courier"
        ? rateAmountInOrderCurrency
        : 0

    return {
      ...baseResult,
      fulfillmentMode: "delivery",
      feeCollectionMode: rate.feeCollectionMode,
      feeSource: freeShippingApplied ? "rate_free_threshold" : "rate",
      rateCurrency: rate.currency,
      rateAmountMinor: rate.feeMinor,
      chargedFeeMinor,
      courierPayableFeeMinor,
      freeShippingApplied,
      freeShippingThresholdMinor: thresholdInOrderCurrency,
      freeShippingRemainingMinor,
      providerId: provider.id,
      providerCode: provider.code,
      providerName: provider.name,
      providerNameKm: provider.nameKm,
      rateId: rate.id,
      rateVersion: rate.version,
      rateName: rate.name,
      rateNameKm: rate.nameKm,
      zoneId: zone?.id ?? rate.zoneId ?? null,
      zoneName: zone?.name ?? null,
    }
  }

  if (zone) {
    if (!zone.active || zone.archivedAt) {
      throw new Error("Delivery zone is unavailable")
    }
    const zoneCurrency = zone.currency ?? input.orderCurrency
    const feeInOrderCurrency = normalizeAmountToOrderCurrency(
      zone.feeMinor,
      zoneCurrency,
      input.orderCurrency,
      input.usdToKhrRate
    )
    const thresholdInOrderCurrency =
      zone.freeShippingThresholdMinor !== null
        ? normalizeAmountToOrderCurrency(
            zone.freeShippingThresholdMinor,
            zoneCurrency,
            input.orderCurrency,
            input.usdToKhrRate
          )
        : null
    const freeShippingApplied =
      thresholdInOrderCurrency !== null &&
      effectiveSubtotalMinor >= thresholdInOrderCurrency
    const freeShippingRemainingMinor =
      thresholdInOrderCurrency === null
        ? null
        : Math.max(0, thresholdInOrderCurrency - effectiveSubtotalMinor)

    return {
      ...baseResult,
      fulfillmentMode: "delivery",
      feeCollectionMode: "included_in_order",
      feeSource: freeShippingApplied ? "zone_free_threshold" : "zone",
      rateCurrency: zoneCurrency,
      rateAmountMinor: zone.feeMinor,
      chargedFeeMinor: freeShippingApplied ? 0 : feeInOrderCurrency,
      courierPayableFeeMinor: 0,
      freeShippingApplied,
      freeShippingThresholdMinor: thresholdInOrderCurrency,
      freeShippingRemainingMinor,
      providerId: null,
      providerCode: null,
      providerName: null,
      providerNameKm: null,
      rateId: null,
      rateVersion: null,
      rateName: null,
      rateNameKm: null,
      zoneId: zone.id,
      zoneName: zone.name,
    }
  }

  const fallbackCurrency = input.settings.fallbackCurrency ?? input.orderCurrency
  const fallbackFeeInOrderCurrency = normalizeAmountToOrderCurrency(
    input.settings.fallbackFlatFeeMinor,
    fallbackCurrency,
    input.orderCurrency,
    input.usdToKhrRate
  )

  return {
    ...baseResult,
    fulfillmentMode: "delivery",
    feeCollectionMode: "included_in_order",
    feeSource: "store_fallback",
    rateCurrency: fallbackCurrency,
    rateAmountMinor: input.settings.fallbackFlatFeeMinor,
    chargedFeeMinor: fallbackFeeInOrderCurrency,
    courierPayableFeeMinor: 0,
    freeShippingApplied: fallbackFeeInOrderCurrency === 0,
    freeShippingThresholdMinor: null,
    freeShippingRemainingMinor: null,
    providerId: null,
    providerCode: null,
    providerName: null,
    providerNameKm: null,
    rateId: null,
    rateVersion: null,
    rateName: null,
    rateNameKm: null,
    zoneId: null,
    zoneName: null,
  }
}

export function validateDeliveryQuoteMatch(
  calculated: DeliveryFeeQuoteResult,
  expected?: DeliveryQuoteExpectation | null
):
  | { ok: true }
  | { ok: false; code: "DELIVERY_QUOTE_STALE"; reason: string } {
  if (!expected) {
    return { ok: true }
  }
  if (
    expected.fulfillmentMode !== undefined &&
    expected.fulfillmentMode !== calculated.fulfillmentMode
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Delivery fulfillment mode has changed; review updated quote.",
    }
  }
  if (
    expected.currency !== undefined &&
    expected.currency !== calculated.orderCurrency
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Order currency changed since the delivery quote was generated.",
    }
  }
  if (
    expected.rateId !== undefined &&
    (expected.rateId ?? null) !== calculated.rateId
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Selected delivery rate changed; review updated quote.",
    }
  }
  if (
    expected.zoneId !== undefined &&
    (expected.zoneId ?? null) !== calculated.zoneId
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Selected delivery zone changed; review updated quote.",
    }
  }
  if (
    expected.rateVersion !== undefined &&
    expected.rateVersion !== null &&
    expected.rateVersion !== calculated.rateVersion
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Delivery rate was updated; review the new shipping fee.",
    }
  }
  if (
    expected.quoteVersion !== undefined &&
    expected.quoteVersion !== calculated.quoteVersion
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Delivery settings were updated; review the new shipping fee.",
    }
  }
  if (
    expected.feeCollectionMode !== undefined &&
    expected.feeCollectionMode !== calculated.feeCollectionMode
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Delivery fee collection mode changed; review updated quote.",
    }
  }
  if (
    expected.chargedFeeMinor !== undefined &&
    expected.chargedFeeMinor !== calculated.chargedFeeMinor
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason: "Calculated delivery fee changed; review the updated total.",
    }
  }
  if (
    expected.courierPayableFeeMinor !== undefined &&
    expected.courierPayableFeeMinor !== calculated.courierPayableFeeMinor
  ) {
    return {
      ok: false,
      code: "DELIVERY_QUOTE_STALE",
      reason:
        "Courier-payable delivery fee changed; review updated shipping details.",
    }
  }
  return { ok: true }
}
