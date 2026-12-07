import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm"

import {
  LocationValidationError,
  resolveDeliveryZoneForLocation,
  validateDeliveryZoneCoverage,
  type DeliveryZoneCoverage,
  type StructuredLocationInput,
} from "@hangbong/location"
import {
  DELIVERY_PROVIDER_PRESETS,
  getDeliveryProviderPreset,
  type CreateDeliveryProviderBody,
  type CreateDeliveryRateBody,
  type CreateDeliveryZoneBody,
  type Currency,
  type DeliveryProviderDto,
  type DeliveryRateDto,
  type DeliveryZoneDto,
  type PatchDeliveryProviderBody,
  type PatchDeliveryRateBody,
  type PatchDeliverySettingsBody,
  type PatchDeliveryZoneBody,
  type PublicStoreDelivery,
  type StoreDeliverySettingsBundle,
  type StoreDeliverySettingsDto,
} from "@hangbong/contracts"

import { getDb, type Database, type Transaction } from "./client.js"
import { CommerceError } from "./commerce.js"
import {
  deliveryProviders,
  deliveryRates,
  deliveryZones,
  storeDeliverySettings,
  stores,
  type DeliveryProvider,
  type DeliveryRate,
  type DeliveryZone,
  type StoreDeliverySettings,
} from "./schema.js"

type QueryExecutor = Database | Transaction

