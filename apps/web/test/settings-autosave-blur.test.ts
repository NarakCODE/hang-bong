import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import {
  areLocationDetailsEqual,
  normalizeLocationDetail,
} from "@/lib/settings-autosave"

const repoRoot = path.resolve(import.meta.dirname, "../../..")

test("normalizeLocationDetail and areLocationDetailsEqual ignore whitespace and null/undefined drift", () => {
  const saved = {
    provinceCode: "12",
    districtCode: "1201",
    communeCode: null,
    street: "Street 240",
    landmark: null,
    coordinates: { lat: 11.5564, lng: 104.9282 },
  }

  assert.equal(
    areLocationDetailsEqual(saved, {
      provinceCode: " 12 ",
      districtCode: "1201",
      communeCode: undefined,
      street: "  Street 240  ",
      landmark: "   ",
      coordinates: { lat: 11.5564001, lng: 104.9282002 },
    }),
    true
  )

  assert.equal(
    areLocationDetailsEqual(saved, {
      ...saved,
      street: "Street 241",
    }),
    false
  )

  assert.equal(
    areLocationDetailsEqual(saved, {
      ...saved,
      coordinates: null,
    }),
    false
  )

  assert.equal(normalizeLocationDetail(null), null)
  assert.equal(normalizeLocationDetail({ provinceCode: "  " }), null)
})

test("settings-workspace-provider guards locationDetail flush against unchanged values", () => {
  const source = fs.readFileSync(
    path.join(
      repoRoot,
      "apps/web/components/dashboard/settings-workspace-provider.tsx"
    ),
    "utf8"
  )
  const locBranch = source.slice(
    source.indexOf('if (overrides && "locationDetail" in overrides)'),
    source.indexOf("const handleFieldKeyDown")
  )
  assert.match(
    locBranch,
    /areLocationDetailsEqual/,
    "flushStoreSave({ locationDetail }) must compare against last-saved locationDetail before firing updateStoreSettings"
  )
})

test("settings/store Street and Coordinates onBlur only commit when dirty", () => {
  const source = fs.readFileSync(
    path.join(
      repoRoot,
      "apps/web/components/dashboard/store-details-sections.tsx"
    ),
    "utf8"
  )
  assert.doesNotMatch(
    source,
    /onBlur=\{\(\) => \{\s*if \(value\?\.provinceCode\) onCommit\(value\)\s*\}\}/,
    "Street onBlur must not unconditionally call onCommit(value) when unchanged"
  )
  assert.match(
    source,
    /if \(committedLat === null && committedLng === null\) return/,
    "Coordinates onBlur must skip commit when both fields remain empty"
  )
  assert.match(
    source,
    /if \(roundedLat === committedLat && roundedLng === committedLng\) return/,
    "Coordinates onBlur must skip commit when coordinates are unchanged"
  )
})
