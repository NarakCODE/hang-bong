import assert from "node:assert/strict"
import test from "node:test"

import {
  CAMBODIA_DATASET_METADATA,
  CAMBODIA_DATASET_VERSION,
  LocationValidationError,
  clearLocationLazyCache,
  getCachedCommuneByCode,
  getDistrictByCode,
  getDistrictsByProvince,
  getProvinceByCode,
  getProvinces,
  isProvinceCommunesLoaded,
  loadCommuneByCode,
  loadCommunesByDistrict,
  loadCommunesByProvince,
  parseMapsCoordinates,
  resolveDeliveryZoneForLocation,
  validateDeliveryZoneCoverage,
  validateStructuredLocation,
} from "../src/index.js"

test("official dataset metadata, versioning, and string PCode preservation", () => {
  assert.equal(CAMBODIA_DATASET_VERSION, "ncdd-2026.1")
  assert.equal(CAMBODIA_DATASET_METADATA.provinceCount, 25)
  assert.equal(CAMBODIA_DATASET_METADATA.districtCount, 210)
  assert.equal(CAMBODIA_DATASET_METADATA.communeCount, 1652)

  const provinces = getProvinces()
  assert.equal(provinces.length, 25)
  assert.equal(provinces[0]?.code, "01")
  assert.equal(getProvinceByCode("12")?.nameEn, "Phnom Penh")
  assert.equal(getProvinceByCode("1")?.code, undefined)

  const bmcDistricts = getDistrictsByProvince("01")
  assert.ok(bmcDistricts.length > 0)
  assert.equal(bmcDistricts[0]?.code, "0102")
  assert.equal(getDistrictByCode("0102")?.provinceCode, "01")
  assert.equal(getDistrictByCode("102"), null)
})

test("cached and deduplicated lazy commune loading by province", async () => {
  clearLocationLazyCache()
  assert.equal(isProvinceCommunesLoaded("12"), false)
  assert.equal(getCachedCommuneByCode("120101"), null)

  const p1 = loadCommunesByProvince("12")
  const p2 = loadCommunesByProvince("12")
  assert.equal(p1, p2, "Concurrent calls should share the exact in-flight Promise")

  const [res1, res2] = await Promise.all([p1, p2])
  assert.equal(res1, res2)
  assert.ok(res1.length > 50)
  assert.equal(isProvinceCommunesLoaded("12"), true)
  assert.equal(getCachedCommuneByCode("120101")?.nameEn, "Tonle Basak")

  const byDistrict = await loadCommunesByDistrict("1201")
  assert.ok(byDistrict.length > 0)
  assert.ok(byDistrict.every((item) => item.districtCode === "1201"))

  const loadedCommune = await loadCommuneByCode("010201")
  assert.equal(loadedCommune?.provinceCode, "01")
  assert.equal(loadedCommune?.districtCode, "0102")
})

test("server-side hierarchy validation rejects mismatches and stamps versioned snapshots", async () => {
  const valid = await validateStructuredLocation({
    provinceCode: "12",
    districtCode: "1201",
    communeCode: "120101",
    street: "  #12 St 306 ",
    landmark: "Near Aeon 1",
    coordinates: { lat: 11.5471234, lng: 104.9312345 },
  })

  assert.equal(valid.datasetVersion, CAMBODIA_DATASET_VERSION)
  assert.equal(valid.provinceCode, "12")
  assert.equal(valid.districtCode, "1201")
  assert.equal(valid.communeCode, "120101")
  assert.equal(valid.street, "#12 St 306")
  assert.equal(valid.coordinates?.lat, 11.547123)
  assert.match(valid.formattedEn, /Tonle Basak, Chamkar Mon, Phnom Penh/)
  assert.match(valid.formattedKm, /រាជធានីភ្នំពេញ|ភ្នំពេញ/)

  await assert.rejects(
    () =>
      validateStructuredLocation({
        provinceCode: "12",
        districtCode: "1702", // Siem Reap district under Phnom Penh
      }),
    (err: unknown) =>
      err instanceof LocationValidationError && err.code === "HIERARCHY_MISMATCH"
  )

  await assert.rejects(
    () =>
      validateStructuredLocation({
        provinceCode: "12",
        communeCode: "120101", // Missing districtCode
      }),
    (err: unknown) =>
      err instanceof LocationValidationError &&
      err.code === "MISSING_PARENT_DIVISION"
  )

  await assert.rejects(
    () =>
      validateStructuredLocation({
        provinceCode: "12",
        districtCode: "1201",
        communeCode: "120201", // Doun Penh commune under Chamkar Mon district
      }),
    (err: unknown) =>
      err instanceof LocationValidationError && err.code === "HIERARCHY_MISMATCH"
  )

  await assert.rejects(
    () =>
      validateStructuredLocation({
        provinceCode: "12",
        coordinates: { lat: 95, lng: 104.9 },
      }),
    (err: unknown) =>
      err instanceof LocationValidationError && err.code === "INVALID_COORDINATES"
  )
})