export function toDeliveryZoneDto(row: DeliveryZone): DeliveryZoneDto {
  return {
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    nameKm: row.nameKm,
    currency: row.currency ?? null,
    feeMinor: row.feeMinor,
    freeShippingThresholdMinor: row.freeShippingThresholdMinor,
    coverage: row.coverageJson ?? null,
    sortOrder: row.sortOrder,
    active: row.active,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function normalizeAndValidateZoneCoverage(
  coverage: DeliveryZoneCoverage | null | undefined
): Promise<DeliveryZoneCoverage | null> {
  try {
    return await validateDeliveryZoneCoverage(coverage)
  } catch (error) {
    if (error instanceof LocationValidationError) {
      throw new CommerceError("VALIDATION_ERROR", error.message)
    }
    throw error
  }
}

export function toDeliveryRateDto(
  row: DeliveryRate,
  options?: { defaultRateId?: string | null; zoneName?: string | null }
): DeliveryRateDto {
  return {
    id: row.id,
    storeId: row.storeId,
    providerId: row.providerId,
    zoneId: row.zoneId,
    zoneName: options?.zoneName ?? null,
    name: row.name,
    nameKm: row.nameKm,
    currency: row.currency as Currency,
    feeMinor: row.feeMinor,
    freeShippingThresholdMinor: row.freeShippingThresholdMinor,
    feeCollectionMode: row.feeCollectionMode,
    estimatedEta: row.estimatedEta,
    version: row.version,
    sortOrder: row.sortOrder,
    active: row.active,
    isDefault: options?.defaultRateId ? row.id === options.defaultRateId : false,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toDeliveryProviderDto(
  row: DeliveryProvider,
  rates: DeliveryRateDto[],
  options?: { defaultProviderId?: string | null }
): DeliveryProviderDto {
  return {
    id: row.id,
    storeId: row.storeId,
    code: row.code,
    name: row.name,
    nameKm: row.nameKm,
    description: row.description,
    supportsCod: row.supportsCod,
    trackingUrlTemplate: row.trackingUrlTemplate,
    sortOrder: row.sortOrder,
    active: row.active,
    isDefault: options?.defaultProviderId
      ? row.id === options.defaultProviderId
      : false,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    rates,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toStoreDeliverySettingsDto(
  row: StoreDeliverySettings
): StoreDeliverySettingsDto {
  return {
    storeId: row.storeId,
    pickupEnabled: row.pickupEnabled,
    pickupInstructions: row.pickupInstructions,
    allowStaffManualOverride: row.allowStaffManualOverride,
    fallbackFlatFeeMinor: row.fallbackFlatFeeMinor,
    fallbackCurrency: row.fallbackCurrency as Currency,
    defaultProviderId: row.defaultProviderId,
    defaultRateId: row.defaultRateId,
    quoteVersion: row.quoteVersion,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function ensureStoreDeliverySettings(
  executor: QueryExecutor,
  storeId: string
): Promise<StoreDeliverySettings> {
  const [existing] = await executor
    .select()
    .from(storeDeliverySettings)
    .where(eq(storeDeliverySettings.storeId, storeId))
    .limit(1)
  if (existing) return existing

  const [store] = await executor
    .select({
      currency: stores.currency,
      paymentConfigJson: stores.paymentConfigJson,
    })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1)

  if (!store) {
    throw new CommerceError("NOT_FOUND", "Store not found")
  }

  const fallbackFee =
    typeof store.paymentConfigJson?.deliveryFeeMinor === "number" &&
    Number.isFinite(store.paymentConfigJson.deliveryFeeMinor)
      ? Math.max(0, Math.trunc(store.paymentConfigJson.deliveryFeeMinor))
      : 0

  await executor
    .insert(storeDeliverySettings)
    .values({
      storeId,
      pickupEnabled: true,
      pickupInstructions: "",
      allowStaffManualOverride: false,
      fallbackFlatFeeMinor: fallbackFee,
      fallbackCurrency: store.currency,
      defaultProviderId: null,
      defaultRateId: null,
      quoteVersion: 1,
    })
    .onConflictDoNothing({ target: storeDeliverySettings.storeId })

  const [created] = await executor
    .select()
    .from(storeDeliverySettings)
    .where(eq(storeDeliverySettings.storeId, storeId))
    .limit(1)

  if (!created) {
    throw new CommerceError(
      "INTERNAL",
      "Failed to initialize store delivery settings"
    )
  }
  return created
}

async function bumpStoreQuoteVersion(
  tx: Transaction,
  storeId: string
): Promise<StoreDeliverySettings> {
  await ensureStoreDeliverySettings(tx, storeId)
  const [updated] = await tx
    .update(storeDeliverySettings)
    .set({
      quoteVersion: sql`${storeDeliverySettings.quoteVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(storeDeliverySettings.storeId, storeId))
    .returning()
  if (!updated) {
    throw new CommerceError("INTERNAL", "Failed to bump delivery quote version")
  }
  return updated
}

async function resolveProviderDefaultRate(
  tx: Transaction,
  storeId: string,
  providerId: string
): Promise<DeliveryRate | null> {
  const [rate] = await tx
    .select()
    .from(deliveryRates)
    .where(
      and(
        eq(deliveryRates.storeId, storeId),
        eq(deliveryRates.providerId, providerId),
        eq(deliveryRates.active, true),
        isNull(deliveryRates.archivedAt)
      )
    )
    .orderBy(asc(deliveryRates.sortOrder), asc(deliveryRates.createdAt))
    .limit(1)
  return rate ?? null
}

async function syncStoreDefaultsOnAvailabilityChange(
  tx: Transaction,
  storeId: string
): Promise<void> {
  const settings = await ensureStoreDeliverySettings(tx, storeId)
  let nextProviderId = settings.defaultProviderId
  let nextRateId = settings.defaultRateId
  let changed = false

  if (nextProviderId) {
    const [prov] = await tx
      .select()
      .from(deliveryProviders)
      .where(
        and(
          eq(deliveryProviders.id, nextProviderId),
          eq(deliveryProviders.storeId, storeId),
          eq(deliveryProviders.active, true),
          isNull(deliveryProviders.archivedAt)
        )
      )
      .limit(1)
    if (!prov) {
      nextProviderId = null
      nextRateId = null
      changed = true
    }
  }

  if (nextRateId) {
    const [rate] = await tx
      .select()
      .from(deliveryRates)
      .where(
        and(
          eq(deliveryRates.id, nextRateId),
          eq(deliveryRates.storeId, storeId),
          eq(deliveryRates.active, true),
          isNull(deliveryRates.archivedAt)
        )
      )
      .limit(1)
    if (!rate || rate.providerId !== nextProviderId) {
      const replacement = nextProviderId
        ? await resolveProviderDefaultRate(tx, storeId, nextProviderId)
        : null
      nextRateId = replacement?.id ?? null
      changed = true
    }
  }

  if (changed) {
    await tx
      .update(storeDeliverySettings)
      .set({
        defaultProviderId: nextProviderId,
        defaultRateId: nextRateId,
        updatedAt: new Date(),
      })
      .where(eq(storeDeliverySettings.storeId, storeId))
  }
}

export async function getStoreDeliveryBundle(
  storeId: string,
  opts?: { activeOnly?: boolean; executor?: QueryExecutor }
): Promise<StoreDeliverySettingsBundle> {
  const db = opts?.executor ?? getDb()
  const settingsRow = await ensureStoreDeliverySettings(db, storeId)

  const providerConditions: SQL[] = [
    eq(deliveryProviders.storeId, storeId),
    isNull(deliveryProviders.archivedAt),
  ]
  const rateConditions: SQL[] = [
    eq(deliveryRates.storeId, storeId),
    isNull(deliveryRates.archivedAt),
  ]
  const zoneConditions: SQL[] = [
    eq(deliveryZones.storeId, storeId),
    isNull(deliveryZones.archivedAt),
  ]

  if (opts?.activeOnly) {
    providerConditions.push(eq(deliveryProviders.active, true))
    rateConditions.push(eq(deliveryRates.active, true))
    zoneConditions.push(eq(deliveryZones.active, true))
  }

  const [providerRows, rateRows, zoneRows] = await Promise.all([
    db
      .select()
      .from(deliveryProviders)
      .where(and(...providerConditions))
      .orderBy(asc(deliveryProviders.sortOrder), asc(deliveryProviders.createdAt)),
    db
      .select()
      .from(deliveryRates)
      .where(and(...rateConditions))
      .orderBy(asc(deliveryRates.sortOrder), asc(deliveryRates.createdAt)),
    db
      .select()
      .from(deliveryZones)
      .where(and(...zoneConditions))
      .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.createdAt)),
  ])

  const zoneNameById = new Map(zoneRows.map((z) => [z.id, z.name]))
  const ratesByProvider = new Map<string, DeliveryRateDto[]>()
  for (const r of rateRows) {
    const dto = toDeliveryRateDto(r, {
      defaultRateId: settingsRow.defaultRateId,
      zoneName: r.zoneId ? (zoneNameById.get(r.zoneId) ?? null) : null,
    })
    const bucket = ratesByProvider.get(r.providerId) ?? []
    bucket.push(dto)
    ratesByProvider.set(r.providerId, bucket)
  }

  const providers = providerRows.map((p) =>
    toDeliveryProviderDto(p, ratesByProvider.get(p.id) ?? [], {
      defaultProviderId: settingsRow.defaultProviderId,
    })
  )

  return {
    settings: toStoreDeliverySettingsDto(settingsRow),
    providers,
    zones: zoneRows.map(toDeliveryZoneDto),
    presets: [...DELIVERY_PROVIDER_PRESETS].map((p) => ({
      ...p,
      suggestedRates: [...p.suggestedRates],
    })),
  }
}

export async function getPublicStoreDelivery(
  storeId: string
): Promise<PublicStoreDelivery> {
  const bundle = await getStoreDeliveryBundle(storeId, { activeOnly: true })
  return {
    settings: {
      storeId: bundle.settings.storeId,
      pickupEnabled: bundle.settings.pickupEnabled,
      pickupInstructions: bundle.settings.pickupInstructions,
      fallbackFlatFeeMinor: bundle.settings.fallbackFlatFeeMinor,
      fallbackCurrency: bundle.settings.fallbackCurrency,
      defaultProviderId: bundle.settings.defaultProviderId,
      defaultRateId: bundle.settings.defaultRateId,
      quoteVersion: bundle.settings.quoteVersion,
    },
    providers: bundle.providers.filter((p) => p.rates.length > 0),
    zones: bundle.zones,
  }
}

export async function updateStoreDeliverySettings(
  storeId: string,
  input: PatchDeliverySettingsBody
): Promise<StoreDeliverySettingsDto> {
  return getDb().transaction(async (tx) => {
    const current = await ensureStoreDeliverySettings(tx, storeId)
    let nextDefaultProviderId =
      input.defaultProviderId !== undefined
        ? input.defaultProviderId
        : current.defaultProviderId
    let nextDefaultRateId =
      input.defaultRateId !== undefined
        ? input.defaultRateId
        : current.defaultRateId

    if (input.defaultRateId) {
      const [rate] = await tx
        .select()
        .from(deliveryRates)
        .where(
          and(
            eq(deliveryRates.id, input.defaultRateId),
            eq(deliveryRates.storeId, storeId),
            eq(deliveryRates.active, true),
            isNull(deliveryRates.archivedAt)
          )
        )
        .limit(1)
      if (!rate) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Default delivery rate must exist and be active"
        )
      }
      const [prov] = await tx
        .select()
        .from(deliveryProviders)
        .where(
          and(
            eq(deliveryProviders.id, rate.providerId),
            eq(deliveryProviders.storeId, storeId),
            eq(deliveryProviders.active, true),
            isNull(deliveryProviders.archivedAt)
          )
        )
        .limit(1)
      if (!prov) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Default delivery rate's provider must be active"
        )
      }
      if (input.defaultProviderId && input.defaultProviderId !== rate.providerId) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Default delivery rate does not belong to selected default provider"
        )
      }
      nextDefaultProviderId = rate.providerId
      nextDefaultRateId = rate.id
    } else if (input.defaultProviderId !== undefined) {
      if (input.defaultProviderId === null) {
        nextDefaultProviderId = null
        nextDefaultRateId = null
      } else {
        const [prov] = await tx
          .select()
          .from(deliveryProviders)
          .where(
            and(
              eq(deliveryProviders.id, input.defaultProviderId),
              eq(deliveryProviders.storeId, storeId),
              eq(deliveryProviders.active, true),
              isNull(deliveryProviders.archivedAt)
            )
          )
          .limit(1)
        if (!prov) {
          throw new CommerceError(
            "VALIDATION_ERROR",
            "Default delivery provider must exist and be active"
          )
        }
        nextDefaultProviderId = prov.id
        if (nextDefaultRateId && input.defaultRateId === undefined) {
          const [existingRate] = await tx
            .select()
            .from(deliveryRates)
            .where(
              and(
                eq(deliveryRates.id, nextDefaultRateId),
                eq(deliveryRates.storeId, storeId),
                eq(deliveryRates.providerId, prov.id),
                eq(deliveryRates.active, true),
                isNull(deliveryRates.archivedAt)
              )
            )
            .limit(1)
          nextDefaultRateId = existingRate?.id ?? null
        }
        if (!nextDefaultRateId && input.defaultRateId !== null) {
          const firstRate = await resolveProviderDefaultRate(tx, storeId, prov.id)
          nextDefaultRateId = firstRate?.id ?? null
        }
      }
    }

    const now = new Date()
    const [updated] = await tx
      .update(storeDeliverySettings)
      .set({
        pickupEnabled: input.pickupEnabled ?? current.pickupEnabled,
        pickupInstructions:
          input.pickupInstructions !== undefined
            ? input.pickupInstructions
            : current.pickupInstructions,
        allowStaffManualOverride:
          input.allowStaffManualOverride ?? current.allowStaffManualOverride,
        fallbackFlatFeeMinor:
          input.fallbackFlatFeeMinor ?? current.fallbackFlatFeeMinor,
        defaultProviderId: nextDefaultProviderId,
        defaultRateId: nextDefaultRateId,
        quoteVersion: sql`${storeDeliverySettings.quoteVersion} + 1`,
        updatedAt: now,
      })
      .where(eq(storeDeliverySettings.storeId, storeId))
      .returning()

    if (
      input.fallbackFlatFeeMinor !== undefined &&
      input.fallbackFlatFeeMinor !== current.fallbackFlatFeeMinor
    ) {
      const [store] = await tx
        .select({ paymentConfigJson: stores.paymentConfigJson })
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1)
      if (store) {
        await tx
          .update(stores)
          .set({
            paymentConfigJson: {
              ...store.paymentConfigJson,
              deliveryFeeMinor: input.fallbackFlatFeeMinor,
            },
            updatedAt: now,
          })
          .where(eq(stores.id, storeId))
      }
    }

    if (!updated) {
      throw new CommerceError("INTERNAL", "Failed to save delivery settings")
    }
    return toStoreDeliverySettingsDto(updated)
  })
}

export async function createDeliveryProviderWithRates(
  storeId: string,
  input: CreateDeliveryProviderBody
): Promise<DeliveryProviderDto> {
  return getDb().transaction(async (tx) => {
    const settings = await ensureStoreDeliverySettings(tx, storeId)
    const [store] = await tx
      .select({ currency: stores.currency })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1)
    if (!store) {
      throw new CommerceError("NOT_FOUND", "Store not found")
    }

    const code = input.code.trim().toLowerCase()
    if (code !== "custom") {
      const [duplicate] = await tx
        .select({ id: deliveryProviders.id })
        .from(deliveryProviders)
        .where(
          and(
            eq(deliveryProviders.storeId, storeId),
            eq(deliveryProviders.code, code),
            isNull(deliveryProviders.archivedAt)
          )
        )
        .limit(1)
      if (duplicate) {
        throw new CommerceError(
          "CONFLICT",
          "This delivery provider is already configured for this store"
        )
      }
    }

    const preset = getDeliveryProviderPreset(code)
    const [provider] = await tx
      .insert(deliveryProviders)
      .values({
        storeId,
        code,
        name: input.name,
        nameKm: input.nameKm ?? preset?.nameKm ?? "",
        description: input.description ?? preset?.description ?? "",
        supportsCod: input.supportsCod ?? preset?.supportsCodDefault ?? true,
        trackingUrlTemplate:
          input.trackingUrlTemplate && input.trackingUrlTemplate.trim().length > 0
            ? input.trackingUrlTemplate.trim()
            : null,
        sortOrder: input.sortOrder ?? 0,
        active: input.active ?? true,
      })
      .returning()

    if (!provider) {
      throw new CommerceError("INTERNAL", "Failed to create delivery provider")
    }

    const createdRates: DeliveryRate[] = []
    let rateMarkedDefaultId: string | null = null
    if (input.rates && input.rates.length > 0) {
      for (let i = 0; i < input.rates.length; i += 1) {
        const rateInput = input.rates[i]!
        if (rateInput.zoneId) {
          const [zone] = await tx
            .select({ id: deliveryZones.id })
            .from(deliveryZones)
            .where(
              and(
                eq(deliveryZones.id, rateInput.zoneId),
                eq(deliveryZones.storeId, storeId),
                isNull(deliveryZones.archivedAt)
              )
            )
            .limit(1)
          if (!zone) {
            throw new CommerceError(
              "VALIDATION_ERROR",
              "Linked delivery zone was not found"
            )
          }
        }
        const [rateRow] = await tx
          .insert(deliveryRates)
          .values({
            storeId,
            providerId: provider.id,
            zoneId: rateInput.zoneId ?? null,
            name: rateInput.name,
            nameKm: rateInput.nameKm ?? "",
            currency: rateInput.currency ?? store.currency,
            feeMinor: rateInput.feeMinor,
            freeShippingThresholdMinor:
              rateInput.freeShippingThresholdMinor ?? null,
            feeCollectionMode: rateInput.feeCollectionMode,
            estimatedEta: rateInput.estimatedEta ?? "",
            sortOrder: rateInput.sortOrder ?? i,
            active: rateInput.active ?? true,
            version: 1,
          })
          .returning()
        if (rateRow) {
          createdRates.push(rateRow)
          if (rateInput.setAsDefault && rateRow.active) {
            rateMarkedDefaultId = rateRow.id
          }
        }
      }
    }

    const firstActiveRate =
      createdRates.find((r) => r.active)?.id ?? null
    const shouldMakeDefault =
      provider.active &&
      (input.setAsDefault === true ||
        rateMarkedDefaultId !== null ||
        settings.defaultProviderId === null)

    let nextDefaultProviderId = settings.defaultProviderId
    let nextDefaultRateId = settings.defaultRateId

    if (shouldMakeDefault) {
      nextDefaultProviderId = provider.id
      nextDefaultRateId = rateMarkedDefaultId ?? firstActiveRate
    }

    await tx
      .update(storeDeliverySettings)
      .set({
        defaultProviderId: nextDefaultProviderId,
        defaultRateId: nextDefaultRateId,
        quoteVersion: sql`${storeDeliverySettings.quoteVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(storeDeliverySettings.storeId, storeId))

    return toDeliveryProviderDto(
      provider,
      createdRates.map((r) =>
        toDeliveryRateDto(r, { defaultRateId: nextDefaultRateId })
      ),
      { defaultProviderId: nextDefaultProviderId }
    )
  })
}

export async function updateDeliveryProvider(
  storeId: string,
  providerId: string,
  input: PatchDeliveryProviderBody
): Promise<DeliveryProviderDto | null> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(deliveryProviders)
      .where(
        and(
          eq(deliveryProviders.id, providerId),
          eq(deliveryProviders.storeId, storeId),
          isNull(deliveryProviders.archivedAt)
        )
      )
      .limit(1)
    if (!existing) return null

    const now = new Date()
    const [updated] = await tx
      .update(deliveryProviders)
      .set({
        name: input.name ?? existing.name,
        nameKm: input.nameKm ?? existing.nameKm,
        description: input.description ?? existing.description,
        supportsCod: input.supportsCod ?? existing.supportsCod,
        trackingUrlTemplate:
          input.trackingUrlTemplate !== undefined
            ? input.trackingUrlTemplate && input.trackingUrlTemplate.trim().length > 0
              ? input.trackingUrlTemplate.trim()
              : null
            : existing.trackingUrlTemplate,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        active: input.active ?? existing.active,
        updatedAt: now,
      })
      .where(
        and(
          eq(deliveryProviders.id, providerId),
          eq(deliveryProviders.storeId, storeId)
        )
      )
      .returning()

    if (!updated) return null

    if (input.setAsDefault === true) {
      if (!updated.active) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Cannot set an inactive delivery provider as default"
        )
      }
      const settings = await ensureStoreDeliverySettings(tx, storeId)
      const firstActive = await resolveProviderDefaultRate(tx, storeId, updated.id)
      const keepRate =
        settings.defaultProviderId === updated.id ? settings.defaultRateId : null
      await tx
        .update(storeDeliverySettings)
        .set({
          defaultProviderId: updated.id,
          defaultRateId: keepRate ?? firstActive?.id ?? null,
          updatedAt: now,
        })
        .where(eq(storeDeliverySettings.storeId, storeId))
    } else if (input.active === false) {
      await syncStoreDefaultsOnAvailabilityChange(tx, storeId)
    }

    const bumpedSettings = await bumpStoreQuoteVersion(tx, storeId)
    const rates = await tx
      .select()
      .from(deliveryRates)
      .where(
        and(
          eq(deliveryRates.storeId, storeId),
          eq(deliveryRates.providerId, updated.id),
          isNull(deliveryRates.archivedAt)
        )
      )
      .orderBy(asc(deliveryRates.sortOrder), asc(deliveryRates.createdAt))

    return toDeliveryProviderDto(
      updated,
      rates.map((r) =>
        toDeliveryRateDto(r, { defaultRateId: bumpedSettings.defaultRateId })
      ),
      { defaultProviderId: bumpedSettings.defaultProviderId }
    )
  })
}

export async function archiveDeliveryProvider(
  storeId: string,
  providerId: string
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: deliveryProviders.id })
      .from(deliveryProviders)
      .where(
        and(
          eq(deliveryProviders.id, providerId),
          eq(deliveryProviders.storeId, storeId),
          isNull(deliveryProviders.archivedAt)
        )
      )
      .limit(1)
    if (!existing) return false

    const now = new Date()
    const settings = await ensureStoreDeliverySettings(tx, storeId)
    if (settings.defaultProviderId === providerId) {
      await tx
        .update(storeDeliverySettings)
        .set({
          defaultProviderId: null,
          defaultRateId: null,
          updatedAt: now,
        })
        .where(eq(storeDeliverySettings.storeId, storeId))
    }

    await tx
      .update(deliveryRates)
      .set({ active: false, archivedAt: now, updatedAt: now })
      .where(
        and(
          eq(deliveryRates.storeId, storeId),
          eq(deliveryRates.providerId, providerId),
          isNull(deliveryRates.archivedAt)
        )
      )

    await tx
      .update(deliveryProviders)
      .set({ active: false, archivedAt: now, updatedAt: now })
      .where(
        and(
          eq(deliveryProviders.id, providerId),
          eq(deliveryProviders.storeId, storeId)
        )
      )

    await bumpStoreQuoteVersion(tx, storeId)
    return true
  })
}

