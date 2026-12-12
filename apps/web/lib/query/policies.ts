import { normalizeQueryError } from "@/lib/query/api-result"

const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 409, 410, 422])
const NON_RETRYABLE_CODES = new Set([
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "CONFLICT",
  "IDEMPOTENCY_KEY_REQUIRED",
])

export const QUERY_POLICIES = {
  conversations: { staleTime: 30_000, gcTime: 30 * 60_000 },
  messages: { staleTime: 60_000, gcTime: 30 * 60_000 },
  catalog: { staleTime: 5 * 60_000, gcTime: 60 * 60_000 },
  categories: { staleTime: 10 * 60_000, gcTime: 60 * 60_000 },
  inventory: { staleTime: 15_000, gcTime: 10 * 60_000 },
  customers: { staleTime: 2 * 60_000, gcTime: 30 * 60_000 },
  orders: { staleTime: 30_000, gcTime: 60 * 60_000 },
  paymentRequests: { staleTime: 0, gcTime: 5 * 60_000 },
  notifications: { staleTime: 30_000, gcTime: 15 * 60_000 },
  analytics: { staleTime: 2 * 60_000, gcTime: 15 * 60_000 },
  storeSettings: { staleTime: 5 * 60_000, gcTime: 30 * 60_000 },
  channels: { staleTime: 30_000, gcTime: 10 * 60_000 },
  team: { staleTime: 2 * 60_000, gcTime: 15 * 60_000 },
  admin: { staleTime: 30_000, gcTime: 10 * 60_000 },
  adminConfig: { staleTime: 5 * 60_000, gcTime: 30 * 60_000 },
  adminKyc: { staleTime: 30_000, gcTime: 5 * 60_000 },
  storefront: { staleTime: 30_000, gcTime: 10 * 60_000 },
  publicPayment: { staleTime: 0, gcTime: 0 },
} as const

export function isRetryableQueryError(error: unknown): boolean {
  const normalized = normalizeQueryError(error)
  if (NON_RETRYABLE_CODES.has(normalized.code)) return false
  if (NON_RETRYABLE_STATUSES.has(normalized.status)) return false
  return (
    normalized.status === 0 ||
    normalized.status === 408 ||
    normalized.status === 429 ||
    normalized.status >= 500
  )
}

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  return isRetryableQueryError(error)
}

export function queryRetryDelay(attemptIndex: number, error: unknown): number {
  const normalized = normalizeQueryError(error)
  if (
    typeof normalized.retryAfterMs === "number" &&
    Number.isFinite(normalized.retryAfterMs) &&
    normalized.retryAfterMs > 0
  ) {
    return Math.min(normalized.retryAfterMs, 30_000)
  }
  return Math.min(1_000 * 2 ** attemptIndex, 10_000)
}
