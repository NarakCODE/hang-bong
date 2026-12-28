import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { PlannedPostContext } from "@hangbong/db"

import {
  buildReminderMessage,
  buildStoppedMessage,
  plannedPostBlocker,
} from "../src/planned-posts-pure.js"

const now = new Date("2026-12-28T05:00:00Z")
const product = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Silk scarf",
  nameKm: "ក្រមាសូត្រ",
  description: "",
  active: true,
  photoUrl: null,
}
const context: PlannedPostContext = {
  store: { slug: "shop", status: "active", channelId: "@shop" },
  product,
  variants: [
    { title: "Red", priceMinor: 1200, currency: "USD", availableQty: 3 },
  ],
  telegram: {
    connection: { handle: "shop_bot" },
    encryptedToken: "x",
    keyVersion: 1,
  } as unknown as PlannedPostContext["telegram"],
}

describe("planned posts", () => {
  it("finds what stands in the way of a post", () => {
    const check = (
      changes: Partial<PlannedPostContext>,
      network: "telegram" | "facebook" = "telegram",
      scheduledAt = now
    ) =>
      plannedPostBlocker(
        { network, scheduledAt },
        { ...context, ...changes },
        now
      )

    assert.equal(check({}), null)
    assert.equal(
      check({ variants: [{ ...context.variants[0]!, availableQty: 0 }] }),
      "sold_out"
    )
    assert.equal(
      check({ product: { ...product, active: false } }),
      "product_hidden"
    )
    assert.equal(
      check({ store: { ...context.store, status: "suspended" } }),
      "shop_suspended"
    )
    assert.equal(
      check({ store: { ...context.store, channelId: null } }),
      "channel_missing"
    )
    assert.equal(check({ telegram: null }), "bot_missing")
    // A reminder does not need the bot's channel.
    assert.equal(check({ telegram: null }, "facebook"), null)
    assert.equal(
      check({}, "telegram", new Date("2026-12-28T01:59:00Z")),
      "missed"
    )
  })

  it("reminds in the caption's language, with text to copy", () => {
    const input = {
      network: "facebook" as const,
      context,
      shopLink: "https://shop.test/s/shop?product=1",
    }
    const km = buildReminderMessage({ ...input, caption: "ថ្មី <ស្អាត>" })
    assert.match(km.telegramHtml, /ដល់ម៉ោងផុស ក្រមាសូត្រ លើ Facebook/)
    assert.match(
      km.telegramHtml,
      /<pre>ថ្មី &lt;ស្អាត&gt;\n\n\$12\.00\nបញ្ជាទិញនៅទីនេះ៖ https:\/\/shop\.test\/s\/shop\?product=1<\/pre>/
    )
    const en = buildReminderMessage({ ...input, caption: "New in" })
    assert.match(en.telegramHtml, /Time to post on Facebook: Silk scarf/)
    assert.equal(en.title, "Time to post on Facebook · Silk scarf")
  })

  it("says why a post did not go out", () => {
    const message = buildStoppedMessage({
      network: "telegram",
      caption: "New in",
      product,
      problem: "sold_out",
      calendarUrl: "https://shop.test/dashboard/calendar",
    })
    assert.equal(message.title, "Not posted to Telegram · Silk scarf")
    assert.equal(message.body, "The product is sold out.")
    assert.match(message.telegramHtml, /Open the calendar/)
  })
})
