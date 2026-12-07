import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, afterEach, before, describe, it } from "node:test"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  ERROR_CODES,
} from "@hangbong/contracts"
import {
  closeDb,
  getDb,
  platformAuditLogs,
  sha256Hex,
  storeInvitations,
  storeMembers,
  stores,
  users,
} from "@hangbong/db"
import { eq, inArray } from "drizzle-orm"

import { buildApp } from "../src/app.js"
import type { EmailTransport, SendEmailInput } from "../src/lib/email.js"
import {
  clearCountryPolicyRuntimeOverride,
  getGeoForwardSecret,
  setCountryPolicyRuntimeOverride,
} from "../src/lib/geo-policy.js"
import {
  COUNTRY_ACCESS_OVERRIDE_REDIS_KEY,
  SIGNED_GEO_HEADER_NAME,
  signClientGeoHeader,
} from "../src/lib/geo-policy-pure.js"
import { signJwt } from "../src/lib/jwt.js"
import { redis } from "../src/lib/redis.js"
import { invalidateUserAuthCache } from "../src/middleware/auth-merchant.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds = new Set<string>()
const createdStoreIds = new Set<string>()
const createdInviteIds = new Set<string>()
let counter = 0

function nextEmail(prefix = "geo"): string {
  counter += 1
  return `country-${runId}-${prefix}-${counter}@example.test`
}

function nextSlug(prefix = "shop"): string {
  counter += 1
  return `${prefix}-${runId}-${counter}`
}

function nextIp(): string {
  counter += 1
  const o3 = Math.floor(counter / 250) % 250
  const o4 = (counter % 250) + 1
  return `10.77.${o3}.${o4}`
}

