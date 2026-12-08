import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
  DELIVERY_CUSTOM_PROVIDER_CODE,
  DELIVERY_PROVIDER_PRESETS,
} from "@hangbong/contracts"

import {
  DELIVERY_PROVIDER_LOGO_PATHS,
  getDeliveryProviderLogoUrl,
} from "@/lib/delivery-logos"

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = path.resolve(TEST_DIR, "../public")

test("getDeliveryProviderLogoUrl maps every named preset to an existing PNG asset", () => {
  const namedPresets = DELIVERY_PROVIDER_PRESETS.filter(
    (preset) => preset.code !== DELIVERY_CUSTOM_PROVIDER_CODE
  )

  assert.equal(namedPresets.length, Object.keys(DELIVERY_PROVIDER_LOGO_PATHS).length)

  for (const preset of namedPresets) {
    const url = getDeliveryProviderLogoUrl(preset.code)
    assert.ok(url, `Expected logo asset path for preset ${preset.code}`)
    assert.match(url, /^\/couriers\/[a-z0-9_]+\.png$/)
    const assetPath = path.join(PUBLIC_DIR, url.replace(/^\//, ""))
    assert.ok(fs.existsSync(assetPath), `Missing courier logo file: ${assetPath}`)
  }
})

test("getDeliveryProviderLogoUrl normalizes code casing and returns null for custom or unknown codes", () => {
  assert.equal(
    getDeliveryProviderLogoUrl("  JnT_Express  "),
    "/couriers/jnt_express.png"
  )
  assert.equal(getDeliveryProviderLogoUrl(DELIVERY_CUSTOM_PROVIDER_CODE), null)
  assert.equal(getDeliveryProviderLogoUrl("unknown_courier"), null)
  assert.equal(getDeliveryProviderLogoUrl(""), null)
  assert.equal(getDeliveryProviderLogoUrl(null), null)
  assert.equal(getDeliveryProviderLogoUrl(undefined), null)
})