export async function createDeliveryRate(
  storeId: string,
  input: CreateDeliveryRateBody
): Promise<DeliveryRateDto> {
  return getDb().transaction(async (tx) => {
    const [store] = await tx
      .select({ currency: stores.currency })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1)
    if (!store) {
      throw new CommerceError("NOT_FOUND", "Store not found")
    }

    const [provider] = await tx
      .select()
      .from(deliveryProviders)
      .where(
        and(
          eq(deliveryProviders.id, input.providerId),
          eq(deliveryProviders.storeId, storeId),
          isNull(deliveryProviders.archivedAt)
        )
      )
      .limit(1)
    if (!provider) {
      throw new CommerceError("NOT_FOUND", "Delivery provider not found")
    }

    let zoneName: string | null = null
    if (input.zoneId) {
      const [zone] = await tx
        .select({ id: deliveryZones.id, name: deliveryZones.name })
        .from(deliveryZones)
        .where(
          and(
            eq(deliveryZones.id, input.zoneId),
            eq(deliveryZones.storeId, storeId),
            isNull(deliveryZones.archivedAt)
          )
        )
        .limit(1)
      if (!zone) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Linked delivery zone was not found"
        )
      }
      zoneName = zone.name
    }

    const [rate] = await tx
      .insert(deliveryRates)
      .values({
        storeId,
        providerId: provider.id,
        zoneId: input.zoneId ?? null,
        name: input.name,
        nameKm: input.nameKm ?? "",
        currency: input.currency ?? store.currency,
        feeMinor: input.feeMinor,
        freeShippingThresholdMinor: input.freeShippingThresholdMinor ?? null,
        feeCollectionMode: input.feeCollectionMode,
        estimatedEta: input.estimatedEta ?? "",
        sortOrder: input.sortOrder ?? 0,
        active: input.active ?? true,
        version: 1,
      })
      .returning()

    if (!rate) {
      throw new CommerceError("INTERNAL", "Failed to create delivery rate")
    }

    const settings = await ensureStoreDeliverySettings(tx, storeId)
    let nextDefaultRateId = settings.defaultRateId
    let nextDefaultProviderId = settings.defaultProviderId

    if (
      rate.active &&
      provider.active &&
      (input.setAsDefault === true || settings.defaultRateId === null)
    ) {
      nextDefaultProviderId = provider.id
      nextDefaultRateId = rate.id
      await tx
        .update(storeDeliverySettings)
        .set({
          defaultProviderId: nextDefaultProviderId,
          defaultRateId: nextDefaultRateId,
          updatedAt: new Date(),
        })
        .where(eq(storeDeliverySettings.storeId, storeId))
    }

    await bumpStoreQuoteVersion(tx, storeId)
    return toDeliveryRateDto(rate, {
      defaultRateId: nextDefaultRateId,
      zoneName,
    })
  })
}

