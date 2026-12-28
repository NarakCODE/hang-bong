import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, beforeEach, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"
import { Bot } from "grammy"
import type { Update } from "grammy/types"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  type PaymentConfig,
} from "@hangbong/contracts"
import {
  closeDb,
  createStoreQrAccount,
  ensureDefaultOrganizationForStore,
  getDb,
  orders,
  productVariants,
  products,
  storeEntitlements,
  storeQrAccounts,
  stores,
  syncTelegramBotChannelConnection,
  upsertStorePaywayConfig,
  users,
  type StoreEntitlement,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { registerBotHandlers } from "../src/bot/handlers.js"
import { patchScreen } from "../src/bot/state.js"
import { redis } from "../src/lib/redis.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  orderReviewPromptQueue,
  telegramOutboundQueue,
  webhookDeliveryQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const CHAT = 700_000_000 + Math.floor(Math.random() * 1_000_000)
const QR = "https://cdn.example.test/qr.png"

type Sent = { method: string; text: string; buttons: string[] }

let userId = ""
let storeId = ""
let slug = ""
let variantId = ""
let entitlement: StoreEntitlement
let updateId = 1
let sent: Sent[] = []

async function setPayment(patch: Partial<PaymentConfig>) {
  await db
    .update(stores)
    .set({
      paymentConfigJson: {
        ...defaultPaymentConfig({ merchantName: "No QR", currency: "USD" }),
        ...patch,
      },
      updatedAt: new Date(),
    })
    .where(eq(stores.id, storeId))
}

/** Sends one update to a bot built from the store as it is saved now. */
async function send(update: Omit<Update, "update_id">) {
  const [store] = await db.select().from(stores).where(eq(stores.id, storeId))
  const bot = new Bot("1:test", {
    botInfo: {
      id: 1,
      is_bot: true,
      first_name: "Shop",
      username: "shop_bot",
    } as never,
  })
  const answered = new Set<string>()
  bot.api.config.use(async (_prev, method, payload) => {
    const body = payload as Record<string, unknown>
    if (method === "answerCallbackQuery") {
      // Telegram shows the first answer to a tap and ignores the rest.
      const id = String(body.callback_query_id)
      if (answered.has(id)) return { ok: true, result: true } as never
      answered.add(id)
    }
    const markup = body.reply_markup as
      | { inline_keyboard?: Array<Array<{ callback_data?: string }>> }
      | undefined
    sent.push({
      method,
      text: String(body.text ?? body.caption ?? ""),
      buttons: (markup?.inline_keyboard ?? [])
        .flat()
        .map((button) => button.callback_data ?? ""),
    })
    return {
      ok: true,
      result: { message_id: 99, date: 1, chat: { id: CHAT, type: "private" } },
    } as never
  })
  registerBotHandlers(bot, store!, entitlement)
  sent = []
  await bot.handleUpdate({ update_id: updateId++, ...update } as Update)
}

const from = { id: CHAT, is_bot: false, first_name: "Dara", language_code: "en" }
const chat = { id: CHAT, type: "private" as const, first_name: "Dara" }

function tap(data: string) {
  return send({
    callback_query: {
      id: randomUUID(),
      from,
      chat_instance: "1",
      data,
      message: { message_id: 5, date: 1, chat, text: "old" },
    },
  } as never)
}

function chatText() {
  return sent
    .filter((m) => m.method !== "answerCallbackQuery")
    .map((m) => m.text.replaceAll("&#39;", "'"))
    .join("\n")
}

function chatButtons() {
  return sent.flatMap((m) => m.buttons)
}

async function orderCount() {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.storeId, storeId))
  return rows.length
}

async function withCart() {
  await patchScreen(storeId, CHAT, {
    started: true,
    cart: [{ variantId, qty: 1 }],
    waiter: null,
  })
}

async function withChatCheckout() {
  await patchScreen(storeId, CHAT, {
    started: true,
    cart: [{ variantId, qty: 1 }],
    waiter: {
      stage: "payment_lock",
      draftId: null,
      items: [{ variantId, qty: 1 }],
      upsellChecked: true,
      offeredVariantId: null,
      fulfillmentMode: "delivery",
      deliveryRateId: null,
      deliveryZoneId: null,
      phone: "012345678",
      address: "Street 271",
      latitude: null,
      longitude: null,
      updatedAt: Date.now(),
    },
  })
}

