import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, beforeEach, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  type StoreRole,
} from "@hangbong/contracts"
import {
  closeDb,
  getDb,
  storeEntitlements,
  storeInvitations,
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
  closeQueues,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const userIds: string[] = []

describe("Staff invitations", () => {
  const sent: SendEmailInput[] = []
  let failEmail = false
  const emailTransport: EmailTransport = {
    isEmailConfigured: () => true,
    sendEmail: async (input) => {
      if (failEmail) throw new Error("provider down")
      sent.push(input)
      return { id: `mail-${sent.length}` }
    },
  }

  let app: Awaited<ReturnType<typeof buildApp>>
  let storeId: string
  let owner: { id: string; token: string }
  let manager: { id: string; token: string }

  async function createUser(
    name: string,
    approvalStatus: "approved" | "pending" = "approved"
  ) {
    const email = `invite-${runId}-${name}@example.test`
    const [user] = await db
      .insert(users)
      .values({ email, passwordHash: "hash", displayName: name, approvalStatus })
      .returning()
    assert.ok(user)
    userIds.push(user.id)
    const token = signJwt(
      {
        sub: user.id,
        email,
        platformRole: "user",
        mfaEnabled: false,
        amr: ["pwd"],
        typ: "access",
        sv: 1,
      },
      3600
    )
    return { id: user.id, email, token }
  }

  function call(
    method: "GET" | "POST" | "DELETE",
    url: string,
    token?: string,
    payload?: Record<string, unknown>
  ) {
    return app.inject({
      method,
      url: `/api/v1${url}`,
      ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
      ...(payload ? { payload } : {}),
    })
  }

  const invite = (email: string, role: StoreRole, token = owner.token) =>
    call("POST", `/stores/${storeId}/invitations`, token, { email, role })

  async function roleOf(userId: string) {
    const rows = await db
      .select({ role: storeMembers.role })
      .from(storeMembers)
      .where(eq(storeMembers.userId, userId))
    return rows[0]?.role
  }

  before(async () => {
    app = await buildApp({ emailTransport })
    owner = await createUser("owner")
    manager = await createUser("manager")
    const name = `Invite ${runId}`
    const [store] = await db
      .insert(stores)
      .values({
        name,
        slug: `invites-${runId}`,
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig(name),
        uiConfigJson: defaultUiConfig(name),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: name,
          currency: "USD",
        }),
      })
      .returning()
    assert.ok(store)
    storeId = store.id
    await db.insert(storeMembers).values([
      { storeId, userId: owner.id, role: "owner" },
      { storeId, userId: manager.id, role: "manager" },
    ])
    await db.insert(storeEntitlements).values({
      storeId,
      plan: "free",
      maxProducts: 20,
      khqrTier: "tier1",
      walletEnabled: true,
    })
  })

  beforeEach(async () => {
    sent.length = 0
    failEmail = false
    await redis.del(`invite:quota:${storeId}`)
  })

  after(async () => {
    await redis.del(`invite:quota:${storeId}`)
    await cleanupTestStores(db, [storeId])
    await db.delete(users).where(inArray(users.id, userIds))
    await app.close()
    await Promise.allSettled([
      telegramOutboundQueue.obliterate({ force: true }),
      channelInboundQueue.obliterate({ force: true }),
      channelOutboundQueue.obliterate({ force: true }),
    ])
    await closeQueues()
    redis.disconnect()
    await closeDb()
  })

  it("emails a link that previews publicly and adds the person with the role", async () => {
    const staff = await createUser("cashier", "pending")
    const res = await invite(staff.email.toUpperCase(), "cashier")
    assert.equal(res.statusCode, 201)
    const { token, inviteUrl, emailSent } = res.json().data
    assert.equal(emailSent, true)
    assert.equal(sent.length, 1)
    assert.equal(sent[0]!.to, staff.email)
    assert.ok(sent[0]!.html.includes(inviteUrl))
    assert.ok(inviteUrl.endsWith(`/invite/${token}`))

    const preview = await call("GET", `/invitations/${token}`)
    assert.equal(preview.statusCode, 200)
    assert.deepEqual(
      {
        email: preview.json().data.email,
        role: preview.json().data.role,
        inviterName: preview.json().data.inviterName,
        status: preview.json().data.status,
      },
      {
        email: staff.email,
        role: "cashier",
        inviterName: "owner",
        status: "pending",
      }
    )

    const other = await createUser("other")
    const wrong = await call("POST", `/invitations/${token}/accept`, other.token)
    assert.equal(wrong.statusCode, 403)
    assert.equal(await roleOf(other.id), undefined)

    const accepted = await call(
      "POST",
      `/invitations/${token}/accept`,
      staff.token
    )
    assert.equal(accepted.statusCode, 200)
    assert.deepEqual(accepted.json().data, { storeId, role: "cashier" })
    assert.equal(await roleOf(staff.id), "cashier")

    const again = await call("POST", `/invitations/${token}/accept`, staff.token)
    assert.equal(again.statusCode, 404)
    const after = await call("GET", `/invitations/${token}`)
    assert.equal(after.json().data.status, "accepted")

    const member = await invite(staff.email, "fulfillment")
    assert.equal(member.statusCode, 409)
  })

  it("keeps the invitation and returns the link when the email fails", async () => {
    failEmail = true
    const res = await invite(`invite-${runId}-nomail@example.test`, "cashier")
    assert.equal(res.statusCode, 201)
    assert.equal(res.json().data.emailSent, false)
    const preview = await call("GET", `/invitations/${res.json().data.token}`)
    assert.equal(preview.json().data.status, "pending")
  })

  it("replaces the old link on resend and re-invite, and stops it on cancel", async () => {
    const email = `invite-${runId}-resend@example.test`
    const first = (await invite(email, "cashier")).json().data
    const resent = await call(
      "POST",
      `/stores/${storeId}/invitations/${first.id}/resend`,
      owner.token
    )
    assert.equal(resent.statusCode, 200)
    const second = resent.json().data
    assert.equal((await call("GET", `/invitations/${first.token}`)).statusCode, 404)
    assert.equal(sent.length, 2)

    const [a, b] = await Promise.all([
      invite(email, "fulfillment"),
      invite(email, "fulfillment"),
    ])
    assert.equal(a.statusCode, 201)
    assert.equal(b.statusCode, 201)
    const open = await db
      .select()
      .from(storeInvitations)
      .where(eq(storeInvitations.email, email))
    assert.equal(open.length, 1)
    assert.equal(open[0]!.role, "fulfillment")
    assert.equal((await call("GET", `/invitations/${second.token}`)).statusCode, 404)

    const cancelled = await call(
      "DELETE",
      `/stores/${storeId}/invitations/${open[0]!.id}`,
      owner.token
    )
    assert.equal(cancelled.statusCode, 200)
    for (const { token } of [a.json().data, b.json().data]) {
      assert.equal((await call("GET", `/invitations/${token}`)).statusCode, 404)
    }
  })

  it("stops managers from touching invitations above their level", async () => {
    const email = `invite-${runId}-mgr@example.test`
    assert.equal((await invite(email, "manager", manager.token)).statusCode, 403)
    const created = (await invite(email, "manager")).json().data
    const path = `/stores/${storeId}/invitations/${created.id}`
    assert.equal((await call("DELETE", path, manager.token)).statusCode, 403)
    assert.equal(
      (await call("POST", `${path}/resend`, manager.token)).statusCode,
      403
    )
    assert.equal((await invite(email, "cashier", manager.token)).statusCode, 403)
    assert.equal(
      (await call("GET", `/invitations/${created.token}`)).json().data.role,
      "manager"
    )
  })

  it("rejects expired links and never changes an existing member's role", async () => {
    const late = await createUser("late")
    const { id, token } = (await invite(late.email, "cashier")).json().data
    await db
      .update(storeInvitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(storeInvitations.id, id))
    assert.equal(
      (await call("GET", `/invitations/${token}`)).json().data.status,
      "expired"
    )
    assert.equal(
      (await call("POST", `/invitations/${token}/accept`, late.token)).statusCode,
      404
    )

    const fresh = (await invite(late.email, "cashier")).json().data
    await db
      .insert(storeMembers)
      .values({ storeId, userId: late.id, role: "owner" })
    const accepted = await call(
      "POST",
      `/invitations/${fresh.token}/accept`,
      late.token
    )
    assert.equal(accepted.json().data.role, "owner")
    assert.equal(await roleOf(late.id), "owner")
  })

  it("limits how many invitations a store can send in an hour", async () => {
    await redis.set(`invite:quota:${storeId}`, "30", "EX", 60)
    const res = await invite(`invite-${runId}-quota@example.test`, "cashier")
    assert.equal(res.statusCode, 429)
    assert.equal(sent.length, 0)
  })
})
