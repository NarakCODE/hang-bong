import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  computePreviousDayWindow,
  escapeTelegramHtml,
  formatDailyOpsFailureHtml,
  formatDailyOpsTelegramHtml,
  hasDailyOpsWarnings,
  type DailyOpsSnapshot,
} from "../src/daily-ops-format.js"

function baseSnapshot(overrides: Partial<DailyOpsSnapshot> = {}): DailyOpsSnapshot {
  return {
    batchId: "ca8f9884-dae5-4953-b4f2-e7591bb8c1e5",
    serviceEnv: "production",
    windowLabel: "29-Nov-2026",
    executedAtLabel: "30-Nov-2026 | 12:00 AM",
    timeZone: "Asia/Phnom_Penh",
    orders: {
      paid: 14,
      awaitingVerification: 2,
      pendingPayment: 1,
      expired: 1,
      rejected: 0,
      cancelled: 0,
      other: 0,
    },
    payments: {
      succeededCount: 15,
      failedCount: 0,
      rejectedCount: 0,
      pendingCount: 1,
      settledUsdMinor: 18450,
      settledKhrMinor: 320000,
      stuckTier2Expired: 0,
    },
    queues: {
      telegramFailed: 0,
      khqrFailed: 0,
      reservationFailed: 0,
    },
    ...overrides,
  }
}

describe("daily-ops-format", () => {
  it("computes exact previous calendar day bounds in Asia/Phnom_Penh", () => {
    // 2026-11-30 00:00:00 +07:00 == 2026-11-29T17:00:00.000Z
    const now = new Date("2026-11-29T17:00:00.000Z")
    const win = computePreviousDayWindow(now, "Asia/Phnom_Penh")

    assert.equal(win.start.toISOString(), "2026-11-28T17:00:00.000Z")
    assert.equal(win.end.toISOString(), "2026-11-29T17:00:00.000Z")
    assert.equal(win.windowLabel, "29-Nov-2026")
    assert.equal(win.executedAtLabel, "30-Nov-2026 | 12:00 AM")
  })

  it("detects warnings on stuck Tier-2 payments or failed BullMQ jobs", () => {
    assert.equal(hasDailyOpsWarnings(baseSnapshot()), false)

    assert.equal(
      hasDailyOpsWarnings(
        baseSnapshot({
          payments: {
            ...baseSnapshot().payments,
            stuckTier2Expired: 2,
          },
        })
      ),
      true
    )

    assert.equal(
      hasDailyOpsWarnings(
        baseSnapshot({
          queues: { telegramFailed: 1, khqrFailed: 0, reservationFailed: 0 },
        })
      ),
      true
    )
  })

  it("formats OK and warning Telegram HTML summaries with proper escaping", () => {
    const okHtml = formatDailyOpsTelegramHtml(baseSnapshot())
    assert.match(okHtml, /✅ Summary for 29-Nov-2026/)
    assert.match(okHtml, /batchId=ca8f9884-dae5-4953-b4f2-e7591bb8c1e5/)
    assert.match(okHtml, /\$184\.50/)
    assert.match(okHtml, /320,000៛/)
    assert.match(okHtml, /30-Nov-2026 \| 12:00 AM \(Asia\/Phnom_Penh\)/)

    const warnHtml = formatDailyOpsTelegramHtml(
      baseSnapshot({
        serviceEnv: "staging<test>&1",
        queues: { telegramFailed: 0, khqrFailed: 3, reservationFailed: 0 },
      })
    )
    assert.match(warnHtml, /⚠️ Summary for 29-Nov-2026/)
    assert.match(warnHtml, /staging&lt;test&gt;&amp;1/)
    assert.match(warnHtml, /khqr=3/)
  })

  it("formats failure HTML and escapes HTML characters", () => {
    assert.equal(escapeTelegramHtml("<a&b>"), "&lt;a&amp;b&gt;")
    const errHtml = formatDailyOpsFailureHtml({
      batchId: "batch-1",
      serviceEnv: "production",
      errorName: "Error<DB>",
      executedAtLabel: "30-Nov-2026 | 12:00 AM",
      timeZone: "Asia/Phnom_Penh",
    })
    assert.match(errHtml, /❌ Reconciliation failed \(Error&lt;DB&gt;/)
    assert.match(errHtml, /batchId=batch-1/)
  })
})