export async function updateDeliveryRate(
  storeId: string,
  rateId: string,
  input: PatchDeliveryRateBody
): Promise<DeliveryRateDto | null> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(deliveryRates)
      .where(
        and(
          eq(deliveryRates.id, rateId),
          eq(deliveryRates.storeId, storeId),
          isNull(deliveryRates.archivedAt)
        )
      )
      .limit(1)
    if (!existing) return null

    if (input.zoneId) {
      const [zone] = await tx
        .select({ id: deliveryZones.id })
        .from(deliveryZones)
        .where(
          and(
            eq(deliveryZones.id, input.zoneId),
            eq(deliveryZones.storeId, storeId),
            isNull(deliveryZones.archivedAt)
          )
        )
        .limit(1)
      if (!zone) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Linked delivery zone was not found"
        )
      }
    }

    const pricingChanged =
      (input.currency !== undefined && input.currency !== existing.currency) ||
      (input.feeMinor !== undefined && input.feeMinor !== existing.feeMinor) ||
      (input.freeShippingThresholdMinor !== undefined &&
        input.freeShippingThresholdMinor !== existing.freeShippingThresholdMinor) ||
      (input.feeCollectionMode !== undefined &&
        input.feeCollectionMode !== existing.feeCollectionMode) ||
      (input.zoneId !== undefined && input.zoneId !== existing.zoneId) ||
      (input.active !== undefined && input.active !== existing.active)

    const now = new Date()
    const [updated] = await tx
      .update(deliveryRates)
      .set({
        zoneId: input.zoneId !== undefined ? input.zoneId : existing.zoneId,
        name: input.name ?? existing.name,
        nameKm: input.nameKm ?? existing.nameKm,
        currency: input.currency ?? existing.currency,
        feeMinor: input.feeMinor ?? existing.feeMinor,
        freeShippingThresholdMinor:
          input.freeShippingThresholdMinor !== undefined
            ? input.freeShippingThresholdMinor
            : existing.freeShippingThresholdMinor,
        feeCollectionMode:
          input.feeCollectionMode ?? existing.feeCollectionMode,
        estimatedEta: input.estimatedEta ?? existing.estimatedEta,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        active: input.active ?? existing.active,
        version: pricingChanged ? existing.version + 1 : existing.version,
        updatedAt: now,
      })
      .where(
        and(eq(deliveryRates.id, rateId), eq(deliveryRates.storeId, storeId))
      )
      .returning()

    if (!updated) return null

    if (input.setAsDefault === true) {
      const [provider] = await tx
        .select()
        .from(deliveryProviders)
        .where(
          and(
            eq(deliveryProviders.id, updated.providerId),
            eq(deliveryProviders.storeId, storeId),
            eq(deliveryProviders.active, true),
            isNull(deliveryProviders.archivedAt)
          )
        )
        .limit(1)
      if (!updated.active || !provider) {
        throw new CommerceError(
          "VALIDATION_ERROR",
          "Default delivery rate and its provider must both be active"
        )
      }
      await tx
        .update(storeDeliverySettings)
        .set({
          defaultProviderId: provider.id,
          defaultRateId: updated.id,
          updatedAt: now,
        })
        .where(eq(storeDeliverySettings.storeId, storeId))
    } else if (input.active === false) {
      await syncStoreDefaultsOnAvailabilityChange(tx, storeId)
    }

    const settings = await bumpStoreQuoteVersion(tx, storeId)
    let zoneName: string | null = null
    if (updated.zoneId) {
      const [z] = await tx
        .select({ name: deliveryZones.name })
        .from(deliveryZones)
        .where(
          and(
            eq(deliveryZones.id, updated.zoneId),
            eq(deliveryZones.storeId, storeId)
          )
        )
        .limit(1)
      zoneName = z?.name ?? null
    }

    return toDeliveryRateDto(updated, {
      defaultRateId: settings.defaultRateId,
      zoneName,
    })
  })
}

