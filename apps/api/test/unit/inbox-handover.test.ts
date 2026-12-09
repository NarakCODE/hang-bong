import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  classifyInboundPrivateMessage,
  deriveCustomerLabel,
  isCustomerBotCommand,
  isReservedInboxSlashCommand,
  normalizeEntryKitBotUsername,
  normalizeQuickReplyShortcut,
  shouldClearAutomationPauseForCustomerTrigger,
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

  it("clears a pause only when the customer sends a bot command or button", () => {
    const paused = {
      automationPausedAt: "2026-12-03T10:00:00.000Z",
      automationPauseExpiresAt: "2026-12-03T10:45:00.000Z",
    }
    const now = new Date("2026-12-03T10:15:00.000Z")
    assert.equal(isCustomerBotCommand("/catalog"), true)
    assert.equal(isCustomerBotCommand("/start@HangBongBot ref"), true)
    assert.equal(isCustomerBotCommand("/Search coffee"), true)
    assert.equal(isCustomerBotCommand("catalog"), false)
    assert.equal(isCustomerBotCommand("/khqr"), false)
    assert.equal(
      shouldClearAutomationPauseForCustomerTrigger({
        conversation: paused,
        text: "/products",
        now,
      }),
      true
    )
    assert.equal(
      shouldClearAutomationPauseForCustomerTrigger({
        conversation: paused,
        text: "🛒 Products",
        isPersistentKeyboardTap: true,
        now,
      }),
      true
    )
    assert.equal(
      shouldClearAutomationPauseForCustomerTrigger({
        conversation: paused,
        isCustomerCallback: true,
        now,
      }),
      true
    )
    assert.equal(
      shouldClearAutomationPauseForCustomerTrigger({
        conversation: paused,
        text: "Do you deliver today?",
        now,
      }),
      false
    )
    assert.equal(
      shouldClearAutomationPauseForCustomerTrigger({
        conversation: { automationPausedAt: null },
        text: "/start",
        now,
      }),
      false
    )
    assert.equal(
      shouldClearAutomationPauseForCustomerTrigger({
        conversation: null,
        text: "/start",
        now,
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

  it("auto-returns to bot automation lazily once automationPauseExpiresAt has passed", () => {
    const pausedAt = new Date("2026-12-03T10:00:00.000Z")
    const expiresAt = new Date("2026-12-03T10:45:00.000Z")

    assert.equal(
      shouldRunBotAutomation(
        { automationPausedAt: pausedAt, automationPauseExpiresAt: expiresAt },
        { now: new Date("2026-12-03T10:44:59.000Z") }
      ),
      false
    )
    assert.equal(
      shouldRunBotAutomation(
        { automationPausedAt: pausedAt, automationPauseExpiresAt: expiresAt },
        { now: new Date("2026-12-03T10:45:00.000Z") }
      ),
      true
    )
    assert.equal(
      shouldRunBotAutomation(
        {
          automationPausedAt: pausedAt.toISOString(),
          automationPauseExpiresAt: expiresAt.toISOString(),
        },
        { now: new Date("2026-12-03T11:00:00.000Z") }
      ),
      true
    )
    assert.equal(
      shouldRunBotAutomation(
        { automationPausedAt: pausedAt, automationPauseExpiresAt: null },
        { now: new Date("2026-12-03T11:00:00.000Z") }
      ),
      false
    )
  })

  it("filters bot UI noise while keeping human-mode and real customer inputs", () => {
    const botModeConv = { automationPausedAt: null, automationPauseExpiresAt: null }
    const humanModeConv = {
      automationPausedAt: "2026-12-03T10:00:00.000Z",
      automationPauseExpiresAt: "2026-12-03T10:45:00.000Z",
    }
    const now = new Date("2026-12-03T10:15:00.000Z")

    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: false,
        text: "/catalog",
        conversation: botModeConv,
        now,
      }),
      { shouldRecord: false, reason: "slash_command", automationAllowed: true }
    )

    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: false,
        text: "🛒 Products",
        isPersistentKeyboardTap: true,
        conversation: botModeConv,
        now,
      }),
      {
        shouldRecord: false,
        reason: "persistent_keyboard",
        automationAllowed: true,
      }
    )

    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: false,
        text: "coffee",
        awaitingSearch: true,
        conversation: botModeConv,
        now,
      }),
      {
        shouldRecord: false,
        reason: "awaiting_search",
        automationAllowed: true,
      }
    )

    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: false,
        text: "25",
        awaitingTopupAmount: true,
        conversation: botModeConv,
        now,
      }),
      {
        shouldRecord: false,
        reason: "awaiting_topup_amount",
        automationAllowed: true,
      }
    )

    // In human handover mode, awaitingSearch / awaitingTopupAmount text is recorded for staff
    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: false,
        text: "25",
        awaitingSearch: true,
        awaitingTopupAmount: true,
        conversation: humanModeConv,
        now,
      }),
      { shouldRecord: true, reason: null, automationAllowed: false }
    )

    // Normal customer message and photo slip are recorded
    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: false,
        text: "Do you deliver today?",
        conversation: botModeConv,
        now,
      }),
      { shouldRecord: true, reason: null, automationAllowed: true }
    )
    assert.deepEqual(
      classifyInboundPrivateMessage({
        hasPhoto: true,
        text: null,
        awaitingSearch: true,
        conversation: botModeConv,
        now,
      }),
      { shouldRecord: true, reason: null, automationAllowed: true }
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
    assert.equal(isReservedInboxSlashCommand("/KHQR"), true)
    assert.equal(isReservedInboxSlashCommand("item"), true)
    assert.equal(isReservedInboxSlashCommand("order"), true)
    assert.equal(isReservedInboxSlashCommand("km"), true)
    assert.equal(isReservedInboxSlashCommand("en"), true)
    assert.equal(isReservedInboxSlashCommand("shipping"), false)
    assert.equal(normalizeEntryKitBotUsername(" @HangBongBot "), "HangBongBot")
    assert.equal(normalizeEntryKitBotUsername("   "), null)
    assert.equal(normalizeEntryKitBotUsername(null), null)
  })
})
