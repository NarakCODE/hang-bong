import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  deriveCustomerLabel,
  normalizeEntryKitBotUsername,
  normalizeQuickReplyShortcut,
  shouldRunBotAutomation,
} from "../../src/modules/inbox/handover-pure.js"

describe("inbox handover helpers", () => {
  it("runs automation when conversation is missing or active", () => {
    assert.equal(shouldRunBotAutomation(null), true)
    assert.equal(
      shouldRunBotAutomation({ automationPausedAt: null }),
      true
    )
    assert.equal(
      shouldRunBotAutomation(
        { automationPausedAt: null },
        { isCommand: false, isAwaitingSlipPhoto: false }
      ),
      true
    )
  })

  it("blocks free-text automation when automationPausedAt is set", () => {
    assert.equal(
      shouldRunBotAutomation({ automationPausedAt: new Date() }),
      false
    )
    assert.equal(
      shouldRunBotAutomation({
        automationPausedAt: "2026-12-02T10:00:00.000Z",
      }),
      false
    )
  })

  it("allows explicit commands and awaiting-slip photos even when paused", () => {
    const paused = { automationPausedAt: "2026-12-02T10:00:00.000Z" }
    assert.equal(shouldRunBotAutomation(paused, { isCommand: true }), true)
    assert.equal(
      shouldRunBotAutomation(paused, { isAwaitingSlipPhoto: true }),
      true
    )
    assert.equal(
      shouldRunBotAutomation(paused, {
        isCommand: false,
        isAwaitingSlipPhoto: false,
      }),
      false
    )
  })

  it("derives customer display labels safely", () => {
    assert.equal(
      deriveCustomerLabel({
        firstName: "Sokha",
        lastName: "Chan",
        telegramUsername: "sokha",
        telegramUserId: 1001,
      }),
      "Sokha Chan"
    )
    assert.equal(
      deriveCustomerLabel({
        firstName: null,
        lastName: null,
        telegramUsername: "@dara_shop",
        telegramUserId: 1002,
      }),
      "@dara_shop"
    )
    assert.equal(
      deriveCustomerLabel({
        firstName: "",
        lastName: null,
        telegramUsername: null,
        telegramUserId: 998877,
      }),
      "Telegram #998877"
    )
    assert.equal(deriveCustomerLabel({}), "Customer")
  })

  it("normalizes quick reply shortcuts and bot usernames", () => {
    assert.equal(normalizeQuickReplyShortcut("  /Shipping_KH "), "shipping_kh")
    assert.equal(normalizeQuickReplyShortcut("///Thanks"), "thanks")
    assert.equal(normalizeEntryKitBotUsername(" @HangBongBot "), "HangBongBot")
    assert.equal(normalizeEntryKitBotUsername("   "), null)
    assert.equal(normalizeEntryKitBotUsername(null), null)
  })
})
