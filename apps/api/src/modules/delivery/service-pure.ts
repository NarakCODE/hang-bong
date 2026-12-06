import {
  ERROR_CODES,
  calculateOrderDeliveryFee,
  resolveOrderTrackingUrl,
  validateDeliveryQuoteMatch,
  type Currency,
  type DeliveryFeeQuoteResult,
  type DeliveryQuoteExpectation,
  type OrderFulfillmentMode,
} from "@hangbong/contracts"
import type {
  DeliveryProvider,
  DeliveryRate,
  DeliveryZone,
  StoreDeliverySettings,
} from "@hangbong/db"

import { AppError } from "../../lib/errors.js"

export type DeliveryCalculationEntities = {
  settings: StoreDeliverySettings
  provider: DeliveryProvider | null
  rate: DeliveryRate | null
  zone: DeliveryZone | null
  requestedRateUnavailable: boolean
  requestedProviderUnavailable: boolean
  requestedZoneUnavailable: boolean
}

export function computeValidatedDeliveryQuote(input: {
  orderCurrency: Currency
  subtotalMinor: number
  discountMinor?: number
  usdToKhrRate: number
  fulfillmentMode: OrderFulfillmentMode
  paymentMethod?: "khqr_direct" | "aba_payway" | "cod" | "wallet"
  entities: DeliveryCalculationEntities
  staffOverride?: {
    freeShipping?: boolean
    manualFeeMinor?: number | null
    canOverridePermission: boolean
  } | null
  expectedQuote?: DeliveryQuoteExpectation | null
}): {
  quote: DeliveryFeeQuoteResult
  providerTrackingUrlTemplate: string | null
} {
  const { entities } = input
  if (input.fulfillmentMode === "pickup" && !entities.settings.pickupEnabled) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Self-pickup is not enabled for this store"
    )
  }

  if (
    input.fulfillmentMode !== "pickup" &&
    (entities.requestedProviderUnavailable ||
      entities.requestedRateUnavailable ||
      entities.requestedZoneUnavailable)
  ) {
    throw new AppError(
      ERROR_CODES.DELIVERY_RATE_UNAVAILABLE,
      409,
      "Selected delivery provider, rate, or zone is unavailable or archived"
    )
  }

  const overrideRequested = Boolean(
    input.staffOverride?.freeShipping ||
      (input.staffOverride?.manualFeeMinor !== undefined &&
        input.staffOverride?.manualFeeMinor !== null)
  )
  if (
    input.fulfillmentMode !== "pickup" &&
    overrideRequested &&
    (!input.staffOverride?.canOverridePermission ||
      !entities.settings.allowStaffManualOverride)
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Manual delivery fee override is disabled or not permitted"
    )
  }

  let quote: DeliveryFeeQuoteResult
  try {
    quote = calculateOrderDeliveryFee({
      orderCurrency: input.orderCurrency,
      subtotalMinor: input.subtotalMinor,
      discountMinor: input.discountMinor,
      usdToKhrRate: input.usdToKhrRate,
      fulfillmentMode: input.fulfillmentMode,
      settings: {
        pickupEnabled: entities.settings.pickupEnabled,
        allowStaffManualOverride: entities.settings.allowStaffManualOverride,
        fallbackFlatFeeMinor: entities.settings.fallbackFlatFeeMinor,
        fallbackCurrency: entities.settings.fallbackCurrency as Currency,
        quoteVersion: entities.settings.quoteVersion,
      },
      provider: entities.provider
        ? {
            id: entities.provider.id,
            code: entities.provider.code,
            name: entities.provider.name,
            nameKm: entities.provider.nameKm,
            supportsCod: entities.provider.supportsCod,
            active: entities.provider.active,
            archivedAt: entities.provider.archivedAt
              ? entities.provider.archivedAt.toISOString()
              : null,
          }
        : null,
      rate: entities.rate
        ? {
            id: entities.rate.id,
            providerId: entities.rate.providerId,
            zoneId: entities.rate.zoneId,
            name: entities.rate.name,
            nameKm: entities.rate.nameKm,
            currency: entities.rate.currency as Currency,
            feeMinor: entities.rate.feeMinor,
            freeShippingThresholdMinor: entities.rate.freeShippingThresholdMinor,
            feeCollectionMode: entities.rate.feeCollectionMode,
            version: entities.rate.version,
            active: entities.rate.active,
            archivedAt: entities.rate.archivedAt
              ? entities.rate.archivedAt.toISOString()
              : null,
          }
        : null,
      zone: entities.zone
        ? {
            id: entities.zone.id,
            name: entities.zone.name,
            nameKm: entities.zone.nameKm,
            currency: (entities.zone.currency as Currency | null) ?? null,
            feeMinor: entities.zone.feeMinor,
            freeShippingThresholdMinor: entities.zone.freeShippingThresholdMinor,
            active: entities.zone.active,
            archivedAt: entities.zone.archivedAt
              ? entities.zone.archivedAt.toISOString()
              : null,
          }
        : null,
      staffOverride: input.staffOverride ?? null,
    })
  } catch (error) {
    throw new AppError(
      ERROR_CODES.DELIVERY_RATE_UNAVAILABLE,
      409,
      error instanceof Error
        ? error.message
        : "Unable to calculate delivery fee"
    )
  }

  if (
    input.paymentMethod === "cod" &&
    quote.fulfillmentMode === "delivery" &&
    quote.providerId &&
    entities.provider &&
    !entities.provider.supportsCod
  ) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Cash on delivery is not supported for the selected delivery provider"
    )
  }

  const freshness = validateDeliveryQuoteMatch(quote, input.expectedQuote)
  if (!freshness.ok) {
    throw new AppError(
      ERROR_CODES.DELIVERY_QUOTE_STALE,
      409,
      freshness.reason,
      { quote }
    )
  }

  return {
    quote,
    providerTrackingUrlTemplate: entities.provider?.trackingUrlTemplate ?? null,
  }
}

