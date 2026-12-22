import assert from "node:assert/strict"
import test from "node:test"

import {
  deleteBroadcastDtoSchema,
  updateBroadcastBodySchema,
} from "@hangbong/contracts"

import { mergeAndValidateBroadcastUpdate } from "../../src/modules/broadcasts/pure.js"

const LABEL_A = "11111111-1111-4111-8111-111111111111"
const LABEL_B = "22222222-2222-4222-8222-222222222222"

const baseExisting = {
  title: "Scheduled drop",
  messageText: "Hi {{first_name}}, drop goes live soon.",
  photoUrl: null,
  attachmentObjectKey: null,
  ctaLabel: "Open shop",
  ctaUrl: "https://t.me/roastco_bot",
  audienceMode: "labels",
  includeLabelIds: [LABEL_A, LABEL_B],
  excludeLabelIds: [],
  scheduledAt: new Date("2026-12-25T10:00:00.000Z"),
}

test("updateBroadcastBodySchema rejects empty objects and accepts valid partial updates", () => {
  assert.equal(updateBroadcastBodySchema.safeParse({}).success, false)
  assert.equal(
    updateBroadcastBodySchema.safeParse({
      title: "Updated drop",
      scheduledAt: "2026-12-26T10:00:00.000Z",
    }).success,
    true
  )
  assert.equal(
    updateBroadcastBodySchema.safeParse({
      ctaLabel: null,
      ctaUrl: null,
    }).success,
    true
  )
  assert.equal(
    updateBroadcastBodySchema.safeParse({
      photoUrl: "ftp://example.com/nope.jpg",
    }).success,
    false
  )
  assert.equal(
    deleteBroadcastDtoSchema.safeParse({ id: LABEL_A, deleted: true }).success,
    true
  )
})

test("mergeAndValidateBroadcastUpdate preserves pairs, enforces rules on merged state, and normalizes label sets", () => {
  const now = new Date("2026-12-22T04:00:00.000Z")

  // Reordering identical label IDs does not trigger audience re-snapshot
  const reordered = mergeAndValidateBroadcastUpdate({
    existing: baseExisting,
    patch: { includeLabelIds: [LABEL_B, LABEL_A], title: "Renamed" },
    now,
  })
  assert.equal(reordered.audienceChanged, false)
  assert.equal(reordered.merged.title, "Renamed")
  assert.equal(reordered.merged.ctaLabel, "Open shop")
  assert.equal(reordered.merged.ctaUrl, "https://t.me/roastco_bot")

  // Updating only ctaLabel keeps existing ctaUrl valid
  const labelOnly = mergeAndValidateBroadcastUpdate({
    existing: baseExisting,
    patch: { ctaLabel: "Shop now" },
    now,
  })
  assert.equal(labelOnly.merged.ctaLabel, "Shop now")
  assert.equal(labelOnly.merged.ctaUrl, "https://t.me/roastco_bot")

  // Clearing only one half of CTA pair fails
  assert.throws(
    () =>
      mergeAndValidateBroadcastUpdate({
        existing: baseExisting,
        patch: { ctaLabel: null },
        now,
      }),
    /both be provided together/i
  )

  // Clearing both halves succeeds
  const clearedCta = mergeAndValidateBroadcastUpdate({
    existing: baseExisting,
    patch: { ctaLabel: null, ctaUrl: null },
    now,
  })
  assert.equal(clearedCta.merged.ctaLabel, null)
  assert.equal(clearedCta.merged.ctaUrl, null)

  // Past scheduledAt rejected
  assert.throws(
    () =>
      mergeAndValidateBroadcastUpdate({
        existing: baseExisting,
        patch: { scheduledAt: "2026-12-22T04:00:05.000Z" },
        now,
      }),
    /in the future/i
  )

  // Photo caption limit enforced across merged state
  assert.throws(
    () =>
      mergeAndValidateBroadcastUpdate({
        existing: { ...baseExisting, messageText: "a".repeat(1200) },
        patch: { photoUrl: "https://example.com/banner.jpg" },
        now,
      }),
    /1,000 caption characters/i
  )

  // Changing audienceMode flags audienceChanged and rejects empty labels
  assert.throws(
    () =>
      mergeAndValidateBroadcastUpdate({
        existing: baseExisting,
        patch: { includeLabelIds: [] },
        now,
      }),
    /at least one label/i
  )
  const modeChanged = mergeAndValidateBroadcastUpdate({
    existing: baseExisting,
    patch: { audienceMode: "all_telegram", includeLabelIds: [] },
    now,
  })
  assert.equal(modeChanged.audienceChanged, true)
})
