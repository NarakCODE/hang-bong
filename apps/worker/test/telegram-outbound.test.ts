import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"
import { DelayedError, UnrecoverableError } from "bullmq"

import { readPrivateMedia, safePrivateMediaKey } from "../src/media.js"
import {
  buildInboxStatusChangedFrame,
  isFinalOutboundFailure,
  redactOutboundSecrets,
  storeInboxChannel,
} from "../src/telegram-outbound-pure.js"

describe("worker telegram outbound inbox helpers", () => {
  it("validates private media keys and reads local private attachments", async () => {
    assert.equal(safePrivateMediaKey("private/inbox/s1/a.jpg"), "private/inbox/s1/a.jpg")
    assert.equal(safePrivateMediaKey("stores/s1/products/a.jpg"), null)
    assert.equal(safePrivateMediaKey("../private/inbox/s1/a.jpg"), null)
    assert.equal(safePrivateMediaKey("/private/inbox/s1/a.jpg"), null)

    const prevCwd = process.cwd()
    const tempDir = await mkdtemp(join(tmpdir(), "hb-worker-media-"))
    try {
      const key = "private/inbox/11111111-1111-4111-8111-111111111111/photo.jpg"
      const fullPath = join(tempDir, "var/media", key)
      await mkdir(dirname(fullPath), { recursive: true })
      await writeFile(fullPath, Buffer.from("secret-photo-bytes"))

      process.chdir(tempDir)
      const bytes = await readPrivateMedia(key)
      assert.deepEqual(bytes, Buffer.from("secret-photo-bytes"))
      assert.equal(await readPrivateMedia("stores/public/a.jpg"), null)
    } finally {
      process.chdir(prevCwd)
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it("detects permanent and final exhausted failures without flagging DelayedError", () => {
    assert.equal(isFinalOutboundFailure(new DelayedError(), 7, 8), false)
    assert.equal(
      isFinalOutboundFailure(new UnrecoverableError("telegram 403"), 0, 8),
      true
    )
    assert.equal(isFinalOutboundFailure(new Error("timeout"), 0, 8), false)
    assert.equal(isFinalOutboundFailure(new Error("timeout"), 6, 8), false)
    assert.equal(isFinalOutboundFailure(new Error("timeout"), 7, 8), true)
  })

  it("redacts Telegram bot secrets and builds status_changed frames", () => {
    const redacted = redactOutboundSecrets(
      "Failed fetching https://api.telegram.org/file/bot123456:ABCdefGHIjklMNOpqr/a.jpg"
    )
    assert.equal(redacted.includes("ABCdefGHIjklMNOpqr"), false)

    const storeId = "11111111-1111-4111-8111-111111111111"
    const convId = "22222222-2222-4222-8222-222222222222"
    const msgId = "33333333-3333-4333-8333-333333333333"
    assert.equal(storeInboxChannel(storeId), `ws:store:${storeId}:inbox`)

    const frame = buildInboxStatusChangedFrame(storeId, convId, {
      id: msgId,
      seq: 5,
      storeId,
      conversationId: convId,
      direction: "outbound",
      type: "text",
      body: "On the way",
      metadata: {},
      senderUserId: "44444444-4444-4444-8444-444444444444",
      providerMessageId: "777",
      deliveryStatus: "sent",
      deliveryError: null,
      attachments: [],
      createdAt: "2026-12-02T10:00:00.000Z",
    })
    assert.deepEqual(frame, {
      type: "inbox.message.status_changed",
      storeId,
      conversationId: convId,
      messageId: msgId,
      deliveryStatus: "sent",
      providerMessageId: "777",
      deliveryError: null,
    })
  })
})