describe("Country-based access control E2E", () => {
  const sentEmails: SendEmailInput[] = []
  const fakeEmailTransport: EmailTransport = {
    isEmailConfigured: () => true,
    sendEmail: async (input) => {
      sentEmails.push(input)
      return { id: `geo-mail-${sentEmails.length}` }
    },
  }

  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    await clearCountryPolicyRuntimeOverride()
    app = await buildApp({ emailTransport: fakeEmailTransport })
  })

  afterEach(async () => {
    sentEmails.length = 0
    await clearCountryPolicyRuntimeOverride()

    if (createdInviteIds.size > 0) {
      await db
        .delete(storeInvitations)
        .where(inArray(storeInvitations.id, [...createdInviteIds]))
      createdInviteIds.clear()
    }
    if (createdStoreIds.size > 0) {
      const sIds = [...createdStoreIds]
      await db.delete(storeMembers).where(inArray(storeMembers.storeId, sIds))
      await db.delete(stores).where(inArray(stores.id, sIds))
      createdStoreIds.clear()
    }
    if (createdUserIds.size > 0) {
      const uIds = [...createdUserIds]
      await db.delete(users).where(inArray(users.id, uIds)).catch(() => undefined)
      createdUserIds.clear()
    }
  })

  after(async () => {
    await redis.del(COUNTRY_ACCESS_OVERRIDE_REDIS_KEY).catch(() => undefined)
    await app.close().catch(() => undefined)
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => undefined)
    await closeDb().catch(() => undefined)
  })

  it("allows out-of-region and unknown signups in default monitor mode while recording signupCountryCode", async () => {
    const emailUs = nextEmail("monitor-us")
    const signedUs = signClientGeoHeader(
      { countryCode: "US", source: "cf-ipcountry" },
      getGeoForwardSecret()
    )
    const resUs = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: { [SIGNED_GEO_HEADER_NAME]: signedUs },
      payload: {
        email: emailUs,
        password: "StrongPassword!234",
        displayName: "Monitor US",
      },
    })
    assert.equal(resUs.statusCode, 201)
    const usBody = resUs.json() as { data: { user: { id: string } } }
    createdUserIds.add(usBody.data.user.id)

    const [usRow] = await db
      .select({ signupCountryCode: users.signupCountryCode })
      .from(users)
      .where(eq(users.id, usBody.data.user.id))
      .limit(1)
    assert.equal(usRow?.signupCountryCode, "US")

    const emailUnknown = nextEmail("monitor-unk")
    const resUnknown = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      payload: {
        email: emailUnknown,
        password: "StrongPassword!234",
        displayName: "Monitor Unknown",
      },
    })
    assert.equal(resUnknown.statusCode, 201)
    const unkBody = resUnknown.json() as { data: { user: { id: string } } }
    createdUserIds.add(unkBody.data.user.id)

    const [unkRow] = await db
      .select({ signupCountryCode: users.signupCountryCode })
      .from(users)
      .where(eq(users.id, unkBody.data.user.id))
      .limit(1)
    assert.equal(unkRow?.signupCountryCode, null)
  })

  it("enforces KH allowlist, rejects direct unknown/disallowed calls, and blocks spoofed or replayed headers", async () => {
    await setCountryPolicyRuntimeOverride({
      mode: "enforce",
      allowedCountries: ["KH"],
    })

    // 1. Valid KH signed header succeeds
    const khEmail = nextEmail("enforce-kh")
    const signedKh = signClientGeoHeader(
      { countryCode: "KH", source: "x-vercel-ip-country" },
      getGeoForwardSecret()
    )
    const resKh = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: { [SIGNED_GEO_HEADER_NAME]: signedKh },
      payload: {
        email: khEmail,
        password: "StrongPassword!234",
        displayName: "KH Merchant",
      },
    })
    assert.equal(resKh.statusCode, 201)
    const khUserId = (resKh.json() as { data: { user: { id: string } } }).data
      .user.id
    createdUserIds.add(khUserId)

    // 2. Replaying the exact same KH signed header is rejected immediately
    const resReplay = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: { [SIGNED_GEO_HEADER_NAME]: signedKh },
      payload: {
        email: nextEmail("replay"),
        password: "StrongPassword!234",
        displayName: "Replay Attempt",
      },
    })
    assert.equal(resReplay.statusCode, 403)
    assert.equal(resReplay.json().error.code, ERROR_CODES.FORBIDDEN)

    // 3. Disallowed country (US) is blocked with REGION_NOT_SUPPORTED
    const resUs = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: {
        [SIGNED_GEO_HEADER_NAME]: signClientGeoHeader(
          { countryCode: "US", source: "cf-ipcountry" },
          getGeoForwardSecret()
        ),
      },
      payload: {
        email: nextEmail("enforce-us"),
        password: "StrongPassword!234",
        displayName: "Blocked US",
      },
    })
    assert.equal(resUs.statusCode, 403)
    assert.equal(resUs.json().error.code, ERROR_CODES.REGION_NOT_SUPPORTED)

    // 4. Direct API registration bypass attempt (no signed geo header, forged raw cf-ipcountry) -> treated as unknown -> REGION_VERIFICATION_REQUIRED
    const resDirect = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register/start",
      remoteAddress: nextIp(),
      headers: { "cf-ipcountry": "KH" },
      payload: {
        email: nextEmail("direct-bypass"),
        displayName: "Direct Bypass",
      },
    })
    assert.equal(resDirect.statusCode, 403)
    assert.equal(
      resDirect.json().error.code,
      ERROR_CODES.REGION_VERIFICATION_REQUIRED
    )

    // 5. Tampered signed header fails closed
    const resTampered = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: { [SIGNED_GEO_HEADER_NAME]: `${signedKh}corrupt` },
      payload: {
        email: nextEmail("tamper"),
        password: "StrongPassword!234",
        displayName: "Tamper",
      },
    })
    assert.equal(resTampered.statusCode, 403)
    assert.equal(resTampered.json().error.code, ERROR_CODES.FORBIDDEN)

    // 6. Existing KH merchant can still log in unrestricted even from US or unknown IP
    const resLoginFromUs = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      remoteAddress: nextIp(),
      headers: {
        [SIGNED_GEO_HEADER_NAME]: signClientGeoHeader(
          { countryCode: "US", source: "cf-ipcountry" },
          getGeoForwardSecret()
        ),
      },
      payload: {
        email: khEmail,
        password: "StrongPassword!234",
      },
    })
    assert.equal(resLoginFromUs.statusCode, 200)
  })

  it("exempts valid pending staff invitations and preserves public routes", async () => {
    await setCountryPolicyRuntimeOverride({
      mode: "enforce",
      allowedCountries: ["KH"],
    })

    // Seed owner + store + invitation
    const ownerRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: {
        [SIGNED_GEO_HEADER_NAME]: signClientGeoHeader(
          { countryCode: "KH", source: "cf-ipcountry" },
          getGeoForwardSecret()
        ),
      },
      payload: {
        email: nextEmail("owner"),
        password: "StrongPassword!234",
        displayName: "Store Owner",
      },
    })
    assert.equal(ownerRes.statusCode, 201)
    const ownerId = (ownerRes.json() as { data: { user: { id: string } } }).data
      .user.id
    createdUserIds.add(ownerId)

    const slug = nextSlug("cafe")
    const [store] = await db
      .insert(stores)
      .values({
        name: "Phnom Penh Roasters",
        slug,
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig("Phnom Penh Roasters"),
        uiConfigJson: defaultUiConfig("Phnom Penh Roasters"),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "Phnom Penh Roasters",
          currency: "USD",
        }),
      })
      .returning({ id: stores.id, countryCode: stores.countryCode })
    assert.ok(store)
    assert.equal(store.countryCode, "KH")
    createdStoreIds.add(store.id)

    const invitedEmail = nextEmail("invited-staff")
    const [invite] = await db
      .insert(storeInvitations)
      .values({
        storeId: store.id,
        email: invitedEmail,
        role: "manager",
        tokenHash: sha256Hex(`invite-${runId}`),
        invitedByUserId: ownerId,
        expiresAt: new Date(Date.now() + 3_600_000),
      })
      .returning({ id: storeInvitations.id })
    assert.ok(invite)
    createdInviteIds.add(invite.id)

    // Invited staff registering from disallowed region succeeds
    const inviteSignupRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: {
        [SIGNED_GEO_HEADER_NAME]: signClientGeoHeader(
          { countryCode: "US", source: "cf-ipcountry" },
          getGeoForwardSecret()
        ),
      },
      payload: {
        email: invitedEmail,
        password: "StrongPassword!234",
        displayName: "Invited Manager",
      },
    })
    assert.equal(inviteSignupRes.statusCode, 201)
    createdUserIds.add(
      (inviteSignupRes.json() as { data: { user: { id: string } } }).data.user
        .id
    )

    // Public storefront endpoint remains unrestricted from disallowed country
    const storefrontRes = await app.inject({
      method: "GET",
      url: `/api/v1/storefront/${slug}/products`,
      remoteAddress: nextIp(),
      headers: { "cf-ipcountry": "US" },
    })
    assert.notEqual(storefrontRes.statusCode, 403)
  })

  it("supports admin verification tokens, audit logging, and instant runtime rollback", async () => {
    const adminEmail = nextEmail("superadmin")
    const khSignup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: {
        [SIGNED_GEO_HEADER_NAME]: signClientGeoHeader(
          { countryCode: "KH", source: "cf-ipcountry" },
          getGeoForwardSecret()
        ),
      },
      payload: {
        email: adminEmail,
        password: "StrongPassword!234",
        displayName: "Platform Admin",
      },
    })
    assert.equal(khSignup.statusCode, 201)
    const adminId = (khSignup.json() as { data: { user: { id: string } } }).data
      .user.id
    createdUserIds.add(adminId)

    await db
      .update(users)
      .set({ platformRole: "super_admin", mfaEnabled: true })
      .where(eq(users.id, adminId))
    invalidateUserAuthCache(adminId)

    const adminToken = signJwt(
      {
        sub: adminId,
        email: adminEmail,
        platformRole: "super_admin",
        mfaEnabled: true,
        amr: ["pwd", "otp"],
        typ: "access",
        sv: 1,
      },
      3600
    )

    // Turn on enforce mode via admin API
    const putEnforce = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/country-access",
      remoteAddress: nextIp(),
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { mode: "enforce", allowedCountries: ["KH"] },
    })
    assert.equal(putEnforce.statusCode, 200)
    assert.equal(putEnforce.json().data.config.mode, "enforce")
    assert.ok(
      putEnforce
        .json()
        .data.markets.some((m: { countryCode: string }) => m.countryCode === "KH")
    )

    // Mint verification token for a VPN/unknown merchant
    const tokenRes = await app.inject({
      method: "POST",
      url: "/api/v1/admin/country-access/verification-token",
      remoteAddress: nextIp(),
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { countryCode: "KH", ttlSeconds: 600, note: "Verified VPN merchant" },
    })
    assert.equal(tokenRes.statusCode, 201)
    const verificationToken = (
      tokenRes.json() as { data: { token: string } }
    ).data.token

    // Register from unknown location using verification token -> succeeds with KH stored
    const vpnEmail = nextEmail("vpn-verified")
    const vpnRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      payload: {
        email: vpnEmail,
        password: "StrongPassword!234",
        displayName: "Verified VPN User",
        geoVerificationToken: verificationToken,
      },
    })
    assert.equal(vpnRes.statusCode, 201)
    const vpnUserId = (vpnRes.json() as { data: { user: { id: string } } }).data
      .user.id
    createdUserIds.add(vpnUserId)

    // Instant rollback to off mode via admin endpoint
    const rollbackRes = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/country-access",
      remoteAddress: nextIp(),
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { mode: "off" },
    })
    assert.equal(rollbackRes.statusCode, 200)

    const usAfterRollback = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextIp(),
      headers: {
        [SIGNED_GEO_HEADER_NAME]: signClientGeoHeader(
          { countryCode: "US", source: "cf-ipcountry" },
          getGeoForwardSecret()
        ),
      },
      payload: {
        email: nextEmail("after-rollback"),
        password: "StrongPassword!234",
        displayName: "US After Rollback",
      },
    })
    assert.equal(usAfterRollback.statusCode, 201)
    createdUserIds.add(
      (usAfterRollback.json() as { data: { user: { id: string } } }).data.user
        .id
    )

    // Non-admin cannot access admin country-access endpoint
    const regularToken = (vpnRes.json() as { data: { accessToken: string } }).data
      .accessToken
    const forbiddenAdmin = await app.inject({
      method: "GET",
      url: "/api/v1/admin/country-access",
      remoteAddress: nextIp(),
      headers: { authorization: `Bearer ${regularToken}` },
    })
    assert.equal(forbiddenAdmin.statusCode, 403)

    const audits = await db
      .select({
        action: platformAuditLogs.action,
        metadata: platformAuditLogs.metadata,
      })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.actorUserId, adminId))
    const actions = audits.map((a) => a.action)
    assert.ok(actions.includes("country_access.policy_updated"))
    assert.ok(actions.includes("country_access.verification_token_issued"))
    const serialized = JSON.stringify(audits)
    assert.equal(serialized.includes(verificationToken), false)
  })
})
