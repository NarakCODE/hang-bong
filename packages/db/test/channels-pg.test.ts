import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { and, eq, sql } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"

import {
  InboxError,
  anonymizeChannelContactForDeletion,
  applyChannelReceiptWatermark,
  backfillTelegramChannelsBatch,
  channelConnections,
  channelContacts,
  claimInboundEventById,
  claimMessageOutboxById,
  closeDb,
  conversations,
  createOutboundMessageWithOutbox,
  customers,
  decryptSecret,
  disconnectChannelConnection,
  disconnectTelegramBotChannelConnection,
  encryptSecret,
  findActiveChannelConnectionByExternalAccount,
  getChannelConnectionWithCredential,
  getDb,
  hashWebhookSecret,
  inboundEvents,
  listChannelContactsForCustomer,
  loadOutboundDispatchContext,
  markChannelConnectionStatus,
  markInboundEventProcessed,
  markMessageOutboxResult,
  messageOutbox,
  messages,
  orders,
  quarantineExpiredInboundEvents,
  recordChannelEchoMessage,
  recordChannelInboundMessage,
  recordInboundEvent,
  resetMessageForRetryWithOutbox,
  resolveConversationChannelTarget,
  stores,
  sweepExpiredMessageOutboxLeases,
  syncTelegramBotChannelConnection,
  touchChannelConnectionWebhook,
  upsertChannelContact,
  upsertMessengerPageConnection,
  verifyTelegramChannelBackfillParity,
} from "../src/index.js"

const HAS_DB = Boolean(process.env.DATABASE_URL?.trim())

