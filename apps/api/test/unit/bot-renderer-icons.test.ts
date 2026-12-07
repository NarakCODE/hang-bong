import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  BOT_ICON_REGISTRY,
  defaultBotUiConfig,
  stripReplyKeyboardCustomEmojis,
} from "@hangbong/contracts"

import { resolvePersistentActionFromText } from "../../src/bot/i18n.js"
import { persistentKeyboard } from "../../src/bot/renderer.js"

describe("persistentKeyboard native Telegram icons", () => {
  it("attaches registry icon_custom_emoji_id and primary style on catalog, with safe Unicode fallback", () => {
    const config = defaultBotUiConfig("Stylish Collection")
    const withIcons = persistentKeyboard(config, "en").build()
    const flatWithIcons = withIcons.flat() as Array<{
      text: string
      icon_custom_emoji_id?: string
      style?: string
    }>

    const catalogBtn = flatWithIcons[0]
    assert.equal(catalogBtn?.icon_custom_emoji_id, BOT_ICON_REGISTRY.catalog.id)
    assert.equal(catalogBtn?.style, "primary")
    assert.equal(
      resolvePersistentActionFromText(config, catalogBtn?.text ?? ""),
      "catalog"
    )

    for (const btn of flatWithIcons) {
      assert.ok(btn.icon_custom_emoji_id)
      assert.notEqual(resolvePersistentActionFromText(config, btn.text), null)
    }

    const fallback = persistentKeyboard(config, "km", {
      allowCustomEmoji: false,
    }).build()
    const flatFallback = fallback.flat() as Array<{
      text: string
      icon_custom_emoji_id?: string
      style?: string
    }>
    for (const btn of flatFallback) {
      assert.equal(btn.icon_custom_emoji_id, undefined)
      assert.equal(btn.style, undefined)
      assert.notEqual(resolvePersistentActionFromText(config, btn.text), null)
    }

    const stripped = stripReplyKeyboardCustomEmojis({
      keyboard: withIcons as unknown as Array<
        Array<
          Record<string, unknown> & {
            text: string
            icon_custom_emoji_id?: string
            style?: string
          }
        >
      >,
    })
    const strippedCatalog = stripped.keyboard[0]?.[0] as {
      text: string
      icon_custom_emoji_id?: string
      style?: string
    }
    assert.equal(strippedCatalog.icon_custom_emoji_id, undefined)
    assert.equal(strippedCatalog.style, undefined)
    assert.ok(strippedCatalog.text.includes(BOT_ICON_REGISTRY.catalog.fallback))
  })
})
