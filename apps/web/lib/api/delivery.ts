"use server"

import {
  createDeliveryProviderBodySchema,
  createDeliveryRateBodySchema,
  createDeliveryZoneBodySchema,
  deliveryProviderPresetSchema,
  deliveryProviderSchema,
  deliveryRateSchema,
  deliveryZoneSchema,
  patchDeliveryProviderBodySchema,
  patchDeliveryRateBodySchema,
  patchDeliverySettingsBodySchema,
  patchDeliveryZoneBodySchema,
  storeDeliverySettingsBundleSchema,
  storeDeliverySettingsDtoSchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

const createProviderRateInputSchema = createDeliveryRateBodySchema.omit({
  providerId: true,
})

const archivedResultSchema = z.object({
  id: z.uuid(),
  archived: z.literal(true),
})

const deletedZoneSchema = z.object({
  id: z.uuid(),
  deleted: z.literal(true),
})

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function getDeliveryPresets(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(
      storePath(storeId, "/delivery-providers/presets"),
      deliveryProviderPresetSchema.array(),
      call
    )
  )
}

export async function getStoreDeliverySettings(
  storeId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      storePath(storeId, "/delivery-settings"),
      storeDeliverySettingsBundleSchema,
      call
    )
  )
}

export async function patchStoreDeliverySettings(
  storeId: string,
  input: z.input<typeof patchDeliverySettingsBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchDeliverySettingsBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/delivery-settings"),
      storeDeliverySettingsDtoSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function createDeliveryProvider(
  storeId: string,
  input: z.input<typeof createDeliveryProviderBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createDeliveryProviderBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/delivery-providers"),
      deliveryProviderSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function patchDeliveryProvider(
  storeId: string,
  providerId: string,
  input: z.input<typeof patchDeliveryProviderBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchDeliveryProviderBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const id = requireUuid(providerId, "Delivery provider id")
    return apiData(
      storePath(storeId, `/delivery-providers/${id}`),
      deliveryProviderSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function archiveDeliveryProvider(
  storeId: string,
  providerId: string,
  call?: ApiCall
) {
  return settle(async () => {
    const id = requireUuid(providerId, "Delivery provider id")
    return apiData(
      storePath(storeId, `/delivery-providers/${id}`),
      archivedResultSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  })
}

export async function createDeliveryRate(
  storeId: string,
  providerId: string,
  input: z.input<typeof createProviderRateInputSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createProviderRateInputSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const pid = requireUuid(providerId, "Delivery provider id")
    return apiData(
      storePath(storeId, `/delivery-providers/${pid}/rates`),
      deliveryRateSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function patchDeliveryRate(
  storeId: string,
  rateId: string,
  input: z.input<typeof patchDeliveryRateBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchDeliveryRateBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const id = requireUuid(rateId, "Delivery rate id")
    return apiData(
      storePath(storeId, `/delivery-rates/${id}`),
      deliveryRateSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function archiveDeliveryRate(
  storeId: string,
  rateId: string,
  call?: ApiCall
) {
  return settle(async () => {
    const id = requireUuid(rateId, "Delivery rate id")
    return apiData(
      storePath(storeId, `/delivery-rates/${id}`),
      archivedResultSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  })
}

export async function listStoreDeliveryZonesApi(
  storeId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      storePath(storeId, "/delivery-zones"),
      deliveryZoneSchema.array(),
      call
    )
  )
}

export async function createStoreDeliveryZoneApi(
  storeId: string,
  input: z.input<typeof createDeliveryZoneBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createDeliveryZoneBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/delivery-zones"), deliveryZoneSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function patchStoreDeliveryZoneApi(
  storeId: string,
  zoneId: string,
  input: z.input<typeof patchDeliveryZoneBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchDeliveryZoneBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const id = requireUuid(zoneId, "Delivery zone id")
    return apiData(
      storePath(storeId, `/delivery-zones/${id}`),
      deliveryZoneSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function deleteStoreDeliveryZoneApi(
  storeId: string,
  zoneId: string,
  call?: ApiCall
) {
  return settle(async () => {
    const id = requireUuid(zoneId, "Delivery zone id")
    return apiData(
      storePath(storeId, `/delivery-zones/${id}`),
      deletedZoneSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  })
}
