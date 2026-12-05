import {
  formatMinor,
  type InboxConversation,
  type InboxMessage,
  type PaymentRequest,
  type TelegramOutboundJob,
  type WsServerFrame,
} from "@hangbong/contracts"
import {
  checkTransactionByMd5,
  markPaymentRaw,
  markPaymentRequestReviewRequired,
  settleTier2Payment,
  verifyPaymentRequestAtomically,
  type OutboxEventDto,
} from "@hangbong/db"

const POLL_CONCURRENCY = 5

export type KhqrPollCandidate = {
  id: string
  khqrMd5: string | null
  amountMinor: number
  currency: "USD" | "KHR"
}

export type PaymentRequestPollCandidate = {
  id: string
  storeId: string
  khqrMd5: string | null
  amountMinor: number
  currency: "USD" | "KHR"
}

export type OutboxDispatchDeps = {
  publishInboxFrame: (storeId: string, frame: WsServerFrame) => Promise<void>
  enqueueTelegram: (jobs: TelegramOutboundJob[]) => Promise<void>
  getCustomerChatId: (customerId: string) => Promise<number | null>
  hasBotToken: (storeId: string) => Promise<boolean>
  hasDigitalFulfillment: (orderId: string) => Promise<boolean>
  getOrderSyncProductIds: (orderId: string) => Promise<string[]>
  markProcessed: (
    eventId: string,
    claimGeneration?: number
  ) => Promise<unknown>
  recordFailure: (
    eventId: string,
    errorMessage: string,
    claimGeneration?: number
  ) => Promise<unknown>
  onOrderPaid?: (storeId: string, orderId: string) => Promise<void>
}

export async function dispatchPaymentOutboxEvents(
  events: ReadonlyArray<OutboxEventDto>,
  deps: OutboxDispatchDeps
): Promise<{ processed: number; failed: number }> {
  let processed = 0
  let failed = 0

  for (const event of events) {
    try {
      const payload = event.payload as {
        paymentRequest?: PaymentRequest
        conversation?: InboxConversation | null
        receiptMessage?: InboxMessage | null
      }
      const pr = payload.paymentRequest
      if (!pr) {
        await deps.markProcessed(event.id, event.claimGeneration)
        processed += 1
        continue
      }

      const storeId = pr.storeId
      await deps.publishInboxFrame(storeId, {
        type: "payment.verified",
        storeId,
        paymentRequest: pr,
        conversationId: pr.conversationId,
      })
      await deps.publishInboxFrame(storeId, {
        type: "inbox.payment_request.updated",
        storeId,
        paymentRequest: pr,
      })

      if (payload.receiptMessage && payload.conversation) {
        await deps.publishInboxFrame(storeId, {
          type: "inbox.message.created",
          storeId,
          conversationId: payload.conversation.id,
          message: payload.receiptMessage,
        })
        await deps.publishInboxFrame(storeId, {
          type: "inbox.conversation.updated",
          storeId,
          conversation: payload.conversation,
        })
      }

      const jobs: TelegramOutboundJob[] = []
      const convThreadId = Number(payload.conversation?.externalThreadId)
      const chatId =
        (Number.isSafeInteger(convThreadId) ? convThreadId : null) ??
        (pr.customerId ? await deps.getCustomerChatId(pr.customerId) : null)

      if (chatId !== null && (await deps.hasBotToken(storeId))) {
        jobs.push({
          groupKey: storeId,
          storeId,
          chatId,
          kind: "text",
          text: `Payment verified: ${pr.title} (${formatMinor(pr.amountMinor, pr.currency)}).`,
        })
        if (pr.orderId && (await deps.hasDigitalFulfillment(pr.orderId))) {
          jobs.push({
            groupKey: storeId,
            storeId,
            chatId,
            kind: "digital_keys",
            orderId: pr.orderId,
          })
        }
      }

      if (pr.orderId) {
        const syncProductIds = await deps.getOrderSyncProductIds(pr.orderId)
        for (const productId of syncProductIds) {
          jobs.push({
            groupKey: storeId,
            storeId,
            chatId: 0,
            kind: "channel_product_sync",
            productId,
          })
        }
        if (deps.onOrderPaid) {
          await deps.onOrderPaid(storeId, pr.orderId)
        }
      }

      if (jobs.length > 0) {
        await deps.enqueueTelegram(jobs)
      }

      await deps.markProcessed(event.id, event.claimGeneration)
      processed += 1
    } catch (error) {
      failed += 1
      const msg =
        error instanceof Error
          ? error.message
          : "Outbox dispatch failed"
      await deps
        .recordFailure(event.id, msg, event.claimGeneration)
        .catch(() => {})
    }
  }

  return { processed, failed }
}

