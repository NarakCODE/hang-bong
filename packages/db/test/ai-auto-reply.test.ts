import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  AI_AUTO_REPLY_MODES,
  aiAutoReplyConfigSchema,
  aiAutoReplyModeSchema,
  aiAutoReplyModelOutputSchema,
  defaultAiAutoReplyConfig,
  draftAiReplyResponseSchema,
} from "@hangbong/contracts"

import { stores } from "../src/schema.js"

const TEST_UUID_1 = "11111111-1111-4111-8111-111111111111"

describe("AI auto-reply contracts", () => {
  it("exposes modes, defaults, and validates config constraints", () => {
    assert.deepEqual(AI_AUTO_REPLY_MODES, [
      "on_demand_support",
      "after_hours_only",
      "always_when_unpaused",
    ])
    assert.equal(
      aiAutoReplyModeSchema.parse("after_hours_only"),
      "after_hours_only"
    )
    assert.equal(
      aiAutoReplyModeSchema.parse("on_demand_support"),
      "on_demand_support"
    )
    assert.equal(aiAutoReplyModeSchema.safeParse("off").success, false)

    const defaults = defaultAiAutoReplyConfig()
    assert.deepEqual(defaults, {
      enabled: false,
      mode: "on_demand_support",
      timezone: "Asia/Phnom_Penh",
      activeStartTime: "18:00",
      activeEndTime: "08:00",
      customPolicyNote: "",
      dailyReplyCap: 50,
    })
    assert.deepEqual(aiAutoReplyConfigSchema.parse({}), defaults)

    const valid = aiAutoReplyConfigSchema.parse({
      enabled: true,
      mode: "always_when_unpaused",
      activeStartTime: " 09:30 ",
      activeEndTime: "21:45",
      customPolicyNote: "Free delivery in Phnom Penh over $15",
      dailyReplyCap: 250,
    })
    assert.equal(valid.enabled, true)
    assert.equal(valid.activeStartTime, "09:30")
    assert.equal(valid.dailyReplyCap, 250)

    assert.equal(
      aiAutoReplyConfigSchema.safeParse({ timezone: "UTC" }).success,
      false
    )
    assert.equal(
      aiAutoReplyConfigSchema.safeParse({ activeStartTime: "24:00" }).success,
      false
    )
    assert.equal(
      aiAutoReplyConfigSchema.safeParse({ activeEndTime: "8:00" }).success,
      false
    )
    assert.equal(
      aiAutoReplyConfigSchema.safeParse({ dailyReplyCap: 0 }).success,
      false
    )
    assert.equal(
      aiAutoReplyConfigSchema.safeParse({ dailyReplyCap: 1001 }).success,
      false
    )
    assert.equal(
      aiAutoReplyConfigSchema.safeParse({
        customPolicyNote: "a".repeat(2001),
      }).success,
      false
    )
  })

  it("validates aiAutoReplyModelOutputSchema and draftAiReplyResponseSchema", () => {
    const out = aiAutoReplyModelOutputSchema.parse({
      replyText: " Iced Khmer latte is $2.50 and in stock. ",
      needsHuman: false,
      matchedProductIds: [TEST_UUID_1],
    })
    assert.equal(out.replyText, "Iced Khmer latte is $2.50 and in stock.")
    assert.deepEqual(out.matchedProductIds, [TEST_UUID_1])

    assert.equal(
      aiAutoReplyModelOutputSchema.safeParse({
        replyText: "   ",
        needsHuman: false,
        matchedProductIds: [],
      }).success,
      false
    )
    assert.equal(
      aiAutoReplyModelOutputSchema.safeParse({
        replyText: "x".repeat(2001),
        needsHuman: false,
        matchedProductIds: [],
      }).success,
      false
    )
    assert.equal(
      aiAutoReplyModelOutputSchema.safeParse({
        replyText: "Hi",
        needsHuman: false,
        matchedProductIds: ["not-a-uuid"],
      }).success,
      false
    )
    assert.equal(
      aiAutoReplyModelOutputSchema.safeParse({
        replyText: "Hi",
        needsHuman: false,
        matchedProductIds: new Array(6).fill(TEST_UUID_1),
      }).success,
      false
    )

    const draft = draftAiReplyResponseSchema.parse({
      draftText: "Hello! We have 5 units in stock.",
      needsHuman: true,
      matchedProductIds: [TEST_UUID_1],
    })
    assert.equal(draft.needsHuman, true)
    assert.deepEqual(draft.matchedProductIds, [TEST_UUID_1])
  })
})

describe("store AI auto-reply schema & migration 0002", () => {
  it("exposes aiAutoReplyConfigJson column on stores matching defaultAiAutoReplyConfig", () => {
    assert.ok(stores.aiAutoReplyConfigJson)
    assert.equal(stores.aiAutoReplyConfigJson.name, "ai_auto_reply_config_json")
    assert.deepEqual(
      stores.aiAutoReplyConfigJson.default,
      defaultAiAutoReplyConfig()
    )
  })

  it("registers idempotent 0002_store_ai_auto_reply migration in journal", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0002_store_ai_auto_reply.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }
    const entry = journal.entries.find((e) => e.idx === 2)
    assert.ok(entry)
    assert.equal(entry.tag, "0002_store_ai_auto_reply")

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(
      migrationSql,
      /ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "ai_auto_reply_config_json" jsonb DEFAULT '.*'::jsonb NOT NULL;/
    )
  })
})
