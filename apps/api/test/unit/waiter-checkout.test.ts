import assert from "node:assert/strict"
import { describe, it } from "node:test"
import sharp from "sharp"

import {
  botUiConfigSchema,
  resolveEffectiveCheckoutFlowMode,
  resolveReviewConfig,
} from "@hangbong/contracts"

import {
  buildCartCollageCacheKey,
  renderCartCollage,
} from "../../src/bot/cart-collage.js"
import {
  classifyCartFulfillment,
  composeWaiterHandoffMessage,
  formatWaiterCartSummaryHtml,
  isGreetingTriggerText,
  matchFirstUpsellRule,
  normalizePhoneInput,
  renderedTelegramHtmlLength,
} from "../../src/bot/waiter-pure.js"
import { buildOrderStatusAlertMessage } from "../../src/modules/orders/status-alerts-pure.js"

const CAT_PARENT = "00000000-0000-4000-8000-000000000001"
const CAT_SUB = "00000000-0000-4000-8000-000000000002"
const PROD_BURGER = "00000000-0000-4000-8000-000000000010"
const PROD_FRIES = "00000000-0000-4000-8000-000000000011"
const VAR_BURGER = "00000000-0000-4000-8000-000000000020"
const VAR_FRIES = "00000000-0000-4000-8000-000000000021"