describe("channels postgres integration", { skip: !HAS_DB }, () => {
  const runSuffix = randomUUID().slice(0, 8)
  let storeAId = ""
  let storeBId = ""
  let prevMasterKey: string | undefined

  before(async () => {
    prevMasterKey = process.env.MASTER_ENCRYPTION_KEY
    if (!process.env.MASTER_ENCRYPTION_KEY?.trim()) {
      process.env.MASTER_ENCRYPTION_KEY = randomBytes(32).toString("hex")
    }

    const db = getDb()
    const [storeA] = await db
      .insert(stores)
      .values({
        slug: `pg-chan-a-${runSuffix}`,
        name: "PG Channel Store A",
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig("PG Channel Store A"),
        uiConfigJson: defaultUiConfig("PG Channel Store A"),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "PG Channel Store A",
          currency: "USD",
        }),
      })
      .returning({ id: stores.id })
    const [storeB] = await db
      .insert(stores)
      .values({
        slug: `pg-chan-b-${runSuffix}`,
        name: "PG Channel Store B",
        currency: "USD",
        status: "active",
        botId: `999${Math.floor(100000 + Math.random() * 899999)}`,
        botUsername: `legacy_b_${runSuffix}_bot`,
        botTokenEncrypted: encryptSecret("999111:legacy-token-b"),
        webhookSecretHash: hashWebhookSecret(`sec-${runSuffix}`),
        botUiConfigJson: defaultBotUiConfig("PG Channel Store B"),
        uiConfigJson: defaultUiConfig("PG Channel Store B"),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "PG Channel Store B",
          currency: "USD",
        }),
      })
      .returning({ id: stores.id })

    storeAId = storeA!.id
    storeBId = storeB!.id
  })

  after(async () => {
    if (HAS_DB) {
      const db = getDb()
      if (storeAId) {
        await db.delete(stores).where(eq(stores.id, storeAId)).catch(() => {})
      }
      if (storeBId) {
        await db.delete(stores).where(eq(stores.id, storeBId)).catch(() => {})
      }
      await closeDb().catch(() => {})
    }
    if (prevMasterKey === undefined) delete process.env.MASTER_ENCRYPTION_KEY
    else process.env.MASTER_ENCRYPTION_KEY = prevMasterKey
  })

  it("syncs Telegram connection/credentials, enforces cross-tenant FKs, and supports status/disconnect", async () => {
    const botId = `888${Math.floor(100000 + Math.random() * 899999)}`
    const conn = await syncTelegramBotChannelConnection({
      storeId: storeAId,
      botId,
      botUsername: `chan_a_${runSuffix}_bot`,
      displayName: "PG Channel Store A",
      botToken: "888111:secret-bot-token",
      webhookSecretHash: hashWebhookSecret("hook-secret"),
      telegramChannelId: "@chan_a_updates",
    })
    assert.equal(conn.status, "active")
    assert.equal(conn.provider, "telegram")

    const withCred = await getChannelConnectionWithCredential(storeAId, conn.id)
    assert.ok(withCred)
    assert.equal(
      decryptSecret(withCred.encryptedToken, withCred.keyVersion),
      "888111:secret-bot-token"
    )

    await touchChannelConnectionWebhook(conn.id)
    const reauth = await markChannelConnectionStatus(
      conn.id,
      "reauth_required",
      "TOKEN_REVOKED"
    )
    assert.equal(reauth?.status, "reauth_required")
    assert.equal(reauth?.lastErrorCode, "TOKEN_REVOKED")

    // Cross-tenant composite FK rejection: Store B cannot reference Store A's connection
    await assert.rejects(async () => {
      await getDb().execute(sql`
        INSERT INTO "channel_contacts" (
          "store_id", "connection_id", "customer_id", "external_user_id"
        ) VALUES (
          ${storeBId}::uuid, ${conn.id}::uuid, ${randomUUID()}::uuid, 'cross-tenant-user'
        )
      `)
    })

    const disconnectedCount = await disconnectTelegramBotChannelConnection(
      storeAId,
      botId
    )
    assert.equal(disconnectedCount, 1)
    assert.equal(
      await getChannelConnectionWithCredential(storeAId, conn.id),
      null
    )

    // Re-activate for subsequent tests
    await syncTelegramBotChannelConnection({
      storeId: storeAId,
      botId,
      botUsername: `chan_a_${runSuffix}_bot`,
      displayName: "PG Channel Store A",
      botToken: "888111:secret-bot-token-2",
      webhookSecretHash: hashWebhookSecret("hook-secret-2"),
    })
  })

  it("deduplicates inbound_events, claims atomically by id, and quarantines expired final attempts", async () => {
    const [conn] = await getDb()
      .select()
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, storeAId),
          eq(channelConnections.provider, "telegram")
        )
      )
      .limit(1)
    assert.ok(conn)

    const dedupeKey = `tgupd:${runSuffix}:1`
    const first = await recordInboundEvent({
      storeId: storeAId,
      connectionId: conn.id,
      provider: "telegram",
      eventType: "message",
      dedupeKey,
      payload: { update_id: 1, text: "hello" },
    })
    assert.equal(first.inserted, true)
    assert.ok(first.event)

    const replay = await recordInboundEvent({
      storeId: storeAId,
      connectionId: conn.id,
      provider: "telegram",
      eventType: "message",
      dedupeKey,
      payload: { update_id: 1, text: "hello" },
    })
    assert.equal(replay.inserted, false)
    assert.equal(replay.event?.id, first.event.id)

    const claimed = await claimInboundEventById(
      first.event.id,
      "worker-1",
      15_000,
      3
    )
    assert.ok(claimed)
    assert.equal(claimed.status, "processing")
    assert.equal(claimed.attempts, 1)

    // Second worker cannot claim while processing
    assert.equal(
      await claimInboundEventById(first.event.id, "worker-2", 15_000, 3),
      null
    )
    await markInboundEventProcessed(first.event.id)

    // Final-attempt expired lease quarantine
    const stuck = await recordInboundEvent({
      storeId: storeAId,
      connectionId: conn.id,
      provider: "telegram",
      eventType: "message",
      dedupeKey: `tgupd:${runSuffix}:stuck`,
      payload: { update_id: 2 },
    })
    assert.ok(stuck.event)
    await getDb()
      .update(inboundEvents)
      .set({
        status: "processing",
        attempts: 8,
        leaseUntil: new Date(Date.now() - 60_000),
        lockedBy: "dead-worker",
      })
      .where(eq(inboundEvents.id, stuck.event.id))

    const quarantined = await quarantineExpiredInboundEvents({ maxAttempts: 8 })
    assert.ok(quarantined >= 1)
    const [reloaded] = await getDb()
      .select()
      .from(inboundEvents)
      .where(eq(inboundEvents.id, stuck.event.id))
      .limit(1)
    assert.equal(reloaded?.status, "quarantined")
  })

  it("enforces outbound client idempotency, outbox lease sweep to unknown, and retry rules", async () => {
    const [conn] = await getDb()
      .select()
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, storeAId),
          eq(channelConnections.provider, "telegram")
        )
      )
      .limit(1)
    assert.ok(conn)

    const { customer, contact } = await upsertChannelContact({
      storeId: storeAId,
      connectionId: conn.id,
      provider: "telegram",
      externalUserId: "555000111",
      username: `cust_${runSuffix}`,
      firstName: "Dara",
    })
    const contactsList = await listChannelContactsForCustomer(
      storeAId,
      customer.id
    )
    assert.equal(contactsList.length, 1)
    assert.equal(contactsList[0]?.id, contact.id)

    const [conv] = await getDb()
      .insert(conversations)
      .values({
        storeId: storeAId,
        customerId: customer.id,
        channel: "telegram",
        externalChatId: 555000111,
        connectionId: conn.id,
        contactId: contact.id,
        externalThreadId: "555000111",
      })
      .returning()
    assert.ok(conv)

    const target = await resolveConversationChannelTarget(storeAId, conv.id)
    assert.equal(target?.externalThreadId, "555000111")
    assert.equal(target?.contactExternalUserId, "555000111")

    const senderId = randomUUID()
    const idempKey = randomUUID()

    // Insert fake sender user? senderUserId is nullable FK on messages; let's pass null or skip?
    // Wait: createOutboundMessageWithOutbox requires string senderUserId; insert a minimal user or check FK.
    // Let's check schema: messages.senderUserId references users.id, so let's create or look up? Actually better: insert a temp user or check if users exists.
    void senderId

    const [tempUser] = await getDb().execute(sql`
      INSERT INTO "users" ("display_name") VALUES ('Test Staff') RETURNING "id"
    `).then((res) => res.rows as Array<{ id: string }>)
    assert.ok(tempUser)

    try {
      const firstSend = await createOutboundMessageWithOutbox({
        storeId: storeAId,
        conversationId: conv.id,
        senderUserId: tempUser.id,
        body: "Hello from omnichannel",
        clientIdempotencyKey: idempKey,
      })
      assert.equal(firstSend.deduplicated, false)

      const dupSend = await createOutboundMessageWithOutbox({
        storeId: storeAId,
        conversationId: conv.id,
        senderUserId: tempUser.id,
        body: "Hello from omnichannel",
        clientIdempotencyKey: idempKey,
      })
      assert.equal(dupSend.deduplicated, true)
      assert.equal(dupSend.message.id, firstSend.message.id)
      assert.equal(dupSend.outbox.id, firstSend.outbox.id)

      const claimedOutbox = await claimMessageOutboxById(
        firstSend.outbox.id,
        "outbox-worker-1",
        15_000
      )
      assert.ok(claimedOutbox)
      assert.equal(claimedOutbox.state, "processing")

      const ctx = await loadOutboundDispatchContext(
        storeAId,
        firstSend.message.id
      )
      assert.ok(ctx)
      assert.equal(ctx.message.deliveryStatus, "sending")
      assert.ok(ctx.credential)

      // Simulate worker crash (lease expired) -> must transition to unknown, NOT resend
      await getDb()
        .update(messageOutbox)
        .set({ leaseUntil: new Date(Date.now() - 5_000) })
        .where(eq(messageOutbox.id, firstSend.outbox.id))

      const swept = await sweepExpiredMessageOutboxLeases()
      assert.ok(swept >= 1)

      const [afterSweepMsg] = await getDb()
        .select()
        .from(messages)
        .where(eq(messages.id, firstSend.message.id))
        .limit(1)
      assert.equal(afterSweepMsg?.deliveryStatus, "unknown")

      // Retry unknown without allowUnknown -> deterministically rejected
      await assert.rejects(
        () =>
          resetMessageForRetryWithOutbox({
            storeId: storeAId,
            conversationId: conv.id,
            messageId: firstSend.message.id,
          }),
        (err: unknown) => err instanceof InboxError && err.code === "CONFLICT"
      )

      // Retry unknown WITH allowUnknown -> resets both message and outbox to pending
      const retried = await resetMessageForRetryWithOutbox({
        storeId: storeAId,
        conversationId: conv.id,
        messageId: firstSend.message.id,
        allowUnknown: true,
      })
      assert.equal(retried.message.deliveryStatus, "pending")
      assert.equal(retried.outbox.state, "pending")
      assert.equal(retried.outbox.attempts, 0)

      // Dead-lettered message (attempts === maxAttempts) -> manual retry resets attempts to 0 and is claimable
      await getDb()
        .update(messages)
        .set({ deliveryStatus: "failed" })
        .where(eq(messages.id, firstSend.message.id))
      await getDb()
        .update(messageOutbox)
        .set({ state: "dead_letter", attempts: 8 })
        .where(eq(messageOutbox.id, firstSend.outbox.id))

      const retriedDeadLetter = await resetMessageForRetryWithOutbox({
        storeId: storeAId,
        conversationId: conv.id,
        messageId: firstSend.message.id,
      })
      assert.equal(retriedDeadLetter.message.deliveryStatus, "pending")
      assert.equal(retriedDeadLetter.outbox.state, "pending")
      assert.equal(retriedDeadLetter.outbox.attempts, 0)

      const reClaimed = await claimMessageOutboxById(
        retriedDeadLetter.outbox.id,
        "outbox-worker-2",
        15_000
      )
      assert.ok(reClaimed)
      assert.equal(reClaimed.state, "processing")
      assert.equal(reClaimed.attempts, 1)

      // Blocked message -> deterministically rejected
      await getDb()
        .update(messages)
        .set({ deliveryStatus: "blocked" })
        .where(eq(messages.id, firstSend.message.id))

      await assert.rejects(
        () =>
          resetMessageForRetryWithOutbox({
            storeId: storeAId,
            conversationId: conv.id,
            messageId: firstSend.message.id,
            allowUnknown: true,
          }),
        (err: unknown) => err instanceof InboxError && err.code === "CONFLICT"
      )
    } finally {
      await getDb().execute(
        sql`DELETE FROM "users" WHERE "id" = ${tempUser.id}::uuid`
      )
    }
  })

  it("backfills legacy Telegram store/customer/conversation/message rows and verifies parity", async () => {
    const db = getDb()
    const [custB] = await db
      .insert(customers)
      .values({
        storeId: storeBId,
        telegramUserId: 777000222,
        telegramUsername: `cust_b_${runSuffix}`,
        firstName: "Bora",
      })
      .returning()
    assert.ok(custB)

    const [convB] = await db
      .insert(conversations)
      .values({
        storeId: storeBId,
        customerId: custB.id,
        channel: "telegram",
        externalChatId: 777000222,
      })
      .returning()
    assert.ok(convB)

    const [msgB] = await db
      .insert(messages)
      .values({
        storeId: storeBId,
        conversationId: convB.id,
        direction: "inbound",
        type: "text",
        body: "Legacy message before backfill",
        deliveryStatus: "sent",
      })
      .returning()
    assert.ok(msgB)

    let afterStoreId: string | null = null
    for (;;) {
      const batch = await backfillTelegramChannelsBatch({
        afterStoreId,
        batchSize: 50,
      })
      afterStoreId = batch.nextAfterStoreId
      if (batch.done) break
    }

    const [reloadedConvB] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convB.id))
      .limit(1)
    assert.ok(reloadedConvB?.connectionId)
    assert.ok(reloadedConvB?.contactId)
    assert.equal(reloadedConvB?.externalThreadId, "777000222")

    const [reloadedMsgB] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgB.id))
      .limit(1)
    assert.equal(reloadedMsgB?.connectionId, reloadedConvB?.connectionId)

    const contactsB = await db
      .select()
      .from(channelContacts)
      .where(eq(channelContacts.storeId, storeBId))
    assert.equal(contactsB.length, 1)

    const parity = await verifyTelegramChannelBackfillParity()
    assert.equal(parity.anomalies.conversationsMissingConnection, 0)
    assert.equal(parity.anomalies.conversationsMissingContact, 0)
    assert.equal(parity.anomalies.conversationsMissingThreadId, 0)
    assert.equal(parity.anomalies.messagesMissingConnection, 0)
  })

  it("handles Messenger Page conflict/cap, 24h inbound window, echo, monotonic receipts, and deletion anonymization", async () => {
    const db = getDb()
    const pageId = `fbpage_${runSuffix}`
    const pageConn = await upsertMessengerPageConnection({
      storeId: storeAId,
      pageId,
      pageName: "Store A Messenger",
      pageCategory: "Retail",
      accessToken: "EAAB_test_page_token",
      scopes: ["pages_messaging", "pages_show_list"],
    })
    assert.equal(pageConn.provider, "messenger")
    assert.equal(pageConn.status, "active")

    const routed = await findActiveChannelConnectionByExternalAccount(
      "messenger",
      pageId
    )
    assert.equal(routed?.id, pageConn.id)

    // Cross-store Page conflict must throw CONFLICT
    await assert.rejects(
      () =>
        upsertMessengerPageConnection({
          storeId: storeBId,
          pageId,
          pageName: "Hijack Page",
          accessToken: "EAAB_other_token",
        }),
      (err: unknown) => err instanceof InboxError && err.code === "CONFLICT"
    )

    // Free plan default allows max 1 Messenger connection per store
    await assert.rejects(
      () =>
        upsertMessengerPageConnection({
          storeId: storeAId,
          pageId: `fbpage_second_${runSuffix}`,
          pageName: "Second Page",
          accessToken: "EAAB_second_token",
        }),
      (err: unknown) =>
        err instanceof InboxError && err.code === "ENTITLEMENT_LIMIT"
    )

    const psid = `psid_${runSuffix}`
    const inboundTime = new Date(Date.now() - 30 * 60 * 1000)
    const inboundRes = await recordChannelInboundMessage({
      storeId: storeAId,
      connectionId: pageConn.id,
      provider: "messenger",
      externalThreadId: psid,
      externalUserId: psid,
      providerMessageId: `m_in_${runSuffix}`,
      type: "text",
      body: "Do you have iced latte?",
      providerEventAt: inboundTime,
      actor: {
        displayName: "Vanna Messenger",
        firstName: "Vanna",
        lastName: "Sok",
        locale: "km_KH",
      },
    })
    assert.equal(inboundRes.inserted, true)
    assert.equal(inboundRes.customer.telegramUserId, null)
    assert.ok(inboundRes.conversation.policyWindowExpiresAt)
    assert.equal(inboundRes.conversation.messagingWindow?.canSend, true)

    const initialExpiry = inboundRes.conversation.policyWindowExpiresAt!

    // Echo must be idempotent and MUST NOT extend lastInboundAt / policyWindowExpiresAt
    const echoTime = new Date(Date.now() + 60 * 60 * 1000)
    const echo1 = await recordChannelEchoMessage({
      storeId: storeAId,
      connectionId: pageConn.id,
      provider: "messenger",
      externalThreadId: psid,
      providerMessageId: `m_echo_${runSuffix}`,
      type: "text",
      body: "Yes, $3.50!",
      providerEventAt: echoTime,
    })
    assert.ok(echo1)
    assert.equal(echo1.inserted, true)
    assert.equal(echo1.conversation.policyWindowExpiresAt, initialExpiry)

    const echoReplay = await recordChannelEchoMessage({
      storeId: storeAId,
      connectionId: pageConn.id,
      provider: "messenger",
      externalThreadId: psid,
      providerMessageId: `m_echo_${runSuffix}`,
      type: "text",
      body: "Yes, $3.50!",
      providerEventAt: echoTime,
    })
    assert.equal(echoReplay?.inserted, false)

    // Monotonic receipts: read_receipt -> read; out-of-order delivery_receipt must NOT regress to delivered
    const readUpdated = await applyChannelReceiptWatermark({
      storeId: storeAId,
      connectionId: pageConn.id,
      externalThreadId: psid,
      receiptKind: "read_receipt",
      externalMessageIds: [`m_echo_${runSuffix}`],
      watermarkAt: new Date(),
    })
    assert.equal(readUpdated.length, 1)
    assert.equal(readUpdated[0]?.deliveryStatus, "read")

    const regressed = await applyChannelReceiptWatermark({
      storeId: storeAId,
      connectionId: pageConn.id,
      externalThreadId: psid,
      receiptKind: "delivery_receipt",
      externalMessageIds: [`m_echo_${runSuffix}`],
      watermarkAt: new Date(),
    })
    assert.equal(regressed.length, 0)

    const [echoMsgReloaded] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, echo1.message.id))
      .limit(1)
    assert.equal(echoMsgReloaded?.deliveryStatus, "read")

    // Echo reconciliation of an unknown outbound message + markMessageOutboxResult 23505 race guard
    const [tempStaff] = await db.execute(sql`
      INSERT INTO "users" ("display_name") VALUES ('Echo Staff') RETURNING "id"
    `).then((res) => res.rows as Array<{ id: string }>)
    assert.ok(tempStaff)

    try {
      const unknownSend = await createOutboundMessageWithOutbox({
        storeId: storeAId,
        conversationId: inboundRes.conversation.id,
        senderUserId: tempStaff.id,
        body: "Timed out outbound",
        clientIdempotencyKey: randomUUID(),
      })
      await db
        .update(messages)
        .set({ deliveryStatus: "unknown", deliveryError: "Timeout" })
        .where(eq(messages.id, unknownSend.message.id))
      await db
        .update(messageOutbox)
        .set({ state: "unknown" })
        .where(eq(messageOutbox.id, unknownSend.outbox.id))

      const reconciledMid = `m_reconciled_${runSuffix}`
      const reconciled = await recordChannelEchoMessage({
        storeId: storeAId,
        connectionId: pageConn.id,
        provider: "messenger",
        externalThreadId: psid,
        providerMessageId: reconciledMid,
        reconcileMessageId: unknownSend.message.id,
        type: "text",
        body: "Timed out outbound",
      })
      assert.equal(reconciled?.inserted, false)
      assert.equal(reconciled?.reconciled, true)
      assert.equal(reconciled?.message.id, unknownSend.message.id)
      assert.equal(reconciled?.message.deliveryStatus, "sent")
      assert.equal(reconciled?.message.providerMessageId, reconciledMid)

      const outboundRowsWithMid = await db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, inboundRes.conversation.id),
            eq(messages.providerMessageId, reconciledMid)
          )
        )
      assert.equal(outboundRowsWithMid.length, 1)

      // Race: echo already claimed m_echo_${runSuffix} on echo1.message.id, now outbox result arrives for another row
      const racingSend = await createOutboundMessageWithOutbox({
        storeId: storeAId,
        conversationId: inboundRes.conversation.id,
        senderUserId: tempStaff.id,
        body: "Racing outbox",
        clientIdempotencyKey: randomUUID(),
      })
      await markMessageOutboxResult({
        outboxId: racingSend.outbox.id,
        storeId: storeAId,
        state: "sent",
        providerMessageId: `m_echo_${runSuffix}`,
      })
      const [racingReloaded] = await db
        .select()
        .from(messages)
        .where(eq(messages.id, racingSend.message.id))
        .limit(1)
      assert.equal(racingReloaded?.deliveryStatus, "sent")
      assert.equal(racingReloaded?.providerMessageId, null)
    } finally {
      await db.execute(
        sql`DELETE FROM "users" WHERE "id" = ${tempStaff.id}::uuid`
      )
    }

    // Create an order linked to this customer to verify deletion anonymizes PII while preserving orders
    const [orderRow] = await db
      .insert(orders)
      .values({
        storeId: storeAId,
        customerId: inboundRes.customer.id,
        orderNumber: `HB-MSG-${runSuffix}`,
        status: "paid",
        paymentMethod: "khqr_direct",
        currency: "USD",
        subtotalMinor: 350,
        totalMinor: 350,
        expiresAt: new Date(Date.now() + 3600_000),
      })
      .returning({ id: orders.id })
    assert.ok(orderRow)

    const scrubbed = await anonymizeChannelContactForDeletion("messenger", psid)
    assert.equal(scrubbed.scrubbedContacts, 1)
    assert.equal(scrubbed.scrubbedCustomers, 1)

    const [scrubbedCustomer] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, inboundRes.customer.id))
      .limit(1)
    assert.equal(scrubbedCustomer?.firstName, "Deleted")

    const [preservedOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderRow.id))
      .limit(1)
    assert.equal(preservedOrder?.orderNumber, `HB-MSG-${runSuffix}`)

    const disconnected = await disconnectChannelConnection(storeAId, pageConn.id)
    assert.equal(disconnected?.status, "disconnected")
    assert.equal(disconnected?.externalAccountId, pageId)
    assert.equal(
      await findActiveChannelConnectionByExternalAccount("messenger", pageId),
      null
    )
  })
})