export async function archiveDeliveryRate(
  storeId: string,
  rateId: string
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: deliveryRates.id })
      .from(deliveryRates)
      .where(
        and(
          eq(deliveryRates.id, rateId),
          eq(deliveryRates.storeId, storeId),
          isNull(deliveryRates.archivedAt)
        )
      )
      .limit(1)
    if (!existing) return false

    const now = new Date()
    await tx
      .update(deliveryRates)
      .set({
        active: false,
        archivedAt: now,
        version: sql`${deliveryRates.version} + 1`,
        updatedAt: now,
      })
      .where(
        and(eq(deliveryRates.id, rateId), eq(deliveryRates.storeId, storeId))
      )

    await syncStoreDefaultsOnAvailabilityChange(tx, storeId)
    await bumpStoreQuoteVersion(tx, storeId)
    return true
  })
}

export async function listDeliveryZones(
  storeId: string,
  opts?: { activeOnly?: boolean }
): Promise<DeliveryZoneDto[]> {
  const conditions: SQL[] = [
    eq(deliveryZones.storeId, storeId),
    isNull(deliveryZones.archivedAt),
  ]
  if (opts?.activeOnly) {
    conditions.push(eq(deliveryZones.active, true))
  }
  const rows = await getDb()
    .select()
    .from(deliveryZones)
    .where(and(...conditions))
    .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.createdAt))

  return rows.map(toDeliveryZoneDto)
}

