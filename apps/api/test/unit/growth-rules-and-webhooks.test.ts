import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  KHMER_BUYING_INTENT_PRESETS,
  keywordRuleSchema,
} from "@hangbong/contracts"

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

  it("prioritizes post-scoped rules over store-wide rules and matches Khmer buying presets", () => {
    const rules = [
      {
        id: "store-wide-price",
        enabled: true,
        matchType: "contains" as const,
        keywords: ["price", "តម្លៃ"],
        replyText: "Store-wide price reply",
        productId: null,
        attachStorefrontButton: false,
        externalPostId: null,
      },
      {
        id: "post-specific-price",
        enabled: true,
        matchType: "contains" as const,
        keywords: ["price", "តម្លៃ"],
        replyText: "Promo post price $12!",
        productId: null,
        attachStorefrontButton: true,
        externalPostId: "fb_post_999",
      },
    ]

    // Post-specific rule wins even when listed after store-wide rule
    assert.equal(
      matchKeywordAutoReply(rules, "តម្លៃប៉ុន្មាន?", {
        externalPostId: "fb_post_999",
      })?.id,
      "post-specific-price"
    )
    // Different post falls back to store-wide rule
    assert.equal(
      matchKeywordAutoReply(rules, "តម្លៃប៉ុន្មាន?", {
        externalPostId: "fb_post_other",
      })?.id,
      "store-wide-price"
    )
    // Built-in Khmer presets match Khmer buying intent
    assert.equal(
      matchKeywordAutoReply(KHMER_BUYING_INTENT_PRESETS, "មានស្តុកអត់បង?")?.id,
      "kh-stock-check"
    )
  })

  it("extracts Meta page feed comment events, live_videos comments, and Instagram messaging events", () => {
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
            {
              field: "live_videos",
              value: {
                verb: "add",
                comment_id: "lc_555",
                video_id: "vid_777",
                message: "B02 x1",
                from: { id: "u_2", name: "Sophea" },
                created_time: 1796680005,
              },
            },
            {
              field: "live_videos",
              value: {
                id: "vid_777",
                status: "live",
              },
            },
          ],
        },
      ],
    }

    const parsedComment = splitMessengerWebhookBody(commentBody)
    assert.equal(parsedComment.events.length, 2)
    assert.equal(parsedComment.ignored, 1)
    assert.equal(parsedComment.events[0]?.provider, "messenger")
    assert.equal(parsedComment.events[0]?.eventType, "comment")
    assert.equal(parsedComment.events[0]?.dedupeKey, "messenger:comment:1234567890:c_999")
    assert.equal(parsedComment.events[1]?.eventType, "comment")
    assert.equal(parsedComment.events[1]?.dedupeKey, "messenger:comment:1234567890:lc_555")
    assert.equal(parsedComment.events[1]?.payload.externalPostId, "vid_777")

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

  it("rejects catastrophic-backtracking regex rules to prevent ReDoS", () => {
    const unsafe = keywordRuleSchema.safeParse({
      id: "redos-1",
      enabled: true,
      matchType: "regex",
      keywords: ["(a+)+$"],
      replyText: "hi",
    })
    assert.equal(unsafe.success, false)

    const safe = keywordRuleSchema.safeParse({
      id: "safe-1",
      enabled: true,
      matchType: "regex",
      keywords: ["^A\\d{2}$"],
      replyText: "matched",
    })
    assert.equal(safe.success, true)
    assert.equal(matchKeywordAutoReply([safe.data], "A01")?.id, "safe-1")
  })
})