export function buildOrderDeliverySnapshotColumns(
  quote: DeliveryFeeQuoteResult
): {
  deliveryFeeMinor: number
  courierPayableFeeMinor: number
  fulfillmentMode: OrderFulfillmentMode
  deliveryZoneId: string | null
  deliveryZoneName: string | null
  deliveryProviderId: string | null
  deliveryProviderCode: string | null
  deliveryProviderName: string | null
  deliveryProviderNameKm: string | null
  deliveryRateId: string | null
  deliveryRateName: string | null
  deliveryRateNameKm: string | null
  deliveryRateVersion: number | null
  deliveryQuoteVersion: number | null
  deliveryRateCurrency: Currency | null
  deliveryRateAmountMinor: number | null
  deliveryFreeShippingThresholdMinor: number | null
  deliveryFeeCollectionMode: "included_in_order" | "pay_to_courier"
  deliveryFeeSource: DeliveryFeeQuoteResult["feeSource"]
  exchangeRateKhr: number
} {
  return {
    deliveryFeeMinor: quote.chargedFeeMinor,
    courierPayableFeeMinor: quote.courierPayableFeeMinor,
    fulfillmentMode: quote.fulfillmentMode,
    deliveryZoneId: quote.zoneId,
    deliveryZoneName: quote.zoneName,
    deliveryProviderId: quote.providerId,
    deliveryProviderCode: quote.providerCode,
    deliveryProviderName: quote.providerName,
    deliveryProviderNameKm: quote.providerNameKm,
    deliveryRateId: quote.rateId,
    deliveryRateName: quote.rateName,
    deliveryRateNameKm: quote.rateNameKm,
    deliveryRateVersion: quote.rateVersion,
    deliveryQuoteVersion: quote.quoteVersion,
    deliveryRateCurrency: quote.rateCurrency,
    deliveryRateAmountMinor: quote.rateAmountMinor,
    deliveryFreeShippingThresholdMinor: quote.freeShippingThresholdMinor,
    deliveryFeeCollectionMode: quote.feeCollectionMode,
    deliveryFeeSource: quote.feeSource,
    exchangeRateKhr: quote.exchangeRateKhr,
  }
}

export function resolveOrderFulfillmentTracking(input: {
  trackingNumber?: string | null
  trackingUrl?: string | null
  template?: string | null
}): { trackingNumber: string | null; trackingUrl: string | null } {
  const num = input.trackingNumber?.trim() || null
  const explicitUrl = input.trackingUrl?.trim() || null
  const url = explicitUrl ?? resolveOrderTrackingUrl(input.template, num)
  return {
    trackingNumber: num,
    trackingUrl: url,
  }
}
