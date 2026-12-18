import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  BOT_ICON_REGISTRY,
  botUiConfigSchema,
  cleanBotButtonLabel,
  defaultBotUiConfig,
  isTelegramCustomEmojiError,
  layoutBotMenuRows,
  stripInlineKeyboardCustomEmojis,
} from "@hangbong/contracts"

import {
  buildCatalogImagePageKeyboard,
  buildCatalogImagePageText,
  buildCatalogListKeyboard,
  paginateCatalogItems,
  resolveCatalogPageSize,
  resolveCatalogViewPageSize,
} from "../../src/bot/catalog-pure.js"
import {
  getBotCopy,
  localizedName,
  resolveBotLocale,
  resolvePersistentActionFromText,
  resolvePersistentMenuItemFromText,
} from "../../src/bot/i18n.js"
import {
  homeInlineKeyboard,
  inlineRows,
  persistentKeyboard,
} from "../../src/bot/renderer.js"
import {
  applyCartDelta,
  sanitizeCart,
  sanitizeScreen,
  totalCartQty,
} from "../../src/bot/state-pure.js"

describe("bot screen & cart state helpers", () => {
  it("sanitizes corrupted or out-of-range screen payloads", () => {
    const screen = sanitizeScreen({
      started: 1,
      categoryId: 123,
      searchQuery: "   coffee   ",
      awaitingSearch: true,
      catalogView: "invalid",
      imageIndex: -2,
      page: -5,
      khqrMessageId: -1,
      productId: "prod-1",
      variantId: null,
      qty: 999,
      cart: [
        { variantId: "v1", qty: 2 },
        { variantId: "v1", qty: 3 },
        { variantId: "", qty: 5 },
        { variantId: "v2", qty: 0 },
      ],
    })

    assert.equal(screen.started, true)
    assert.equal(screen.categoryId, null)
    assert.equal(screen.searchQuery, "coffee")
    assert.equal(screen.catalogView, null)
    assert.equal(screen.imageIndex, 0)
    assert.equal(screen.page, 0)
    assert.equal(screen.khqrMessageId, null)
    assert.equal(screen.productId, "prod-1")
    assert.equal(screen.qty, 1)
    assert.deepEqual(screen.cart, [{ variantId: "v1", qty: 5 }])

    const withImageView = sanitizeScreen({
      catalogView: "image",
      language: "km",
      imageIndex: 3,
    })
    assert.equal(withImageView.catalogView, "image")
    assert.equal(withImageView.language, "km")
    assert.equal(withImageView.imageIndex, 3)
  })

  it("resolves customer language preferences and bilingual menu labels", () => {
    const cfg = defaultBotUiConfig("Test Shop")
    assert.equal(resolveBotLocale(cfg, { language: "km" }, "en"), "km")
    assert.equal(resolveBotLocale(cfg, { language: null }, "km-KH"), "km")
    assert.equal(resolveBotLocale(cfg, { language: "en" }, "km"), "en")
    assert.equal(resolvePersistentActionFromText(cfg, "🌐 Language"), "language")
    assert.equal(resolvePersistentActionFromText(cfg, "🌐 ភាសា"), "language")
    assert.equal(resolvePersistentActionFromText(cfg, "🛒 ទំនិញ"), "catalog")
    assert.equal(
      localizedName({ name: "Coffee", nameKm: "កាហ្វេ" }, "km"),
      "កាហ្វេ"
    )
    assert.equal(
      localizedName({ name: "Coffee", nameKm: "កាហ្វេ" }, "en"),
      "Coffee"
    )

    const legacyCfg = {
      ...cfg,
      persistentMenu: [{ label: "🛍 Shop", action: "catalog" as const }],
    }
    const builtKm = persistentKeyboard(legacyCfg, "km").build()
    assert.equal(
      builtKm
        .flat()
        .some(
          (btn) =>
            typeof btn === "object" &&
            "text" in btn &&
            btn.text === "ភាសា" &&
            "icon_custom_emoji_id" in btn &&
            Boolean(btn.icon_custom_emoji_id)
        ),
      true
    )
    const builtKmFallback = persistentKeyboard(legacyCfg, "km", {
      allowCustomEmoji: false,
    }).build()
    assert.equal(
      builtKmFallback
        .flat()
        .some((btn) => typeof btn === "object" && "text" in btn && btn.text === "🌐 ភាសា"),
      true
    )
  })

  it("clamps additions to maxQty and removes items reduced to 0", () => {
    const added = applyCartDelta([], "v1", 2, 3)
    assert.equal(added.itemQty, 2)
    assert.equal(added.clamped, false)
    assert.equal(totalCartQty(added.cart), 2)

    const clamped = applyCartDelta(added.cart, "v1", 5, 3)
    assert.equal(clamped.itemQty, 3)
    assert.equal(clamped.clamped, true)

    const removed = applyCartDelta(clamped.cart, "v1", -3, 3)
    assert.equal(removed.itemQty, 0)
    assert.equal(removed.cart.length, 0)
  })

  it("caps merged cart quantities at 99", () => {
    const cart = sanitizeCart([
      { variantId: "v1", qty: 80 },
      { variantId: "v1", qty: 50 },
    ])
    assert.deepEqual(cart, [{ variantId: "v1", qty: 99 }])
  })

  it("sanitizes albumMessageIds with deduplication, positive ints, and cap of 10", () => {
    const screen = sanitizeScreen({
      albumMessageIds: [11, 0, -4, 11, 22, 33, 44, 55, 66, 77, 88, 99, 100, 101, 102],
    })
    assert.deepEqual(screen.albumMessageIds, [
      11, 22, 33, 44, 55, 66, 77, 88, 99, 100,
    ])
    assert.deepEqual(sanitizeScreen({ albumMessageIds: "bad" }).albumMessageIds, [])
  })

  it("resolves catalog page size and paginates 10 items per image view page", () => {
    assert.equal(resolveCatalogPageSize(undefined), 10)
    assert.equal(resolveCatalogPageSize({ catalogPageSize: 4 }), 4)
    assert.equal(resolveCatalogViewPageSize("list", { catalogPageSize: 20 }), 20)
    assert.equal(resolveCatalogViewPageSize("image", { catalogPageSize: 20 }), 10)
    assert.equal(resolveCatalogViewPageSize("image", undefined), 10)

    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `prod-${i + 1}`,
      name: `Product ${i + 1}`,
      nameKm: null,
      variants: [
        {
          priceMinor: 1000 + i * 100,
          currency: "USD" as const,
          availableQty: i === 2 ? 0 : 8,
        },
      ],
    }))

    const cfg = defaultBotUiConfig("Test Shop")
    const copy = getBotCopy("en")
    const pageSize = resolveCatalogViewPageSize("image", cfg)
    const p0 = paginateCatalogItems(items, 0, pageSize)
    assert.equal(p0.page, 0)
    assert.equal(p0.pageCount, 2)
    assert.equal(p0.items.length, 10)

    const p0Text = buildCatalogImagePageText({
      config: cfg,
      items: p0.items,
      searchQuery: null,
      start: p0.start,
      page: p0.page,
      pageCount: p0.pageCount,
      totalCount: items.length,
      locale: "en",
      copy,
    })
    assert.equal(p0Text.length <= 1000, true)
    assert.equal(p0Text.includes("1. <b>Product 1</b>"), true)
    assert.equal(p0Text.includes("10. <b>Product 10</b>"), true)

    const p0Buttons = buildCatalogImagePageKeyboard({
      config: cfg,
      categories: [],
      items: p0.items,
      screen: { categoryId: null, searchQuery: null, cart: [] },
      start: p0.start,
      page: p0.page,
      pageCount: p0.pageCount,
      locale: "en",
      copy,
    })
      .inline_keyboard
      .flat()
    const p0ProductButtons = p0Buttons.filter(
      (btn): btn is { text: string; callback_data: string } =>
        "callback_data" in btn &&
        typeof btn.callback_data === "string" &&
        btn.callback_data.startsWith("p:")
    )
    assert.equal(p0ProductButtons.length, 10)
    assert.equal(p0ProductButtons[0]?.callback_data, "p:prod-1")
    assert.equal(p0ProductButtons[9]?.callback_data, "p:prod-10")
    assert.equal(
      p0Buttons.some(
        (btn) =>
          "callback_data" in btn &&
          btn.callback_data === "q:imgpage" &&
          "text" in btn &&
          btn.text === "1 / 2" &&
          "icon_custom_emoji_id" in btn &&
          btn.icon_custom_emoji_id === BOT_ICON_REGISTRY.imageView.id
      ),
      true
    )
    assert.equal(
      p0Buttons.some(
        (btn) =>
          "callback_data" in btn &&
          btn.callback_data === "n:1" &&
          "text" in btn &&
          btn.text === cleanBotButtonLabel(copy.nextButton, "next") &&
          "icon_custom_emoji_id" in btn &&
          btn.icon_custom_emoji_id === BOT_ICON_REGISTRY.next.id
      ),
      true
    )

    const p1 = paginateCatalogItems(items, 5, pageSize)
    assert.equal(p1.page, 1)
    assert.equal(p1.items.length, 2)
    const p1Buttons = buildCatalogImagePageKeyboard({
      config: cfg,
      categories: [],
      items: p1.items,
      screen: { categoryId: null, searchQuery: null, cart: [] },
      start: p1.start,
      page: p1.page,
      pageCount: p1.pageCount,
      locale: "en",
      copy,
    })
      .inline_keyboard
      .flat()
    const p1ProductButtons = p1Buttons.filter(
      (btn): btn is { text: string; callback_data: string } =>
        "callback_data" in btn &&
        typeof btn.callback_data === "string" &&
        btn.callback_data.startsWith("p:")
    )
    assert.equal(p1ProductButtons.length, 2)
    assert.equal(p1ProductButtons[0]?.callback_data, "p:prod-11")
    assert.equal(p1ProductButtons[1]?.callback_data, "p:prod-12")
    assert.equal(
      p1Buttons.some(
        (btn) =>
          "callback_data" in btn &&
          btn.callback_data === "n:0" &&
          "text" in btn &&
          btn.text === cleanBotButtonLabel(copy.nextButton, "next") &&
          "icon_custom_emoji_id" in btn &&
          btn.icon_custom_emoji_id === BOT_ICON_REGISTRY.next.id
      ),
      true
    )
  })

  it("displays search option button and removes image view option in product list keyboard", () => {
    const copy = getBotCopy("en")
    const cfg = defaultBotUiConfig("Roast & Co")
    const product = {
      id: "prod-1",
      name: "Latte",
      nameKm: "",
      variants: [
        {
          priceMinor: 250,
          currency: "USD" as const,
          availableQty: 5,
        },
      ],
    }

    const buttons = buildCatalogListKeyboard({
      config: cfg,
      items: [product],
      catalog: { categories: [] },
      screen: { categoryId: null, searchQuery: null, cart: [] },
      page: 0,
      pageCount: 1,
      locale: "en",
      copy,
    })
      .inline_keyboard
      .flat()

    assert.equal(
      buttons.some(
        (btn) =>
          "callback_data" in btn &&
          btn.callback_data === "m:search" &&
          "text" in btn &&
          btn.text === cleanBotButtonLabel(copy.searchProducts, "search") &&
          "icon_custom_emoji_id" in btn &&
          btn.icon_custom_emoji_id === BOT_ICON_REGISTRY.search.id
      ),
      true
    )
    assert.equal(
      buttons.some(
        (btn) =>
          ("callback_data" in btn && btn.callback_data === "cv:image") ||
          ("text" in btn && btn.text === copy.imageView)
      ),
      false
    )
  })

  it("uses centralized adaptive outline icons and restores standard Unicode fallbacks when unavailable", () => {
    for (const [key, entry] of Object.entries(BOT_ICON_REGISTRY)) {
      assert.equal(/^\d+$/.test(entry.id), true, `invalid custom emoji id for ${key}`)
      assert.equal(entry.adaptive, true)
      assert.equal(entry.animated, true)
      assert.ok(entry.fallback.length > 0)
    }

    const cfg = defaultBotUiConfig("Roast & Co")
    const home = homeInlineKeyboard(cfg).inline_keyboard.flat()
    const firstHome = home[0] as unknown as Record<string, unknown>
    assert.equal(firstHome.text, "View Menu")
    assert.equal(firstHome.icon_custom_emoji_id, BOT_ICON_REGISTRY.miniapp.id)
    assert.equal(firstHome.style, "primary")

    const markupWithIcons = inlineRows([
      [
        { text: "➖", data: "q:-", icon: "minus" },
        { text: "Next ▶", data: "n:1", icon: "next" },
        { text: "1. 🛍 Iced Latte", data: "p:1", icon: "catalog" },
      ],
    ])
    const builtRows = markupWithIcons.inline_keyboard[0] as unknown as Array<
      Record<string, unknown> & { text: string; icon_custom_emoji_id?: string }
    >
    assert.equal(builtRows[0]?.text, "-")
    assert.equal(builtRows[0]?.icon_custom_emoji_id, BOT_ICON_REGISTRY.minus.id)
    assert.equal(builtRows[1]?.text, "Next")
    assert.equal(builtRows[2]?.text, "1. Iced Latte")

    const fallback = stripInlineKeyboardCustomEmojis({
      inline_keyboard: [builtRows],
    })
    assert.equal(fallback.inline_keyboard[0]?.[0]?.text, "➖")
    assert.equal(fallback.inline_keyboard[0]?.[0]?.icon_custom_emoji_id, undefined)
    assert.equal(fallback.inline_keyboard[0]?.[1]?.text, "Next ▶")
    assert.equal(fallback.inline_keyboard[0]?.[2]?.text, "1. 🛍 Iced Latte")
    assert.equal(
      isTelegramCustomEmojiError({
        error_code: 400,
        description: "Bad Request: BUTTON_CUSTOM_EMOJI_INVALID",
      }),
      true
    )
  })

  it("supports reply, url, and span menu items across layout, inline home keyboard, reply keyboard, and text matching", () => {
    const base = defaultBotUiConfig("Khm Coffee")

    assert.equal(
      botUiConfigSchema.safeParse({
        ...base,
        persistentMenu: [{ label: "Hours", action: "reply", replyText: "" }],
      }).success,
      false
    )
    assert.equal(
      botUiConfigSchema.safeParse({
        ...base,
        persistentMenu: [{ label: "Map", action: "url", url: "javascript:alert(1)" }],
      }).success,
      false
    )

    const customCfg = botUiConfigSchema.parse({
      ...base,
      language: "en",
      persistentMenu: [
        { label: "Open App", action: "miniapp", span: "full" },
        { label: "Hours", action: "reply", span: "half", replyText: "Open 8–8 daily" },
        { label: "Delivery", action: "reply", span: "half", replyText: "Free over $15" },
        { label: "Map", action: "url", span: "full", url: "https://maps.google.com/?q=pp" },
      ],
    })

    const rows = layoutBotMenuRows(customCfg.persistentMenu)
    assert.deepEqual(
      rows.map((r) => r.map((entry) => entry.index)),
      [[0], [1, 2], [3]]
    )

    const inlineRowsOut = homeInlineKeyboard(customCfg, "https://shop.hangbong.test/s/khm", {
      cartButton: { text: "View cart (2)", data: "m:cart" },
    }).inline_keyboard as unknown as Array<Array<Record<string, unknown>>>

    assert.equal(inlineRowsOut.length, 4)
    assert.deepEqual(inlineRowsOut[0]?.[0]?.web_app, {
      url: "https://shop.hangbong.test/s/khm",
    })
    assert.equal(inlineRowsOut[1]?.[0]?.callback_data, "mb:1")
    assert.equal(inlineRowsOut[1]?.[1]?.callback_data, "mb:2")
    assert.equal(inlineRowsOut[2]?.[0]?.url, "https://maps.google.com/?q=pp")
    assert.equal(inlineRowsOut[3]?.[0]?.callback_data, "m:cart")

    // Single-language stores do not auto-append an extra Language button
    const replyMarkup = persistentKeyboard(customCfg, "en", {
      allowCustomEmoji: false,
    }).build() as Array<Array<{ text: string }>>
    assert.equal(
      replyMarkup.flat().some((btn) => btn.text.includes("Language")),
      false
    )

    // Custom reply buttons disambiguate by label
    const matchedDelivery = resolvePersistentMenuItemFromText(customCfg, "Delivery")
    assert.equal(matchedDelivery?.action, "reply")
    assert.equal(matchedDelivery?.replyText, "Free over $15")

    // Custom Khmer labels are preserved
    const kmCfg = botUiConfigSchema.parse({
      ...base,
      language: "km",
      persistentMenu: [
        { label: "មើលទំនិញពិសេស", action: "catalog" },
        { label: "ម៉ោងបើកហាង", action: "reply", replyText: "7AM - 9PM" },
      ],
    })
    const kmReply = persistentKeyboard(kmCfg, "km", {
      allowCustomEmoji: false,
    }).build() as Array<Array<{ text: string }>>
    assert.ok(kmReply.flat()[0]?.text.includes("មើលទំនិញពិសេស"))
    assert.ok(kmReply.flat()[1]?.text.includes("ម៉ោងបើកហាង"))
  })

  it("omits deprecated wallet, transactions, and keys actions from defaults and renders", () => {
    const defaults = defaultBotUiConfig("Roast & Co")
    for (const action of ["wallet", "transactions", "keys"] as const) {
      assert.equal(
        defaults.persistentMenu.some((item) => item.action === action),
        false
      )
    }

    const legacyCfg = botUiConfigSchema.parse({
      ...defaults,
      persistentMenu: [
        { label: "🛒 Products", action: "catalog" },
        { label: "💼 Add Funds", action: "wallet" },
        { label: "📜 History", action: "transactions" },
        { label: "🔑 My Keys", action: "keys" },
        { label: "💬 Support", action: "support" },
      ],
    })

    const inlineButtons = homeInlineKeyboard(legacyCfg).inline_keyboard
      .flat()
      .map((btn) => ("callback_data" in btn ? btn.callback_data : ""))
    assert.deepEqual(inlineButtons, ["m:catalog", "m:support"])

    const replyButtons = (
      persistentKeyboard(legacyCfg, "en", { allowCustomEmoji: false }).build() as Array<
        Array<{ text: string }>
      >
    )
      .flat()
      .map((btn) => btn.text)
    assert.equal(
      replyButtons.some((t) => /Add Funds|My Keys|History/i.test(t)),
      false
    )
    assert.equal(resolvePersistentMenuItemFromText(legacyCfg, "💼 Add Funds"), null)
    assert.equal(resolvePersistentMenuItemFromText(legacyCfg, "🔑 My Keys"), null)
    assert.equal(resolvePersistentMenuItemFromText(legacyCfg, "📜 History"), null)
  })
})
