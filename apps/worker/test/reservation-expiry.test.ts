import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { pruneInboxMessagesInBatches } from "../src/reservation-expiry-pure.js"

describe("worker inbox retention prune batching", () => {
  it("stops early once a batch deletes fewer than batchSize messages", async () => {
    const calls: number[] = []
    const batches = [
      {
        deletedMessages: 5,
        deletedAttachmentKeys: ["private/inbox/s1/a.jpg", "private/inbox/s1/b.jpg"],
      },
      {
        deletedMessages: 2,
        deletedAttachmentKeys: ["private/inbox/s1/b.jpg", "private/inbox/s1/c.jpg"],
      },
    ]

    const result = await pruneInboxMessagesInBatches(
      async ({ batchSize }) => {
        calls.push(batchSize)
        return batches.shift() ?? { deletedMessages: 0, deletedAttachmentKeys: [] }
      },
      { batchSize: 5, maxBatches: 20 }
    )

    assert.deepEqual(calls, [5, 5])
    assert.equal(result.deletedMessages, 7)
    assert.equal(result.batches, 2)
    assert.equal(result.capped, false)
    assert.deepEqual(result.deletedAttachmentKeys, [
      "private/inbox/s1/a.jpg",
      "private/inbox/s1/b.jpg",
      "private/inbox/s1/c.jpg",
    ])
  })

  it("caps execution at maxBatches when backlog remains full", async () => {
    let count = 0
    const result = await pruneInboxMessagesInBatches(
      async ({ batchSize }) => {
        count += 1
        return {
          deletedMessages: batchSize,
          deletedAttachmentKeys: [],
        }
      },
      { batchSize: 100, maxBatches: 3 }
    )

    assert.equal(count, 3)
    assert.equal(result.deletedMessages, 300)
    assert.equal(result.batches, 3)
    assert.equal(result.capped, true)
  })
})
