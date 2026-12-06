"use server"

import {
  aiAutoReplyConfigSchema,
  connectBotBodySchema,
  createStoreBodySchema,
  patchBotUiBodySchema,
  patchPaymentBodySchema,
  patchStoreBodySchema,
  patchUiBodySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import {
  botConnectionSchema,
  deletedStoreSchema,
  ownerLinkSchema,
  storeRecordSchema,
  storeSyncSchema,
} from "@/lib/api/schemas"
import { rawMembershipSchema } from "@/lib/models/membership"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function listMyStores(call?: ApiCall) {
  return settle(() =>
    apiData("/api/v1/stores", rawMembershipSchema.array(), call)
  )
}

export async function getStoreRecord(storeId: string, call?: ApiCall) {
  return settle(() => apiData(storePath(storeId), storeRecordSchema, call))
}

export async function updateStoreBasics(
  storeId: string,
  input: z.input<typeof patchStoreBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchStoreBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId), storeRecordSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

export async function disconnectStoreBot(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/bot"), storeRecordSchema, {
      method: "DELETE",
      ...call,
    })
  )
}

export async function deleteStore(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId), deletedStoreSchema, {
      method: "DELETE",
      ...call,
    })
  )
}

export async function createStore(
  input: z.input<typeof createStoreBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createStoreBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData("/api/v1/stores", storeRecordSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function connectStoreBot(
  storeId: string,
  input: z.input<typeof connectBotBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = connectBotBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/bot/connect"), botConnectionSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function reconnectStoreBot(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/bot/reconnect"), botConnectionSchema, {
      method: "POST",
      ...call,
    })
  )
}

export async function createOwnerTelegramLink(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/bot/owner-link"), ownerLinkSchema, {
      method: "POST",
      ...call,
    })
  )
}

export async function updateBotUi(
  storeId: string,
  input: z.input<typeof patchBotUiBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchBotUiBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/bot-ui-config"), storeSyncSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

export async function updateStorefront(
  storeId: string,
  input: z.input<typeof patchUiBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchUiBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/ui-config"), storeRecordSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

export async function updatePaymentConfig(
  storeId: string,
  input: z.input<typeof patchPaymentBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchPaymentBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/payment-config"), storeRecordSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

const aiAutoReplyUpdateResponseSchema = z.union([
  storeRecordSchema,
  aiAutoReplyConfigSchema,
])

export async function updateAiAutoReplyConfig(
  storeId: string,
  input: z.input<typeof aiAutoReplyConfigSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = aiAutoReplyConfigSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/ai-auto-reply-config"),
      aiAutoReplyUpdateResponseSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}
