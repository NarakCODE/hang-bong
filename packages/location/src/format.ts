import {
  getProvinceByCode,
} from "./lookup.js"
import type {
  LocationCoordinates,
  LocationLocale,
  StructuredLocationInput,
  StructuredLocationSnapshot,
} from "./types.js"

const COORD_PAIR_RE = /(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/
const GMAPS_AT_RE = /@(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})/
const GMAPS_BANG_RE = /!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/
const GMAPS_QUERY_RE = /[?&](?:q|ll|destination|center)=(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})/

function toRoundedCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

export function isValidCoordinates(
  coords: LocationCoordinates | null | undefined
): coords is LocationCoordinates {
  if (!coords) return false
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  )
}

/**
 * Extracts latitude/longitude from raw coordinate pairs or Google Maps URLs
 * without performing any external network requests or redirect resolution.
 */
export function parseMapsCoordinates(raw: string): LocationCoordinates | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const patterns = [GMAPS_BANG_RE, GMAPS_AT_RE, GMAPS_QUERY_RE, COORD_PAIR_RE]
  for (const pattern of patterns) {
    const match = trimmed.match(pattern)
    if (!match) continue
    const lat = Number(match[1])
    const lng = Number(match[2])
    const candidate = { lat: toRoundedCoord(lat), lng: toRoundedCoord(lng) }
    if (isValidCoordinates(candidate)) {
      return candidate
    }
  }
  return null
}

export function buildGoogleMapsUrl(coords: LocationCoordinates): string {
  return `https://maps.google.com/?q=${coords.lat},${coords.lng}`
}

export function formatStructuredLocationParts(
  parts: {
    street?: string | null
    landmark?: string | null
    communeNameEn?: string | null
    communeNameKm?: string | null
    districtNameEn?: string | null
    districtNameKm?: string | null
    provinceNameEn: string
    provinceNameKm: string
  },
  locale: LocationLocale = "en"
): string {
  const ordered =
    locale === "km"
      ? [
          parts.street,
          parts.landmark,
          parts.communeNameKm || parts.communeNameEn,
          parts.districtNameKm || parts.districtNameEn,
          parts.provinceNameKm || parts.provinceNameEn,
        ]
      : [
          parts.street,
          parts.landmark,
          parts.communeNameEn,
          parts.districtNameEn,
          parts.provinceNameEn,
        ]

  return ordered
    .map((entry) => entry?.trim() ?? "")
    .filter((entry) => entry.length > 0)
    .join(", ")
}

export function formatStructuredLocation(
  location: Pick<StructuredLocationSnapshot, "formattedEn" | "formattedKm">,
  locale: LocationLocale = "en"
): string {
  return locale === "km" ? location.formattedKm : location.formattedEn
}

export function resolveMerchantCityFromLocation(
  location:
    | Pick<StructuredLocationSnapshot, "provinceNameEn">
    | Pick<StructuredLocationInput, "provinceCode">
    | null
    | undefined,
  fallbackText?: string | null
): string {
  if (location && "provinceNameEn" in location && location.provinceNameEn) {
    return location.provinceNameEn.slice(0, 15)
  }
  if (location && "provinceCode" in location && location.provinceCode) {
    const prov = getProvinceByCode(location.provinceCode)
    if (prov) return prov.nameEn.slice(0, 15)
  }
  const cleanFallback = fallbackText?.trim()
  return cleanFallback && cleanFallback.length > 0
    ? cleanFallback.slice(0, 15)
    : "Phnom Penh"
}
