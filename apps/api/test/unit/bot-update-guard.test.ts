import assert from "node:assert/strict"
import test from "node:test"
import type { Update } from "grammy/types"

import {
  classifyTelegramUpdate,
  decideBacklogAction,
} from "../../src/bot/update-guard-pure.js"

const baseChat = { id: 42, type: "private" as const, first_name: "Sok" }

test("classifyTelegramUpdate separates live commands, queued backlog, and photo slips", () => {
  const nowSec = 1_700_000_200

  const textMsg = classifyTelegramUpdate(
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
  assert.equal(textMsg.kind, "message")
  assert.equal(textMsg.ageSec, 12)
  assert.equal(decideBacklogAction(textMsg), "debounce")

  const longOutageMsg = classifyTelegramUpdate(
    {
      update_id: 2,
      message: {
        message_id: 11,
        date: nowSec - 180,
        chat: baseChat,
        text: "👛 Wallet",
      },
    } as Update,
    nowSec
  )
  assert.equal(decideBacklogAction(longOutageMsg), "debounce")

  const liveMsg = classifyTelegramUpdate(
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
  assert.equal(decideBacklogAction(liveMsg), "process")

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
