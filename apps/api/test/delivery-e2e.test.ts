import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import {
  ERROR_CODES,
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import {
  categories,
  channelConnections,
  channelContacts,
  closeDb,
  conversations,
  customers,
  ensureDefaultOrganizationForStore,
  getDb,
  orders,
  paymentTransactions,
  productVariants,
  products,
  storeEntitlements,
  storeMembers,
  stores,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { signJwt } from "../src/lib/jwt.js"
import { redis } from "../src/lib/redis.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds: string[] = []
const createdStoreIds: string[] = []

function makeAccessJwt(user: { id: string; email: string | null }) {
  return signJwt(
    {
      sub: user.id,
      email: user.email,
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      typ: "access",
      sv: 1,
    },
    3600
  )
}

describe("Delivery Provider Settings E2E (RBAC, quotes, KHQR parity, archival)", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
  })

  after(async () => {
    await cleanupTestStores(db, createdStoreIds)
    if (createdUserIds.length > 0) {
      await db
        .delete(users)
        .where(inArray(users.id, createdUserIds))
        .catch(() => {})
    }
    await app?.close().catch(() => {})
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => {})
    await closeDb().catch(() => {})
  })

  it("enforces settings:delivery RBAC, creates providers/rates, validates stale quotes, preserves snapshots on archive, and resolves tracking", async () => {
    const [ownerUser] = await db
      .insert(users)
      .values({
        email: `del-owner-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Delivery Owner",
        approvalStatus: "approved",
      })
      .returning()
    const [managerUser] = await db
      .insert(users)
      .values({
        email: `del-mgr-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Delivery Manager",
        approvalStatus: "approved",
      })
      .returning()
    const [cashierUser] = await db
      .insert(users)
      .values({
        email: `del-cash-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Delivery Cashier",
        approvalStatus: "approved",
      })
      .returning()
    createdUserIds.push(ownerUser!.id, managerUser!.id, cashierUser!.id)

    const slug = `del-shop-${runId}`.toLowerCase()
    const [store] = await db.transaction(async (tx) => {
      const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
        userId: ownerUser!.id,
        storeName: "Delivery Shop",
        storeSlug: slug,
      })
      return tx
        .insert(stores)
        .values({
          organizationId,
          name: "Delivery Shop",
          slug,
          currency: "USD",
          status: "active",
          botUiConfigJson: defaultBotUiConfig("Delivery Shop"),
          uiConfigJson: defaultUiConfig("Delivery Shop"),
          paymentConfigJson: {
            ...defaultPaymentConfig({
              merchantName: "Delivery Shop",
              currency: "USD",
            }),
            mode: "static_qr",
            tier: "tier1",
            bakongAccountId: "shop@aba",
            staticQrImageUrl: "https://cdn.example.test/qr.png",
            deliveryFeeMinor: 150,
          },
        })
        .returning()
    })
    createdStoreIds.push(store!.id)

    await db.insert(storeEntitlements).values({
      storeId: store!.id,
      plan: "pro",
      maxProducts: 100,
      khqrTier: "tier1",
      walletEnabled: true,
    })
    await db.insert(storeMembers).values([
      { storeId: store!.id, userId: ownerUser!.id, role: "owner" },
      { storeId: store!.id, userId: managerUser!.id, role: "manager" },
      { storeId: store!.id, userId: cashierUser!.id, role: "cashier" },
    ])

    const [cat] = await db
      .insert(categories)
      .values({ storeId: store!.id, name: "Coffee", nameKm: "កាហ្វេ" })
      .returning()
    const [prod] = await db
      .insert(products)
      .values({
        storeId: store!.id,
        categoryId: cat!.id,
        name: "Iced Latte",
        nameKm: "ឡាតេទឹកកក",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    const [variant] = await db
      .insert(productVariants)
      .values({
        storeId: store!.id,
        productId: prod!.id,
        title: "Regular",
        sku: `LATTE-${runId}`,
        priceMinor: 500,
        currency: "USD",
        stockQty: 20,
      })
      .returning()

    const [customer] = await db
      .insert(customers)
      .values({
        storeId: store!.id,
        firstName: "Dara",
        lastName: "Sok",
        phone: "012345678",
      })
      .returning()
    const [conn] = await db
      .insert(channelConnections)
      .values({
        storeId: store!.id,
        provider: "telegram",
        externalAccountId: `bot-${runId}`,
        displayName: "Delivery Shop Bot",
        status: "active",
      })
      .returning()
    const [contact] = await db
      .insert(channelContacts)
      .values({
        storeId: store!.id,
        connectionId: conn!.id,
        customerId: customer!.id,
        externalUserId: `tg-${runId}`,
        displayName: "Dara Sok",
      })
      .returning()
    const [conv] = await db
      .insert(conversations)
      .values({
        storeId: store!.id,
        customerId: customer!.id,
        channel: "telegram",
        connectionId: conn!.id,
        contactId: contact!.id,
        externalThreadId: `thread-${runId}`,
      })
      .returning()

    const ownerJwt = makeAccessJwt(ownerUser!)
    const managerJwt = makeAccessJwt(managerUser!)
    const cashierJwt = makeAccessJwt(cashierUser!)

    // Cashier blocked from settings:delivery mutations
    const cashierDenied = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${store!.id}/delivery-settings`,
      headers: { authorization: `Bearer ${cashierJwt}` },
      payload: { allowStaffManualOverride: true },
    })
    assert.equal(cashierDenied.statusCode, 403)

    // Manager authorized via settings:delivery can create provider & predefined rates
    const createProviderRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/delivery-providers`,
      headers: { authorization: `Bearer ${managerJwt}` },
      payload: {
        code: "vireak_buntham",
        name: "Vireak Buntham (VET Express)",
        nameKm: "វីរៈ ប៊ុនថាំ",
        supportsCod: true,
        trackingUrlTemplate: "https://vet.example/track?id={tracking_number}",
        setAsDefault: true,
        rates: [
          {
            name: "Phnom Penh",
            nameKm: "ភ្នំពេញ",
            currency: "USD",
            feeMinor: 200,
            freeShippingThresholdMinor: 3000,
            feeCollectionMode: "included_in_order",
            estimatedEta: "Same day",
            setAsDefault: true,
          },
          {
            name: "Provincial COD",
            nameKm: "ខេត្ត",
            currency: "USD",
            feeMinor: 300,
            freeShippingThresholdMinor: null,
            feeCollectionMode: "pay_to_courier",
            estimatedEta: "1 – 2 days",
          },
        ],
      },
    })
    assert.equal(createProviderRes.statusCode, 201)
    const providerBody = createProviderRes.json() as {
      data: { id: string; rates: Array<{ id: string; name: string; version: number }> }
    }
    const providerId = providerBody.data.id
    const ppRate = providerBody.data.rates.find((r) => r.name === "Phnom Penh")!
    const courierRate = providerBody.data.rates.find(
      (r) => r.name === "Provincial COD"
    )!

    // Public storefront exposes real delivery config
    const sfRes = await app.inject({
      method: "GET",
      url: `/api/v1/storefront/${slug}/catalog`,
    })
    assert.equal(sfRes.statusCode, 200)
    const sfBody = sfRes.json() as {
      data: {
        delivery: {
          settings: { defaultRateId: string | null }
          providers: Array<{ id: string; rates: unknown[] }>
        }
      }
    }
    assert.equal(sfBody.data.delivery.settings.defaultRateId, ppRate.id)
    assert.equal(sfBody.data.delivery.providers.length, 1)

    // Manual override disabled by default even for owner
    const deniedOverrideDraft = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/inbox/conversations/${conv!.id}/order-drafts`,
      headers: {
        authorization: `Bearer ${ownerJwt}`,
        "idempotency-key": `draft-denied-${runId}`,
      },
      payload: {
        items: [{ kind: "catalog", variantId: variant!.id, qty: 1 }],
        manualDeliveryFeeMinor: 50,
      },
    })
    assert.equal(deniedOverrideDraft.statusCode, 403)

    // Create & confirm draft using pay_to_courier rate (charges $0 to KHQR, tracks $3.00 for courier)
    const courierDraftRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/inbox/conversations/${conv!.id}/order-drafts`,
      headers: {
        authorization: `Bearer ${managerJwt}`,
        "idempotency-key": `draft-courier-${runId}`,
      },
      payload: {
        items: [{ kind: "catalog", variantId: variant!.id, qty: 2 }],
        fulfillmentMode: "delivery",
        deliveryProviderId: providerId,
        deliveryRateId: courierRate.id,
      },
    })
    assert.equal(courierDraftRes.statusCode, 201)
    const courierDraft = (
      courierDraftRes.json() as {
        data: { id: string; deliveryFeeMinor: number; courierPayableFeeMinor: number; totalMinor: number }
      }
    ).data
    assert.equal(courierDraft.deliveryFeeMinor, 0)
    assert.equal(courierDraft.courierPayableFeeMinor, 300)
    assert.equal(courierDraft.totalMinor, 1000)

    const confirmRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/inbox/order-drafts/${courierDraft.id}/confirm`,
      headers: {
        authorization: `Bearer ${managerJwt}`,
        "idempotency-key": `confirm-courier-${runId}`,
      },
      payload: { paymentMethod: "khqr_direct" },
    })
    assert.equal(confirmRes.statusCode, 200)
    const confirmedOrderId = (confirmRes.json() as { data: { orderId: string } })
      .data.orderId

    const [savedOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, confirmedOrderId))
    const [savedTx] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.orderId, confirmedOrderId))
    assert.equal(savedOrder!.totalMinor, 1000)
    assert.equal(savedTx!.amountMinor, 1000)
    assert.equal(savedOrder!.courierPayableFeeMinor, 300)
    assert.equal(savedOrder!.deliveryProviderCode, "vireak_buntham")
    assert.equal(savedOrder!.deliveryRateVersion, 1)

    // Update Phnom Penh rate fee -> triggers 409 DELIVERY_QUOTE_STALE against stale quote
    const patchRateRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${store!.id}/delivery-rates/${ppRate.id}`,
      headers: { authorization: `Bearer ${managerJwt}` },
      payload: { feeMinor: 250 },
    })
    assert.equal(patchRateRes.statusCode, 200)

    const staleOrderRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/orders`,
      headers: {
        authorization: `Bearer ${managerJwt}`,
        "idempotency-key": `stale-order-${runId}`,
      },
      payload: {
        customerId: customer!.id,
        items: [{ variantId: variant!.id, qty: 1 }],
        paymentMethod: "cod",
        deliveryProviderId: providerId,
        deliveryRateId: ppRate.id,
        deliveryQuote: {
          rateId: ppRate.id,
          rateVersion: 1,
          chargedFeeMinor: 200,
        },
      },
    })
    assert.equal(staleOrderRes.statusCode, 409)
    assert.equal(
      (staleOrderRes.json() as { error: { code: string } }).error.code,
      ERROR_CODES.DELIVERY_QUOTE_STALE
    )

    // Soft-archive rate -> old confirmed order keeps snapshot while new checkout rejects 409
    const archiveRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/stores/${store!.id}/delivery-rates/${courierRate.id}`,
      headers: { authorization: `Bearer ${ownerJwt}` },
    })
    assert.equal(archiveRes.statusCode, 200)

    const archivedRateOrder = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/orders`,
      headers: {
        authorization: `Bearer ${managerJwt}`,
        "idempotency-key": `archived-order-${runId}`,
      },
      payload: {
        customerId: customer!.id,
        items: [{ variantId: variant!.id, qty: 1 }],
        paymentMethod: "cod",
        deliveryRateId: courierRate.id,
      },
    })
    assert.equal(archivedRateOrder.statusCode, 409)
    assert.equal(
      (archivedRateOrder.json() as { error: { code: string } }).error.code,
      ERROR_CODES.DELIVERY_RATE_UNAVAILABLE
    )

    // Mark first order paid & fulfill with tracking -> auto-resolves trackingUrl
    await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/orders/${confirmedOrderId}/verify-payment`,
      headers: {
        authorization: `Bearer ${managerJwt}`,
        "idempotency-key": `verify-${runId}`,
      },
      payload: { decision: "approve" },
    })
    const shipRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store!.id}/orders/${confirmedOrderId}/fulfill`,
      headers: { authorization: `Bearer ${managerJwt}` },
      payload: { status: "shipped", trackingNumber: "VET 9988" },
    })
    assert.equal(shipRes.statusCode, 200)
    const shippedOrder = (
      shipRes.json() as {
        data: { trackingNumber: string | null; trackingUrl: string | null; deliveryRateName: string | null }
      }
    ).data
    assert.equal(shippedOrder.trackingNumber, "VET 9988")
    assert.equal(
      shippedOrder.trackingUrl,
      "https://vet.example/track?id=VET%209988"
    )
    assert.equal(shippedOrder.deliveryRateName, "Provincial COD")
  })
})