export async function createDeliveryZone(
  storeId: string,
  input: CreateDeliveryZoneBody
): Promise<DeliveryZoneDto> {
  const normalizedCoverage =
    input.coverage !== undefined
      ? await normalizeAndValidateZoneCoverage(input.coverage)
      : null

  return getDb().transaction(async (tx) => {
    const [store] = await tx
      .select({ currency: stores.currency })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1)

    const [row] = await tx
      .insert(deliveryZones)
      .values({
        storeId,
        name: input.name,
        nameKm: input.nameKm ?? "",
        currency: store?.currency ?? "USD",
        feeMinor: input.feeMinor,
        freeShippingThresholdMinor: input.freeShippingThresholdMinor ?? null,
        coverageJson: normalizedCoverage,
        sortOrder: input.sortOrder ?? 0,
        active: input.active ?? true,
      })
      .returning()

    if (!row) {
      throw new CommerceError("INTERNAL", "Failed to create delivery zone")
    }
    await bumpStoreQuoteVersion(tx, storeId).catch(() => {})
    return toDeliveryZoneDto(row)
  })
}

export async function updateDeliveryZone(
  storeId: string,
  zoneId: string,
  input: PatchDeliveryZoneBody
): Promise<DeliveryZoneDto | null> {
  const normalizedCoverage =
    input.coverage !== undefined
      ? await normalizeAndValidateZoneCoverage(input.coverage)
      : undefined

  return getDb().transaction(async (tx) => {
    const patch: Partial<typeof deliveryZones.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (input.name !== undefined) patch.name = input.name
    if (input.nameKm !== undefined) patch.nameKm = input.nameKm
    if (input.feeMinor !== undefined) patch.feeMinor = input.feeMinor
    if (input.freeShippingThresholdMinor !== undefined) {
      patch.freeShippingThresholdMinor = input.freeShippingThresholdMinor
    }
    if (normalizedCoverage !== undefined) {
      patch.coverageJson = normalizedCoverage
    }
    if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder
    if (input.active !== undefined) patch.active = input.active

    const [row] = await tx
      .update(deliveryZones)
      .set(patch)
      .where(
        and(
          eq(deliveryZones.id, zoneId),
          eq(deliveryZones.storeId, storeId),
          isNull(deliveryZones.archivedAt)
        )
      )
      .returning()

    if (!row) return null
    await bumpStoreQuoteVersion(tx, storeId).catch(() => {})
    return toDeliveryZoneDto(row)
  })
}