describe("Chat Waiter pure flow & alerts", () => {
  it("detects EN/KM greetings without swallowing real questions", () => {
    assert.equal(isGreetingTriggerText("Hi"), true)
    assert.equal(isGreetingTriggerText("សួស្តី"), true)
    assert.equal(isGreetingTriggerText("Do you have spicy burgers?"), false)
  })

  it("classifies digital, service, and physical carts and validates phones", () => {
    assert.equal(
      classifyCartFulfillment([{ fulfillmentType: "digital_key" }]),
      "digital_only"
    )
    assert.equal(
      classifyCartFulfillment([{ fulfillmentType: "service" }]),
      "service_only"
    )
    assert.equal(
      classifyCartFulfillment([
        { fulfillmentType: "digital_key" },
        { fulfillmentType: "physical" },
      ]),
      "physical"
    )
    assert.equal(normalizePhoneInput("012 345 678"), "012 345 678")
    assert.equal(normalizePhoneInput("123"), null)
  })

  it("matches at most 1 active in-stock upsell rule via parent category and skips duplicates", () => {
    const products = [
      {
        id: PROD_BURGER,
        categoryId: CAT_SUB,
        name: "Smash Burger",
        nameKm: "បឺហ្គឺ",
        fulfillmentType: "physical" as const,
        variants: [{ id: VAR_BURGER, title: "Double", priceMinor: 650, availableQty: 10 }],
      },
      {
        id: PROD_FRIES,
        categoryId: null,
        name: "Truffle Fries",
        nameKm: "ដំឡូងបំពង",
        fulfillmentType: "physical" as const,
        variants: [{ id: VAR_FRIES, title: "Regular", priceMinor: 350, availableQty: 5 }],
      },
    ]
    const categories = [
      { id: CAT_PARENT, parentId: null },
      { id: CAT_SUB, parentId: CAT_PARENT },
    ]
    const rules = [
      {
        id: "r1",
        active: true,
        triggerType: "category" as const,
        triggerIds: [CAT_PARENT],
        offerVariantId: VAR_FRIES,
      },
    ]
    const cartLine = {
      variantId: VAR_BURGER,
      productId: PROD_BURGER,
      categoryId: CAT_SUB,
      name: "Smash Burger",
      nameKm: "បឺហ្គឺ",
      variantTitle: "Double",
      fulfillmentType: "physical" as const,
      qty: 1,
      unitPriceMinor: 650,
      lineTotalMinor: 650,
    }
    const matched = matchFirstUpsellRule({
      rules,
      cartLines: [cartLine],
      products,
      categories,
    })
    assert.equal(matched?.variant.id, VAR_FRIES)

    const skipped = matchFirstUpsellRule({
      rules,
      cartLines: [
        cartLine,
        {
          ...cartLine,
          variantId: VAR_FRIES,
          productId: PROD_FRIES,
          categoryId: null,
        },
      ],
      products,
      categories,
    })
    assert.equal(skipped, null)
  })

  it("formats tailored EN/KM status alerts and resolves checkout/review defaults", () => {
    const pickupAlert = buildOrderStatusAlertMessage({
      orderNumber: "HB-001048",
      status: "ready_for_pickup",
      fulfillmentMode: "pickup",
      storeName: "Phnom Burger",
      locale: "en",
    })
    assert.match(pickupAlert, /Ready for pickup/i)
    const kmShipped = buildOrderStatusAlertMessage({
      orderNumber: "HB-001048",
      status: "shipped",
      fulfillmentMode: "delivery",
      storeName: "Phnom Burger",
      trackingNumber: "JT12345",
      locale: "km",
    })
    assert.match(kmShipped, /JT12345/)

    assert.equal(resolveEffectiveCheckoutFlowMode({}), "mini_app")
    assert.equal(
      resolveEffectiveCheckoutFlowMode({ checkoutFlowMode: "chat_waiter" }),
      "chat_waiter"
    )
    const review = resolveReviewConfig({
      googleMapsReviewUrl: "https://g.page/r/test/review",
      reviewPromptDelayMinutes: 45,
      reviewCooldownDays: 14,
    })
    assert.equal(review.delayMinutes, 45)
    assert.equal(review.cooldownDays, 14)
    assert.equal(
      botUiConfigSchema.safeParse({
        language: "both",
        welcomeText: "Hi",
        inputPlaceholder: "Message",
        persistentMenu: [{ label: "View Menu", action: "miniapp", span: "full" }],
        catalogPageSize: 10,
        commands: [{ command: "start", description: "Start" }],
        menuButtonText: "Menu",
        checkoutFlowMode: "chat_waiter",
        googleMapsReviewUrl: "https://g.page/r/test/review",
      }).success,
      true
    )
  })

  it("composes single unified handoff message and renders multi-item cart collages", async () => {
    const fulfillmentMsg = composeWaiterHandoffMessage({
      stage: "fulfillment_mode",
      cartSummaryHtml: "<b>🛒 Your Cart</b>",
      stepTextHtml: "<b>🛵 Delivery or Pickup?</b>",
      hasPhoto: true,
    })
    assert.equal(fulfillmentMsg.kind, "photo")
    assert.match(fulfillmentMsg.text, /Your Cart/)
    assert.match(fulfillmentMsg.text, /Delivery or Pickup/)

    const paymentLockMsg = composeWaiterHandoffMessage({
      stage: "payment_lock",
      cartSummaryHtml: "<b>🛒 Your Cart</b>",
      stepTextHtml: "<b>🔒 Order Summary</b>",
      hasPhoto: true,
    })
    assert.equal(paymentLockMsg.kind, "photo")
    assert.doesNotMatch(paymentLockMsg.text, /Your Cart/)
    assert.match(paymentLockMsg.text, /Order Summary/)

    const longLines = Array.from({ length: 12 }, (_, idx) => ({
      variantId: `00000000-0000-4000-8000-0000000001${String(idx).padStart(2, "0")}`,
      productId: `00000000-0000-4000-8000-0000000002${String(idx).padStart(2, "0")}`,
      categoryId: null,
      name: `Beauty Gift Sets & Combo Bundles Limited Edition Collection #${idx + 1}`,
      nameKm: "",
      variantTitle: `Deluxe Skincare Travel Kit Variant ${idx + 1}`,
      fulfillmentType: "physical" as const,
      qty: 2,
      unitPriceMinor: 2500,
      lineTotalMinor: 5000,
    }))
    const fullCartHtml = formatWaiterCartSummaryHtml({
      storeName: "Stylish Shop",
      lines: longLines,
      subtotalMinor: 60000,
      currency: "USD",
      locale: "en",
    })
    const compactCartHtml = formatWaiterCartSummaryHtml({
      storeName: "Stylish Shop",
      lines: longLines,
      subtotalMinor: 60000,
      currency: "USD",
      locale: "en",
      compact: { maxItems: 5, maxTitleChars: 64 },
    })
    assert.ok(renderedTelegramHtmlLength(fullCartHtml) > 1024)
    assert.ok(renderedTelegramHtmlLength(compactCartHtml) < 1024)
    const compactPhotoMsg = composeWaiterHandoffMessage({
      stage: "fulfillment_mode",
      cartSummaryHtml: fullCartHtml,
      compactCartSummaryHtml: compactCartHtml,
      stepTextHtml: "<b>🛵 Delivery or Pickup?</b>",
      hasPhoto: true,
    })
    assert.equal(compactPhotoMsg.kind, "photo")
    assert.match(compactPhotoMsg.text, /7 more items/)

    const longFallback = composeWaiterHandoffMessage({
      stage: "fulfillment_mode",
      cartSummaryHtml: "x".repeat(1025),
      stepTextHtml: "<b>🛵 Delivery or Pickup?</b>",
      hasPhoto: true,
    })
    assert.equal(longFallback.kind, "text")

    assert.equal(
      renderedTelegramHtmlLength("<b>Hello &amp; Hi</b>"),
      "Hello & Hi".length
    )
    assert.equal(
      buildCartCollageCacheKey(["https://a.test/1.jpg", "https://a.test/2.jpg"], 1),
      buildCartCollageCacheKey(["https://a.test/1.jpg", "https://a.test/2.jpg"], 1)
    )
    assert.notEqual(
      buildCartCollageCacheKey(["https://a.test/1.jpg", "https://a.test/2.jpg"], 1),
      buildCartCollageCacheKey(["https://a.test/1.jpg", "https://a.test/2.jpg"], 2)
    )

    const makeTile = (r: number, g: number, b: number) =>
      sharp({
        create: { width: 120, height: 120, channels: 3, background: { r, g, b } },
      })
        .png()
        .toBuffer()

    const tiles = await Promise.all([
      makeTile(220, 80, 80),
      makeTile(80, 180, 90),
      makeTile(70, 120, 220),
      makeTile(220, 180, 60),
    ])

    for (const [count, extra] of [
      [2, 0],
      [3, 0],
      [4, 0],
      [4, 2],
    ] as const) {
      const collage = await renderCartCollage(tiles.slice(0, count), extra)
      const meta = await sharp(collage).metadata()
      assert.equal(meta.format, "jpeg")
      assert.equal(meta.width, 960)
      assert.equal(meta.height, 640)
    }
  })
})