export type KhqrPollBatchDeps = {
  token: string | undefined
  baseUrl: string
  limit: number
  listPending: (limit: number) => Promise<KhqrPollCandidate[]>
  onSettled: (
    amountMinor: number,
    currency: "USD" | "KHR",
    result: Awaited<ReturnType<typeof settleTier2Payment>>
  ) => Promise<void>
  listPendingPaymentRequests?: (
    limit: number
  ) => Promise<PaymentRequestPollCandidate[]>
  verifyPaymentRequest?: typeof verifyPaymentRequestAtomically
  markPaymentRequestReview?: typeof markPaymentRequestReviewRequired
  onPaymentRequestReviewRequired?: (pr: PaymentRequest) => Promise<void>
  claimOutboxEvents?: (limit: number) => Promise<OutboxEventDto[]>
  dispatchOutboxEvents?: (
    events: ReadonlyArray<OutboxEventDto>
  ) => Promise<unknown>
  checkMd5?: typeof checkTransactionByMd5
  markRaw?: typeof markPaymentRaw
  settlePayment?: typeof settleTier2Payment
  logger?: Pick<Console, "warn" | "error">
}

export async function runKhqrPollBatch(deps: KhqrPollBatchDeps): Promise<{
  skipped?: true
  reason?: "missing_token" | "unauthorized" | "rate_limited"
  settled: number
}> {
  const log = deps.logger ?? console

  async function drainPendingOutbox(): Promise<void> {
    if (!deps.claimOutboxEvents || !deps.dispatchOutboxEvents) return
    const pendingEvents = await deps.claimOutboxEvents(25)
    if (pendingEvents.length > 0) {
      await deps.dispatchOutboxEvents(pendingEvents)
    }
  }

  const token = deps.token?.trim()
  if (!token) {
    log.error(
      JSON.stringify({
        scope: "khqr-poller",
        alert: "bakong_token_missing",
        event: "poll_skipped",
        message:
          "BAKONG_API_TOKEN is missing; skipping pending KHQR verification batch",
      })
    )
    await drainPendingOutbox()
    return { skipped: true, reason: "missing_token", settled: 0 }
  }

  const checkMd5 = deps.checkMd5 ?? checkTransactionByMd5
  const markRaw = deps.markRaw ?? markPaymentRaw
  const settlePayment = deps.settlePayment ?? settleTier2Payment
  const verifyPr = deps.verifyPaymentRequest ?? verifyPaymentRequestAtomically
  const markPrReview =
    deps.markPaymentRequestReview ?? markPaymentRequestReviewRequired

  const payments = await deps.listPending(deps.limit)
  const candidates = payments.filter(
    (payment): payment is KhqrPollCandidate & { khqrMd5: string } =>
      Boolean(payment.khqrMd5)
  )
  let settled = 0
  let haltedReason: "missing_token" | "unauthorized" | "rate_limited" | null =
    null
  let alertEmitted = false

  function handleCheckFailure(
    check:
      | { state: "skipped"; code: "missing_token"; reason: string }
      | {
          state: "error"
          code: "unauthorized" | "rate_limited" | "http_error"
          status: number
          retryAfterSeconds?: number
          message: string
        },
    targetId: string,
    batchSize: number
  ): "halt" | "continue" {
    if (check.state === "skipped") {
      haltedReason = "missing_token"
      if (!alertEmitted) {
        alertEmitted = true
        log.error(
          JSON.stringify({
            scope: "khqr-poller",
            alert: "bakong_token_missing",
            paymentId: targetId,
            pendingBatchSize: batchSize,
            message: check.reason,
          })
        )
      }
      return "halt"
    }
    if (check.code === "unauthorized") {
      haltedReason = "unauthorized"
      if (!alertEmitted) {
        alertEmitted = true
        log.error(
          JSON.stringify({
            scope: "khqr-poller",
            alert: "bakong_token_expired",
            status: check.status,
            paymentId: targetId,
            pendingBatchSize: batchSize,
            detail: check.message,
            message:
              "Pending KHQR verification is stalled until BAKONG_API_TOKEN is rotated",
          })
        )
      }
      return "halt"
    }
    if (check.code === "rate_limited") {
      haltedReason = "rate_limited"
      if (!alertEmitted) {
        alertEmitted = true
        log.warn(
          JSON.stringify({
            scope: "khqr-poller",
            alert: "bakong_rate_limited",
            status: check.status,
            ...(check.retryAfterSeconds !== undefined
              ? { retryAfterSeconds: check.retryAfterSeconds }
              : {}),
            paymentId: targetId,
            pendingBatchSize: batchSize,
            detail: check.message,
          })
        )
      }
      return "halt"
    }
    log.error(
      JSON.stringify({
        scope: "khqr-poller",
        alert: "bakong_http_error",
        status: check.status,
        paymentId: targetId,
        detail: check.message,
      })
    )
    return "continue"
  }

  let cursor = 0
  async function workerLoop(): Promise<void> {
    while (!haltedReason) {
      const index = cursor
      cursor += 1
      const payment = candidates[index]
      if (!payment) return

      const check = await checkMd5({
        md5: payment.khqrMd5,
        expectedAmountMinor: payment.amountMinor,
        expectedCurrency: payment.currency,
        token,
        baseUrl: deps.baseUrl,
        log: false,
      })
      if (haltedReason) return

      if (check.state === "skipped" || check.state === "error") {
        if (handleCheckFailure(check, payment.id, candidates.length) === "halt") {
          return
        }
        continue
      }
      if (check.state === "mismatch") {
        await markRaw(payment.id, check.raw)
        continue
      }
      if (check.state !== "settled") continue
      const result = await settlePayment(payment.id, {
        externalRef: check.hash,
        raw: check.raw,
      })
      if (!result.applied) continue
      settled += 1
      await deps.onSettled(payment.amountMinor, payment.currency, result)
    }
  }

  const workers = Array.from(
    { length: Math.min(POLL_CONCURRENCY, candidates.length) },
    () => workerLoop()
  )
  await Promise.all(workers)

  if (!haltedReason && deps.listPendingPaymentRequests) {
    const rawPrs = await deps.listPendingPaymentRequests(deps.limit)
    const prCandidates = rawPrs.filter(
      (pr): pr is PaymentRequestPollCandidate & { khqrMd5: string } =>
        Boolean(pr.khqrMd5)
    )
    let prCursor = 0

    async function prWorkerLoop(): Promise<void> {
      while (!haltedReason) {
        const index = prCursor
        prCursor += 1
        const pr = prCandidates[index]
        if (!pr) return

        const check = await checkMd5({
          md5: pr.khqrMd5,
          expectedAmountMinor: pr.amountMinor,
          expectedCurrency: pr.currency,
          token,
          baseUrl: deps.baseUrl,
          log: false,
        })
        if (haltedReason) return

        if (check.state === "skipped" || check.state === "error") {
          if (handleCheckFailure(check, pr.id, prCandidates.length) === "halt") {
            return
          }
          continue
        }
        if (check.state === "mismatch") {
          const updated = await markPrReview({
            paymentRequestId: pr.id,
            storeId: pr.storeId,
            providerRaw: check.raw,
          })
          if (updated && deps.onPaymentRequestReviewRequired) {
            await deps.onPaymentRequestReviewRequired(updated)
          }
          continue
        }
        if (check.state !== "settled") continue
        try {
          const verified = await verifyPr({
            paymentRequestId: pr.id,
            storeId: pr.storeId,
            source: "provider_verified",
            providerTxRef: check.hash,
            providerRaw: check.raw,
          })
          if (!verified.applied) continue
          settled += 1
          if (deps.dispatchOutboxEvents && verified.outboxEvents.length > 0) {
            await deps.dispatchOutboxEvents(verified.outboxEvents)
          }
        } catch (error) {
          log.error(
            JSON.stringify({
              scope: "khqr-poller",
              alert: "payment_request_verify_error",
              paymentRequestId: pr.id,
              storeId: pr.storeId,
              detail: error instanceof Error ? error.message : "Verify failed",
            })
          )
        }
      }
    }

    const prWorkers = Array.from(
      { length: Math.min(POLL_CONCURRENCY, prCandidates.length) },
      () => prWorkerLoop()
    )
    await Promise.all(prWorkers)
  }

  await drainPendingOutbox()

  return haltedReason
    ? { skipped: true, reason: haltedReason, settled }
    : { settled }
}
