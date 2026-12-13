import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { after, afterEach, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  ERROR_CODES,
} from "@hangbong/contracts"
import {
  closeDb,
  getDb,
  notifications,
  platformAuditLogs,
  processSubscriptionExpirationsAndReminders,
  sha256Hex,
  storeEntitlements,
  storeInvitations,
  storeMembers,
  storeSubscriptions,
  stores,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import type { EmailTransport, SendEmailInput } from "../src/lib/email.js"
import { signJwt } from "../src/lib/jwt.js"
import { redis } from "../src/lib/redis.js"
import { invalidateUserAuthCache } from "../src/middleware/auth-merchant.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  closeQueues,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds = new Set<string>()
const createdStoreIds = new Set<string>()
const createdInviteIds = new Set<string>()
let counter = 0

function nextEmail(prefix: string): string {
  counter += 1
  return `approval-${runId}-${prefix}-${counter}@example.test`
}

function nextIp(): string {
  counter += 1
  const o3 = Math.floor(counter / 250) % 250
  const o4 = (counter % 250) + 1
  return `10.78.${o3}.${o4}`
}

function signStaffToken(user: {
  id: string
  email: string | null
  platformRole: "platform_admin" | "super_admin"
  mfaEnabled: boolean
  amr?: Array<"pwd" | "otp">
}) {
  return signJwt(
    {
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
      mfaEnabled: user.mfaEnabled,
      amr: user.amr ?? (user.mfaEnabled ? ["pwd", "otp"] : ["pwd"]),
      typ: "access",
      sv: 1,
    },
    3600
  )
}

describe("Super admin registration review & authorization E2E", () => {
  const sentEmails: SendEmailInput[] = []
  const fakeEmailTransport: EmailTransport = {
    isEmailConfigured: () => true,
    sendEmail: async (input) => {
      sentEmails.push(input)
      return { id: `approval-mail-${sentEmails.length}` }
    },
  }

  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp({ emailTransport: fakeEmailTransport })
  })

  afterEach(async () => {
    sentEmails.length = 0
    if (createdInviteIds.size > 0) {
      await db
        .delete(storeInvitations)
        .where(inArray(storeInvitations.id, [...createdInviteIds]))
        .catch(() => undefined)
      createdInviteIds.clear()
    }
    if (createdStoreIds.size > 0) {
      await cleanupTestStores(db, [...createdStoreIds])
      createdStoreIds.clear()
    }
    if (createdUserIds.size > 0) {
      const uIds = [...createdUserIds]
      await db
        .delete(notifications)
        .where(inArray(notifications.userId, uIds))
        .catch(() => undefined)
      await db
        .delete(platformAuditLogs)
        .where(inArray(platformAuditLogs.actorUserId, uIds))
        .catch(() => undefined)
      await db
        .delete(users)
        .where(inArray(users.id, uIds))
        .catch(() => undefined)
      createdUserIds.clear()
    }
  })

  after(async () => {
    await app.close().catch(() => undefined)
    await closeQueues()
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => undefined)
    await closeDb().catch(() => undefined)
  })

  it("marks new registrations pending, notifies super_admin, enforces RBAC, and gates store creation/access across reject/approve/revoke", async () => {
    const [superAdmin] = await db
      .insert(users)
      .values({
        email: nextEmail("superadmin"),
        passwordHash: "hash",
        displayName: "Super Admin",
        platformRole: "super_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
      })
      .returning()
    const [platformAdmin] = await db
      .insert(users)
      .values({
        email: nextEmail("platadmin"),
        passwordHash: "hash",
        displayName: "Platform Admin",
        platformRole: "platform_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
      })
      .returning()
    assert.ok(superAdmin && platformAdmin)
    createdUserIds.add(superAdmin.id)
    createdUserIds.add(platformAdmin.id)

    const superToken = signStaffToken({
      ...superAdmin,
      platformRole: "super_admin",
    })
    const superNoMfaToken = signStaffToken({
      ...superAdmin,
      platformRole: "super_admin",
      amr: ["pwd"],
    })
    const platformAdminToken = signStaffToken({
      ...platformAdmin,
      platformRole: "platform_admin",
    })

    // 1. Direct registration starts as pending
    const merchantEmail = nextEmail("merchant")
    const regRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      payload: {
        email: merchantEmail,
        password: "StrongPassword#123",
        displayName: "Pending Merchant",
      },
    })
    assert.equal(regRes.statusCode, 201)
    const regJson = regRes.json() as {
      data: {
        accessToken: string
        user: { id: string; approvalStatus: string; reviewNote: string | null }
      }
    }
    const merchantId = regJson.data.user.id
    const merchantToken = regJson.data.accessToken
    createdUserIds.add(merchantId)
    assert.equal(regJson.data.user.approvalStatus, "pending")
    assert.equal(regJson.data.user.reviewNote, null)

    // 2. OTP registration complete also starts as pending
    const otpEmail = nextEmail("otp")
    const startRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register/start",
      remoteAddress: nextIp(),
      payload: { email: otpEmail, displayName: "OTP Pending Merchant" },
    })
    assert.equal(startRes.statusCode, 200)
    const verificationToken = (
      startRes.json() as { data: { verificationToken: string } }
    ).data.verificationToken
    const otpCodeMatch = sentEmails.at(-1)?.text?.match(/\b(\d{6})\b/)
    assert.ok(otpCodeMatch?.[1])
    const verifyRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register/verify",
      remoteAddress: nextIp(),
      payload: { verificationToken, code: otpCodeMatch[1] },
    })
    assert.equal(verifyRes.statusCode, 200)
    const completionToken = (
      verifyRes.json() as { data: { completionToken: string } }
    ).data.completionToken
    const completeRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register/complete",
      remoteAddress: nextIp(),
      payload: { completionToken, password: "StrongPassword#123" },
    })
    assert.equal(completeRes.statusCode, 201)
    const otpUser = (
      completeRes.json() as {
        data: { user: { id: string; approvalStatus: string } }
      }
    ).data.user
    createdUserIds.add(otpUser.id)
    assert.equal(otpUser.approvalStatus, "pending")
    sentEmails.length = 0

    // 3. Super admin received platform notifications for pending registrations
    const adminNotifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, superAdmin.id))
    assert.ok(
      adminNotifs.some(
        (n) =>
          n.type === "user.registration_pending" && n.entityId === merchantId
      )
    )

    // 4. GET /auth/me reports pending & POST /stores is blocked with 403 ACCOUNT_PENDING_APPROVAL
    const mePending = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${merchantToken}` },
    })
    assert.equal(mePending.statusCode, 200)
    assert.equal(mePending.json().data.approvalStatus, "pending")

    const blockedCreate = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      headers: { authorization: `Bearer ${merchantToken}` },
      payload: { name: "Blocked Shop", currency: "USD" },
    })
    assert.equal(blockedCreate.statusCode, 403)
    assert.equal(
      blockedCreate.json().error.code,
      ERROR_CODES.ACCOUNT_PENDING_APPROVAL
    )

    // 5. RBAC & validation on /api/v1/admin/users endpoints
    for (const badToken of [merchantToken, platformAdminToken]) {
      const listDenied = await app.inject({
        method: "GET",
        url: "/api/v1/admin/users?status=pending",
        headers: { authorization: `Bearer ${badToken}` },
      })
      assert.equal(listDenied.statusCode, 403)

      const reviewDenied = await app.inject({
        method: "POST",
        url: `/api/v1/admin/users/${merchantId}/review`,
        headers: { authorization: `Bearer ${badToken}` },
        payload: { decision: "approved" },
      })
      assert.equal(reviewDenied.statusCode, 403)
    }

    const noMfaList = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users?status=pending",
      headers: { authorization: `Bearer ${superNoMfaToken}` },
    })
    assert.equal(noMfaList.statusCode, 403)
    assert.equal(noMfaList.json().error.code, ERROR_CODES.MFA_REQUIRED)

    const selfReview = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${superAdmin.id}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { decision: "rejected", note: "Should fail" },
    })
    assert.equal(selfReview.statusCode, 409)

    const rejectStaff = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${platformAdmin.id}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { decision: "rejected", note: "Cannot reject staff" },
    })
    assert.equal(rejectStaff.statusCode, 409)

    const missingNote = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${merchantId}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { decision: "rejected" },
    })
    assert.equal(missingNote.statusCode, 400)

    // 6. Super admin lists pending queue & finds merchant
    const listPending = await app.inject({
      method: "GET",
      url: `/api/v1/admin/users?status=pending&q=${encodeURIComponent(merchantEmail)}`,
      headers: { authorization: `Bearer ${superToken}` },
    })
    assert.equal(listPending.statusCode, 200)
    assert.equal(listPending.json().data.length, 1)
    assert.equal(listPending.json().data[0].id, merchantId)

    // 7. Super admin rejects merchant -> email sent, /auth/me updated, /stores returns ACCOUNT_REJECTED
    const rejectRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${merchantId}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { decision: "rejected", note: "Incomplete business info" },
    })
    assert.equal(rejectRes.statusCode, 200)
    assert.equal(rejectRes.json().data.approvalStatus, "rejected")
    assert.equal(rejectRes.json().data.reviewNote, "Incomplete business info")
    assert.equal(sentEmails.length, 1)
    assert.deepEqual(sentEmails[0]!.to, merchantEmail)
    assert.ok(sentEmails[0]!.text?.includes("Incomplete business info"))

    const meRejected = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${merchantToken}` },
    })
    assert.equal(meRejected.statusCode, 200)
    assert.equal(meRejected.json().data.approvalStatus, "rejected")
    assert.equal(meRejected.json().data.reviewNote, "Incomplete business info")

    const rejectedCreate = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      headers: { authorization: `Bearer ${merchantToken}` },
      payload: { name: "Rejected Shop", currency: "USD" },
    })
    assert.equal(rejectedCreate.statusCode, 403)
    assert.equal(rejectedCreate.json().error.code, ERROR_CODES.ACCOUNT_REJECTED)

    // 8. Super admin authorizes merchant -> email sent, cache invalidated, store creation & store access succeed
    const approveRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${merchantId}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { decision: "approved" },
    })
    assert.equal(approveRes.statusCode, 200)
    assert.equal(approveRes.json().data.approvalStatus, "approved")
    assert.equal(approveRes.json().data.reviewNote, null)
    assert.equal(sentEmails.length, 2)
    assert.ok(sentEmails[1]!.subject.includes("approved"))

    const createStoreRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      headers: { authorization: `Bearer ${merchantToken}` },
      payload: { name: `Approved Shop ${runId}`, currency: "USD" },
    })
    assert.equal(createStoreRes.statusCode, 201)
    const storeId = createStoreRes.json().data.id as string
    createdStoreIds.add(storeId)

    const getStoreAllowed = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${storeId}`,
      headers: { authorization: `Bearer ${merchantToken}` },
    })
    assert.equal(getStoreAllowed.statusCode, 200)

    // 9. Super admin revokes approved user back to pending -> existing store access immediately blocked
    const revokeRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${merchantId}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: { decision: "pending", note: "Compliance re-check" },
    })
    assert.equal(revokeRes.statusCode, 200)
    assert.equal(revokeRes.json().data.approvalStatus, "pending")

    const getStoreBlocked = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${storeId}`,
      headers: { authorization: `Bearer ${merchantToken}` },
    })
    assert.equal(getStoreBlocked.statusCode, 403)
    assert.equal(
      getStoreBlocked.json().error.code,
      ERROR_CODES.ACCOUNT_PENDING_APPROVAL
    )

    const auditRows = await db
      .select({ action: platformAuditLogs.action })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.actorUserId, superAdmin.id))
    const actions = auditRows.map((a) => a.action)
    assert.ok(actions.includes("user.approval_rejected"))
    assert.ok(actions.includes("user.approval_approved"))
    assert.ok(actions.includes("user.approval_pending"))
  })

  it("auto-approves invited staff on registration and pending invitation acceptance while blocking rejected users", async () => {
    const [owner] = await db
      .insert(users)
      .values({
        email: nextEmail("inv-owner"),
        passwordHash: "hash",
        displayName: "Invite Owner",
        approvalStatus: "approved",
      })
      .returning()
    assert.ok(owner)
    createdUserIds.add(owner.id)

    const [store] = await db
      .insert(stores)
      .values({
        name: `Invite Store ${runId}`,
        slug: `invite-store-${runId}`,
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig(`Invite Store ${runId}`),
        uiConfigJson: defaultUiConfig(`Invite Store ${runId}`),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: `Invite Store ${runId}`,
          currency: "USD",
        }),
      })
      .returning()
    assert.ok(store)
    createdStoreIds.add(store.id)
    await db.insert(storeMembers).values({
      storeId: store.id,
      userId: owner.id,
      role: "owner",
    })
    await db.insert(storeEntitlements).values({
      storeId: store.id,
      plan: "free",
      maxProducts: 20,
      khqrTier: "tier1",
      walletEnabled: true,
    })

    // Case A: Pre-invited email registers -> auto-approved immediately
    const preInvitedEmail = nextEmail("preinvited")
    const [preInvite] = await db
      .insert(storeInvitations)
      .values({
        storeId: store.id,
        email: preInvitedEmail,
        role: "cashier",
        tokenHash: sha256Hex(randomBytes(16).toString("hex")),
        invitedByUserId: owner.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      })
      .returning()
    assert.ok(preInvite)
    createdInviteIds.add(preInvite.id)

    const preRegRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      payload: {
        email: preInvitedEmail,
        password: "StrongPassword#123",
        displayName: "Pre Invited Staff",
      },
    })
    assert.equal(preRegRes.statusCode, 201)
    createdUserIds.add(preRegRes.json().data.user.id)
    assert.equal(preRegRes.json().data.user.approvalStatus, "approved")

    // Case B: Pending user registers first, then accepts invitation -> auto-approved
    const lateEmail = nextEmail("lateinvite")
    const lateRegRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      payload: {
        email: lateEmail,
        password: "StrongPassword#123",
        displayName: "Late Invited Staff",
      },
    })
    assert.equal(lateRegRes.statusCode, 201)
    const lateUserId = lateRegRes.json().data.user.id as string
    const lateToken = lateRegRes.json().data.accessToken as string
    createdUserIds.add(lateUserId)
    assert.equal(lateRegRes.json().data.user.approvalStatus, "pending")

    const rawLateInviteToken = randomBytes(16).toString("hex")
    const [lateInvite] = await db
      .insert(storeInvitations)
      .values({
        storeId: store.id,
        email: lateEmail,
        role: "fulfillment",
        tokenHash: sha256Hex(rawLateInviteToken),
        invitedByUserId: owner.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      })
      .returning()
    assert.ok(lateInvite)
    createdInviteIds.add(lateInvite.id)

    const acceptRes = await app.inject({
      method: "POST",
      url: `/api/v1/invitations/${rawLateInviteToken}/accept`,
      headers: { authorization: `Bearer ${lateToken}` },
    })
    assert.equal(acceptRes.statusCode, 200)

    const storeAfterAccept = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}`,
      headers: { authorization: `Bearer ${lateToken}` },
    })
    assert.equal(storeAfterAccept.statusCode, 200)

    // Case C: Rejected user cannot auto-approve by accepting an invitation
    const rejectedEmail = nextEmail("rejinvite")
    const [rejectedUser] = await db
      .insert(users)
      .values({
        email: rejectedEmail,
        passwordHash: "hash",
        displayName: "Rejected Staff",
        approvalStatus: "rejected",
        reviewNote: "Fraud check",
      })
      .returning()
    assert.ok(rejectedUser)
    createdUserIds.add(rejectedUser.id)
    invalidateUserAuthCache(rejectedUser.id)

    const rawRejectedInviteToken = randomBytes(16).toString("hex")
    const [rejectedInvite] = await db
      .insert(storeInvitations)
      .values({
        storeId: store.id,
        email: rejectedEmail,
        role: "cashier",
        tokenHash: sha256Hex(rawRejectedInviteToken),
        invitedByUserId: owner.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      })
      .returning()
    assert.ok(rejectedInvite)
    createdInviteIds.add(rejectedInvite.id)

    const rejectedJwt = signJwt(
      {
        sub: rejectedUser.id,
        email: rejectedUser.email,
        platformRole: "user",
        mfaEnabled: false,
        amr: ["pwd"],
        typ: "access",
        sv: 1,
      },
      3600
    )
    const acceptRejected = await app.inject({
      method: "POST",
      url: `/api/v1/invitations/${rawRejectedInviteToken}/accept`,
      headers: { authorization: `Bearer ${rejectedJwt}` },
    })
    assert.equal(acceptRejected.statusCode, 403)
    assert.equal(acceptRejected.json().error.code, ERROR_CODES.ACCOUNT_REJECTED)
  })

  it("supports pre-assigned launch plans at approval and manual store/user plan activation without expiry drift", async () => {
    const [superAdmin] = await db
      .insert(users)
      .values({
        email: nextEmail("plan-super"),
        passwordHash: "hash",
        displayName: "Plan Super Admin",
        platformRole: "super_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
      })
      .returning()
    assert.ok(superAdmin)
    createdUserIds.add(superAdmin.id)

    const superToken = signStaffToken({
      ...superAdmin,
      platformRole: "super_admin",
    })

    const regRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      payload: {
        email: nextEmail("launch-client"),
        password: "StrongPassword#123",
        displayName: "Launch Client",
      },
    })
    assert.equal(regRes.statusCode, 201)
    const clientId = regRes.json().data.user.id as string
    const clientToken = regRes.json().data.accessToken as string
    createdUserIds.add(clientId)

    const approveWithPlanRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${clientId}/review`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: {
        decision: "approved",
        note: "Launch partner comp",
        assignedPlan: {
          planCode: "growth",
          billingCycle: "yearly",
          durationMode: "no_expiry",
        },
      },
    })
    assert.equal(approveWithPlanRes.statusCode, 200)
    assert.equal(approveWithPlanRes.json().data.assignedPlan.planCode, "growth")
    assert.equal(
      approveWithPlanRes.json().data.assignedPlan.durationMode,
      "no_expiry"
    )

    const createFirstRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      headers: { authorization: `Bearer ${clientToken}` },
      payload: { name: `Launch Growth ${runId}`, currency: "USD" },
    })
    assert.equal(createFirstRes.statusCode, 201)
    const storeId = createFirstRes.json().data.id as string
    createdStoreIds.add(storeId)
    assert.equal(createFirstRes.json().data.entitlement.plan, "growth")
    assert.equal(createFirstRes.json().data.entitlement.khqrTier, "tier2")

    const [initialSub] = await db
      .select()
      .from(storeSubscriptions)
      .where(eq(storeSubscriptions.storeId, storeId))
    assert.equal(initialSub?.planCode, "growth")
    assert.equal(initialSub?.billingCycle, "yearly")
    assert.equal(initialSub?.status, "active")
    assert.equal(initialSub?.currentPeriodEnd, null)

    // Expiration sweep must not downgrade no-expiry comped plans
    const sweepRes = await processSubscriptionExpirationsAndReminders(
      new Date(Date.now() + 365 * 86_400_000)
    )
    assert.equal(sweepRes.expiredStoreIds.includes(storeId), false)

    // Manually activate Pro for 45 days via store endpoint -> syncs entitlements + subscription
    const activateStoreRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/stores/${storeId}/plan/activate`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: {
        planCode: "pro",
        billingCycle: "monthly",
        durationMode: "custom_days",
        durationDays: 45,
        note: "Upgraded manually",
      },
    })
    assert.equal(activateStoreRes.statusCode, 200)
    assert.equal(activateStoreRes.json().data.entitlement.plan, "pro")
    assert.equal(activateStoreRes.json().data.subscription.planCode, "pro")
    assert.equal(activateStoreRes.json().data.subscription.status, "active")
    assert.ok(activateStoreRes.json().data.subscription.daysRemaining >= 44)

    // Manually switch to comped Starter via user-level endpoint
    const activateUserRes = await app.inject({
      method: "POST",
      url: `/api/v1/admin/users/${clientId}/plan/activate`,
      headers: { authorization: `Bearer ${superToken}` },
      payload: {
        storeId,
        planCode: "starter",
        billingCycle: "yearly",
        durationMode: "no_expiry",
      },
    })
    assert.equal(activateUserRes.statusCode, 200)
    assert.equal(activateUserRes.json().data.ownedStores[0].plan, "starter")
    assert.equal(
      activateUserRes.json().data.ownedStores[0].subscription.currentPeriodEnd,
      null
    )
  })
})