export async function deleteDeliveryZone(
  storeId: string,
  zoneId: string
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: deliveryZones.id })
      .from(deliveryZones)
      .where(
        and(
          eq(deliveryZones.id, zoneId),
          eq(deliveryZones.storeId, storeId),
          isNull(deliveryZones.archivedAt)
        )
      )
      .limit(1)
    if (!existing) return false

    const now = new Date()
    await tx
      .update(deliveryRates)
      .set({
        zoneId: null,
        version: sql`${deliveryRates.version} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(deliveryRates.storeId, storeId),
          eq(deliveryRates.zoneId, zoneId),
          isNull(deliveryRates.archivedAt)
        )
      )

    await tx
      .update(deliveryZones)
      .set({
        active: false,
        archivedAt: now,
        updatedAt: now,
      })
      .where(
        and(eq(deliveryZones.id, zoneId), eq(deliveryZones.storeId, storeId))
      )

    await bumpStoreQuoteVersion(tx, storeId).catch(() => {})
    return true
  })
}

export async function loadDeliveryCalculationEntities(
  executor: QueryExecutor,
  input: {
    storeId: string
    providerId?: string | null
    rateId?: string | null
    zoneId?: string | null
    deliveryLocation?: Pick<
      StructuredLocationInput,
      "provinceCode" | "districtCode" | "communeCode"
    > | null
    useStoreDefaultRate?: boolean
  }
): Promise<{
  settings: StoreDeliverySettings
  provider: DeliveryProvider | null
  rate: DeliveryRate | null
  zone: DeliveryZone | null
  requestedRateUnavailable: boolean
  requestedProviderUnavailable: boolean
  requestedZoneUnavailable: boolean
}> {
  const settings = await ensureStoreDeliverySettings(executor, input.storeId)

  let rate: DeliveryRate | null = null
  let provider: DeliveryProvider | null = null
  let zone: DeliveryZone | null = null
  let requestedRateUnavailable = false
  let requestedProviderUnavailable = false
  let requestedZoneUnavailable = false

  if (input.rateId) {
    const [foundRate] = await executor
      .select()
      .from(deliveryRates)
      .where(
        and(
          eq(deliveryRates.id, input.rateId),
          eq(deliveryRates.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!foundRate || !foundRate.active || foundRate.archivedAt !== null) {
      requestedRateUnavailable = true
    } else {
      rate = foundRate
    }
  }

  let locationResolvedZone: DeliveryZone | null = null
  if (!rate && !input.zoneId && input.deliveryLocation) {
    const candidateZones = await executor
      .select()
      .from(deliveryZones)
      .where(
        and(
          eq(deliveryZones.storeId, input.storeId),
          eq(deliveryZones.active, true),
          isNull(deliveryZones.archivedAt)
        )
      )
      .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.createdAt))
    const resolved = resolveDeliveryZoneForLocation(
      candidateZones.map((row) => ({
        id: row.id,
        sortOrder: row.sortOrder,
        feeMinor: row.feeMinor,
        active: row.active,
        coverage: row.coverageJson ?? null,
        row,
      })),
      input.deliveryLocation
    )
    if (resolved) {
      locationResolvedZone = resolved.zone.row
    }
  }

  if (
    !input.rateId &&
    !input.zoneId &&
    !locationResolvedZone &&
    input.useStoreDefaultRate &&
    settings.defaultRateId
  ) {
    const [defaultRate] = await executor
      .select()
      .from(deliveryRates)
      .where(
        and(
          eq(deliveryRates.id, settings.defaultRateId),
          eq(deliveryRates.storeId, input.storeId),
          eq(deliveryRates.active, true),
          isNull(deliveryRates.archivedAt)
        )
      )
      .limit(1)
    if (defaultRate) {
      rate = defaultRate
    }
  }

  const effectiveProviderId = input.providerId ?? rate?.providerId ?? null
  if (effectiveProviderId) {
    const [foundProvider] = await executor
      .select()
      .from(deliveryProviders)
      .where(
        and(
          eq(deliveryProviders.id, effectiveProviderId),
          eq(deliveryProviders.storeId, input.storeId)
        )
      )
      .limit(1)
    if (
      !foundProvider ||
      !foundProvider.active ||
      foundProvider.archivedAt !== null
    ) {
      if (input.providerId || input.rateId) {
        requestedProviderUnavailable = true
      }
      if (rate && rate.providerId === effectiveProviderId) {
        rate = null
      }
    } else {
      provider = foundProvider
    }
  }

  if (rate && provider && rate.providerId !== provider.id) {
    requestedRateUnavailable = true
    rate = null
  }

  const effectiveZoneId = input.zoneId ?? rate?.zoneId ?? null
  if (effectiveZoneId) {
    const [foundZone] = await executor
      .select()
      .from(deliveryZones)
      .where(
        and(
          eq(deliveryZones.id, effectiveZoneId),
          eq(deliveryZones.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!foundZone || !foundZone.active || foundZone.archivedAt !== null) {
      if (input.zoneId && !rate) {
        requestedZoneUnavailable = true
      }
    } else {
      zone = foundZone
    }
  } else if (locationResolvedZone && !rate) {
    zone = locationResolvedZone
  }

  return {
    settings,
    provider,
    rate,
    zone,
    requestedRateUnavailable,
    requestedProviderUnavailable,
    requestedZoneUnavailable,
  }
}
