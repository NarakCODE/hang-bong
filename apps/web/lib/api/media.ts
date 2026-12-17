"use server"

import {
  deleteStoreMediaResponseDataSchema,
  uploadStoreMediaBodySchema,
  uploadStoreMediaResponseDataSchema,
} from "@hangbong/contracts"
import type { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

function storeMediaPath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}/media${suffix}`
}

export async function uploadStoreMedia(
  storeId: string,
  input: z.input<typeof uploadStoreMediaBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = uploadStoreMediaBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storeMediaPath(storeId), uploadStoreMediaResponseDataSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function deleteStoreMedia(
  storeId: string,
  assetId: string,
  call?: ApiCall
) {
  return settle(async () =>
    apiData(
      storeMediaPath(storeId, `/${requireUuid(assetId, "Media asset id")}`),
      deleteStoreMediaResponseDataSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  )
}
