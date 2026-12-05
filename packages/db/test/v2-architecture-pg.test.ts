import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { and, eq, inArray } from "drizzle-orm"
import pg from "pg"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"

import {
  CommerceError,
  channelConnections,
  channelContacts,
  channelCredentials,
  claimInboundEventById,
  claimMessageOutboxById,
  claimPendingOutboxEvents,
  closeDb,
  commitOrderPayment,
  conversationReads,
  conversations,
  createOutboundMessageWithOutbox,
  createPaywayTransaction,
  creditWallet,
  customerWallets,
  customers,
  debitWallet,
  digitalStockItems,
  ensureWallet,
  getCurrentTenantStoreId,
  getDb,
  inboundEvents,
  insertOrderItems,
  insertReservations,
  markInboundEventProcessed,
  markMessageOutboxResult,
  markOutboxEventProcessed,
  messageOutbox,
  messages,
  orderItems,
  orderStatusEvents,
  orders,
  outboxEvents,
  paymentTransactions,
  platformAuditLogs,
  productVariants,
  products,
  recordInboundEvent,
  recordOrderStatusEvent,
  recordOutboxEventFailure,
  reserveLines,
  settlePaywayTransactionByTranId,
  stockReservations,
  stores,
  syncTelegramBotChannelConnection,
  upsertChannelContact,
  users,
  walletTransactions,
  withTenantTx,
} from "../src/index.js"
import { getPool } from "../src/client.js"
import { provisionDatabaseRoles } from "../src/provision-roles.js"

const { Pool } = pg
const HAS_DB = Boolean(process.env.DATABASE_URL?.trim())

function pgCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined
  const direct = (error as { code?: unknown }).code
  if (typeof direct === "string") return direct
  const cause = (error as { cause?: unknown }).cause
  if (cause && typeof cause === "object") {
    const nested = (cause as { code?: unknown }).code
    if (typeof nested === "string") return nested
  }
  return undefined
}

function buildRoleUrl(role: string, password: string): string {
  const url = new URL(process.env.DATABASE_URL!)
  url.username = role
  url.password = password
  return url.toString()
}

