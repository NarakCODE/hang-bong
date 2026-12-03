import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type {
  InboxConversation,
  InboxMessage,
  PaymentRequest,
  TelegramOutboundJob,
  WsServerFrame,
} from "@hangbong/contracts"
import type { OutboxEventDto } from "@hangbong/db"

import {
  dispatchPaymentOutboxEvents,
  runKhqrPollBatch,
} from "../src/khqr-poller-batch.js"

function makeLogger() {
  const warnings: string[] = []
  const errors: string[] = []
  return {
    warnings,
    errors,
    logger: {
      warn(msg: unknown) {
        warnings.push(String(msg))
      },
      error(msg: unknown) {
        errors.push(String(msg))
      },
    },
  }
}

const samplePayments = [
  { id: "pay-1", khqrMd5: "md5-1", amountMinor: 1000, currency: "USD" as const },
  { id: "pay-2", khqrMd5: "md5-2", amountMinor: 2000, currency: "USD" as const },
  { id: "pay-3", khqrMd5: "md5-3", amountMinor: 3000, currency: "USD" as const },
]

describe("runKhqrPollBatch", () => {
  it("logs missing-token error and skips when BAKONG_API_TOKEN is missing", async () => {
    const { warnings, errors, logger } = makeLogger()
    let listCalled = false

    const res = await runKhqrPollBatch({
      token: undefined,
      baseUrl: "https://api-bakong.nbc.gov.kh",
      limit: 25,
      listPending: async () => {
        listCalled = true
        return []
      },
      onSettled: async () => {},
      logger,
    })

    assert.deepEqual(res, { skipped: true, reason: "missing_token", settled: 0 })
    assert.equal(listCalled, false)
    assert.equal(warnings.length, 0)
    assert.equal(errors.length, 1)
    const parsed = JSON.parse(errors[0]!) as Record<string, unknown>
    assert.equal(parsed.scope, "khqr-poller")
    assert.equal(parsed.alert, "bakong_token_missing")
  })

  it("halts batch and emits one expired-token error on 401", async () => {
    const { warnings, errors, logger } = makeLogger()

    const res = await runKhqrPollBatch({
      token: "expired-token",
      baseUrl: "https://api-bakong.nbc.gov.kh",
      limit: 25,
      listPending: async () => samplePayments,
      onSettled: async () => {},
      checkMd5: async () => ({
        state: "error",
        code: "unauthorized",
        status: 401,
        message: "Bakong API returned 401 Unauthorized",
        raw: { status: 401 },
      }),
      logger,
    })

    assert.deepEqual(res, { skipped: true, reason: "unauthorized", settled: 0 })
    assert.equal(warnings.length, 0)
    assert.equal(errors.length, 1)
    const parsed = JSON.parse(errors[0]!) as Record<string, unknown>
    assert.equal(parsed.alert, "bakong_token_expired")
    assert.equal(parsed.status, 401)
    assert.equal(parsed.pendingBatchSize, 3)
  })

  it("halts batch and emits one rate-limited warning on 429", async () => {
    const { warnings, errors, logger } = makeLogger()

    const res = await runKhqrPollBatch({
      token: "valid-token",
      baseUrl: "https://api-bakong.nbc.gov.kh",
      limit: 25,
      listPending: async () => samplePayments,
      onSettled: async () => {},
      checkMd5: async () => ({
        state: "error",
        code: "rate_limited",
        status: 429,
        retryAfterSeconds: 45,
        message: "Bakong API returned 429 Rate Limited",
        raw: { status: 429 },
      }),
      logger,
    })

    assert.deepEqual(res, { skipped: true, reason: "rate_limited", settled: 0 })
    assert.equal(errors.length, 0)
    assert.equal(warnings.length, 1)
    const parsed = JSON.parse(warnings[0]!) as Record<string, unknown>
    assert.equal(parsed.alert, "bakong_rate_limited")
    assert.equal(parsed.status, 429)
    assert.equal(parsed.retryAfterSeconds, 45)
    assert.equal(parsed.pendingBatchSize, 3)
  })

  it("verifies Tier-2 payment requests as provider_verified and dispatches outbox events idempotently", async () => {
    const now = "2026-12-02T16:00:00.000Z"
    const storeId = "55555555-5555-4555-8555-555555555555"
    const prId = "44444444-4444-4444-8444-444444444444"
    const convId = "66666666-6666-4666-8666-666666666666"
    const custId = "77777777-7777-4777-8777-777777777777"

    const verifiedPr: PaymentRequest = {
      id: prId,
      storeId,
      conversationId: convId,
      customerId: custId,
      orderId: null,
      createdByUserId: null,
      publicToken: "tok_worker_1",
      status: "verified",
      amountMinor: 2500,
      currency: "USD",
      title: "Custom Invoice #1",
      note: null,
      khqrTier: "tier2",
      recipientBakongAccountId: "merchant@aba",
      recipientMerchantName: "HangBong",
      recipientMerchantCity: "Phnom Penh",
      khqrString: "000201",
      khqrMd5: "pr-md5-1",
      khqrImageUrl: null,
      verificationSource: "provider_verified",
      providerTxRef: "bakong-hash-99",
      providerRaw: { responseCode: 0 },
      slipAttachmentId: null,
      verifiedByUserId: null,
      verifiedAt: now,
      auditNote: null,
      receiptMessageId: "99999999-9999-4999-8999-999999999999",
      expiresAt: now,
      createdAt: now,
      updatedAt: now,
    }

    const receiptMessage: InboxMessage = {
      id: "99999999-9999-4999-8999-999999999999",
      seq: 12,
      storeId,
      conversationId: convId,
      direction: "system",
      type: "receipt",
      body: "Payment verified: Custom Invoice #1 ($25.00)",
      metadata: {},
      senderUserId: null,
      providerMessageId: null,
      deliveryStatus: "sent",
      deliveryError: null,
      attachments: [],
      createdAt: now,
    }

    const conversation: InboxConversation = {
      id: convId,
      storeId,
      customerId: custId,
      channel: "telegram",
      externalChatId: 123456,
      status: "open",
      automationPausedAt: null,
      automationPausedBy: null,
      lastMessageSeq: 12,
      lastMessagePreview: "Payment verified: Custom Invoice #1 ($25.00)",
      lastMessageAt: now,
      customer: {
        id: custId,
        telegramUserId: 123456,
        telegramUsername: "buyer",
        firstName: "Sokha",
        lastName: null,
        phone: null,
        avatarUrl: null,
        languageCode: "en",
      },
      createdAt: now,
      updatedAt: now,
    }

    const outboxEvent: OutboxEventDto = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      storeId,
      eventType: "payment.verified",
      aggregateType: "payment_request",
      aggregateId: prId,
      dedupeKey: `payment_verified:${prId}`,
      payload: {
        paymentRequest: verifiedPr,
        conversation,
        receiptMessage,
      },
      attempts: 1,
      lastError: null,
      processedAt: null,
      createdAt: now,
    }

    const publishedFrames: WsServerFrame[] = []
    const enqueuedJobs: TelegramOutboundJob[] = []
    const processedEventIds: string[] = []
    const verifyCalls: Array<Record<string, unknown>> = []
    let outboxDrained = false

    const res = await runKhqrPollBatch({
      token: "valid-token",
      baseUrl: "https://api-bakong.nbc.gov.kh",
      limit: 25,
      listPending: async () => [],
      onSettled: async () => {},
      listPendingPaymentRequests: async () => [
        {
          id: prId,
          storeId,
          khqrMd5: "pr-md5-1",
          amountMinor: 2500,
          currency: "USD",
        },
      ],
      checkMd5: async () => ({
        state: "settled",
        hash: "bakong-hash-99",
        amountMinor: 2500,
        currency: "USD",
        raw: { responseCode: 0 },
      }),
      verifyPaymentRequest: async (input) => {
        verifyCalls.push(input)
        return {
          applied: true,
          alreadyVerified: false,
          paymentRequest: verifiedPr,
          receiptMessage,
          conversation,
          outboxEvents: [outboxEvent],
        }
      },
      claimOutboxEvents: async () => {
        if (outboxDrained) return []
        return [outboxEvent]
      },
      dispatchOutboxEvents: async (events) => {
        outboxDrained = true
        await dispatchPaymentOutboxEvents(events, {
          publishInboxFrame: async (_s, frame) => {
            publishedFrames.push(frame)
          },
          enqueueTelegram: async (jobs) => {
            enqueuedJobs.push(...jobs)
          },
          getCustomerChatId: async () => 123456,
          hasBotToken: async () => true,
          hasDigitalFulfillment: async () => false,
          getOrderSyncProductIds: async () => [],
          markProcessed: async (id) => {
            processedEventIds.push(id)
          },
          recordFailure: async () => {},
        })
      },
    })

    assert.deepEqual(res, { settled: 1 })
    assert.equal(verifyCalls.length, 1)
    assert.equal(verifyCalls[0]?.source, "provider_verified")
    assert.equal(verifyCalls[0]?.providerTxRef, "bakong-hash-99")
    assert.deepEqual(
      publishedFrames.map((frame) => frame.type),
      [
        "payment.verified",
        "inbox.payment_request.updated",
        "inbox.message.created",
        "inbox.conversation.updated",
      ]
    )
    assert.equal(enqueuedJobs.length, 1)
    assert.equal(enqueuedJobs[0]?.chatId, 123456)
    assert.deepEqual(processedEventIds, [outboxEvent.id])
  })

  it("marks mismatched Tier-2 payment requests as review_required and emits update", async () => {
    const storeId = "55555555-5555-4555-8555-555555555555"
    const prId = "44444444-4444-4444-8444-444444444444"
    const now = "2026-12-02T16:00:00.000Z"
    const reviewUpdates: PaymentRequest[] = []

    const res = await runKhqrPollBatch({
      token: "valid-token",
      baseUrl: "https://api-bakong.nbc.gov.kh",
      limit: 25,
      listPending: async () => [],
      onSettled: async () => {},
      listPendingPaymentRequests: async () => [
        {
          id: prId,
          storeId,
          khqrMd5: "pr-md5-mismatch",
          amountMinor: 2500,
          currency: "USD",
        },
      ],
      checkMd5: async () => ({
        state: "mismatch",
        raw: { responseCode: 0, data: { amount: 10 } },
      }),
      markPaymentRequestReview: async (input) => ({
        id: input.paymentRequestId,
        storeId: input.storeId ?? storeId,
        conversationId: null,
        customerId: null,
        orderId: null,
        createdByUserId: null,
        publicToken: "tok_mismatch",
        status: "review_required",
        amountMinor: 2500,
        currency: "USD",
        title: "Mismatch test",
        note: null,
        khqrTier: "tier2",
        recipientBakongAccountId: "merchant@aba",
        recipientMerchantName: "HangBong",
        recipientMerchantCity: "Phnom Penh",
        khqrString: null,
        khqrMd5: "pr-md5-mismatch",
        khqrImageUrl: null,
        verificationSource: null,
        providerTxRef: null,
        providerRaw: input.providerRaw ?? null,
        slipAttachmentId: null,
        verifiedByUserId: null,
        verifiedAt: null,
        auditNote: null,
        receiptMessageId: null,
        expiresAt: now,
        createdAt: now,
        updatedAt: now,
      }),
      onPaymentRequestReviewRequired: async (pr) => {
        reviewUpdates.push(pr)
      },
    })

    assert.deepEqual(res, { settled: 0 })
    assert.equal(reviewUpdates.length, 1)
    assert.equal(reviewUpdates[0]?.status, "review_required")
  })

  it("preserves 401 halt when polling payment requests and records outbox failure cleanly", async () => {
    const { warnings, errors, logger } = makeLogger()
    const failedEvents: Array<{ id: string; msg: string }> = []
    const processedEvents: string[] = []
    const now = "2026-12-02T16:00:00.000Z"

    const res = await runKhqrPollBatch({
      token: "expired-token",
      baseUrl: "https://api-bakong.nbc.gov.kh",
      limit: 25,
      listPending: async () => [],
      onSettled: async () => {},
      listPendingPaymentRequests: async () => [
        {
          id: "pr-1",
          storeId: "store-1",
          khqrMd5: "md5-1",
          amountMinor: 1000,
          currency: "USD",
        },
        {
          id: "pr-2",
          storeId: "store-1",
          khqrMd5: "md5-2",
          amountMinor: 2000,
          currency: "USD",
        },
      ],
      checkMd5: async () => ({
        state: "error",
        code: "unauthorized",
        status: 401,
        message: "Bakong API returned 401 Unauthorized",
        raw: { status: 401 },
      }),
      claimOutboxEvents: async () => [
        {
          id: "evt-fail",
          storeId: "store-1",
          eventType: "payment.verified",
          aggregateType: "payment_request",
          aggregateId: "pr-1",
          dedupeKey: "payment_verified:pr-1",
          payload: {
            paymentRequest: {
              id: "pr-1",
              storeId: "store-1",
              conversationId: null,
              customerId: null,
              orderId: null,
              createdByUserId: null,
              publicToken: "tok_1",
              status: "verified",
              amountMinor: 1000,
              currency: "USD",
              title: "One",
              note: null,
              khqrTier: "tier2",
              recipientBakongAccountId: "a",
              recipientMerchantName: "b",
              recipientMerchantCity: "c",
              khqrString: null,
              khqrMd5: null,
              khqrImageUrl: null,
              verificationSource: "staff_confirmed",
              providerTxRef: null,
              providerRaw: null,
              slipAttachmentId: null,
              verifiedByUserId: null,
              verifiedAt: now,
              auditNote: "ok",
              receiptMessageId: null,
              expiresAt: now,
              createdAt: now,
              updatedAt: now,
            },
          },
          attempts: 1,
          lastError: null,
          processedAt: null,
          createdAt: now,
        },
        {
          id: "evt-empty",
          storeId: "store-1",
          eventType: "payment.verified",
          aggregateType: "payment_request",
          aggregateId: "pr-2",
          dedupeKey: "payment_verified:pr-2",
          payload: {},
          attempts: 1,
          lastError: null,
          processedAt: null,
          createdAt: now,
        },
      ],
      dispatchOutboxEvents: async (events) => {
        await dispatchPaymentOutboxEvents(events, {
          publishInboxFrame: async () => {
            throw new Error("Redis temporarily down")
          },
          enqueueTelegram: async () => {},
          getCustomerChatId: async () => null,
          hasBotToken: async () => false,
          hasDigitalFulfillment: async () => false,
          getOrderSyncProductIds: async () => [],
          markProcessed: async (id) => {
            processedEvents.push(id)
          },
          recordFailure: async (id, msg) => {
            failedEvents.push({ id, msg })
          },
        })
      },
      logger,
    })

    assert.deepEqual(res, { skipped: true, reason: "unauthorized", settled: 0 })
    assert.equal(warnings.length, 0)
    assert.equal(errors.length, 1)
    assert.deepEqual(failedEvents, [
      { id: "evt-fail", msg: "Redis temporarily down" },
    ])
    assert.deepEqual(processedEvents, ["evt-empty"])
  })
})
