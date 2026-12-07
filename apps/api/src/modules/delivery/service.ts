import {
  DELIVERY_PROVIDER_PRESETS,
  ERROR_CODES,
  type CreateDeliveryProviderBody,
  type CreateDeliveryRateBody,
  type CreateDeliveryZoneBody,
  type Currency,
  type DeliveryQuoteExpectation,
  type OrderFulfillmentMode,
  type PatchDeliveryProviderBody,
  type PatchDeliveryRateBody,
  type PatchDeliverySettingsBody,
  type PatchDeliveryZoneBody,
} from "@hangbong/contracts"
import {
  CommerceError,
  archiveDeliveryProvider,
  archiveDeliveryRate,
  createDeliveryRate,
  createDeliveryProviderWithRates,
  createDeliveryZone,
  deleteDeliveryZone,
  ensureStoreDeliverySettings,
  getDb,
  getStoreDeliveryBundle,
  listDeliveryZones,
  loadDeliveryCalculationEntities,
  updateDeliveryProvider,
  updateDeliveryRate,
  updateDeliveryZone,
  updateStoreDeliverySettings,
  type Database,
  type Transaction,
} from "@hangbong/db"
import { and, eq, isNull } from "drizzle-orm"
import { stores } from "@hangbong/db"

import { AppError, toAppError } from "../../lib/errors.js"
import { publishStoreDeliveryUpdatedEvent } from "../../lib/order-events.js"
import {
  invalidateStoreCache,
  loadStore,
  publishStoreCacheInvalidation,
} from "../stores/service.js"

import { computeValidatedDeliveryQuote } from "./service-pure.js"

const db = getDb()
type QueryExecutor = Database | Transaction

function handleDeliveryError(error: unknown): never {
  if (error instanceof AppError) throw error
  if (error instanceof CommerceError) {
    if (error.code === "DELIVERY_RATE_UNAVAILABLE") {
      throw new AppError(
        ERROR_CODES.DELIVERY_RATE_UNAVAILABLE,
        409,
        error.message,
        error.details
      )
    }
    const mapped = toAppError(error)
    if (mapped) throw mapped
  }
  throw error
}

async function emitDeliveryUpdated(storeId: string, slug: string): Promise<void> {
  publishStoreCacheInvalidation(storeId, slug)
  const settings = await ensureStoreDeliverySettings(db, storeId)
  publishStoreDeliveryUpdatedEvent(storeId, settings.quoteVersion)
}

async function syncFallbackFeeToStorePaymentConfig(
  storeId: string,
  fallbackFlatFeeMinor: number
): Promise<void> {
  const [store] = await db
    .select({ id: stores.id, slug: stores.slug, paymentConfigJson: stores.paymentConfigJson })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!store || store.paymentConfigJson.deliveryFeeMinor === fallbackFlatFeeMinor) {
    return
  }
  await db
    .update(stores)
    .set({
      paymentConfigJson: {
        ...store.paymentConfigJson,
        deliveryFeeMinor: fallbackFlatFeeMinor,
      },
      updatedAt: new Date(),
    })
    .where(eq(stores.id, storeId))
  invalidateStoreCache(storeId, store.slug)
}

export function getDeliveryProviderPresets() {
  return [...DELIVERY_PROVIDER_PRESETS]
}

export async function getStoreDeliverySettingsForStore(
  storeId: string,
  options?: { activeOnly?: boolean }
) {
  await loadStore(storeId)
  return getStoreDeliveryBundle(storeId, options)
}

