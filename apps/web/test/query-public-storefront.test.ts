import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { PaymentStatusView } from "@/components/pay/payment-status-view"
import { QueryProvider } from "@/components/providers/query-provider"
import type { PublicPaymentStatusRecord } from "@/lib/api/pay-public"
import { makeServerQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { createMerchantScope, createOpaqueTokenKey } from "@/lib/query/scope"

const SAMPLE_PAYMENT: PublicPaymentStatusRecord = {
  id: "77777777-7777-4777-8777-777777777771",
  publicToken: "pay_secret_token_abc123",
  status: "pending",
  amountMinor: 450,
  currency: "USD",
  title: "Iced Latte",
  note: null,
  khqrTier: "tier2",
  recipientMerchantName: "Roast Co",
  recipientMerchantCity: "Phnom Penh",
  khqrString: "000201010212",
  khqrImageUrl: null,
  verificationSource: null,
  verifiedAt: null,
  expiresAt: "2026-12-06T00:00:00.000Z",
  createdAt: "2026-12-05T05:00:00.000Z",
  store: {
    name: "Roast Co",
    slug: "roast-co",
    logoUrl: null,
    supportHandle: "@roastco",
  },
  usdToKhrRate: 4100,
  enabledMethods: ["khqr"],
  abapayDeeplink: null,
  checkoutUrl: null,
  paidMinor: 0,
  refundedMinor: 0,
}

test("public payment and storefront keys mask secrets and stay isolated from private resets", () => {
  const qc = makeServerQueryClient()
  const rawPayToken = SAMPLE_PAYMENT.publicToken
  const rawInitData = "query_id=AAHdF6IQAAAAAN0XohDhrOrc&user=%7B%22id%22%3A123%7D"

  const payKey = queryKeys.publicPayment({
    opaqueId: createOpaqueTokenKey(rawPayToken),
  })
  const storefrontKey = queryKeys.storefront({ slug: "roast-co" })
  const walletKey = queryKeys.storefrontWallet(
    { slug: "roast-co" },
    createOpaqueTokenKey(rawInitData)
  )
  const merchantKey = queryKeys.store(
    createMerchantScope({ principalId: "u1", storeId: "s1" })
  )

  assert.ok(!JSON.stringify(payKey).includes(rawPayToken))
  assert.ok(!JSON.stringify(walletKey).includes("AAHdF6IQ"))
  assert.equal(QUERY_POLICIES.publicPayment.staleTime, 0)
  assert.equal(QUERY_POLICIES.publicPayment.gcTime, 0)

  qc.setQueryData(storefrontKey, { store: { slug: "roast-co" } })
  qc.setQueryData(walletKey, { balanceMinor: 1000 })
  qc.setQueryData(merchantKey, { name: "Merchant" })

  resetPrivateQueries(qc)
  assert.equal(qc.getQueryData(merchantKey), undefined)
  assert.ok(qc.getQueryData(storefrontKey))
  assert.ok(qc.getQueryData(walletKey))

  qc.clear()
})

test("PaymentStatusView renders SSR state cleanly with QueryProvider", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      QueryProvider,
      null,
      React.createElement(PaymentStatusView, {
        initialPayment: SAMPLE_PAYMENT,
      })
    )
  )
  assert.match(html, /Roast Co/)
  assert.match(html, /Iced Latte/)
})
