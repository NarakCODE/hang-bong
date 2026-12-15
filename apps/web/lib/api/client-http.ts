import { z } from "zod"

import {
  ApiClientError,
  readApiErrorCode,
  readApiErrorMessage,
  type ApiCall,
} from "@/lib/api/result"
import { pageMetaSchema, type Page, type PageMeta } from "@/lib/api/schemas"

const API_TIMEOUT_MS = 15_000

export type ReadRequestOptions = ApiCall & {
  query?: Record<string, string | number | boolean | undefined>
}

export type ReadTransport = {
  data: <T>(
    path: string,
    schema: z.ZodType<T>,
    options?: ReadRequestOptions
  ) => Promise<T>
  page: <T, TMeta = PageMeta>(
    path: string,
    item: z.ZodType<T>,
    options?: ReadRequestOptions & { metaSchema?: z.ZodType<TMeta> }
  ) => Promise<Page<T, TMeta>>
}

function buildProxyUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined>
): string {
  const normalized = path.replace(/^\/api\/v1\//, "").replace(/^\/+/, "")
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, String(value))
  }
  const qs = params.toString()
  return qs ? `/api/proxy/${normalized}?${qs}` : `/api/proxy/${normalized}`
}

async function sendProxyGet(
  path: string,
  options: ReadRequestOptions = {}
): Promise<unknown> {
  const url = buildProxyUrl(path, options.query)
  const headers = new Headers({ accept: "application/json" })
  if (options.impersonationSessionId) {
    headers.set("x-impersonation-session", options.impersonationSessionId)
  }

  let response: Response
  try {
    response = await fetch(url, {
      method: "GET",
      headers,
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch {
    throw new ApiClientError(0, "UNAVAILABLE", "HangBong API is unavailable")
  }

  if (response.status === 401) {
    const payload = (await response.json().catch(() => null)) as unknown
    if (
      typeof window !== "undefined" &&
      typeof window.location?.replace === "function" &&
      !window.location.pathname.startsWith("/session/end")
    ) {
      window.location.replace("/session/end")
    }
    throw new ApiClientError(
      401,
      "UNAUTHENTICATED",
      readApiErrorMessage(payload, "Sign in required")
    )
  }

  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      readApiErrorCode(payload),
      readApiErrorMessage(payload, "Request failed")
    )
  }
  return payload
}

export const clientReadTransport: ReadTransport = {
  async data<T>(
    path: string,
    schema: z.ZodType<T>,
    options?: ReadRequestOptions
  ): Promise<T> {
    const payload = await sendProxyGet(path, options)
    const parsed = z.object({ data: schema }).safeParse(payload)
    if (!parsed.success) {
      throw new ApiClientError(
        502,
        "RESPONSE_INVALID",
        "The API response did not match the expected shape."
      )
    }
    return parsed.data.data
  },

  async page<T, TMeta = PageMeta>(
    path: string,
    item: z.ZodType<T>,
    options?: ReadRequestOptions & { metaSchema?: z.ZodType<TMeta> }
  ): Promise<Page<T, TMeta>> {
    const { metaSchema, ...sendOptions } = options ?? {}
    const payload = await sendProxyGet(path, sendOptions)
    const parsed = z
      .object({
        data: z.array(item),
        meta: (metaSchema ?? pageMetaSchema) as z.ZodType<TMeta>,
      })
      .safeParse(payload)
    if (!parsed.success) {
      throw new ApiClientError(
        502,
        "RESPONSE_INVALID",
        "The API page did not match the expected shape."
      )
    }
    return parsed.data
  },
}