describe("Telegram checkout for a shop without a KHQR image", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
    const [owner] = await db
      .insert(users)
      .values({
        email: `noqr-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "No QR Owner",
        approvalStatus: "approved",
      })
      .returning()
    userId = owner!.id
    slug = `noqr-${runId}`
    const [store] = await db.transaction(async (tx) => {
      const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
        userId,
        storeName: "No QR",
        storeSlug: slug,
      })
      return tx
        .insert(stores)
        .values({
          organizationId,
          name: "No QR",
          slug,
          currency: "USD",
          status: "active",
          botUiConfigJson: defaultBotUiConfig("No QR"),
          uiConfigJson: defaultUiConfig("No QR"),
          paymentConfigJson: defaultPaymentConfig({
            merchantName: "No QR",
            currency: "USD",
          }),
        })
        .returning()
    })
    storeId = store!.id
    await syncTelegramBotChannelConnection({
      storeId,
      botId: String(CHAT + 1),
      botUsername: `noqr_${runId}_bot`,
      botToken: `${CHAT + 1}:${runId}`,
    })
    const [row] = await db
      .insert(storeEntitlements)
      .values({
        storeId,
        plan: "pro",
        maxProducts: 100,
        khqrTier: "tier1",
        walletEnabled: true,
      })
      .returning()
    entitlement = row!
    const [product] = await db
      .insert(products)
      .values({
        storeId,
        name: "Iced Latte",
        nameKm: "ឡាតេ",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    const [variant] = await db
      .insert(productVariants)
      .values({
        storeId,
        productId: product!.id,
        title: "Regular",
        sku: `NOQR-${runId}`,
        priceMinor: 225,
        currency: "USD",
        stockQty: 50,
      })
      .returning()
    variantId = variant!.id
  })

  beforeEach(async () => {
    await setPayment({})
    await db.delete(storeQrAccounts).where(eq(storeQrAccounts.storeId, storeId))
  })

  after(async () => {
    await cleanupTestStores(db, [storeId])
    await db.delete(users).where(inArray(users.id, [userId])).catch(() => {})
    await app.close()
    await Promise.all([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
      orderReviewPromptQueue.close(),
      webhookDeliveryQueue.close(),
    ]).catch(() => {})
    await redis.quit().catch(() => {})
    await closeDb()
  })

  it("hides KHQR in the cart and moves the cart into COD checkout", async () => {
    await withCart()
    await tap("m:cart")
    assert.ok(!chatButtons().includes("co:khqr"))
    assert.ok(chatButtons().includes("co:cod"))

    await tap("co:cod")
    assert.ok(chatButtons().includes("w:fm:delivery"))
  })

  it("shows KHQR again once the shop has a QR", async () => {
    await withCart()
    await setPayment({ mode: "static_qr", staticQrImageUrl: QR })
    await tap("m:cart")
    assert.ok(chatButtons().includes("co:khqr"))

    await setPayment({})
    await createStoreQrAccount(storeId, {
      bankName: "ABA",
      accountName: "No QR",
      currency: "USD",
      qrImageUrl: QR,
    } as never)
    await tap("m:cart")
    assert.ok(chatButtons().includes("co:khqr"))
  })

  it("answers in the chat when an old KHQR button is tapped", async () => {
    const before = await orderCount()
    await withCart()
    await tap("co:khqr")
    assert.match(chatText(), /KHQR isn't available at this shop/)
    assert.match(chatText(), /Iced Latte/)
    assert.ok(!chatButtons().includes("co:khqr"))

    await withChatCheckout()
    await tap("w:pay:khqr_direct")
    assert.match(chatText(), /KHQR isn't available at this shop/)
    assert.ok(chatButtons().includes("w:pay:cod"))
    assert.ok(!chatButtons().includes("w:pay:khqr_direct"))

    await tap(`k:${variantId}:1`)
    assert.match(chatText(), /KHQR isn't available at this shop/)
    assert.equal(await orderCount(), before)
  })

  it("says so when no payment method is left", async () => {
    await upsertStorePaywayConfig(storeId, {
      environment: "sandbox",
      enabledMethods: ["khqr"],
      usdToKhrRate: 4100,
      allowDeposits: false,
      defaultDepositPercent: 30,
    } as never)
    await withChatCheckout()
    await tap("w:resume")
    assert.match(chatText(), /can't take payment right now/)
    assert.ok(chatButtons().includes("sup:human"))
    assert.ok(!chatButtons().some((data) => data.startsWith("w:pay:")))

    await withCart()
    await tap("m:cart")
    assert.match(chatText(), /can't take payment right now/)
    assert.ok(chatButtons().includes("sup:human"))
  })

  it("does not offer or silently drop a wallet top-up", async () => {
    await tap("wpg:khqr")
    assert.match(chatText(), /top-up isn't available/)

    await patchScreen(storeId, CHAT, {
      started: true,
      awaitingTopupAmount: true,
      waiter: null,
      cart: [],
    })
    await send({
      message: { message_id: 6, date: 1, from, chat, text: "5" },
    } as never)
    assert.match(chatText(), /top-up isn't available/)
    assert.doesNotMatch(chatText(), /Generating/)
  })

  it("leaves KHQR out of the Mini App until the shop has a QR", async () => {
    const methods = async () => {
      const res = await app.inject({ url: `/api/v1/storefront/${slug}` })
      assert.equal(res.statusCode, 200)
      return res.json().data.payway.enabledMethods as string[]
    }
    assert.ok(!(await methods()).includes("khqr"))
    await createStoreQrAccount(storeId, {
      bankName: "ABA",
      accountName: "No QR",
      currency: "USD",
      qrImageUrl: QR,
    } as never)
    assert.ok((await methods()).includes("khqr"))
  })
})
