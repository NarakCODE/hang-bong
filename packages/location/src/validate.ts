import { formatStructuredLocationParts, isValidCoordinates } from "./format.js"
import {
  getDistrictByCode,
  getProvinceByCode,
  loadCommuneByCode,
} from "./lookup.js"
import {
  CAMBODIA_DATASET_VERSION,
  COMMUNE_CODE_RE,
  DISTRICT_CODE_RE,
  LocationValidationError,
  PROVINCE_CODE_RE,
  type DeliveryZoneCoverage,
  type StructuredLocationInput,
  type StructuredLocationSnapshot,
} from "./types.js"

export interface ValidateLocationOptions {
  readonly requireDistrict?: boolean
  readonly requireCommune?: boolean
  readonly maxStreetLength?: number
  readonly maxLandmarkLength?: number
}

function normalizeOptionalText(
  raw: string | null | undefined,
  maxLength: number,
  fieldName: string
): string | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== "string") {
    throw new LocationValidationError(
      "INVALID_TEXT",
      `${fieldName} must be a string`
    )
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) return null
  if (trimmed.length > maxLength) {
    throw new LocationValidationError(
      "INVALID_TEXT",
      `${fieldName} must be ${maxLength} characters or fewer`
    )
  }
  return trimmed
}

/**
 * Validates string-based NCDD PCodes and strict parent-child hierarchy integrity,
 * returning an immutable canonical snapshot stamped with the active dataset version.
 */
export async function validateStructuredLocation(
  input: StructuredLocationInput,
  options?: ValidateLocationOptions
): Promise<StructuredLocationSnapshot> {
  if (
    !input ||
    typeof input !== "object" ||
    typeof input.provinceCode !== "string"
  ) {
    throw new LocationValidationError(
      "INVALID_PROVINCE_CODE",
      "Province code must be a 2-digit NCDD string"
    )
  }

  const provinceCode = input.provinceCode.trim()
  if (!PROVINCE_CODE_RE.test(provinceCode)) {
    throw new LocationValidationError(
      "INVALID_PROVINCE_CODE",
      `Invalid province code "${provinceCode}"`
    )
  }
  const province = getProvinceByCode(provinceCode)
  if (!province) {
    throw new LocationValidationError(
      "INVALID_PROVINCE_CODE",
      `Unknown province code "${provinceCode}"`
    )
  }

  const rawDistrict =
    typeof input.districtCode === "string" ? input.districtCode.trim() : ""
  const rawCommune =
    typeof input.communeCode === "string" ? input.communeCode.trim() : ""

  if (
    input.districtCode !== undefined &&
    input.districtCode !== null &&
    typeof input.districtCode !== "string"
  ) {
    throw new LocationValidationError(
      "INVALID_DISTRICT_CODE",
      "District code must be a 4-digit NCDD string"
    )
  }
  if (
    input.communeCode !== undefined &&
    input.communeCode !== null &&
    typeof input.communeCode !== "string"
  ) {
    throw new LocationValidationError(
      "INVALID_COMMUNE_CODE",
      "Commune code must be a 6-digit NCDD string"
    )
  }

  if (options?.requireDistrict && !rawDistrict) {
    throw new LocationValidationError(
      "MISSING_PARENT_DIVISION",
      "District/Khan is required"
    )
  }
  if (options?.requireCommune && !rawCommune) {
    throw new LocationValidationError(
      "MISSING_PARENT_DIVISION",
      "Commune/Sangkat is required"
    )
  }

  if (rawCommune && !rawDistrict) {
    throw new LocationValidationError(
      "MISSING_PARENT_DIVISION",
      "District/Khan is required when Commune/Sangkat is selected"
    )
  }

  let district = null
  if (rawDistrict) {
    if (!DISTRICT_CODE_RE.test(rawDistrict)) {
      throw new LocationValidationError(
        "INVALID_DISTRICT_CODE",
        `Invalid district code "${rawDistrict}"`
      )
    }
    district = getDistrictByCode(rawDistrict)
    if (!district) {
      throw new LocationValidationError(
        "INVALID_DISTRICT_CODE",
        `Unknown district code "${rawDistrict}"`
      )
    }
    if (district.provinceCode !== province.code) {
      throw new LocationValidationError(
        "HIERARCHY_MISMATCH",
        `District "${district.code}" does not belong to province "${province.code}"`
      )
    }
  }

  let commune = null
  if (rawCommune) {
    if (!COMMUNE_CODE_RE.test(rawCommune)) {
      throw new LocationValidationError(
        "INVALID_COMMUNE_CODE",
        `Invalid commune code "${rawCommune}"`
      )
    }
    commune = await loadCommuneByCode(rawCommune)
    if (!commune) {
      throw new LocationValidationError(
        "INVALID_COMMUNE_CODE",
        `Unknown commune code "${rawCommune}"`
      )
    }
    if (
      !district ||
      commune.districtCode !== district.code ||
      commune.provinceCode !== province.code
    ) {
      throw new LocationValidationError(
        "HIERARCHY_MISMATCH",
        `Commune "${commune.code}" does not belong to district "${rawDistrict}"`
      )
    }
  }

  let coordinates = null
  if (input.coordinates !== undefined && input.coordinates !== null) {
    if (!isValidCoordinates(input.coordinates)) {
      throw new LocationValidationError(
        "INVALID_COORDINATES",
        "Coordinates must be finite latitude (-90..90) and longitude (-180..180)"
      )
    }
    coordinates = {
      lat: Math.round(input.coordinates.lat * 1_000_000) / 1_000_000,
      lng: Math.round(input.coordinates.lng * 1_000_000) / 1_000_000,
    }
  }

  const street = normalizeOptionalText(
    input.street,
    options?.maxStreetLength ?? 160,
    "Street"
  )
  const landmark = normalizeOptionalText(
    input.landmark,
    options?.maxLandmarkLength ?? 120,
    "Landmark"
  )

  const formattedEn = formatStructuredLocationParts(
    {
      street,
      landmark,
      communeNameEn: commune?.nameEn ?? null,
      communeNameKm: commune?.nameKm ?? null,
      districtNameEn: district?.nameEn ?? null,
      districtNameKm: district?.nameKm ?? null,
      provinceNameEn: province.nameEn,
      provinceNameKm: province.nameKm,
    },
    "en"
  )
  const formattedKm = formatStructuredLocationParts(
    {
      street,
      landmark,
      communeNameEn: commune?.nameEn ?? null,
      communeNameKm: commune?.nameKm ?? null,
      districtNameEn: district?.nameEn ?? null,
      districtNameKm: district?.nameKm ?? null,
      provinceNameEn: province.nameEn,
      provinceNameKm: province.nameKm,
    },
    "km"
  )

  return {
    datasetVersion: CAMBODIA_DATASET_VERSION,
    countryCode: "KH",
    provinceCode: province.code,
    provinceNameEn: province.nameEn,
    provinceNameKm: province.nameKm,
    districtCode: district?.code ?? null,
    districtNameEn: district?.nameEn ?? null,
    districtNameKm: district?.nameKm ?? null,
    communeCode: commune?.code ?? null,
    communeNameEn: commune?.nameEn ?? null,
    communeNameKm: commune?.nameKm ?? null,
    street,
    landmark,
    coordinates,
    formattedEn,
    formattedKm,
  }
}

function dedupeSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b))
}

export async function validateDeliveryZoneCoverage(
  coverage: DeliveryZoneCoverage | null | undefined
): Promise<DeliveryZoneCoverage | null> {
  if (!coverage) return null

  const provinceCodes: string[] = []
  for (const raw of coverage.provinceCodes ?? []) {
    if (typeof raw !== "string" || !PROVINCE_CODE_RE.test(raw.trim())) {
      throw new LocationValidationError(
        "INVALID_PROVINCE_CODE",
        `Invalid coverage province code "${String(raw)}"`
      )
    }
    const code = raw.trim()
    if (!getProvinceByCode(code)) {
      throw new LocationValidationError(
        "INVALID_PROVINCE_CODE",
        `Unknown coverage province code "${code}"`
      )
    }
    provinceCodes.push(code)
  }

  const districtCodes: string[] = []
  for (const raw of coverage.districtCodes ?? []) {
    if (typeof raw !== "string" || !DISTRICT_CODE_RE.test(raw.trim())) {
      throw new LocationValidationError(
        "INVALID_DISTRICT_CODE",
        `Invalid coverage district code "${String(raw)}"`
      )
    }
    const code = raw.trim()
    if (!getDistrictByCode(code)) {
      throw new LocationValidationError(
        "INVALID_DISTRICT_CODE",
        `Unknown coverage district code "${code}"`
      )
    }
    districtCodes.push(code)
  }

  const communeCodes: string[] = []
  for (const raw of coverage.communeCodes ?? []) {
    if (typeof raw !== "string" || !COMMUNE_CODE_RE.test(raw.trim())) {
      throw new LocationValidationError(
        "INVALID_COMMUNE_CODE",
        `Invalid coverage commune code "${String(raw)}"`
      )
    }
    const code = raw.trim()
    const commune = await loadCommuneByCode(code)
    if (!commune) {
      throw new LocationValidationError(
        "INVALID_COMMUNE_CODE",
        `Unknown coverage commune code "${code}"`
      )
    }
    communeCodes.push(code)
  }

  const dedupedProvinces = dedupeSorted(provinceCodes)
  const dedupedDistricts = dedupeSorted(districtCodes)
  const dedupedCommunes = dedupeSorted(communeCodes)

  if (
    dedupedProvinces.length === 0 &&
    dedupedDistricts.length === 0 &&
    dedupedCommunes.length === 0
  ) {
    return null
  }

  return {
    provinceCodes: dedupedProvinces,
    districtCodes: dedupedDistricts,
    communeCodes: dedupedCommunes,
  }
}
