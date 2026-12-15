import assert from "node:assert/strict"
import test from "node:test"
import {
  BUSINESS_TYPES,
  buildPresetBotUiConfig,
  buildPresetUiConfig,
  getBusinessPreset,
  isNewOAuthPasswordSetupRequired,
} from "@hangbong/contracts"

test("BUSINESS_TYPES presets customize storefront and bot config cleanly", () => {
  assert.equal(BUSINESS_TYPES.includes("clothing_fashion"), true)
  assert.equal(BUSINESS_TYPES.includes("digital_goods"), true)

  const clothingBot = buildPresetBotUiConfig("Velvet Shop", "clothing_fashion")
  assert.equal(
    clothingBot.persistentMenu.some((item) => item.action === "keys"),
    false
  )

  const digitalBot = buildPresetBotUiConfig("Key Vault", "digital_goods")
  assert.equal(
    digitalBot.persistentMenu.some((item) => item.action === "keys"),
    false
  )
  assert.equal(
    digitalBot.persistentMenu.some((item) => item.action === "wallet"),
    false
  )
  assert.equal(
    digitalBot.persistentMenu.some((item) => item.action === "transactions"),
    false
  )

  const digitalUi = buildPresetUiConfig("Key Vault", "digital_goods")
  assert.equal(digitalUi.checkoutFields.address, false)
  assert.equal(digitalUi.checkoutFields.phone, false)

  const serviceUi = buildPresetUiConfig("Studio", "services_bookings")
  assert.equal(serviceUi.checkoutFields.address, false)
  assert.equal(serviceUi.checkoutFields.phone, true)
  assert.equal(
    getBusinessPreset("services_bookings").defaultFulfillmentType,
    "service"
  )
})

test("isNewOAuthPasswordSetupRequired only gates new passwordless accounts with zero stores", () => {
  assert.equal(
    isNewOAuthPasswordSetupRequired({ hasPassword: false, storeCount: 0 }),
    true
  )
  assert.equal(
    isNewOAuthPasswordSetupRequired({ hasPassword: true, storeCount: 0 }),
    false
  )
  assert.equal(
    isNewOAuthPasswordSetupRequired({ hasPassword: false, storeCount: 1 }),
    false
  )
})
