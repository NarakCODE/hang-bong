import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { Order, PaymentTransaction } from "@hangbong/db"

import {
  computeSettlementRollupDates,
  runPaywayReconcileSweep,
} from "../src/payway-reconcile-pure.js"

function makePendingTx(id: string, tranId: string): PaymentTransaction {
  return {
    id,
    storeId: "11111111-1111-4111-8111-111111111111",
    orderId: "22222222-2222-4222-8222-222222222222",
    customerId: "33333333-3333-4333-8333-333333333333",
    purpose: "order",
    method: "aba_payway",
    provider: "aba_payway",
    tranId,
    txType: "full",
    parentTransactionId: null,
    paymentOption: "abapay_khqr",
    exchangeRateKhr: 4100,
    tier: null,
    amountMinor: 1500,
    currency: "USD",
    status: "pending",
    khqrMd5: null,
    khqrString: null,
    khqrImageUrl: null,
    abapayDeeplink: null,
    checkoutUrl: null,
    externalRef: null,
    rawJson: null,
    callbackPayloadJson: null,
    settledAt: null,
    expiresAt: null,
    createdAt: new Date("2026-12-03T10:00:00.000Z"),
    updatedAt: new Date("2026-12-03T10:00:00.000Z"),
  }
}

describe("payway reconciliation worker helpers", () => {
  it("computes yesterday and today dates in target timezone", () => {
    const [yesterday, today] = computeSettlementRollupDates(
      new Date("2026-12-03T18:00:00.000Z"),
      "Asia/Phnom_Penh"
    )
    assert.equal(yesterday, "2026-12-03")
    assert.equal(today, "2026-12-04")
  })

  it("settles confirmed transactions, marks failed ones, and skips errors safely", async () => {
    const pending = [
      makePendingTx("tx-settled", "TRAN_OK"),
      makePendingTx("tx-failed", "TRAN_FAIL"),
      makePendingTx("tx-error", "TRAN_ERR"),
    ]
    const settledNotifications: string[] = []
    const markedFailed: string[] = []
    const loggedErrors: string[] = []

    const res = await runPaywayReconcileSweep({
      limit: 25,
      listPending: async () => pending,
      getStoreCredentials: async () => ({
        environment: "sandbox",
        merchantId: "M1",
        apiKey: "K1",
      }),
      checkTransaction: async (tx) => {
        if (tx.tranId === "TRAN_OK") {
          return {
            state: "settled",
            tranId: tx.tranId,
            apv: "APV1",
            amountMinor: tx.amountMinor,
            currency: "USD",
            raw: { status: 0 },
          }
        }
        if (tx.tranId === "TRAN_FAIL") {
          return {
            state: "failed",
            tranId: tx.tranId,
            message: "DECLINED",
            raw: { status: 1 },
          }
        }
        return {
          state: "error",
          tranId: tx.tranId,
          message: "PayWay HTTP 503",
          raw: {},
        }
      },
      settleByTranId: async ({ tranId }) => ({
        alreadySettled: false,
        transaction: makePendingTx("tx-settled", tranId),
        order: {
          id: "22222222-2222-4222-8222-222222222222",
          storeId: "11111111-1111-4111-8111-111111111111",
          orderNumber: "HB-000001",
        } as Order,
      }),
      markFailed: async (txId) => {
        markedFailed.push(txId)
      },
      onOrderSettled: async (order) => {
        settledNotifications.push(order.id)
      },
      logger: {
        error: (msg: unknown) => loggedErrors.push(String(msg)),
        log: () => {},
      },
    })

    assert.deepEqual(res, {
      checked: 3,
      settled: 1,
      failed: 1,
      errors: 1,
    })
    assert.deepEqual(settledNotifications, [
      "22222222-2222-4222-8222-222222222222",
    ])
    assert.deepEqual(markedFailed, ["tx-failed"])
    assert.equal(loggedErrors.length, 1)
  })
})
