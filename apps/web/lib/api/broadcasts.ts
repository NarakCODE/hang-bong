"use server"

import {
  broadcastAudienceInputSchema,
  broadcastAudiencePreviewDtoSchema,
  broadcastDetailDtoSchema,
  broadcastMediaUploadDtoSchema,
  createBroadcastBodySchema,
  slipBodySchema,
} from "@hangbong/contracts"
import type { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function previewStoreBroadcastAudience(
  storeId: string,
  input: z.input<typeof broadcastAudienceInputSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = broadcastAudienceInputSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/broadcasts/preview"),
      broadcastAudiencePreviewDtoSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function createStoreBroadcast(
  storeId: string,
  input: z.input<typeof createBroadcastBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createBroadcastBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/broadcasts"), broadcastDetailDtoSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function uploadBroadcastMedia(
  storeId: string,
  input: z.input<typeof slipBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = slipBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/broadcasts/media"),
      broadcastMediaUploadDtoSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}