test("delivery zone coverage validation and deterministic conflict resolution", async () => {
  const coverage = await validateDeliveryZoneCoverage({
    provinceCodes: ["12", "12"],
    districtCodes: ["1201"],
    communeCodes: ["120101"],
  })
  assert.deepEqual(coverage, {
    provinceCodes: ["12"],
    districtCodes: ["1201"],
    communeCodes: ["120101"],
  })

  await assert.rejects(
    () =>
      validateDeliveryZoneCoverage({
        provinceCodes: ["99"],
        districtCodes: [],
        communeCodes: [],
      }),
    (err: unknown) =>
      err instanceof LocationValidationError &&
      err.code === "INVALID_PROVINCE_CODE"
  )

  const zones = [
    {
      id: "zone-prov",
      sortOrder: 0,
      feeMinor: 250,
      active: true,
      coverage: { provinceCodes: ["12"], districtCodes: [], communeCodes: [] },
    },
    {
      id: "zone-dist-b",
      sortOrder: 2,
      feeMinor: 100,
      active: true,
      coverage: { provinceCodes: [], districtCodes: ["1201"], communeCodes: [] },
    },
    {
      id: "zone-dist-a",
      sortOrder: 1,
      feeMinor: 150,
      active: true,
      coverage: { provinceCodes: [], districtCodes: ["1201"], communeCodes: [] },
    },
    {
      id: "zone-comm",
      sortOrder: 5,
      feeMinor: 100,
      active: true,
      coverage: { provinceCodes: [], districtCodes: [], communeCodes: ["120101"] },
    },
    {
      id: "zone-comm-inactive",
      sortOrder: 0,
      feeMinor: 0,
      active: false,
      coverage: { provinceCodes: [], districtCodes: [], communeCodes: ["120101"] },
    },
  ]

  // Specificity: active commune match beats district & province regardless of sortOrder
  const commWin = resolveDeliveryZoneForLocation(zones, {
    provinceCode: "12",
    districtCode: "1201",
    communeCode: "120101",
  })
  assert.equal(commWin?.zone.id, "zone-comm")
  assert.equal(commWin?.matchLevel, "commune")
  assert.equal(commWin?.specificity, 3)

  // Tie-break at district specificity: lowest sortOrder wins (`zone-dist-a`)
  const distWin = resolveDeliveryZoneForLocation(zones, {
    provinceCode: "12",
    districtCode: "1201",
    communeCode: "120102",
  })
  assert.equal(distWin?.zone.id, "zone-dist-a")
  assert.equal(distWin?.matchLevel, "district")

  // Tie-break on same specificity & sortOrder: lower feeMinor, then id
  const tieZones = [
    {
      id: "b-zone",
      sortOrder: 1,
      feeMinor: 200,
      active: true,
      coverage: { provinceCodes: ["12"], districtCodes: [], communeCodes: [] },
    },
    {
      id: "a-zone",
      sortOrder: 1,
      feeMinor: 200,
      active: true,
      coverage: { provinceCodes: ["12"], districtCodes: [], communeCodes: [] },
    },
  ]
  assert.equal(
    resolveDeliveryZoneForLocation(tieZones, { provinceCode: "12" })?.zone.id,
    "a-zone"
  )
})

test("parseMapsCoordinates parses Google Maps URLs and raw coordinate strings locally", () => {
  assert.deepEqual(
    parseMapsCoordinates("https://www.google.com/maps/@11.5564,104.9282,17z"),
    { lat: 11.5564, lng: 104.9282 }
  )
  assert.deepEqual(
    parseMapsCoordinates("https://maps.google.com/?q=11.547123,104.931234"),
    { lat: 11.547123, lng: 104.931234 }
  )
  assert.deepEqual(parseMapsCoordinates("11.5564, 104.9282"), {
    lat: 11.5564,
    lng: 104.9282,
  })
  assert.equal(parseMapsCoordinates("Phnom Penh"), null)
})