export async function patchStoreDeliverySettingsForStore(
  storeId: string,
  body: PatchDeliverySettingsBody
) {
  const { store } = await loadStore(storeId)
  try {
    const updated = await updateStoreDeliverySettings(storeId, body)
    if (body.fallbackFlatFeeMinor !== undefined) {
      await syncFallbackFeeToStorePaymentConfig(
        storeId,
        updated.fallbackFlatFeeMinor
      )
    }
    publishStoreCacheInvalidation(storeId, store.slug)
    publishStoreDeliveryUpdatedEvent(storeId, updated.quoteVersion)
    return updated
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function createStoreDeliveryProvider(
  storeId: string,
  body: CreateDeliveryProviderBody
) {
  const { store } = await loadStore(storeId)
  try {
    const created = await createDeliveryProviderWithRates(storeId, body)
    await emitDeliveryUpdated(storeId, store.slug)
    return created
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function patchStoreDeliveryProvider(
  storeId: string,
  providerId: string,
  body: PatchDeliveryProviderBody
) {
  const { store } = await loadStore(storeId)
  try {
    const updated = await updateDeliveryProvider(storeId, providerId, body)
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery provider not found")
    }
    await emitDeliveryUpdated(storeId, store.slug)
    return updated
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function removeStoreDeliveryProvider(
  storeId: string,
  providerId: string
) {
  const { store } = await loadStore(storeId)
  try {
    const archived = await archiveDeliveryProvider(storeId, providerId)
    if (!archived) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery provider not found")
    }
    await emitDeliveryUpdated(storeId, store.slug)
    return { id: providerId, archived: true as const }
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function createStoreDeliveryRate(
  storeId: string,
  providerId: string,
  body: Omit<CreateDeliveryRateBody, "providerId">
) {
  const { store } = await loadStore(storeId)
  try {
    const created = await createDeliveryRate(storeId, { ...body, providerId })
    await emitDeliveryUpdated(storeId, store.slug)
    return created
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function patchStoreDeliveryRate(
  storeId: string,
  rateId: string,
  body: PatchDeliveryRateBody
) {
  const { store } = await loadStore(storeId)
  try {
    const updated = await updateDeliveryRate(storeId, rateId, body)
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery rate not found")
    }
    await emitDeliveryUpdated(storeId, store.slug)
    return updated
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function removeStoreDeliveryRate(storeId: string, rateId: string) {
  const { store } = await loadStore(storeId)
  try {
    const archived = await archiveDeliveryRate(storeId, rateId)
    if (!archived) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery rate not found")
    }
    await emitDeliveryUpdated(storeId, store.slug)
    return { id: rateId, archived: true as const }
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function listStoreDeliveryZones(storeId: string) {
  await loadStore(storeId)
  return listDeliveryZones(storeId)
}

export async function createStoreDeliveryZone(
  storeId: string,
  body: CreateDeliveryZoneBody
) {
  const { store } = await loadStore(storeId)
  try {
    const created = await createDeliveryZone(storeId, body)
    await emitDeliveryUpdated(storeId, store.slug)
    return created
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function updateStoreDeliveryZone(
  storeId: string,
  zoneId: string,
  body: PatchDeliveryZoneBody
) {
  const { store } = await loadStore(storeId)
  try {
    const updated = await updateDeliveryZone(storeId, zoneId, body)
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery zone not found")
    }
    await emitDeliveryUpdated(storeId, store.slug)
    return updated
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function deleteStoreDeliveryZone(storeId: string, zoneId: string) {
  const { store } = await loadStore(storeId)
  try {
    const deleted = await deleteDeliveryZone(storeId, zoneId)
    if (!deleted) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery zone not found")
    }
    await emitDeliveryUpdated(storeId, store.slug)
    return { id: zoneId, deleted: true as const }
  } catch (error) {
    handleDeliveryError(error)
  }
}

export async function calculateStoreDeliveryQuoteForOrder(
  executor: QueryExecutor,
  input: {
    storeId: string
    orderCurrency: Currency
    subtotalMinor: number
    discountMinor?: number
    usdToKhrRate: number
    fulfillmentMode: OrderFulfillmentMode
    paymentMethod?: "khqr_direct" | "aba_payway" | "cod" | "wallet"
    providerId?: string | null
    rateId?: string | null
    zoneId?: string | null
    deliveryLocation?: {
      provinceCode: string
      districtCode?: string | null
      communeCode?: string | null
    } | null
    useStoreDefaultRate?: boolean
    staffOverride?: {
      freeShipping?: boolean
      manualFeeMinor?: number | null
      canOverridePermission: boolean
    } | null
    expectedQuote?: DeliveryQuoteExpectation | null
  }
) {
  const entities = await loadDeliveryCalculationEntities(executor, {
    storeId: input.storeId,
    providerId: input.fulfillmentMode === "pickup" ? null : input.providerId,
    rateId: input.fulfillmentMode === "pickup" ? null : input.rateId,
    zoneId: input.fulfillmentMode === "pickup" ? null : input.zoneId,
    deliveryLocation:
      input.fulfillmentMode === "pickup" ? null : input.deliveryLocation,
    useStoreDefaultRate:
      input.fulfillmentMode === "delivery" && Boolean(input.useStoreDefaultRate),
  })
  return computeValidatedDeliveryQuote({
    orderCurrency: input.orderCurrency,
    subtotalMinor: input.subtotalMinor,
    discountMinor: input.discountMinor,
    usdToKhrRate: input.usdToKhrRate,
    fulfillmentMode: input.fulfillmentMode,
    paymentMethod: input.paymentMethod,
    entities,
    staffOverride: input.staffOverride,
    expectedQuote: input.expectedQuote,
  })
}
