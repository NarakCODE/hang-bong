import type { StructuredLocationInputDto } from "@hangbong/contracts"

/** Normalizes a structured location payload so unchanged blur comparisons ignore whitespace or null/undefined drift. */
export function normalizeLocationDetail(
  detail: StructuredLocationInputDto | null | undefined
): StructuredLocationInputDto | null {
  if (!detail) return null
  const provinceCode = detail.provinceCode.trim()
  if (!provinceCode) return null
  const districtCode = detail.districtCode?.trim() || null
  const communeCode = detail.communeCode?.trim() || null
  const street = detail.street?.trim() || null
  const landmark = detail.landmark?.trim() || null
  const coords = detail.coordinates
  const coordinates =
    coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)
      ? {
          lat: Math.round(coords.lat * 1_000_000) / 1_000_000,
          lng: Math.round(coords.lng * 1_000_000) / 1_000_000,
        }
      : null

  return {
    provinceCode,
    districtCode,
    communeCode,
    street,
    landmark,
    coordinates,
  }
}

/** Returns true when two structured location payloads represent the exact same persisted value. */
export function areLocationDetailsEqual(
  a: StructuredLocationInputDto | null | undefined,
  b: StructuredLocationInputDto | null | undefined
): boolean {
  const na = normalizeLocationDetail(a)
  const nb = normalizeLocationDetail(b)
  if (na === null && nb === null) return true
  if (na === null || nb === null) return false
  return (
    na.provinceCode === nb.provinceCode &&
    na.districtCode === nb.districtCode &&
    na.communeCode === nb.communeCode &&
    na.street === nb.street &&
    na.landmark === nb.landmark &&
    na.coordinates?.lat === nb.coordinates?.lat &&
    na.coordinates?.lng === nb.coordinates?.lng
  )
}
