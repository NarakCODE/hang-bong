import assert from "node:assert/strict"
import test from "node:test"
import type { Update } from "grammy/types"

import {
  classifyTelegramUpdate,
  createWebhookUpdateGuard,
  decideBacklogAction,
} from "../../src/bot/update-guard-pure.js"

const baseChat = { id: 42, type: "private" as const, first_name: "Sok" }

test("classifyTelegramUpdate separates commands, human messages, and photo slips", () => {
  const nowSec = 1_700_000_200

  const staleCommand = classifyTelegramUpdate(
    {
      update_id: 1,
      message: {
        message_id: 10,
        date: nowSec - 12,
        chat: baseChat,
        text: "/catalog",
      },
    } as Update,
    nowSec
  )
  assert.equal(staleCommand.kind, "command")
  assert.equal(staleCommand.ageSec, 12)
  assert.equal(decideBacklogAction(staleCommand), "debounce")

  const staleHumanText = classifyTelegramUpdate(
    {
      update_id: 2,
      message: {
        message_id: 11,
        date: nowSec - 180,
        chat: baseChat,
        text: "Hello, I sent a message earlier",
      },
    } as Update,
    nowSec
  )
  assert.equal(staleHumanText.kind, "message")
  assert.equal(decideBacklogAction(staleHumanText), "process")

  const liveCommand = classifyTelegramUpdate(
    {
      update_id: 3,
      message: {
        message_id: 12,
        date: nowSec - 1,
        chat: baseChat,
        text: "/catalog",
      },
    } as Update,
    nowSec
  )
  assert.equal(liveCommand.kind, "command")
  assert.equal(decideBacklogAction(liveCommand), "process")

  const oldSlip = classifyTelegramUpdate(
    {
      update_id: 4,
      message: {
        message_id: 13,
        date: nowSec - 300,
        chat: baseChat,
        photo: [
          {
            file_id: "slip-1",
            file_unique_id: "u1",
            width: 100,
            height: 100,
          },
        ],
      },
    } as Update,
    nowSec
  )
  assert.equal(oldSlip.kind, "photo_slip")
  assert.equal(decideBacklogAction(oldSlip), "process")
})

test("guardUpdate keeps exact tgupd dedupe while never dropping out-of-order or multi-bubble human texts", async () => {
  const nowSec = 1_700_000_200
  const seen = new Set<string>()
  const latestByChat = new Map<string, number>()
  const flushed: number[] = []

  const guardUpdate = createWebhookUpdateGuard({
    markFirstSeenUpdate: async (storeId, updateId) => {
      const key = `${storeId}:${updateId}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    },
    recordLatestUpdateId: async (storeId, chatId, updateId) => {
      const key = `${storeId}:${chatId}`
      const prev = latestByChat.get(key) ?? 0
      if (updateId > prev) {
        latestByChat.set(key, updateId)
        return true
      }
      return false
    },
    debounceMs: 25,
    nowSec: () => nowSec,
  })

  // Out-of-order concurrent non-command human bubbles (update 102 arrives before 101)
  const d102 = await guardUpdate({
    storeId: "s1",
    update: {
      update_id: 102,
      message: {
        message_id: 102,
        date: nowSec - 15,
        chat: baseChat,
        text: "Can you check order #45?",
      },
    } as Update,
    onDebouncedUpdate: (u) => flushed.push(u.update_id),
  })
  const d101 = await guardUpdate({
    storeId: "s1",
    update: {
      update_id: 101,
      message: {
        message_id: 101,
        date: nowSec - 15,
        chat: baseChat,
        text: "Hi there",
      },
    } as Update,
    onDebouncedUpdate: (u) => flushed.push(u.update_id),
  })

  assert.equal(d102, "handled_immediately")
  assert.equal(d101, "handled_immediately")

  // Exact tgupd retry for 101 is still deduplicated
  const d101Retry = await guardUpdate({
    storeId: "s1",
    update: {
      update_id: 101,
      message: {
        message_id: 101,
        date: nowSec - 15,
        chat: baseChat,
        text: "Hi there",
      },
    } as Update,
    onDebouncedUpdate: (u) => flushed.push(u.update_id),
  })
  assert.equal(d101Retry, "skip_duplicate")

  // Backlog commands still debounce to latest command only
  const cmd201 = await guardUpdate({
    storeId: "s1",
    update: {
      update_id: 201,
      message: {
        message_id: 201,
        date: nowSec - 20,
        chat: baseChat,
        text: "/catalog",
      },
    } as Update,
    onDebouncedUpdate: (u) => flushed.push(u.update_id),
  })
  const cmd202 = await guardUpdate({
    storeId: "s1",
    update: {
      update_id: 202,
      message: {
        message_id: 202,
        date: nowSec - 18,
        chat: baseChat,
        text: "/orders",
      },
    } as Update,
    onDebouncedUpdate: (u) => flushed.push(u.update_id),
  })
  // Older command arriving out-of-order after 202 is skipped
  const cmd200 = await guardUpdate({
    storeId: "s1",
    update: {
      update_id: 200,
      message: {
        message_id: 200,
        date: nowSec - 25,
        chat: baseChat,
        text: "/start",
      },
    } as Update,
    onDebouncedUpdate: (u) => flushed.push(u.update_id),
  })

  assert.equal(cmd201, "queued_debounce")
  assert.equal(cmd202, "queued_debounce")
  assert.equal(cmd200, "skip_duplicate")

  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.deepEqual(flushed, [202])
})
