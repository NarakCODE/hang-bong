import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { asc, eq, inArray } from "drizzle-orm"

import {
  categories,
  closeDb,
  getDb,
  storeMembers,
  stores,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import type { EmailTransport, SendEmailInput } from "../src/lib/email.js"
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

function makeAccessJwt(user: { id: string; email: string | null }) {
  return signJwt(
    {
      sub: user.id,
      email: user.email,
      platformRole: "user",
      mfaEnabled: false,
      amr: ["oauth"],
      typ: "access",
      sv: 1,
    },
    3600
  )
}

describe("v2.0 onboarding: OAuth password setup and business type presets", () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  const sentEmails: SendEmailInput[] = []

  const fakeEmailTransport: EmailTransport = {
    isEmailConfigured: () => true,
    sendEmail: async (input) => {
      sentEmails.push(input)
      return { id: `mock-${sentEmails.length}` }
    },
  }

  before(async () => {
    app = await buildApp({ emailTransport: fakeEmailTransport })
  })

  after(async () => {
    await cleanupTestStores(db, createdStoreIds)
    if (createdUserIds.length > 0) {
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

  it("blocks store creation for new passwordless OAuth user, enforces one-time password setup, and unlocks email login", async () => {
    const email = `oauth-google-${runId}@example.test`
    const [googleUser] = await db
      .insert(users)
      .values({
        email,
        passwordHash: null,
        displayName: "Google Merchant",
        approvalStatus: "approved",
      })
      .returning()
    createdUserIds.push(googleUser!.id)
    const token = makeAccessJwt(googleUser!)

    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: "10.90.1.1",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Blocked First Store",
        currency: "USD",
        businessType: "clothing_fashion",
      },
    })
    assert.equal(blocked.statusCode, 403)
    assert.equal(
      (blocked.json() as { error: { code: string } }).error.code,
      "PASSWORD_SETUP_REQUIRED"
    )

    const password = "HybridLogin#2026"
    const setupRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/setup",
      remoteAddress: "10.90.1.2",
      headers: { authorization: `Bearer ${token}` },
      payload: { password },
    })
    assert.equal(setupRes.statusCode, 200)
    const setupJson = setupRes.json() as {
      data: { accessToken: string; user: { hasPassword: boolean } }
    }
    assert.equal(setupJson.data.user.hasPassword, true)

    // One-time write: second call must fail with 409 CONFLICT
    const dupSetup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/setup",
      remoteAddress: "10.90.1.3",
      headers: { authorization: `Bearer ${setupJson.data.accessToken}` },
      payload: { password: "AnotherPassword#1234" },
    })
    assert.equal(dupSetup.statusCode, 409)

    // Email + password login now works
    const loginRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      remoteAddress: "10.90.1.4",
      payload: { email, password },
    })
    assert.equal(loginRes.statusCode, 200)

    // Creating store without explicit slug auto-generates slug and seeds clothing categories
    const createdStoreRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: "10.90.1.5",
      headers: { authorization: `Bearer ${setupJson.data.accessToken}` },
      payload: {
        name: `Velvet Apparel ${runId}`,
        currency: "USD",
        businessType: "clothing_fashion",
      },
    })
    assert.equal(createdStoreRes.statusCode, 201)
    const createdStore = (
      createdStoreRes.json() as {
        data: {
          id: string
          slug: string
          businessType: string
          botUiConfig: { persistentMenu: Array<{ action: string }> }
        }
      }
    ).data
    createdStoreIds.push(createdStore.id)

    assert.equal(createdStore.businessType, "clothing_fashion")
    assert.ok(createdStore.slug.startsWith("velvet-apparel-"))
    assert.equal(
      createdStore.botUiConfig.persistentMenu.some((i) => i.action === "keys"),
      false
    )

    const seededCats = await db
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.storeId, createdStore.id))
      .orderBy(asc(categories.sortOrder))
    assert.deepEqual(
      seededCats.map((c) => c.name),
      ["Tops", "Bottoms", "Dresses", "Outerwear", "Footwear"]
    )
  })

  it("allows existing passwordless user with a store to create another store, and applies digital_goods preset", async () => {
    const [legacyUser] = await db
      .insert(users)
      .values({
        email: `legacy-oauth-${runId}@example.test`,
        passwordHash: null,
        displayName: "Legacy OAuth Merchant",
        approvalStatus: "approved",
      })
      .returning()
    createdUserIds.push(legacyUser!.id)

    const [firstStore] = await db
      .insert(stores)
      .values({
        name: `Legacy First ${runId}`,
        slug: `legacy-first-${runId}`,
        currency: "USD",
        botUiConfigJson: {
          language: "en",
          welcomeText: "Hi",
          inputPlaceholder: "Message",
          persistentMenu: [{ label: "Catalog", action: "catalog" }],
          catalogPageSize: 10,
          commands: [{ command: "start", description: "Start" }],
          menuButtonText: "Open",
        },
        uiConfigJson: {
          displayName: "Legacy",
          tagline: "",
          announcement: "",
          showAnnouncement: false,
          accentPreset: "cobalt",
          productLayout: "grid_2col",
          radius: "rounded",
          outOfStockBehavior: "show_badge",
          checkoutFields: { phone: true, address: true, note: true },
        },
        paymentConfigJson: {
          mode: "emvco_khqr",
          tier: "tier1",
          accountKind: "individual",
          bakongAccountId: "",
          merchantName: "Legacy",
          merchantCity: "Phnom Penh",
          currency: "USD",
          deliveryFeeMinor: 0,
        },
      })
      .returning()
    createdStoreIds.push(firstStore!.id)
    await db.insert(storeMembers).values({
      storeId: firstStore!.id,
      userId: legacyUser!.id,
      role: "owner",
    })

    const token = makeAccessJwt(legacyUser!)
    const digitalRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: "10.90.1.6",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `Key Vault ${runId}`,
        currency: "USD",
        businessType: "digital_goods",
        starterCategories: ["Gift Cards", "Software Keys"],
      },
    })
    assert.equal(digitalRes.statusCode, 201)
    const digitalStore = (
      digitalRes.json() as {
        data: {
          id: string
          businessType: string
          uiConfig: { checkoutFields: { address: boolean; phone: boolean } }
          botUiConfig: { persistentMenu: Array<{ action: string }> }
        }
      }
    ).data
    createdStoreIds.push(digitalStore.id)

    assert.equal(digitalStore.businessType, "digital_goods")
    assert.equal(digitalStore.uiConfig.checkoutFields.address, false)
    assert.equal(digitalStore.uiConfig.checkoutFields.phone, false)
    assert.equal(
      digitalStore.botUiConfig.persistentMenu.some((i) => i.action === "keys"),
      false
    )
    const customCats = await db
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.storeId, digitalStore.id))
      .orderBy(asc(categories.sortOrder))
    assert.deepEqual(
      customCats.map((c) => c.name),
      ["Gift Cards", "Software Keys"]
    )
  })

  it("requires verified email binding before password setup for email-less OAuth user", async () => {
    const [tgUser] = await db
      .insert(users)
      .values({
        email: null,
        passwordHash: null,
        displayName: "Telegram Merchant",
        approvalStatus: "approved",
      })
      .returning()
    createdUserIds.push(tgUser!.id)
    const token = makeAccessJwt(tgUser!)

    const noEmailSetup = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/setup",
      remoteAddress: "10.90.1.7",
      headers: { authorization: `Bearer ${token}` },
      payload: { password: "TelegramPass#2026" },
    })
    assert.equal(noEmailSetup.statusCode, 400)

    const bindEmail = `tg-bound-${runId}@example.test`
    const startRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/email/bind/start",
      remoteAddress: "10.90.1.8",
      headers: { authorization: `Bearer ${token}` },
      payload: { email: bindEmail },
    })
    assert.equal(startRes.statusCode, 200)
    const verificationToken = (
      startRes.json() as { data: { verificationToken: string } }
    ).data.verificationToken
    const codeMatch = sentEmails.at(-1)?.text?.match(/\b(\d{6})\b/)
    assert.ok(codeMatch?.[1])

    const verifyRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/email/bind/verify",
      remoteAddress: "10.90.1.9",
      headers: { authorization: `Bearer ${token}` },
      payload: { verificationToken, code: codeMatch[1] },
    })
    assert.equal(verifyRes.statusCode, 200)

    const setupAfterBind = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/setup",
      remoteAddress: "10.90.1.10",
      headers: { authorization: `Bearer ${token}` },
      payload: { password: "TelegramPass#2026" },
    })
    assert.equal(setupAfterBind.statusCode, 200)
    assert.equal(
      (setupAfterBind.json() as { data: { user: { hasPassword: boolean } } }).data
        .user.hasPassword,
      true
    )
  })
})
