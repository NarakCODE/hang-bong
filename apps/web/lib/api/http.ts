import { z } from "zod"
import { redirect } from "next/navigation"

import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"
import { ApiClientError, type ApiCall } from "@/lib/api/result"
import { pageMetaSchema, type Page, type PageMeta } from "@/lib/api/schemas"

const IDEMPOTENCY_KEY = /^[A-Za-z0-9:_-]{8,128}$/
const API_TIMEOUT_MS = 15_000

type SendOptions = ApiCall & {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  query?: Record<string, string | number | boolean | undefined>
  body?: unknown
}

export async function apiData<T>(
  path: string,
  schema: z.ZodType<T>,
  options?: SendOptions
): Promise<T> {
  const payload = await send(path, options)
  const parsed = z.object({ data: schema }).safeParse(payload)
  if (!parsed.success) {
    throw new ApiClientError(
      502,
      "RESPONSE_INVALID",
      "The API response did not match the expected shape."
    )
  }
  return parsed.data.data
}

export function apiPage<T>(
  path: string,
  item: z.ZodType<T>,
  options?: SendOptions
): Promise<Page<T>>
export function apiPage<T, TMeta>(
  path: string,
  item: z.ZodType<T>,
  options: SendOptions & { metaSchema: z.ZodType<TMeta> }
): Promise<Page<T, TMeta>>
export async function apiPage<T, TMeta = PageMeta>(
  path: string,
  item: z.ZodType<T>,
  options?: SendOptions & { metaSchema?: z.ZodType<TMeta> }
): Promise<Page<T, TMeta>> {
  const { metaSchema, ...sendOptions } = options ?? {}
  const payload = await send(path, sendOptions)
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
}

async function send(path: string, options: SendOptions = {}): Promise<unknown> {
  const token = await readSessionToken()
  if (!token) redirect("/session/end")
  if (
    options.idempotencyKey !== undefined &&
    !IDEMPOTENCY_KEY.test(options.idempotencyKey)
  ) {
    throw new ApiClientError(
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
      "Idempotency key must be 8 to 128 letters, numbers, colon, underscore, or hyphen."
    )
  }

  const baseUrl = apiBaseUrl()
  const url = new URL(path, baseUrl)
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value))
  }

  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)
  headers.set("authorization", `Bearer ${token}`)
  if (options.body !== undefined)
    headers.set("content-type", "application/json")
  if (options.idempotencyKey) {
    headers.set("idempotency-key", options.idempotencyKey)
  }
  if (options.impersonationSessionId) {
    headers.set("x-impersonation-session", options.impersonationSessionId)
  }

  let response: Response
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch {
    throw new ApiClientError(0, "UNAVAILABLE", "HangBong API is unavailable")
  }

  if (response.status === 401) redirect("/session/end")
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      readCode(payload),
      readMessage(payload, "Request failed")
    )
  }
  return payload
}

function readCode(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "REQUEST_FAILED"
  }
  const error = "error" in payload ? payload.error : undefined
  if (error && typeof error === "object" && "code" in error) {
    return typeof error.code === "string" && error.code.trim()
      ? error.code
      : "REQUEST_FAILED"
  }
  if (typeof error === "string") {
    const normalized = error
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
    if (normalized) return normalized
  }
  return "REQUEST_FAILED"
}

function readMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback
  }
  const error = "error" in payload ? payload.error : undefined
  if (error && typeof error === "object" && "message" in error) {
    if (typeof error.message === "string" && error.message.trim()) {
      return error.message
    }
  }
  if ("message" in payload && typeof payload.message === "string" && payload.message.trim()) {
    return payload.message
  }
  if (typeof error === "string" && error.trim()) {
    return error
  }
  return fallback
}