describe("v2.0 database architecture matrix", { skip: !HAS_DB }, () => {
  const runSuffix = randomUUID().slice(0, 8)
  let prevMasterKey: string | undefined
  let storeAId = ""
  let storeBId = ""
  let customerAId = ""
  let customerBId = ""
  let connAId = ""
  let contactAId = ""
  let convAId = ""
  let userId = ""
  let auditLogId = ""

  before(async () => {
    prevMasterKey = process.env.MASTER_ENCRYPTION_KEY
    if (!process.env.MASTER_ENCRYPTION_KEY?.trim()) {
      process.env.MASTER_ENCRYPTION_KEY = randomBytes(32).toString("hex")
    }
    const db = getDb()
    await provisionDatabaseRoles(getPool())

    const [user] = await db
      .insert(users)
      .values({ displayName: `V2 Tester ${runSuffix}` })
      .returning({ id: users.id })
    userId = user!.id

    const [sA] = await db
      .insert(stores)
      .values({
        slug: `v2-a-${runSuffix}`,
        name: "V2 Store A",
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig("V2 Store A"),
        uiConfigJson: defaultUiConfig("V2 Store A"),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "V2 Store A",
          currency: "USD",
        }),
      })
      .returning({ id: stores.id })
    const [sB] = await db
      .insert(stores)
      .values({
        slug: `v2-b-${runSuffix}`,
        name: "V2 Store B",
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig("V2 Store B"),
        uiConfigJson: defaultUiConfig("V2 Store B"),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "V2 Store B",
          currency: "USD",
        }),
      })
      .returning({ id: stores.id })
    storeAId = sA!.id
    storeBId = sB!.id

    const connA = await syncTelegramBotChannelConnection({
      storeId: storeAId,
      botId: `771${Math.floor(100000 + Math.random() * 899999)}`,
      botUsername: `v2a_${runSuffix}_bot`,
      displayName: "V2 Store A",
      botToken: `771000:token-${runSuffix}`,
    })
    connAId = connA.id

    const cA = await upsertChannelContact({
      storeId: storeAId,
      connectionId: connAId,
      provider: "telegram",
      externalUserId: `910${runSuffix}`,
      firstName: "A",
    })
    customerAId = cA.customer.id
    contactAId = cA.contact.id

    const [convA] = await db
      .insert(conversations)
      .values({
        storeId: storeAId,
        customerId: customerAId,
        channel: "telegram",
        connectionId: connAId,
        contactId: contactAId,
        externalThreadId: `910${runSuffix}`,
      })
      .returning({ id: conversations.id })
    convAId = convA!.id

    const [custB] = await db
      .insert(customers)
      .values({ storeId: storeBId, firstName: "B" })
      .returning({ id: customers.id })
    customerBId = custB!.id
  })

  after(async () => {
    if (!HAS_DB) return
    const db = getDb()
    const ids = [storeAId, storeBId].filter(Boolean)
    if (ids.length > 0) {
      const orderedTables = [
        orderStatusEvents,
        stockReservations,
        digitalStockItems,
        paymentTransactions,
        orderItems,
        orders,
        walletTransactions,
        customerWallets,
        productVariants,
        products,
        messageOutbox,
        inboundEvents,
        messages,
        conversationReads,
        conversations,
        channelContacts,
        channelCredentials,
        channelConnections,
        customers,
        outboxEvents,
      ] as const
      for (const table of orderedTables) {
        await db.delete(table).where(inArray(table.storeId, ids)).catch(() => {})
      }
      await db.delete(stores).where(inArray(stores.id, ids)).catch(() => {})
    }
    if (userId && !auditLogId) {
      await db.delete(users).where(eq(users.id, userId)).catch(() => {})
    }
    await closeDb().catch(() => {})
    if (prevMasterKey === undefined) delete process.env.MASTER_ENCRYPTION_KEY
    else process.env.MASTER_ENCRYPTION_KEY = prevMasterKey
  })

  it("MIG01: verifies clean 0000_init baseline and immutable audit trigger", async () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journal = JSON.parse(
      readFileSync(resolve(testDir, "../drizzle/meta/_journal.json"), "utf8")
    ) as { entries: Array<{ idx: number; tag: string }> }
    assert.equal(journal.entries.length, 1)
    assert.equal(journal.entries[0]?.tag, "0000_init")

    const trig = await getPool().query<{ tgname: string; tgenabled: string }>(
      `SELECT t.tgname, t.tgenabled
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       WHERE c.relname = 'platform_audit_logs'
         AND t.tgname = 'platform_audit_logs_no_mutation'
         AND NOT t.tgisinternal`
    )
    assert.equal(trig.rows.length, 1)
    assert.equal(trig.rows[0]?.tgenabled, "O")
  })

  it("DB01/DB02: enforces composite tenant FKs and ON DELETE RESTRICT", async () => {
    const db = getDb()
    const [orderB] = await db
      .insert(orders)
      .values({
        storeId: storeBId,
        customerId: customerBId,
        orderNumber: `V2-B-${runSuffix}`,
        paymentMethod: "cod",
        currency: "USD",
        subtotalMinor: 500,
        totalMinor: 500,
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning()

    await assert.rejects(
      () =>
        db.insert(orderItems).values({
          storeId: storeAId,
          orderId: orderB!.id,
          name: "Cross-tenant item",
          variantTitle: "Default",
          fulfillmentType: "service",
          quantity: 1,
          unitPriceMinor: 500,
          lineTotalMinor: 500,
        }),
      (err: unknown) => pgCode(err) === "23503"
    )

    await assert.rejects(
      () =>
        db.insert(conversationReads).values({
          storeId: storeBId,
          conversationId: convAId,
          userId,
          lastReadSeq: 1,
        }),
      (err: unknown) => pgCode(err) === "23503"
    )

    await assert.rejects(
      () => db.delete(stores).where(eq(stores.id, storeBId)),
      (err: unknown) => pgCode(err) === "23503"
    )
  })

  it("DB05: blocks UPDATE and DELETE on platform_audit_logs", async () => {
    const db = getDb()
    const [log] = await db
      .insert(platformAuditLogs)
      .values({
        actorUserId: userId,
        action: "v2.test.audit",
        targetType: "store",
        targetId: storeAId,
        requestId: `req-${runSuffix}`,
        metadata: { ok: true },
      })
      .returning({ id: platformAuditLogs.id })
    auditLogId = log!.id

    await assert.rejects(
      () =>
        db
          .update(platformAuditLogs)
          .set({ action: "tampered" })
          .where(eq(platformAuditLogs.id, auditLogId)),
      (err: unknown) =>
        pgCode(err) === "P0001" ||
        String(err).toLowerCase().includes("immutable")
    )

    await assert.rejects(
      () =>
        db
          .delete(platformAuditLogs)
          .where(eq(platformAuditLogs.id, auditLogId)),
      (err: unknown) =>
        pgCode(err) === "P0001" ||
        String(err).toLowerCase().includes("immutable")
    )
  })

  it("SEC01: verifies hangbong_api and hangbong_worker cannot run DDL and supports withTenantTx", async () => {
    const apiPool = new Pool({
      connectionString: buildRoleUrl(
        "hangbong_api",
        process.env.API_DB_PASSWORD?.trim() || "hangbong_api"
      ),
      max: 2,
    })
    const workerPool = new Pool({
      connectionString: buildRoleUrl(
        "hangbong_worker",
        process.env.WORKER_DB_PASSWORD?.trim() || "hangbong_worker"
      ),
      max: 2,
    })

    try {
      for (const p of [apiPool, workerPool]) {
        await assert.rejects(
          () => p.query(`CREATE TABLE public.v2_sec_test (id int)`),
          (err: unknown) => pgCode(err) === "42501"
        )
        await assert.rejects(
          () => p.query(`DROP TABLE public.orders`),
          (err: unknown) => pgCode(err) === "42501"
        )
        const res = await p.query<{ id: string }>(
          `SELECT id FROM public.stores WHERE id = $1`,
          [storeAId]
        )
        assert.equal(res.rows.length, 1)
      }

      const inside = await withTenantTx(storeAId, (tx) =>
        getCurrentTenantStoreId(tx)
      )
      const outside = await getDb().transaction((tx) =>
        getCurrentTenantStoreId(tx)
      )
      assert.equal(inside, storeAId)
      assert.equal(outside, null)
    } finally {
      await apiPool.end()
      await workerPool.end()
    }
  })

  it("PAY01-03: rejects duplicate provider tran_id, amount mismatch settlement, and writes order_status_events", async () => {
    const db = getDb()
    const [order] = await db
      .insert(orders)
      .values({
        storeId: storeAId,
        customerId: customerAId,
        orderNumber: `V2-PAY-${runSuffix}`,
        paymentMethod: "aba_payway",
        currency: "USD",
        subtotalMinor: 1200,
        totalMinor: 1200,
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning()

    const tranId = `PW-${runSuffix}`
    await createPaywayTransaction({
      storeId: storeAId,
      orderId: order!.id,
      customerId: customerAId,
      tranId,
      paymentOption: "abapay_khqr",
      amountMinor: 1200,
      currency: "USD",
      exchangeRateKhr: 4100,
    })

    await assert.rejects(
      () =>
        createPaywayTransaction({
          storeId: storeAId,
          orderId: order!.id,
          customerId: customerAId,
          tranId,
          paymentOption: "abapay_khqr",
          amountMinor: 1200,
          currency: "USD",
          exchangeRateKhr: 4100,
        }),
      (err: unknown) => pgCode(err) === "23505"
    )

    await assert.rejects(
      () =>
        settlePaywayTransactionByTranId({
          tranId,
          storeId: storeAId,
          expectedAmountMinor: 999,
          expectedCurrency: "USD",
        }),
      (err: unknown) =>
        err instanceof CommerceError && err.code === "PAYMENT_AMOUNT_MISMATCH"
    )

    const settled = await settlePaywayTransactionByTranId({
      tranId,
      storeId: storeAId,
      expectedAmountMinor: 1200,
      expectedCurrency: "USD",
      externalRef: `apv-${runSuffix}`,
    })
    assert.equal(settled.alreadySettled, false)
    assert.equal(settled.order?.paymentStatus, "paid")

    const events = await db
      .select()
      .from(orderStatusEvents)
      .where(
        and(
          eq(orderStatusEvents.storeId, storeAId),
          eq(orderStatusEvents.orderId, order!.id)
        )
      )
    assert.ok(events.some((ev) => ev.toPaymentStatus === "paid"))
  })

  it("WAL01: prevents negative balance under concurrent debitWallet race and enforces dedupeKey", async () => {
    const db = getDb()
    const [walOrder] = await db
      .insert(orders)
      .values({
        storeId: storeAId,
        customerId: customerAId,
        orderNumber: `V2-WAL-${runSuffix}`,
        paymentMethod: "wallet",
        currency: "USD",
        subtotalMinor: 700,
        totalMinor: 700,
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning()
    const [walTopupPt] = await db
      .insert(paymentTransactions)
      .values({
        storeId: storeAId,
        customerId: customerAId,
        purpose: "wallet_topup",
        method: "aba_payway",
        provider: "aba_payway",
        amountMinor: 1000,
        currency: "USD",
        status: "succeeded",
      })
      .returning()

    const wallet = await db.transaction(async (tx) => {
      const w = await ensureWallet(tx, {
        storeId: storeAId,
        customerId: customerAId,
        currency: "USD",
      })
      await creditWallet(tx, {
        walletId: w.id,
        amountMinor: 1000,
        paymentTransactionId: walTopupPt!.id,
        note: "Race seed",
        dedupeKey: `seed:${runSuffix}`,
      })
      return w
    })

    const [r1, r2] = await Promise.allSettled([
      db.transaction((tx) =>
        debitWallet(tx, {
          storeId: storeAId,
          customerId: customerAId,
          currency: "USD",
          amountMinor: 700,
          orderId: walOrder!.id,
          dedupeKey: `race1:${runSuffix}`,
        })
      ),
      db.transaction((tx) =>
        debitWallet(tx, {
          storeId: storeAId,
          customerId: customerAId,
          currency: "USD",
          amountMinor: 700,
          orderId: walOrder!.id,
          dedupeKey: `race2:${runSuffix}`,
        })
      ),
    ])

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled")
    const rejected = [r1, r2].filter((r) => r.status === "rejected")
    assert.equal(fulfilled.length, 1)
    assert.equal(rejected.length, 1)

    const [reloaded] = await db
      .select({ balanceMinor: customerWallets.balanceMinor })
      .from(customerWallets)
      .where(eq(customerWallets.id, wallet.id))
      .limit(1)
    assert.equal(reloaded?.balanceMinor, 300)

    const idempKey = `idemp-wal:${runSuffix}`
    const firstDebit = await db.transaction((tx) =>
      debitWallet(tx, {
        storeId: storeAId,
        customerId: customerAId,
        currency: "USD",
        amountMinor: 100,
        orderId: walOrder!.id,
        dedupeKey: idempKey,
      })
    )
    assert.equal(firstDebit.deduplicated, false)
    assert.equal(firstDebit.balanceAfterMinor, 200)

    const replayDebit = await db.transaction((tx) =>
      debitWallet(tx, {
        storeId: storeAId,
        customerId: customerAId,
        currency: "USD",
        amountMinor: 100,
        orderId: walOrder!.id,
        dedupeKey: idempKey,
      })
    )
    assert.equal(replayDebit.deduplicated, true)
    assert.equal(replayDebit.balanceAfterMinor, 200)
  })

  it("INV01/02: prevents oversell under concurrent reserveLines, skips service stock, and locks active digital items", async () => {
    const db = getDb()
    const [physProd] = await db
      .insert(products)
      .values({
        storeId: storeAId,
        name: "Physical Last Unit",
        fulfillmentType: "physical",
      })
      .returning()
    const [physVar] = await db
      .insert(productVariants)
      .values({
        storeId: storeAId,
        productId: physProd!.id,
        title: "Single",
        sku: `PHYS-${runSuffix}`,
        priceMinor: 500,
        currency: "USD",
        stockQty: 1,
        reservedQty: 0,
      })
      .returning()

    const [svcProd] = await db
      .insert(products)
      .values({
        storeId: storeAId,
        name: "Consultation Service",
        fulfillmentType: "service",
      })
      .returning()
    const [svcVar] = await db
      .insert(productVariants)
      .values({
        storeId: storeAId,
        productId: svcProd!.id,
        title: "Session",
        sku: `SVC-${runSuffix}`,
        priceMinor: 800,
        currency: "USD",
        stockQty: 0,
        reservedQty: 0,
      })
      .returning()

    const svcLines = await db.transaction((tx) =>
      reserveLines(tx, {
        storeId: storeAId,
        lines: [{ variantId: svcVar!.id, qty: 2 }],
      })
    )
    assert.equal(svcLines[0]?.fulfillmentType, "service")

    const [c1, c2] = await Promise.allSettled([
      db.transaction((tx) =>
        reserveLines(tx, {
          storeId: storeAId,
          lines: [{ variantId: physVar!.id, qty: 1 }],
        })
      ),
      db.transaction((tx) =>
        reserveLines(tx, {
          storeId: storeAId,
          lines: [{ variantId: physVar!.id, qty: 1 }],
        })
      ),
    ])
    const wins = [c1, c2].filter((r) => r.status === "fulfilled")
    const losses = [c1, c2].filter((r) => r.status === "rejected")
    assert.equal(wins.length, 1)
    assert.equal(losses.length, 1)

    // Active digital item unique reservation index check
    const [digProd] = await db
      .insert(products)
      .values({
        storeId: storeAId,
        name: "Digital Key",
        fulfillmentType: "digital_key",
      })
      .returning()
    const [digVar] = await db
      .insert(productVariants)
      .values({
        storeId: storeAId,
        productId: digProd!.id,
        title: "Key",
        sku: `DIG-${runSuffix}`,
        priceMinor: 400,
        currency: "USD",
        stockQty: 1,
        reservedQty: 0,
      })
      .returning()
    const [digItem] = await db
      .insert(digitalStockItems)
      .values({
        storeId: storeAId,
        variantId: digVar!.id,
        payloadEncrypted: "enc-key-sample",
        status: "available",
      })
      .returning()

    const [o1, o2] = await db
      .insert(orders)
      .values([
        {
          storeId: storeAId,
          customerId: customerAId,
          orderNumber: `V2-DIG1-${runSuffix}`,
          paymentMethod: "wallet",
          currency: "USD",
          subtotalMinor: 400,
          totalMinor: 400,
          expiresAt: new Date(Date.now() + 60_000),
        },
        {
          storeId: storeAId,
          customerId: customerAId,
          orderNumber: `V2-DIG2-${runSuffix}`,
          paymentMethod: "wallet",
          currency: "USD",
          subtotalMinor: 400,
          totalMinor: 400,
          expiresAt: new Date(Date.now() + 60_000),
        },
      ])
      .returning()

    await db.insert(stockReservations).values({
      storeId: storeAId,
      orderId: o1!.id,
      variantId: digVar!.id,
      digitalStockItemId: digItem!.id,
      qty: 1,
      status: "active",
      expiresAt: new Date(Date.now() + 60_000),
    })

    await assert.rejects(
      () =>
        db.insert(stockReservations).values({
          storeId: storeAId,
          orderId: o2!.id,
          variantId: digVar!.id,
          digitalStockItemId: digItem!.id,
          qty: 1,
          status: "active",
          expiresAt: new Date(Date.now() + 60_000),
        }),
      (err: unknown) => pgCode(err) === "23505"
    )
    void commitOrderPayment
    void insertOrderItems
    void insertReservations
    void recordOrderStatusEvent
  })

  it("EVT01/02: rejects stale claimGeneration and transitions exhausted outbox_events to dead_letter", async () => {
    const db = getDb()
    const inbound = await recordInboundEvent({
      storeId: storeAId,
      connectionId: connAId,
      provider: "telegram",
      eventType: "message",
      dedupeKey: `evt-gen-${runSuffix}`,
      payload: { update_id: 99 },
    })
    const claimedInbound = await claimInboundEventById(
      inbound.event!.id,
      "w-new",
      30_000,
      5
    )
    assert.ok(claimedInbound)
    const staleInbound = await markInboundEventProcessed(
      inbound.event!.id,
      claimedInbound.claimGeneration - 1
    )
    assert.equal(staleInbound.applied, false)
    const freshInbound = await markInboundEventProcessed(
      inbound.event!.id,
      claimedInbound.claimGeneration
    )
    assert.equal(freshInbound.applied, true)

    const sent = await createOutboundMessageWithOutbox({
      storeId: storeAId,
      conversationId: convAId,
      senderUserId: userId,
      body: "Generation test",
      clientIdempotencyKey: randomUUID(),
    })
    const claimedOut = await claimMessageOutboxById(
      sent.outbox.id,
      "w-out",
      30_000
    )
    assert.ok(claimedOut)
    const staleOut = await markMessageOutboxResult({
      outboxId: sent.outbox.id,
      storeId: storeAId,
      claimGeneration: claimedOut.claimGeneration - 1,
      state: "sent",
      providerMessageId: "tg-stale",
    })
    assert.equal(staleOut.applied, false)
    const freshOut = await markMessageOutboxResult({
      outboxId: sent.outbox.id,
      storeId: storeAId,
      claimGeneration: claimedOut.claimGeneration,
      state: "sent",
      providerMessageId: `tg-ok-${runSuffix}`,
    })
    assert.equal(freshOut.applied, true)

    const [ev] = await db
      .insert(outboxEvents)
      .values({
        storeId: storeAId,
        eventType: "order.test_dl",
        aggregateType: "order",
        aggregateId: storeAId,
        dedupeKey: `dl:${runSuffix}`,
        payload: { ok: false },
        maxAttempts: 1,
      })
      .returning()

    const claimedEvs = await claimPendingOutboxEvents(10, "w-dl", 30_000)
    const mine = claimedEvs.find((e) => e.id === ev!.id)
    assert.ok(mine)

    const staleEv = await markOutboxEventProcessed(
      ev!.id,
      mine.claimGeneration - 1
    )
    assert.equal(staleEv.applied, false)

    const dl = await recordOutboxEventFailure(
      ev!.id,
      "simulated failure",
      mine.claimGeneration,
      1
    )
    assert.equal(dl.applied, true)
    assert.equal(dl.deadLetter, true)

    const [reloaded] = await db
      .select({ status: outboxEvents.status })
      .from(outboxEvents)
      .where(eq(outboxEvents.id, ev!.id))
      .limit(1)
    assert.equal(reloaded?.status, "dead_letter")
  })
})
