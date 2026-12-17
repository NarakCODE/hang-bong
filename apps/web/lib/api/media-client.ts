"use client"

import {
  listStoreMediaQuerySchema,
  storeMediaListResponseSchema,
  type ListStoreMediaQuery,
  type StoreMediaListResponse,
} from "@hangbong/contracts"

import {
  ApiClientError,
  invalidInput,
  readApiErrorCode,
  readApiErrorMessage,
  requireUuid,
  settle,
  type ApiCall,
  type ApiResult,
} from "@/lib/api/result"

const MEDIA_TIMEOUT_MS = 15_000

export async function listStoreMediaClient(
  storeId: string,
  query?: Partial<ListStoreMediaQuery>,
  call?: ApiCall
): Promise<ApiResult<StoreMediaListResponse>> {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const parsedQuery = listStoreMediaQuerySchema.safeParse(query ?? {})
    if (!parsedQuery.success) invalidInput(parsedQuery.error)

    const params = new URLSearchParams()
    if (parsedQuery.data.q) params.set("q", parsedQuery.data.q)
    params.set("filter", parsedQuery.data.filter)
    if (parsedQuery.data.cursor) params.set("cursor", parsedQuery.data.cursor)
    params.set("limit", String(parsedQuery.data.limit))

    const headers = new Headers({ accept: "application/json" })
    if (call?.impersonationSessionId) {
      headers.set("x-impersonation-session", call.impersonationSessionId)
    }

    let response: Response
    try {
      response = await fetch(
        `/api/proxy/stores/${validStoreId}/media?${params.toString()}`,
        {
          method: "GET",
          headers,
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
        }
      )
    } catch {
      throw new ApiClientError(0, "UNAVAILABLE", "HangBong API is unavailable")
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      payload = null
    }

    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        readApiErrorCode(payload),
        readApiErrorMessage(payload, `Request failed (${response.status})`)
      )
    }

    const validated = storeMediaListResponseSchema.safeParse(payload)
    if (!validated.success) {
      throw new ApiClientError(
        response.status,
        "INVALID_RESPONSE",
        "Media library response did not match schema"
      )
    }
    return validated.data
  })
}
