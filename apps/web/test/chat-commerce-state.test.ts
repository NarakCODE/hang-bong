import assert from "node:assert/strict"
import test from "node:test"

import type { PaymentRequest } from "@hangbong/contracts"
import {
  applyPaymentVerifiedFrame,
  buildPublicPayUrl,
  countActionablePaymentRequests,
  formatMinorForInput,
  formatRemainingCountdown,
  formatSeparateCurrencyTotals,
  formatVerificationSourceLabel,
  isPaymentVerificationSourceProvider,
  parseMinorAmountInput,
  recomputeCurrencyTotals,
  upsertPaymentRequest,
} from "@/lib/chat-commerce-state"

const STORE_ID = "00000000-0000-4000-8000-0000000000a1"
const CONV_ID = "00000000-0000-4000-8000-000000000101"
const CUST_ID = "00000000-0000-4000-8000-000000000201"

function makePaymentRequest(
  index: number,
  overrides: Partial<PaymentRequest> = {}
): PaymentRequest {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    storeId: STORE_ID,
    conversationId: CONV_ID,
    customerId: CUST_ID,
    orderId: null,
    createdByUserId: null,
    publicToken: `tok_${index}`,
    status: "pending",
    amountMinor: 1250,
    currency: "USD",
    title: `Request ${index}`,
    note: null,
    khqrTier: "tier2",
    recipientBakongAccountId: "merchant@aba",
    recipientMerchantName: "HangBong Shop",
    recipientMerchantCity: "Phnom Penh",
    khqrString: "000201010212",
    khqrMd5: `md5-${index}`,
    khqrImageUrl: null,
    verificationSource: null,
    providerTxRef: null,
    providerRaw: null,
    slipAttachmentId: null,
    verifiedByUserId: null,
    verifiedAt: null,
    auditNote: null,
    receiptMessageId: null,
    expiresAt: "2026-12-02T12:00:00.000Z",
    createdAt: `2026-12-02T10:${String(index % 60).padStart(2, "0")}:00.000Z`,
    updatedAt: `2026-12-02T10:${String(index % 60).padStart(2, "0")}:00.000Z`,
    ...overrides,
  }
}

test("upsertPaymentRequest dedupes by id and sorts createdAt descending", () => {
  const older = makePaymentRequest(1, {
    createdAt: "2026-12-02T09:00:00.000Z",
    status: "pending",
  })
  const newer = makePaymentRequest(2, {
    createdAt: "2026-12-02T10:00:00.000Z",
    status: "pending",
  })
  const updatedOlder = makePaymentRequest(1, {
    createdAt: "2026-12-02T09:00:00.000Z",
    status: "verified",
    verificationSource: "provider_verified",
  })

  const initial = upsertPaymentRequest([older], newer)
  assert.deepEqual(
    initial.map((r) => r.id),
    [newer.id, older.id]
  )

  const deduped = upsertPaymentRequest(initial, updatedOlder)
  assert.equal(deduped.length, 2)
  assert.equal(deduped[0]?.id, newer.id)
  assert.equal(deduped[1]?.id, older.id)
  assert.equal(deduped[1]?.status, "verified")
  assert.equal(deduped[1]?.verificationSource, "provider_verified")
})

test("recomputeCurrencyTotals and formatSeparateCurrencyTotals keep USD and KHR strictly separated", () => {
  const requests: PaymentRequest[] = [
    makePaymentRequest(1, {
      currency: "USD",
      status: "verified",
      amountMinor: 1550,
    }),
    makePaymentRequest(2, {
      currency: "USD",
      status: "pending",
      amountMinor: 450,
    }),
    makePaymentRequest(3, {
      currency: "KHR",
      status: "verified",
      amountMinor: 40000,
    }),
    makePaymentRequest(4, {
      currency: "KHR",
      status: "pending",
      amountMinor: 18000,
    }),
    makePaymentRequest(5, {
      currency: "USD",
      status: "expired",
      amountMinor: 9900,
    }),
    makePaymentRequest(6, {
      currency: "KHR",
      status: "review_required",
      amountMinor: 12000,
    }),
  ]

  const totals = recomputeCurrencyTotals(requests)
  assert.deepEqual(totals, {
    USD: { verifiedMinor: 1550, pendingMinor: 450, count: 3 },
    KHR: { verifiedMinor: 40000, pendingMinor: 18000, count: 3 },
  })

  const formatted = formatSeparateCurrencyTotals(totals)
  assert.deepEqual(formatted, {
    usd: { verified: "$15.50", pending: "$4.50", count: 3 },
    khr: { verified: "40,000៛", pending: "18,000៛", count: 3 },
  })
})

