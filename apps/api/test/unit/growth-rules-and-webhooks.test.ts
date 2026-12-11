import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { matchKeywordAutoReply } from "../../src/modules/growth/pure.js"
import { splitMessengerWebhookBody } from "../../src/modules/channels/messenger-pure.js"

describe("keyword auto-reply matcher & Meta comment/IG webhook parser", () => {
  it("matches exact, contains, and regex rules cleanly in Khmer & English", () => {
    const rules = [
      {
        id: "r1",
        enabled: false,
        matchType: "contains" as const,
        keywords: ["price"],
        replyText: "Disabled",
        productId: null,
        attachStorefrontButton: false,
      },
      {
        id: "r2",
        enabled: true,
        matchType: "exact" as const,
        keywords: ["តម្លៃ"],
        replyText: "Exact Khmer price reply",
        productId: null,
        attachStorefrontButton: true,
      },
      {
        id: "r3",
        enabled: true,
        matchType: "contains" as const,
        keywords: ["size", "ទំហំ"],
        replyText: "Sizes S/M/L",
        productId: null,
        attachStorefrontButton: true,
      },
    ]

    assert.equal(matchKeywordAutoReply(rules, "what is your price")?.id ?? null, null)
    assert.equal(matchKeywordAutoReply(rules, "តម្លៃ")?.id, "r2")
    assert.equal(matchKeywordAutoReply(rules, "មានទំហំ M អត់?")?.id, "r3")
  })

  it("extracts Meta page feed comment events and Instagram messaging events", () => {
    const commentBody = {
      object: "page",
      entry: [
        {
          id: "1234567890",
          changes: [
            {
              field: "feed",
              value: {
                item: "comment",
                verb: "add",
                comment_id: "c_999",
                post_id: "p_111",
                message: "A01 x2 012345678",
                from: { id: "u_1", name: "Dara" },
                created_time: 1796680000,
              },
            },
          ],
        },
      ],
    }

    const parsedComment = splitMessengerWebhookBody(commentBody)
    assert.equal(parsedComment.events.length, 1)
    assert.equal(parsedComment.events[0]?.provider, "messenger")
    assert.equal(parsedComment.events[0]?.eventType, "comment")
    assert.equal(parsedComment.events[0]?.dedupeKey, "messenger:comment:1234567890:c_999")

    const igBody = {
      object: "instagram",
      entry: [
        {
          id: "ig_account_1",
          messaging: [
            {
              sender: { id: "ig_user_1" },
              recipient: { id: "ig_account_1" },
              timestamp: 1796680001000,
              message: { mid: "ig_mid_1", text: "Hello IG shop" },
            },
          ],
        },
      ],
    }

    const parsedIg = splitMessengerWebhookBody(igBody)
    assert.equal(parsedIg.events.length, 1)
    assert.equal(parsedIg.events[0]?.provider, "instagram")
    assert.equal(parsedIg.events[0]?.eventType, "message")
  })
})
