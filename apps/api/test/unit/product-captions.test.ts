import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildChannelProductCard,
  CAPTION_MAX_LENGTH,
  type CaptionOptions,
} from "@hangbong/contracts"

import {
  buildCaptionPrompt,
  captionProblem,
  parseCaptions,
  type CaptionProductFacts,
} from "../../src/modules/captions/pure.js"

const facts: CaptionProductFacts = {
  shopName: "Roast & Co.",
  name: "House roast 250g",
  nameKm: "កាហ្វេលីង",
  category: "Beans",
  description: "Roasted in 2 batches a week.",
  options: [],
}
const options = (patch: Partial<CaptionOptions> = {}): CaptionOptions => ({
  goal: "new_arrival",
  language: "km",
  tone: "friendly",
  note: "",
  ...patch,
})

describe("AI caption checks", () => {
  it("accepts facts from the product and rejects invented ones", () => {
    const check = (caption: string, patch?: Partial<CaptionOptions>) =>
      captionProblem(caption, facts, options(patch))
    assert.equal(check("កាហ្វេលីង 250g មកដល់ហើយ"), null)
    assert.equal(check("កាហ្វេលីង ២៥០ ក្រាម មកដល់ហើយ 1️⃣"), null)
    assert.equal(check("កាហ្វេលីង បញ្ចុះ 30%"), "number")
    assert.equal(check("កាហ្វេលីង ៣០ កញ្ចប់"), "number")
    assert.equal(check("កាហ្វេលីង $2"), "money")
    assert.equal(check("កាហ្វេ ២ ដុល្លារ"), "money")
    assert.equal(check("កាហ្វេ $5", { note: "Now $5" }), null)
    assert.equal(check("កាហ្វេ $4", { note: "Now $5" }), "number")
    assert.equal(check("កាហ្វេ https://x.test"), "link")
    assert.equal(check("ក".repeat(CAPTION_MAX_LENGTH + 1)), "length")
  })

  it("requires the language that was asked for", () => {
    assert.equal(captionProblem("Fresh beans", facts, options()), "language")
    assert.equal(
      captionProblem("កាហ្វេ", facts, options({ language: "en" })),
      "language"
    )
    assert.equal(
      captionProblem("កាហ្វេ", facts, options({ language: "both" })),
      "language"
    )
    assert.equal(
      captionProblem(
        "កាហ្វេ\n\nFresh beans",
        facts,
        options({ language: "both" })
      ),
      null
    )
  })

  it("keeps only usable, different captions", () => {
    const raw = JSON.stringify({
      captions: [" កាហ្វេ ", "កាហ្វេ", "កាហ្វេ 99", "កាហ្វេថ្មី"],
    })
    assert.deepEqual(parseCaptions(raw, facts, options()), [
      "កាហ្វេ",
      "កាហ្វេថ្មី",
    ])
    assert.deepEqual(parseCaptions("not json", facts, options()), [])
  })

  it("sends the seller's note but never a price", () => {
    const prompt = buildCaptionPrompt(facts, options({ note: "Buy 2 get 1" }))
    assert.match(prompt, /Buy 2 get 1/)
    assert.doesNotMatch(prompt, /price/i)
  })
})

describe("channel posts with a caption", () => {
  const card = (caption: string, title = "One") =>
    buildChannelProductCard({
      botUsername: "shop_bot",
      productId: "11111111-1111-4111-8111-111111111111",
      name: "Bag",
      description: "Default text",
      caption,
      active: true,
      variants: [1, 2].map(() => ({
        title,
        priceMinor: 100,
        currency: "USD" as const,
        availableQty: 9,
      })),
    }).captionHtml

  it("shows the caption in place of the product text, escaped", () => {
    assert.equal(
      card("Soft <3 & warm"),
      "Soft &lt;3 &amp; warm\n\n<i>Options: One, One</i>\n<b>$1.00</b> · ✅ 18 in stock"
    )
  })

  it("never cuts the caption or passes Telegram's limit", () => {
    const caption = "&".repeat(CAPTION_MAX_LENGTH)
    const html = card(caption, "x".repeat(300))
    const shown = html
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
    assert.ok(shown.startsWith(caption))
    assert.ok(shown.length <= 1024)
    assert.doesNotMatch(html, /Options/)
  })
})
