import { ApiClientError, type ApiResult } from "@/lib/api/result"
import type { PublicPayResult } from "@/lib/api/pay-public"

export type AnyApiResult<T> =
  | ApiResult<T>
  | PublicPayResult<T>
  | { ok: true; data: T }
  | { ok: false; message: string; status?: number; code?: string }

export class QueryApiError extends Error {
  readonly status: number
  readonly code: string
  readonly retryAfterMs?: number

  constructor(options: {
    status: number
    code: string
    message: string
    retryAfterMs?: number
  }) {
    super(options.message)
    this.name = "QueryApiError"
    this.status = options.status
    this.code = options.code
    this.retryAfterMs = options.retryAfterMs
  }
}

export function isNextControlError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_")
  )
}

export function normalizeQueryError(error: unknown): QueryApiError {
  if (error instanceof QueryApiError) return error
  if (error instanceof ApiClientError) {
    return new QueryApiError({
      status: error.status,
      code: error.code,
      message: error.message,
    })
  }
  return new QueryApiError({
    status: 0,
    code: "REQUEST_FAILED",
    message: error instanceof Error ? error.message : "Request failed",
  })
}

export function unwrapApiResult<T>(result: AnyApiResult<T>): T {
  if (result.ok) return result.data
  const status =
    "status" in result && typeof result.status === "number" ? result.status : 0
  const code =
    "code" in result && typeof result.code === "string"
      ? result.code
      : defaultErrorCode(status)
  throw new QueryApiError({
    status,
    code,
    message: result.message,
  })
}

export async function runQueryCall<T>(
  work: () => Promise<AnyApiResult<T>>
): Promise<T> {
  try {
    return unwrapApiResult(await work())
  } catch (error) {
    if (isNextControlError(error)) throw error
    throw normalizeQueryError(error)
  }
}

export function toApiFailure(error: unknown): Extract<ApiResult<never>, { ok: false }> {
  const normalized = normalizeQueryError(error)
  return {
    ok: false,
    status: normalized.status,
    code: normalized.code,
    message: normalized.message,
  }
}

function defaultErrorCode(status: number): string {
  if (status === 401) return "UNAUTHENTICATED"
  if (status === 403) return "FORBIDDEN"
  if (status === 404) return "NOT_FOUND"
  if (status === 400 || status === 422) return "VALIDATION_ERROR"
  if (status === 429) return "RATE_LIMITED"
  return "REQUEST_FAILED"
}
