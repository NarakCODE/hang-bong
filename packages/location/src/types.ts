export const CAMBODIA_DATASET_VERSION = "ncdd-2026.1" as const

export const CAMBODIA_DATASET_METADATA = {
  version: CAMBODIA_DATASET_VERSION,
  source: "NCDD Gazetteer",
  countryCode: "KH",
  provinceCount: 25,
  districtCount: 210,
  communeCount: 1652,
} as const

export const PROVINCE_CODE_RE = /^\d{2}$/
export const DISTRICT_CODE_RE = /^\d{4}$/
export const COMMUNE_CODE_RE = /^\d{6}$/

export type LocationLocale = "en" | "km"

export interface ProvinceDivision {
  readonly code: string
  readonly nameEn: string
  readonly nameKm: string
}

export interface DistrictDivision {
  readonly code: string
  readonly provinceCode: string
  readonly nameEn: string
  readonly nameKm: string
}

export interface CommuneDivision {
  readonly code: string
  readonly districtCode: string
  readonly provinceCode: string
  readonly nameEn: string
  readonly nameKm: string
}

export interface LocationCoordinates {
  readonly lat: number
  readonly lng: number
}

export interface StructuredLocationInput {
  readonly provinceCode: string
  readonly districtCode?: string | null
  readonly communeCode?: string | null
  readonly street?: string | null
  readonly landmark?: string | null
  readonly coordinates?: LocationCoordinates | null
  readonly datasetVersion?: string | null
}

export interface StructuredLocationSnapshot {
  readonly datasetVersion: string
  readonly countryCode: "KH"
  readonly provinceCode: string
  readonly provinceNameEn: string
  readonly provinceNameKm: string
  readonly districtCode: string | null
  readonly districtNameEn: string | null
  readonly districtNameKm: string | null
  readonly communeCode: string | null
  readonly communeNameEn: string | null
  readonly communeNameKm: string | null
  readonly street: string | null
  readonly landmark: string | null
  readonly coordinates: LocationCoordinates | null
  readonly formattedEn: string
  readonly formattedKm: string
}

export interface DeliveryZoneCoverage {
  provinceCodes: string[]
  districtCodes: string[]
  communeCodes: string[]
}

export interface DeliveryZoneCandidate {
  readonly id: string
  readonly sortOrder: number
  readonly feeMinor: number
  readonly active?: boolean
  readonly coverage?: DeliveryZoneCoverage | null
}

export type ZoneMatchLevel = "commune" | "district" | "province"

export interface ResolvedDeliveryZoneMatch<
  T extends DeliveryZoneCandidate = DeliveryZoneCandidate,
> {
  readonly zone: T
  readonly matchLevel: ZoneMatchLevel
  readonly matchedCode: string
  readonly specificity: 1 | 2 | 3
}

export type LocationValidationErrorCode =
  | "INVALID_PROVINCE_CODE"
  | "INVALID_DISTRICT_CODE"
  | "INVALID_COMMUNE_CODE"
  | "HIERARCHY_MISMATCH"
  | "MISSING_PARENT_DIVISION"
  | "INVALID_COORDINATES"
  | "INVALID_TEXT"

export class LocationValidationError extends Error {
  readonly code: LocationValidationErrorCode

  constructor(code: LocationValidationErrorCode, message: string) {
    super(message)
    this.name = "LocationValidationError"
    this.code = code
  }
}
