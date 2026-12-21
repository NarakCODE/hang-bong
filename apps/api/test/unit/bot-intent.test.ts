import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  classifyBotIntent,
  FALLBACK_MENU_COOLDOWN_SECONDS,
  fallbackMenuCooldownRedisKey,
  formatDeliverySummaryHtml,
  formatLocationSummaryHtml,
  formatProductMatchesHtml,
  matchProductsForIntent,
  type IntentCatalogProduct,
} from "../../src/bot/intent-pure.js"

const SAMPLE_CATALOG: IntentCatalogProduct[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Iced Khmer Latte",
    nameKm: "ឡាតេខ្មែរទឹកកក",
    fulfillmentType: "physical",
    variants: [
      { id: "v1", title: "Regular", priceMinor: 250, availableQty: 10 },
      { id: "v2", title: "Large", priceMinor: 325, availableQty: 5 },
    ],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Matcha Oat Milk",
    nameKm: "ម៉ាតឆាទឹកដោះគោស្រូវសាលី",
    fulfillmentType: "physical",
    variants: [
      { id: "v3", title: "Standard", priceMinor: 350, availableQty: 0 },
    ],
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    name: "Butter Croissant",
    nameKm: "នំក្រូសង់ប័រ",
    fulfillmentType: "physical",
    variants: [
      { id: "v4", title: "Default", priceMinor: 225, availableQty: 4 },
    ],
  },
]

describe("Telegram bot smart intent router", () => {
  it("skips pure acknowledgements and bare emojis outside support mode", () => {
    for (const msg of ["ok", "Thanks!", "noted", "បាទ", "អរគុណ", "orkun", "👍🙏"]) {
      assert.equal(
        classifyBotIntent({ text: msg, fallbackLocale: "en" }).kind,
        "acknowledgement",
        msg
      )
    }
    assert.equal(
      classifyBotIntent({
        text: "thanks",
        fallbackLocale: "en",
        supportSessionActive: true,
      }).kind,
      "unknown"
    )
  })

  it("classifies EN, Khmer, and Romanized Khmer intents and auto-detects Khmer reply locale", () => {
    assert.deepEqual(
      classifyBotIntent({ text: "Good morning!", fallbackLocale: "en" }),
      { kind: "greeting", locale: "en" }
    )
    assert.deepEqual(
      classifyBotIntent({ text: "soursdey bong", fallbackLocale: "en" }),
      { kind: "greeting", locale: "en" }
    )
    assert.deepEqual(
      classifyBotIntent({ text: "ជម្រាបសួរ", fallbackLocale: "en" }),
      { kind: "greeting", locale: "km" }
    )
    assert.equal(
      classifyBotIntent({ text: "hi, where is my order?", fallbackLocale: "en" }).kind,
      "orders"
    )
    assert.deepEqual(
      classifyBotIntent({ text: "តាមដានការកម្មង់", fallbackLocale: "en" }),
      { kind: "orders", locale: "km" }
    )
    assert.equal(
      classifyBotIntent({ text: "talk to admin please", fallbackLocale: "en" }).kind,
      "support"
    )
    assert.equal(
      classifyBotIntent({ text: "ជួបបុគ្គលិក", fallbackLocale: "en" }).kind,
      "support"
    )
    assert.equal(
      classifyBotIntent({ text: "thlai dik ponman?", fallbackLocale: "en" }).kind,
      "delivery"
    )
    assert.equal(
      classifyBotIntent({ text: "មានដឹកអត់?", fallbackLocale: "en" }).kind,
      "delivery"
    )
    assert.equal(
      classifyBotIntent({ text: "titang nov na", fallbackLocale: "en" }).kind,
      "location"
    )
    assert.equal(
      classifyBotIntent({ text: "ហាងនៅណា?", fallbackLocale: "en" }).kind,
      "location"
    )
    assert.equal(
      classifyBotIntent({ text: "ភាសា", fallbackLocale: "en" }).kind,
      "language"
    )
    assert.equal(
      classifyBotIntent({ text: "show menu", fallbackLocale: "en" }).kind,
      "catalog_browse"
    )
    assert.equal(
      classifyBotIntent({ text: "this shirt is nice", fallbackLocale: "en" }).kind,
      "unknown"
    )
  })

  it("matches high-confidence catalog products and lets nuanced requests fall through", () => {
    const enMatch = classifyBotIntent({
      text: "how much is iced khmer latte?",
      fallbackLocale: "en",
      catalogProducts: SAMPLE_CATALOG,
    })
    assert.equal(enMatch.kind, "product_query")
    if (enMatch.kind === "product_query") {
      assert.equal(enMatch.matches[0]?.id, SAMPLE_CATALOG[0]!.id)
    }

    const kmMatch = classifyBotIntent({
      text: "តម្លៃ នំក្រូសង់ប័រ",
      fallbackLocale: "en",
      catalogProducts: SAMPLE_CATALOG,
    })
    assert.equal(kmMatch.kind, "product_query")
    assert.equal(kmMatch.locale, "km")

    assert.equal(
      matchProductsForIntent(
        "can I get iced khmer latte less sweet tomorrow?",
        SAMPLE_CATALOG
      ).length,
      0
    )

    const html = formatProductMatchesHtml({
      matches: SAMPLE_CATALOG.slice(0, 2),
      currency: "USD",
      locale: "en",
    })
    assert.match(html, /Iced Khmer Latte/)
    assert.match(html, /\$2\.50–\$3\.25/)
    assert.match(html, /View menu/)
    assert.doesNotMatch(html, /Out of stock/)
    assert.doesNotMatch(html, /Matcha/)
  })

  it("formats delivery, location, and cooldown key safely", () => {
    assert.equal(FALLBACK_MENU_COOLDOWN_SECONDS, 300)
    assert.equal(
      fallbackMenuCooldownRedisKey("s1", 42),
      "bot:fallback_cd:s1:42"
    )

    const deliveryHtml = formatDeliverySummaryHtml({
      storeName: "Roast <Co>",
      currency: "USD",
      locale: "en",
      delivery: {
        settings: {
          storeId: "s1",
          pickupEnabled: true,
          pickupInstructions: "Gate <B>",
          fallbackFlatFeeMinor: 150,
          fallbackCurrency: "USD",
          defaultProviderId: null,
          defaultRateId: null,
          quoteVersion: 1,
        },
        providers: [],
        zones: [],
      },
    })
    assert.match(deliveryHtml, /Roast &lt;Co&gt;/)
    assert.match(deliveryHtml, /\$1\.50/)
    assert.match(deliveryHtml, /Gate &lt;B&gt;/)

    const loc = formatLocationSummaryHtml({
      storeName: "Roast & Co",
      location: "BKK1, Phnom Penh",
      locationDetail: null,
      locale: "en",
    })
    assert.match(loc.html, /Roast &amp; Co/)
    assert.match(loc.html, /BKK1, Phnom Penh/)
    assert.equal(loc.mapUrl, null)
  })
})
