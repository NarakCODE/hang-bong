import { importProvinceCommunes } from "./data/communes/index.js"
import { DISTRICTS } from "./data/districts.js"
import { PROVINCES } from "./data/provinces.js"
import {
  COMMUNE_CODE_RE,
  DISTRICT_CODE_RE,
  PROVINCE_CODE_RE,
  type CommuneDivision,
  type DistrictDivision,
  type ProvinceDivision,
} from "./types.js"

const PROVINCE_BY_CODE = new Map<string, ProvinceDivision>(
  PROVINCES.map((item) => [item.code, item])
)

const DISTRICT_BY_CODE = new Map<string, DistrictDivision>(
  DISTRICTS.map((item) => [item.code, item])
)

const DISTRICTS_BY_PROVINCE = new Map<string, readonly DistrictDivision[]>()
for (const province of PROVINCES) {
  DISTRICTS_BY_PROVINCE.set(
    province.code,
    DISTRICTS.filter((d) => d.provinceCode === province.code)
  )
}

const communeByProvinceCache = new Map<string, readonly CommuneDivision[]>()
const communeByCodeCache = new Map<string, CommuneDivision>()
const inFlightByProvince = new Map<string, Promise<readonly CommuneDivision[]>>()

export function getProvinces(): readonly ProvinceDivision[] {
  return PROVINCES
}

export function getProvinceByCode(
  provinceCode: string | null | undefined
): ProvinceDivision | null {
  if (typeof provinceCode !== "string") return null
  const code = provinceCode.trim()
  if (!PROVINCE_CODE_RE.test(code)) return null
  return PROVINCE_BY_CODE.get(code) ?? null
}

export function getDistrictByCode(
  districtCode: string | null | undefined
): DistrictDivision | null {
  if (typeof districtCode !== "string") return null
  const code = districtCode.trim()
  if (!DISTRICT_CODE_RE.test(code)) return null
  return DISTRICT_BY_CODE.get(code) ?? null
}

export function getDistrictsByProvince(
  provinceCode: string | null | undefined
): readonly DistrictDivision[] {
  if (typeof provinceCode !== "string") return []
  const code = provinceCode.trim()
  if (!PROVINCE_CODE_RE.test(code)) return []
  return DISTRICTS_BY_PROVINCE.get(code) ?? []
}

export function getCachedCommunesByProvince(
  provinceCode: string | null | undefined
): readonly CommuneDivision[] | null {
  if (typeof provinceCode !== "string") return null
  return communeByProvinceCache.get(provinceCode.trim()) ?? null
}

export function getCachedCommuneByCode(
  communeCode: string | null | undefined
): CommuneDivision | null {
  if (typeof communeCode !== "string") return null
  return communeByCodeCache.get(communeCode.trim()) ?? null
}

export function isProvinceCommunesLoaded(provinceCode: string): boolean {
  return communeByProvinceCache.has(provinceCode.trim())
}

/**
 * Loads communes for a province with in-memory caching and concurrent request deduplication.
 * Uses local static chunk imports with zero external network requests.
 */
export function loadCommunesByProvince(
  provinceCode: string | null | undefined
): Promise<readonly CommuneDivision[]> {
  if (typeof provinceCode !== "string") return Promise.resolve([])
  const code = provinceCode.trim()
  if (!PROVINCE_CODE_RE.test(code) || !PROVINCE_BY_CODE.has(code)) {
    return Promise.resolve([])
  }

  const cached = communeByProvinceCache.get(code)
  if (cached) return Promise.resolve(cached)

  const existing = inFlightByProvince.get(code)
  if (existing) return existing

  const pending = importProvinceCommunes(code)
    .then((items) => {
      communeByProvinceCache.set(code, items)
      for (const commune of items) {
        communeByCodeCache.set(commune.code, commune)
      }
      return items
    })
    .finally(() => {
      inFlightByProvince.delete(code)
    })

  inFlightByProvince.set(code, pending)
  return pending
}

export async function loadCommunesByDistrict(
  districtCode: string | null | undefined
): Promise<readonly CommuneDivision[]> {
  const district = getDistrictByCode(districtCode)
  if (!district) return []
  const communes = await loadCommunesByProvince(district.provinceCode)
  return communes.filter((item) => item.districtCode === district.code)
}

export async function loadCommuneByCode(
  communeCode: string | null | undefined
): Promise<CommuneDivision | null> {
  if (typeof communeCode !== "string") return null
  const code = communeCode.trim()
  if (!COMMUNE_CODE_RE.test(code)) return null

  const cached = communeByCodeCache.get(code)
  if (cached) return cached

  const provinceCode = code.slice(0, 2)
  await loadCommunesByProvince(provinceCode)
  return communeByCodeCache.get(code) ?? null
}

export function clearLocationLazyCache(): void {
  communeByProvinceCache.clear()
  communeByCodeCache.clear()
  inFlightByProvince.clear()
}

export function searchDivisions<
  T extends { readonly code: string; readonly nameEn: string; readonly nameKm: string },
>(items: readonly T[], query: string): readonly T[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return items
  return items.filter(
    (item) =>
      item.nameEn.toLowerCase().includes(normalized) ||
      item.nameKm.toLowerCase().includes(normalized) ||
      item.code.includes(normalized)
  )
}