test("applyPaymentVerifiedFrame updates matching request and recomputes currency totals", () => {
  const usdPending = makePaymentRequest(1, {
    currency: "USD",
    status: "pending",
    amountMinor: 2500,
    createdAt: "2026-12-02T10:01:00.000Z",
  })
  const khrPending = makePaymentRequest(2, {
    currency: "KHR",
    status: "pending",
    amountMinor: 20000,
    createdAt: "2026-12-02T10:02:00.000Z",
  })

  const usdVerified: PaymentRequest = {
    ...usdPending,
    status: "verified",
    verificationSource: "provider_verified",
    providerTxRef: "bakong-hash-1",
    verifiedAt: "2026-12-02T10:05:00.000Z",
  }

  const next = applyPaymentVerifiedFrame([khrPending, usdPending], {
    type: "payment.verified",
    storeId: STORE_ID,
    paymentRequest: usdVerified,
    conversationId: CONV_ID,
  })

  assert.equal(next.paymentRequests.length, 2)
  assert.equal(
    next.paymentRequests.find((r) => r.id === usdPending.id)?.status,
    "verified"
  )
  assert.deepEqual(next.totalsByCurrency, {
    USD: { verifiedMinor: 2500, pendingMinor: 0, count: 1 },
    KHR: { verifiedMinor: 0, pendingMinor: 20000, count: 1 },
  })
})

test("isPaymentVerificationSourceProvider distinguishes provider_verified from staff_confirmed", () => {
  assert.equal(isPaymentVerificationSourceProvider("provider_verified"), true)
  assert.equal(isPaymentVerificationSourceProvider("staff_confirmed"), false)
  assert.equal(isPaymentVerificationSourceProvider(null), false)
  assert.equal(
    formatVerificationSourceLabel("provider_verified"),
    "Provider verified"
  )
  assert.equal(
    formatVerificationSourceLabel("staff_confirmed"),
    "Staff confirmed"
  )
  assert.equal(formatVerificationSourceLabel(null), null)
})

test("buildPublicPayUrl joins origin and token cleanly", () => {
  assert.equal(
    buildPublicPayUrl("https://hangbong.app/", "abc_123"),
    "https://hangbong.app/pay/abc_123"
  )
  assert.equal(
    buildPublicPayUrl("https://hangbong.app", "abc_123"),
    "https://hangbong.app/pay/abc_123"
  )
  assert.equal(buildPublicPayUrl("", "abc_123"), "/pay/abc_123")
})

test("countActionablePaymentRequests, money parsing, and countdown helpers behave accurately", () => {
  assert.equal(
    countActionablePaymentRequests([
      makePaymentRequest(1, { status: "pending" }),
      makePaymentRequest(2, { status: "review_required" }),
      makePaymentRequest(3, { status: "verified" }),
      makePaymentRequest(4, { status: "expired" }),
    ]),
    2
  )

  assert.equal(parseMinorAmountInput("12.50", "USD"), 1250)
  assert.equal(parseMinorAmountInput("4", "USD"), 400)
  assert.equal(parseMinorAmountInput("12.345", "USD"), null)
  assert.equal(parseMinorAmountInput("18,000", "KHR"), 18000)
  assert.equal(parseMinorAmountInput("18.5", "KHR"), null)
  assert.equal(formatMinorForInput(1250, "USD"), "12.50")
  assert.equal(formatMinorForInput(18000, "KHR"), "18000")

  assert.deepEqual(
    formatRemainingCountdown("2026-12-02T10:15:00.000Z", null),
    { label: "--:--", expired: false }
  )
  assert.deepEqual(
    formatRemainingCountdown(
      "2026-12-02T10:15:00.000Z",
      Date.parse("2026-12-02T10:00:00.000Z")
    ),
    { label: "15:00", expired: false }
  )
  assert.deepEqual(
    formatRemainingCountdown(
      "2026-12-02T10:00:00.000Z",
      Date.parse("2026-12-02T10:00:05.000Z")
    ),
    { label: "Expired", expired: true }
  )
})
