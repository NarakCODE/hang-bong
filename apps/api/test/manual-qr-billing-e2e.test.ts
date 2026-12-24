import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { and, eq, inArray } from "drizzle-orm"
import sharp from "sharp"

import {
  ERROR_CODES,
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import {
  channelConnections,
  channelContacts,
  closeDb,
  conversations,
  customers,
  ensureDefaultOrganizationForStore,
  getDb,
  notifications,
  paymentTransactions,
  platformAuditLogs,
  platformQrAccounts,
  settlementLogs,
  storeEntitlements,
  storeMembers,
  storeSubscriptions,
  stores,
  subscriptionInvoices,
  subscriptionPaymentSubmissions,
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
const createdPlatformQrIds: string[] = []

function makeAccessJwt(user: {
  id: string
  email: string | null
  platformRole?: "user" | "platform_support" | "platform_admin" | "super_admin"
  mfaEnabled?: boolean
  amr?: Array<"pwd" | "otp">
}) {
  return signJwt(
    {
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole ?? "user",
      mfaEnabled: user.mfaEnabled ?? false,
      amr: user.amr ?? ["pwd"],
      typ: "access",
      sv: 1,
    },
    3600
  )
}

async function samplePngBase64(r: number, g: number, b: number): Promise<string> {
  const buf = await sharp({
    create: {
      width: 180,
      height: 180,
      channels: 4,
      background: { r, g, b, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  return buf.toString("base64")
}

describe("Manual QR Payments & Platform Subscription Billing E2E", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
  })

  after(async () => {
    await cleanupTestStores(db, createdStoreIds)
    if (createdPlatformQrIds.length > 0) {
      await db
        .delete(platformQrAccounts)
        .where(inArray(platformQrAccounts.id, createdPlatformQrIds))
        .catch(() => {})
    }
    if (createdUserIds.length > 0) {
      await db
        .delete(platformAuditLogs)
        .where(inArray(platformAuditLogs.actorUserId, createdUserIds))
        .catch(() => {})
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

  it("runs merchant reusable QR -> payment card -> proof -> duplicate tx ref -> reject -> confirm with private media isolation", async () => {
    const [ownerUser] = await db
      .insert(users)
      .values({
        email: `mqr-owner-${runId}@example.test`,
        displayName: "Manual QR Owner",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    assert.ok(ownerUser)
    createdUserIds.push(ownerUser.id)

    const [cashierUser] = await db
      .insert(users)
      .values({
        email: `mqr-cashier-${runId}@example.test`,
        displayName: "Manual QR Cashier",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    assert.ok(cashierUser)
    createdUserIds.push(cashierUser.id)

    const [outsiderUser] = await db
      .insert(users)
      .values({
        email: `mqr-outsider-${runId}@example.test`,
        displayName: "Outsider",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    assert.ok(outsiderUser)
    createdUserIds.push(outsiderUser.id)

    const { organizationId: cafeOrgId } = await ensureDefaultOrganizationForStore(
      db,
      {
        userId: ownerUser.id,
        storeName: `Manual QR Cafe ${runId}`,
        storeSlug: `mqr-cafe-${runId}`,
      }
    )
    const [store] = await db
      .insert(stores)
      .values({
        organizationId: cafeOrgId,
        name: `Manual QR Cafe ${runId}`,
        slug: `mqr-cafe-${runId}`,
        currency: "USD",
        status: "active",
        uiConfigJson: defaultUiConfig(`Manual QR Cafe ${runId}`),
        botUiConfigJson: defaultBotUiConfig(`Manual QR Cafe ${runId}`),
        paymentConfigJson: {
          ...defaultPaymentConfig({
            merchantName: `Manual QR Cafe ${runId}`,
            currency: "USD",
          }),
          mode: "static_qr",
        },
      })
      .returning()
    assert.ok(store)
    createdStoreIds.push(store.id)

    await db.insert(storeEntitlements).values({
      storeId: store.id,
      plan: "free",
      maxProducts: 15,
      khqrTier: "tier1",
      walletEnabled: false,
    })
    await db.insert(storeMembers).values([
      { storeId: store.id, userId: ownerUser.id, role: "owner" },
      { storeId: store.id, userId: cashierUser.id, role: "cashier" },
    ])

    const [connection] = await db
      .insert(channelConnections)
      .values({
        storeId: store.id,
        provider: "telegram",
        externalAccountId: `bot-${runId}`,
        displayName: "Cafe Bot",
        status: "active",
      })
      .returning()
    assert.ok(connection)

    const [customer] = await db
      .insert(customers)
      .values({
        storeId: store.id,
        firstName: "Dara",
        lastName: "Chan",
      })
      .returning()
    assert.ok(customer)

    const [contact] = await db
      .insert(channelContacts)
      .values({
        storeId: store.id,
        connectionId: connection.id,
        customerId: customer.id,
        externalUserId: `9900${Math.floor(Math.random() * 100000)}`,
        displayName: "Dara Chan",
      })
      .returning()
    assert.ok(contact)

    const [conversation] = await db
      .insert(conversations)
      .values({
        storeId: store.id,
        customerId: customer.id,
        connectionId: connection.id,
        contactId: contact.id,
        channel: "telegram",
        externalThreadId: contact.externalUserId,
        status: "open",
      })
      .returning()
    assert.ok(conversation)

    const ownerToken = makeAccessJwt(ownerUser)
    const cashierToken = makeAccessJwt(cashierUser)
    const outsiderToken = makeAccessJwt(outsiderUser)
    const qrPngB64 = await samplePngBase64(250, 250, 250)
    const slipPngB64 = await samplePngBase64(230, 240, 255)

    // 1. Cashier cannot create store QR accounts (requires settings:payment)
    const forbiddenQr = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/qr-accounts/media`,
      headers: { authorization: `Bearer ${cashierToken}` },
      payload: { imageBase64: qrPngB64, contentType: "image/png" },
    })
    assert.equal(forbiddenQr.statusCode, 403)

    // 2. Owner uploads QR image & creates two USD bank QRs (second becomes default)
    const mediaRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/qr-accounts/media`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { imageBase64: qrPngB64, contentType: "image/png" },
    })
    assert.equal(mediaRes.statusCode, 201)
    const uploadedQrUrl = (mediaRes.json() as { data: { url: string } }).data.url

    const qr1Res = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/qr-accounts`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        bankName: "ABA Bank",
        accountName: "CAFE ONE",
        accountNumberMasked: "*** 111",
        currency: "USD",
        qrImageUrl: uploadedQrUrl,
        instructions: "Put order number in remark",
        isDefault: true,
      },
    })
    assert.equal(qr1Res.statusCode, 201)
    const qr1 = (qr1Res.json() as { data: { id: string; isDefault: boolean } }).data
    assert.equal(qr1.isDefault, true)

    const qr2Res = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/qr-accounts`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        bankName: "ACLEDA Bank",
        accountName: "CAFE TWO",
        currency: "USD",
        qrImageUrl: uploadedQrUrl,
        instructions: "Transfer exact total",
        isDefault: true,
      },
    })
    assert.equal(qr2Res.statusCode, 201)
    const qr2 = (qr2Res.json() as { data: { id: string; isDefault: boolean } }).data
    assert.equal(qr2.isDefault, true)

    // Verify single default per currency
    const listQrs = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/qr-accounts`,
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    const listedQrs = (
      listQrs.json() as { data: Array<{ id: string; isDefault: boolean }> }
    ).data
    assert.equal(listedQrs.filter((q) => q.isDefault).length, 1)
    assert.equal(listedQrs.find((q) => q.id === qr2.id)?.isDefault, true)

    // 3. Send payment request in inbox referencing ABA QR #1
    const prRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/inbox/payment-requests`,
      headers: {
        authorization: `Bearer ${ownerToken}`,
        "idempotency-key": `pr-1-${runId}`,
      },
      payload: {
        title: "Iced Latte x2",
        amountMinor: 750,
        currency: "USD",
        qrAccountId: qr1.id,
      },
    })
    assert.equal(prRes.statusCode, 201)
    const pr = (
      prRes.json() as {
        data: {
          paymentRequest: {
            id: string
            publicToken: string
            qrBankName: string | null
            qrAccountName: string | null
            khqrImageUrl: string | null
          }
        }
      }
    ).data.paymentRequest
    assert.equal(pr.qrBankName, "ABA Bank")
    assert.equal(pr.qrAccountName, "CAFE ONE")
    assert.ok(pr.khqrImageUrl, "Expected composite payment card URL")

    // 4. Customer submits proof via public payment link
    const txRef = `ABA-REF-${runId}`
    const proofRes = await app.inject({
      method: "POST",
      url: `/api/v1/pay/${encodeURIComponent(pr.publicToken)}/proof`,
      payload: {
        imageBase64: slipPngB64,
        contentType: "image/png",
        transactionRef: txRef,
        senderBankName: "ABA Bank",
      },
    })
    assert.equal(proofRes.statusCode, 201)
    const proofPublicBody = proofRes.json() as {
      data: { status: string }
    }
    assert.equal(proofPublicBody.data.status, "review_required")

    const listProofsRes = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/inbox/payment-requests/${pr.id}/proofs`,
      headers: { authorization: `Bearer ${cashierToken}` },
    })
    assert.equal(listProofsRes.statusCode, 200)
    const listedProofs = (
      listProofsRes.json() as {
        data: Array<{ id: string; status: string; hasSlipImage: boolean }>
      }
    ).data
    assert.equal(listedProofs.length, 1)
    assert.equal(listedProofs[0]?.hasSlipImage, true)
    const createdProofId = listedProofs[0]!.id

    // 5. Private slip isolation: staff can view, outsider gets 403
    const staffSlipRes = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/payment-proofs/${createdProofId}/image`,
      headers: { authorization: `Bearer ${cashierToken}` },
    })
    assert.equal(staffSlipRes.statusCode, 200)
    assert.match(String(staffSlipRes.headers["content-type"]), /^image\//)

    const outsiderSlipRes = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/payment-proofs/${createdProofId}/image`,
      headers: { authorization: `Bearer ${outsiderToken}` },
    })
    assert.equal(outsiderSlipRes.statusCode, 403)

    // 6. Staff rejects proof -> status becomes rejected
    const rejectRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/inbox/payment-requests/${pr.id}/reject-staff`,
      headers: {
        authorization: `Bearer ${cashierToken}`,
        "idempotency-key": `rej-1-${runId}`,
      },
      payload: { reason: "Screenshot blurred, please resend clear slip" },
    })
    assert.equal(rejectRes.statusCode, 200)
    assert.equal(
      (rejectRes.json() as { data: { paymentRequest: { status: string } } }).data
        .paymentRequest.status,
      "rejected"
    )

    // 7. Customer resubmits with new ref, staff confirms paid
    const confirmTxRef = `ABA-FINAL-${runId}`
    const proof2Res = await app.inject({
      method: "POST",
      url: `/api/v1/pay/${encodeURIComponent(pr.publicToken)}/proof`,
      payload: {
        imageBase64: slipPngB64,
        contentType: "image/png",
        transactionRef: confirmTxRef,
        senderBankName: "ABA Bank",
      },
    })
    assert.equal(proof2Res.statusCode, 201)

    const confirmRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/inbox/payment-requests/${pr.id}/confirm-staff`,
      headers: {
        authorization: `Bearer ${cashierToken}`,
        "idempotency-key": `conf-1-${runId}`,
      },
      payload: {
        auditNote: "Matched ABA statement credit $7.50",
        transactionRef: confirmTxRef,
      },
    })
    assert.equal(confirmRes.statusCode, 200)
    assert.equal(
      (confirmRes.json() as { data: { paymentRequest: { status: string } } }).data
        .paymentRequest.status,
      "verified"
    )

    // 8. Reusing the verified transaction reference on a second payment request fails 409 DUPLICATE_TX_REF
    const pr2Res = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/inbox/payment-requests`,
      headers: {
        authorization: `Bearer ${ownerToken}`,
        "idempotency-key": `pr-2-${runId}`,
      },
      payload: {
        title: "Second order",
        amountMinor: 750,
        currency: "USD",
        qrAccountId: qr1.id,
      },
    })
    assert.equal(pr2Res.statusCode, 201)
    const pr2Token = (
      pr2Res.json() as { data: { paymentRequest: { publicToken: string } } }
    ).data.paymentRequest.publicToken

    const dupProofRes = await app.inject({
      method: "POST",
      url: `/api/v1/pay/${encodeURIComponent(pr2Token)}/proof`,
      payload: {
        transactionRef: `  ${confirmTxRef.toLowerCase()}  `,
        senderBankName: "ABA Bank",
      },
    })
    assert.equal(dupProofRes.statusCode, 409)
    assert.equal(
      (dupProofRes.json() as { error: { code: string } }).error.code,
      ERROR_CODES.DUPLICATE_TX_REF
    )

    // 9. Soft archive QR #1 succeeds without breaking existing payment request
    const archiveRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/stores/${store.id}/qr-accounts/${qr1.id}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(archiveRes.statusCode, 200)
  })

  it("runs platform subscription billing with super_admin RBAC, idempotent activation, global duplicate ref check, and strict merchant financial isolation", async () => {
    const [superAdmin] = await db
      .insert(users)
      .values({
        email: `sub-super-${runId}@example.test`,
        displayName: "Super Admin",
        platformRole: "super_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
      })
      .returning()
    assert.ok(superAdmin)
    createdUserIds.push(superAdmin.id)

    const [platformAdmin] = await db
      .insert(users)
      .values({
        email: `sub-admin-${runId}@example.test`,
        displayName: "Platform Admin",
        platformRole: "platform_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
      })
      .returning()
    assert.ok(platformAdmin)
    createdUserIds.push(platformAdmin.id)

    const [merchantA] = await db
      .insert(users)
      .values({
        email: `sub-merch-a-${runId}@example.test`,
        displayName: "Merchant A",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    const [merchantB] = await db
      .insert(users)
      .values({
        email: `sub-merch-b-${runId}@example.test`,
        displayName: "Merchant B",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    assert.ok(merchantA && merchantB)
    createdUserIds.push(merchantA.id, merchantB.id)

    const { organizationId: orgA } = await ensureDefaultOrganizationForStore(
      db,
      {
        userId: merchantA.id,
        storeName: `Sub Store A ${runId}`,
        storeSlug: `sub-store-a-${runId}`,
      }
    )
    const { organizationId: orgB } = await ensureDefaultOrganizationForStore(
      db,
      {
        userId: merchantB.id,
        storeName: `Sub Store B ${runId}`,
        storeSlug: `sub-store-b-${runId}`,
      }
    )

    const [storeA] = await db
      .insert(stores)
      .values({
        organizationId: orgA,
        name: `Sub Store A ${runId}`,
        slug: `sub-store-a-${runId}`,
        currency: "USD",
        status: "active",
        uiConfigJson: defaultUiConfig(`Sub Store A ${runId}`),
        botUiConfigJson: defaultBotUiConfig(`Sub Store A ${runId}`),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: `Sub Store A ${runId}`,
          currency: "USD",
        }),
      })
      .returning()
    const [storeB] = await db
      .insert(stores)
      .values({
        organizationId: orgB,
        name: `Sub Store B ${runId}`,
        slug: `sub-store-b-${runId}`,
        currency: "USD",
        status: "active",
        uiConfigJson: defaultUiConfig(`Sub Store B ${runId}`),
        botUiConfigJson: defaultBotUiConfig(`Sub Store B ${runId}`),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: `Sub Store B ${runId}`,
          currency: "USD",
        }),
      })
      .returning()
    assert.ok(storeA && storeB)
    createdStoreIds.push(storeA.id, storeB.id)

    await db.insert(storeEntitlements).values([
      {
        storeId: storeA.id,
        plan: "free",
        maxProducts: 15,
        khqrTier: "tier1",
        walletEnabled: false,
      },
      {
        storeId: storeB.id,
        plan: "free",
        maxProducts: 15,
        khqrTier: "tier1",
        walletEnabled: false,
      },
    ])
    await db.insert(storeMembers).values([
      { storeId: storeA.id, userId: merchantA.id, role: "owner" },
      { storeId: storeB.id, userId: merchantB.id, role: "owner" },
    ])

    const superToken = makeAccessJwt({
      ...superAdmin,
      platformRole: "super_admin",
      mfaEnabled: true,
      amr: ["pwd", "otp"],
    })
    const adminToken = makeAccessJwt({
      ...platformAdmin,
      platformRole: "platform_admin",
      mfaEnabled: true,
      amr: ["pwd", "otp"],
    })
    const merchAToken = makeAccessJwt(merchantA)
    const merchBToken = makeAccessJwt(merchantB)

    const qrPngB64 = await samplePngBase64(255, 255, 255)
    const slipPngB64 = await samplePngBase64(240, 250, 240)

    // A shop can ask the super admin for a plan without any HangBong QR
    const upgradeUrl = `/api/v1/stores/${storeA.id}/billing/upgrade-requests`
    const upgradePayload = {
      planCode: "growth",
      billingCycle: "yearly",
      contact: " @shop_a ",
      message: "Call after 5 PM",
    }
    const outsiderUpgrade = await app.inject({
      method: "POST",
      url: upgradeUrl,
      headers: {
        authorization: `Bearer ${merchBToken}`,
        "idempotency-key": randomUUID(),
      },
      payload: upgradePayload,
    })
    assert.ok([403, 404].includes(outsiderUpgrade.statusCode))

    const upgradeRes = await app.inject({
      method: "POST",
      url: upgradeUrl,
      headers: {
        authorization: `Bearer ${merchAToken}`,
        "idempotency-key": randomUUID(),
      },
      payload: upgradePayload,
    })
    assert.equal(upgradeRes.statusCode, 201, upgradeRes.body)
    assert.equal(upgradeRes.json().data.contact, "@shop_a")

    const repeatedUpgrade = await app.inject({
      method: "POST",
      url: upgradeUrl,
      headers: {
        authorization: `Bearer ${merchAToken}`,
        "idempotency-key": randomUUID(),
      },
      payload: upgradePayload,
    })
    assert.equal(repeatedUpgrade.statusCode, 429)

    const readPendingRequest = async (storeId: string, token: string) => {
      const res = await app.inject({
        method: "GET",
        url: `/api/v1/stores/${storeId}/billing`,
        headers: { authorization: `Bearer ${token}` },
      })
      assert.equal(res.statusCode, 200, res.body)
      return res.json().data.pendingUpgradeRequest
    }
    const pendingRequest = await readPendingRequest(storeA.id, merchAToken)
    assert.equal(pendingRequest.planCode, "growth")
    assert.equal(pendingRequest.billingCycle, "yearly")
    assert.equal(pendingRequest.message, "Call after 5 PM")
    assert.equal(await readPendingRequest(storeB.id, merchBToken), null)

    const upgradeAlerts = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.type, "subscription.upgrade_requested"),
          eq(notifications.entityId, storeA.id)
        )
      )
    const alertedUserIds = upgradeAlerts.map((row) => row.userId)
    assert.ok(alertedUserIds.includes(superAdmin.id))
    assert.ok(!alertedUserIds.includes(platformAdmin.id))
    assert.match(upgradeAlerts[0]!.body, /@shop_a/)

    // Activating a plan answers the request
    const activateRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/stores/${storeA.id}/plan/activate`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { planCode: "free" },
    })
    assert.equal(activateRes.statusCode, 200, activateRes.body)
    assert.equal(await readPendingRequest(storeA.id, merchAToken), null)

    // 1. platform_admin cannot write platform QR (403)
    const forbiddenPlatQr = await app.inject({
      method: "POST",
      url: "/api/v1/admin/platform-qr-accounts/media",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { imageBase64: qrPngB64, contentType: "image/png" },
    })
    assert.equal(forbiddenPlatQr.statusCode, 403)

    // 2. super_admin uploads & creates HangBong USD QR
    const platMediaRes = await app.inject({
      method: "POST",
      url: "/api/v1/admin/platform-qr-accounts/media",
      headers: { authorization: `Bearer ${superToken}` },
      payload: { imageBase64: qrPngB64, contentType: "image/png" },
    })
    assert.equal(platMediaRes.statusCode, 201)
    const platQrUrl = (platMediaRes.json() as { data: { url: string } }).data.url

    const platQrRes = await app.inject({
      method: "POST",
      url: "/api/v1/admin/platform-qr-accounts",
      headers: { authorization: `Bearer ${superToken}` },
      payload: {
        bankName: "ABA Bank",
        accountName: "HANGBONG CO LTD",
        accountNumberMasked: "*** 900 123",
        currency: "USD",
        qrImageUrl: platQrUrl,
        instructions: "Include HB-INV number",
        isDefault: true,
      },
    })
    assert.equal(platQrRes.statusCode, 201)
    const platQrId = (platQrRes.json() as { data: { id: string } }).data.id
    createdPlatformQrIds.push(platQrId)

    // 3. Merchant A creates Growth monthly USD invoice
    const invARes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeA.id}/billing/invoices`,
      headers: {
        authorization: `Bearer ${merchAToken}`,
        "idempotency-key": `inv-a-${runId}`,
      },
      payload: {
        planCode: "growth",
        billingCycle: "monthly",
        currency: "USD",
        platformQrAccountId: platQrId,
      },
    })
    assert.equal(invARes.statusCode, 201)
    const invA = (
      invARes.json() as {
        data: { id: string; invoiceNumber: string; amountMinor: number }
      }
    ).data
    assert.match(invA.invoiceNumber, /^HB-INV-/)
    assert.ok(invA.amountMinor > 0)

    // 4. Merchant A submits transfer proof with private slip
    const subTxRef = `HB-SUB-${runId}`
    const submitARes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeA.id}/billing/invoices/${invA.id}/submit-proof`,
      headers: {
        authorization: `Bearer ${merchAToken}`,
        "idempotency-key": `sub-a-${runId}`,
      },
      payload: {
        platformQrAccountId: platQrId,
        transactionRef: subTxRef,
        senderBankName: "ABA Bank",
        senderAccountName: "Merchant A Co",
        transferredAmountMinor: invA.amountMinor,
        currency: "USD",
        imageBase64: slipPngB64,
        contentType: "image/png",
      },
    })
    assert.equal(submitARes.statusCode, 201)
    const subAId = (
      submitARes.json() as { data: { submission: { id: string } } }
    ).data.submission.id

    // 5. Private billing slip auth isolation: Merchant A & Super Admin allowed; Merchant B blocked (403)
    const ownSlip = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${storeA.id}/billing/invoices/${invA.id}/slip`,
      headers: { authorization: `Bearer ${merchAToken}` },
    })
    assert.equal(ownSlip.statusCode, 200)

    const crossStoreSlip = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${storeA.id}/billing/invoices/${invA.id}/slip`,
      headers: { authorization: `Bearer ${merchBToken}` },
    })
    assert.equal(crossStoreSlip.statusCode, 403)

    const adminSlip = await app.inject({
      method: "GET",
      url: `/api/v1/admin/billing/submissions/${subAId}/slip`,
      headers: { authorization: `Bearer ${superToken}` },
    })
    assert.equal(adminSlip.statusCode, 200)

    // 6. platform_admin can list submissions (200), but CANNOT approve (403)
    const adminList = await app.inject({
      method: "GET",
      url: "/api/v1/admin/billing/submissions?status=pending",
      headers: { authorization: `Bearer ${adminToken}` },
    })
    assert.equal(adminList.statusCode, 200, adminList.body)

    const forbiddenReview = await app.inject({
      method: "POST",
      url: `/api/v1/admin/billing/submissions/${subAId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`,
        "idempotency-key": `rev-forbid-${runId}`,
      },
      payload: { decision: "approved" },
    })
    assert.equal(forbiddenReview.statusCode, 403)

    // 7. super_admin approves submission -> activates subscription + updates entitlements + audit log
    const approveRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/billing/submissions/${subAId}/review`,
      headers: {
        authorization: `Bearer ${superToken}`,
        "idempotency-key": `rev-ok-${runId}`,
      },
      payload: {
        decision: "approved",
        bankStatementRef: `STMT-${runId}`,
        reviewNote: "Verified ABA credit",
      },
    })
    assert.equal(approveRes.statusCode, 200, approveRes.body)

    const [entitlementAfter] = await db
      .select()
      .from(storeEntitlements)
      .where(eq(storeEntitlements.storeId, storeA.id))
      .limit(1)
    assert.equal(entitlementAfter?.plan, "growth")
    assert.equal(entitlementAfter?.maxProducts, 500)

    const [subAfterFirst] = await db
      .select()
      .from(storeSubscriptions)
      .where(eq(storeSubscriptions.storeId, storeA.id))
      .limit(1)
    assert.equal(subAfterFirst?.status, "active")
    assert.equal(subAfterFirst?.planCode, "growth")
    const periodEndAfterFirst = subAfterFirst?.currentPeriodEnd?.toISOString()
    assert.ok(periodEndAfterFirst)

    // 8. Second approve attempt is idempotent and does NOT double-extend subscription period
    const doubleApproveRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/billing/submissions/${subAId}/review`,
      headers: {
        authorization: `Bearer ${superToken}`,
        "idempotency-key": `rev-dup-${runId}`,
      },
      payload: { decision: "approved" },
    })
    assert.equal(doubleApproveRes.statusCode, 200)
    const [subAfterSecond] = await db
      .select()
      .from(storeSubscriptions)
      .where(eq(storeSubscriptions.storeId, storeA.id))
      .limit(1)
    assert.equal(
      subAfterSecond?.currentPeriodEnd?.toISOString(),
      periodEndAfterFirst
    )

    // 9. Merchant B attempting to reuse Store A's approved transactionRef is rejected globally (409 DUPLICATE_TX_REF)
    const invBRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeB.id}/billing/invoices`,
      headers: {
        authorization: `Bearer ${merchBToken}`,
        "idempotency-key": `inv-b-${runId}`,
      },
      payload: {
        planCode: "growth",
        billingCycle: "monthly",
        currency: "USD",
        platformQrAccountId: platQrId,
      },
    })
    assert.equal(invBRes.statusCode, 201)
    const invB = (
      invBRes.json() as { data: { id: string; amountMinor: number } }
    ).data

    const globalDupRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeB.id}/billing/invoices/${invB.id}/submit-proof`,
      headers: {
        authorization: `Bearer ${merchBToken}`,
        "idempotency-key": `sub-b-dup-${runId}`,
      },
      payload: {
        platformQrAccountId: platQrId,
        transactionRef: ` ${subTxRef.toLowerCase()} `,
        senderBankName: "ABA Bank",
        transferredAmountMinor: invB.amountMinor,
        currency: "USD",
      },
    })
    assert.equal(globalDupRes.statusCode, 409)
    assert.equal(
      (globalDupRes.json() as { error: { code: string } }).error.code,
      ERROR_CODES.DUPLICATE_TX_REF
    )

    // 10. Revenue & CSV export include approved subscription payment
    const revRes = await app.inject({
      method: "GET",
      url: "/api/v1/admin/billing/revenue",
      headers: { authorization: `Bearer ${superToken}` },
    })
    assert.equal(revRes.statusCode, 200)
    const revData = (
      revRes.json() as {
        data: { totalsByCurrency: { USD: { collectedMinor: number } } }
      }
    ).data
    assert.ok(revData.totalsByCurrency.USD.collectedMinor >= invA.amountMinor)

    const csvRes = await app.inject({
      method: "GET",
      url: "/api/v1/admin/billing/export",
      headers: { authorization: `Bearer ${superToken}` },
    })
    assert.equal(csvRes.statusCode, 200)
    assert.match(csvRes.body, new RegExp(invA.invoiceNumber))

    // 11. STRICT FINANCIAL ISOLATION: zero subscription rows in merchant payment_transactions or settlement_logs
    const merchTxRows = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.storeId, storeA.id))
    const merchSettleRows = await db
      .select()
      .from(settlementLogs)
      .where(eq(settlementLogs.storeId, storeA.id))
    assert.equal(merchTxRows.length, 0)
    assert.equal(merchSettleRows.length, 0)

    // Verify immutable platform audit log entry exists
    const auditEntries = await db
      .select()
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.storeId, storeA.id))
    assert.ok(
      auditEntries.some((a) => a.action === "subscription.payment_approved")
    )

    // Clean up Store B's pending invoice/submission explicitly before after()
    await db
      .delete(subscriptionPaymentSubmissions)
      .where(inArray(subscriptionPaymentSubmissions.storeId, [storeA.id, storeB.id]))
    await db
      .delete(subscriptionInvoices)
      .where(inArray(subscriptionInvoices.storeId, [storeA.id, storeB.id]))
  })
})
