import type {
  DeliveryZoneCandidate,
  ResolvedDeliveryZoneMatch,
  StructuredLocationInput,
  ZoneMatchLevel,
} from "./types.js"

function matchZoneSpecificity(
  zone: DeliveryZoneCandidate,
  location: Pick<
    StructuredLocationInput,
    "provinceCode" | "districtCode" | "communeCode"
  >
): { matchLevel: ZoneMatchLevel; matchedCode: string; specificity: 1 | 2 | 3 } | null {
  const coverage = zone.coverage
  if (!coverage) return null

  const communeCode = location.communeCode?.trim()
  if (communeCode && coverage.communeCodes.includes(communeCode)) {
    return {
      matchLevel: "commune",
      matchedCode: communeCode,
      specificity: 3,
    }
  }

  const districtCode = location.districtCode?.trim()
  if (districtCode && coverage.districtCodes.includes(districtCode)) {
    return {
      matchLevel: "district",
      matchedCode: districtCode,
      specificity: 2,
    }
  }

  const provinceCode = location.provinceCode.trim()
  if (provinceCode && coverage.provinceCodes.includes(provinceCode)) {
    return {
      matchLevel: "province",
      matchedCode: provinceCode,
      specificity: 1,
    }
  }

  return null
}

/**
 * Deterministically resolves the winning active delivery zone for a structured location.
 * Precedence:
 * 1. Highest geographic specificity (commune [3] > district [2] > province [1])
 * 2. Lowest explicit `sortOrder`
 * 3. Lowest `feeMinor`
 * 4. Lexicographical `id` tie-breaker
 */
export function resolveDeliveryZoneForLocation<
  T extends DeliveryZoneCandidate,
>(
  zones: readonly T[],
  location:
    | Pick<StructuredLocationInput, "provinceCode" | "districtCode" | "communeCode">
    | null
    | undefined
): ResolvedDeliveryZoneMatch<T> | null {
  if (!location || !location.provinceCode?.trim()) return null

  const candidates: ResolvedDeliveryZoneMatch<T>[] = []
  for (const zone of zones) {
    if (zone.active === false) continue
    const match = matchZoneSpecificity(zone, location)
    if (!match) continue
    candidates.push({
      zone,
      ...match,
    })
  }

  if (candidates.length === 0) return null

  candidates.sort((a, b) => {
    if (b.specificity !== a.specificity) {
      return b.specificity - a.specificity
    }
    if (a.zone.sortOrder !== b.zone.sortOrder) {
      return a.zone.sortOrder - b.zone.sortOrder
    }
    if (a.zone.feeMinor !== b.zone.feeMinor) {
      return a.zone.feeMinor - b.zone.feeMinor
    }
    return a.zone.id.localeCompare(b.zone.id)
  })

  return candidates[0] ?? null
}
