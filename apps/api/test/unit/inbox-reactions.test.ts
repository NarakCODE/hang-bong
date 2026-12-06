import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  mergeMessageReactionsMetadata,
  readMessageReactions,
  setMessageReactionBodySchema,
} from "@hangbong/contracts"

import { extractTelegramEmojiReactions } from "../../src/bot/handlers-pure.js"

describe("inbox emoji reactions", () => {
  it("extracts deduplicated Telegram emoji reactions and ignores custom/paid entries", () => {
    const emojis = extractTelegramEmojiReactions([
      { type: "emoji", emoji: "👍" },
      { type: "emoji", emoji: " 👍 " },
      { type: "custom_emoji", emoji: undefined },
      { type: "paid" },
      { type: "emoji", emoji: "❤" },
    ])
    assert.deepEqual(emojis, ["👍", "❤"])
  })

  it("merges reactions per actor without overwriting the other party", () => {
    const withCustomer = mergeMessageReactionsMetadata(
      { ai: { senderType: "ai" } },
      "customer",
      ["❤"],
      "2026-12-06T10:00:00.000Z"
    )
    const withBoth = mergeMessageReactionsMetadata(
      withCustomer,
      "staff",
      ["👍"],
      "2026-12-06T10:01:00.000Z"
    )

    assert.deepEqual(withBoth.ai, { senderType: "ai" })
    assert.deepEqual(readMessageReactions(withBoth), [
      { emoji: "❤", actor: "customer", reactedAt: "2026-12-06T10:00:00.000Z" },
      { emoji: "👍", actor: "staff", reactedAt: "2026-12-06T10:01:00.000Z" },
    ])

    const clearedStaff = mergeMessageReactionsMetadata(withBoth, "staff", [])
    assert.deepEqual(readMessageReactions(clearedStaff), [
      { emoji: "❤", actor: "customer", reactedAt: "2026-12-06T10:00:00.000Z" },
    ])
    assert.equal(setMessageReactionBodySchema.safeParse({ emoji: null }).success, true)
  })
})
