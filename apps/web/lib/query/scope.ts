import type { QueryKey } from "@tanstack/react-query"

export type MerchantScope = {
  principalId: string
  storeId: string
  impersonationScope: string | null
}

export type AdminScope = {
  principalId: string
  impersonationScope: string | null
}

export type StorefrontScope = {
  slug: string
}

export type PublicPaymentScope = {
  opaqueId: string
}

export function createMerchantScope(input: {
  principalId?: string | null
  storeId?: string | null
  impersonationSessionId?: string | null
}): MerchantScope {
  return {
    principalId: input.principalId?.trim() ?? "",
    storeId: input.storeId?.trim() ?? "",
    impersonationScope: input.impersonationSessionId?.trim() || null,
  }
}

export function createAdminScope(input: {
  principalId?: string | null
  impersonationSessionId?: string | null
}): AdminScope {
  return {
    principalId: input.principalId?.trim() ?? "",
    impersonationScope: input.impersonationSessionId?.trim() || null,
  }
}

export function isMerchantScopeReady(scope: MerchantScope): boolean {
  return scope.principalId.length > 0 && scope.storeId.length > 0
}

export function isAdminScopeReady(scope: AdminScope): boolean {
  return scope.principalId.length > 0
}

/** Deterministic non-reversible key for public tokens so raw tokens never appear in diagnostics. */
export function createOpaqueTokenKey(token: string): string {
  const trimmed = token.trim()
  let h1 = 0x811c9dc5
  let h2 = 0x811c9dc5
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= code ^ ((i + 1) & 0xff)
    h2 = Math.imul(h2, 0x01000193) >>> 0
  }
  return `tok_${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`
}

export function canonicalFilters<T extends Record<string, unknown>>(
  filters: T
): Record<string, string | number | boolean | null> {
  const normalized: Record<string, string | number | boolean | null> = {}
  const keys = Object.keys(filters).sort()
  for (const key of keys) {
    const value = filters[key]
    if (value === undefined || value === "") continue
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      normalized[key] = value
    }
  }
  return normalized
}

export function keepPreviousWithinScope<TData>(
  scope: MerchantScope | AdminScope
) {
  const expected =
    "storeId" in scope
      ? ["merchant", scope.principalId, scope.impersonationScope, scope.storeId]
      : ["admin", scope.principalId, scope.impersonationScope]
  return (
    previousData: TData | undefined,
    previousQuery?: { queryKey: QueryKey }
  ): TData | undefined => {
    if (previousData === undefined || !previousQuery) return undefined
    const key = previousQuery.queryKey
    if (key.length < expected.length) return undefined
    for (let i = 0; i < expected.length; i += 1) {
      if (key[i] !== expected[i]) return undefined
    }
    return previousData
  }
}
