import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { after, describe, it } from "node:test"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-must-be-at-least-32-chars"
process.env.ENCRYPTION_KEY ??=
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

import {
  ERROR_CODES,
  type ChannelConnectionDto,
} from "@hangbong/contracts"
import { InboxError } from "@hangbong/db"

import { AppError } from "../../src/lib/errors.js"
import { redis } from "../../src/lib/redis.js"
import { MessengerChannelAdapter } from "../../src/modules/channels/messenger-adapter.js"
import {
  completeInstagramCallback,
  completeMessengerCallback,
  disconnectMessengerConnection,
  getMessengerDeletionStatus,
  handleMessengerDataDeletion,
  listInstagramSelectableAccounts,
  listMessengerSelectablePages,
  selectInstagramAccount,
  selectMessengerPage,
  startInstagramConnect,
  startMessengerConnect,
  type MessengerOAuthDeps,
} from "../../src/modules/channels/messenger-oauth.js"
import { parseMetaSignedRequest } from "../../src/modules/channels/messenger-pure.js"
import { createChannelRegistry } from "../../src/modules/channels/registry.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_STORE_ID = "99999999-9999-4999-9999-999999999999"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_USER_ID = "88888888-8888-4888-8888-888888888888"
const CONNECTION_ID = "33333333-3333-4333-8333-333333333333"
const APP_SECRET = "meta-oauth-test-secret"

function makeConnection(
  overrides: Partial<ChannelConnectionDto> = {}
): ChannelConnectionDto {
  return {
    id: CONNECTION_ID,
    storeId: STORE_ID,
    provider: "messenger",
    externalAccountId: "page-1",
    displayName: "Demo Shop Page",
    handle: null,
    status: "active",
    capabilitiesVersion: 1,
    capabilities: {
      supportedMessageKinds: ["text", "image", "audio", "video", "file", "interactive"],
      supportsProductCard: true,
      supportsDeliveryReceipt: true,
      supportsReadReceipt: true,
      supportsTyping: true,
      supportsHistorySync: false,
      supportsNativeStorefront: false,
      requiresMessagingWindow: true,
    },
    metadata: { webhookSubscribed: true },
    lastWebhookAt: null,
    lastSyncAt: null,
    lastErrorCode: null,
    createdAt: "2026-12-04T00:00:00.000Z",
    updatedAt: "2026-12-04T00:00:00.000Z",
    ...overrides,
  }
}

function makeSignedRequest(payload: Record<string, unknown>, secret = APP_SECRET): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
  const sig = createHmac("sha256", secret).update(encodedPayload).digest("base64url")
  return `${sig}.${encodedPayload}`
}

function makeDeps(overrides: Partial<MessengerOAuthDeps> = {}): {
  deps: MessengerOAuthDeps
  kv: Map<string, string>
  published: ChannelConnectionDto[]
} {
  const kv = new Map<string, string>()
  const published: ChannelConnectionDto[] = []
  let seq = 0
  const base: MessengerOAuthDeps = {
    enabled: true,
    config: {
      appId: "meta-app-123",
      appSecret: APP_SECRET,
      redirectUri: "https://api.hangbong.test/integrations/messenger/callback",
      graphVersion: "v21.0",
      pkceEnabled: true,
      dashboardBaseUrl: "https://app.hangbong.test",
      apiPublicUrl: "https://api.hangbong.test",
    },
    redis: {
      set: async (key, value) => {
        kv.set(key, value)
        return "OK"
      },
      get: async (key) => kv.get(key) ?? null,
      getdel: async (key) => {
        const v = kv.get(key) ?? null
        kv.delete(key)
        return v
      },
    },
    graph: {
      exchangeCode: async () => "user-access-token-secret",
      listPages: async () => [
        {
          id: "page-1",
          name: "Demo Shop Page",
          category: "Shopping",
          pictureUrl: "https://lookaside.fbsbx.com/p1.jpg",
          accessToken: "page-secret-token-1",
        },
        {
          id: "page-2",
          name: "Second Shop Page",
          category: "Retail",
          pictureUrl: null,
          accessToken: "page-secret-token-2",
        },
      ],
      subscribe: async () => undefined,
      verifySubscription: async () => true,
      unsubscribe: async () => undefined,
    },
    db: {
      upsertPage: async (input) =>
        makeConnection({
          externalAccountId: input.pageId,
          displayName: input.pageName,
          status: "pending",
          metadata: { webhookSubscribed: false },
        }),
      markStatus: async (connectionId, status, lastErrorCode) =>
        makeConnection({
          id: connectionId,
          status,
          metadata: { webhookSubscribed: status === "active" },
          lastErrorCode: lastErrorCode ?? null,
        }),
      disconnect: async (_storeId, connectionId) =>
        makeConnection({
          id: connectionId,
          status: "disconnected",
          metadata: { webhookSubscribed: false },
        }),
      getConnection: async () => makeConnection(),
      getToken: async () => ({
        accessToken: "page-secret-token-1",
        refreshToken: null,
        keyVersion: 1,
        tokenExpiresAt: null,
      }),
      findActive: async () => null,
      anonymize: async () => ({ scrubbedContacts: 1, scrubbedCustomers: 1 }),
    },
    publish: (_storeId, connection) => {
      published.push(connection)
    },
    randomToken: () => `tok-${++seq}`,
    now: () => new Date("2026-12-04T12:00:00.000Z"),
  }

  return {
    deps: {
      ...base,
      ...overrides,
      config: { ...base.config, ...(overrides.config ?? {}) },
      redis: { ...base.redis, ...(overrides.redis ?? {}) },
      graph: { ...base.graph, ...(overrides.graph ?? {}) },
      db: { ...base.db, ...(overrides.db ?? {}) },
    },
    kv,
    published,
  }
}

describe("messenger OAuth, page binding, disconnect, deletion & registry flag", () => {
  it("generates PKCE state on connect and consumes state once on callback without leaking Meta tokens", async () => {
    const { deps, kv } = makeDeps()
    const connect = await startMessengerConnect(
      { storeId: STORE_ID, userId: USER_ID },
      deps
    )
    const authUrl = new URL(connect.authorizationUrl)
    const state = authUrl.searchParams.get("state")
    assert.ok(state)
    assert.ok(authUrl.searchParams.get("code_challenge"))
    assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256")
    assert.equal(kv.has(`meta-oauth:${state}`), true)

    const cb = await completeMessengerCallback({ code: "meta-code-1", state }, deps)
    const redirect = new URL(cb.redirectUrl)
    assert.equal(redirect.searchParams.get("messenger"), "select")
    const selectionToken = redirect.searchParams.get("selectionToken")
    assert.ok(selectionToken)
    assert.equal(cb.redirectUrl.includes("user-access-token"), false)
    assert.equal(cb.redirectUrl.includes("page-secret-token"), false)

    // Replaying the same state must fail because GETDEL consumed it.
    const replay = await completeMessengerCallback({ code: "meta-code-1", state }, deps)
    assert.equal(new URL(replay.redirectUrl).searchParams.get("reason"), "state_expired")

    // User-denied OAuth redirects cleanly.
    const cDenied = await startMessengerConnect(
      { storeId: STORE_ID, userId: USER_ID },
      deps
    )
    const deniedState = new URL(cDenied.authorizationUrl).searchParams.get("state")!
    const denied = await completeMessengerCallback(
      { error: "access_denied", state: deniedState },
      deps
    )
    assert.equal(new URL(denied.redirectUrl).searchParams.get("reason"), "denied")
  })

  it("enforces store/user ownership on selectionToken and rejects cross-tenant page claims", async () => {
    const { deps, published } = makeDeps()
    const connect = await startMessengerConnect(
      { storeId: STORE_ID, userId: USER_ID },
      deps
    )
    const state = new URL(connect.authorizationUrl).searchParams.get("state")!
    const cb = await completeMessengerCallback({ code: "meta-code-1", state }, deps)
    const selectionToken = new URL(cb.redirectUrl).searchParams.get("selectionToken")!

    const pages = await listMessengerSelectablePages(
      { storeId: STORE_ID, userId: USER_ID, selectionToken },
      deps
    )
    assert.equal(pages.length, 2)
    assert.equal("accessToken" in (pages[0] ?? {}), false)

    // Cross-user and cross-store callers must be rejected without burning the owner's token.
    await assert.rejects(
      () =>
        selectMessengerPage(
          { storeId: STORE_ID, userId: OTHER_USER_ID, selectionToken, pageId: "page-1" },
          deps
        ),
      (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.NOT_FOUND
    )
    await assert.rejects(
      () =>
        selectMessengerPage(
          { storeId: OTHER_STORE_ID, userId: USER_ID, selectionToken, pageId: "page-1" },
          deps
        ),
      (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.NOT_FOUND
    )

    // Legitimate owner can still bind the Page.
    const bound = await selectMessengerPage(
      { storeId: STORE_ID, userId: USER_ID, selectionToken, pageId: "page-1" },
      deps
    )
    assert.equal(bound.status, "active")
    assert.equal(bound.metadata.webhookSubscribed, true)
    assert.equal(published.length, 1)
  })

  it("maps cross-store Page conflict to CHANNEL_CONFLICT and partial subscribe failure to error status", async () => {
    const conflictSetup = makeDeps({
      db: {
        upsertPage: async () => {
          throw new InboxError("CONFLICT", "Already connected to another store")
        },
        markStatus: async () => makeConnection(),
        disconnect: async () => makeConnection(),
        getConnection: async () => makeConnection(),
        getToken: async () => ({
          accessToken: "t",
          refreshToken: null,
          keyVersion: 1,
          tokenExpiresAt: null,
        }),
        findActive: async () => null,
        anonymize: async () => ({ scrubbedContacts: 0, scrubbedCustomers: 0 }),
      },
    })
    const c1 = await startMessengerConnect(
      { storeId: STORE_ID, userId: USER_ID },
      conflictSetup.deps
    )
    const st1 = new URL(c1.authorizationUrl).searchParams.get("state")!
    const cb1 = await completeMessengerCallback({ code: "c", state: st1 }, conflictSetup.deps)
    const tok1 = new URL(cb1.redirectUrl).searchParams.get("selectionToken")!

    await assert.rejects(
      () =>
        selectMessengerPage(
          { storeId: STORE_ID, userId: USER_ID, selectionToken: tok1, pageId: "page-1" },
          conflictSetup.deps
        ),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.CHANNEL_CONFLICT &&
        err.statusCode === 409
    )

    const subFailSetup = makeDeps({
      graph: {
        exchangeCode: async () => "u",
        listPages: async () => [
          { id: "page-1", name: "Shop", category: null, pictureUrl: null, accessToken: "p" },
        ],
        subscribe: async () => {
          throw new Error("Graph subscribed_apps failed")
        },
        verifySubscription: async () => false,
        unsubscribe: async () => undefined,
      },
    })
    const c2 = await startMessengerConnect(
      { storeId: STORE_ID, userId: USER_ID },
      subFailSetup.deps
    )
    const st2 = new URL(c2.authorizationUrl).searchParams.get("state")!
    const cb2 = await completeMessengerCallback({ code: "c", state: st2 }, subFailSetup.deps)
    const tok2 = new URL(cb2.redirectUrl).searchParams.get("selectionToken")!

    await assert.rejects(
      () =>
        selectMessengerPage(
          { storeId: STORE_ID, userId: USER_ID, selectionToken: tok2, pageId: "page-1" },
          subFailSetup.deps
        ),
      (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.OAUTH_FAILED
    )
    assert.equal(subFailSetup.published.length, 0)
  })

  it("disconnects Messenger connection cleanly even when Meta unsubscribe fails", async () => {
    const { deps, published } = makeDeps({
      graph: {
        exchangeCode: async () => "u",
        listPages: async () => [],
        subscribe: async () => undefined,
        verifySubscription: async () => true,
        unsubscribe: async () => {
          throw new Error("Token already revoked")
        },
      },
    })
    const disconnected = await disconnectMessengerConnection(
      { storeId: STORE_ID, connectionId: CONNECTION_ID },
      deps
    )
    assert.equal(disconnected.status, "disconnected")
    assert.equal(published.length, 1)
  })

  it("verifies signed_request and anonymizes contacts on Meta data deletion callback", async () => {
    const { deps } = makeDeps()
    const signedRequest = makeSignedRequest({
      algorithm: "HMAC-SHA256",
      user_id: "psid-delete-1",
    })
    assert.deepEqual(parseMetaSignedRequest(signedRequest, APP_SECRET), {
      userId: "psid-delete-1",
    })
    assert.equal(parseMetaSignedRequest(signedRequest, "wrong-secret"), null)

    const result = await handleMessengerDataDeletion({ signedRequest }, deps)
    assert.match(
      result.url,
      /^https:\/\/api\.hangbong\.test\/api\/v1\/integrations\/messenger\/data-deletion\/status\?code=/
    )
    assert.ok(result.confirmation_code)

    const status = await getMessengerDeletionStatus(result.confirmation_code, deps)
    assert.equal(status.status, "completed")
    assert.ok(status.completedAt)
  })

  it("rejects messenger in createChannelRegistry when messengerEnabled=false and enables when true", () => {
    const disabled = createChannelRegistry({ messengerEnabled: false })
    assert.equal(disabled.has("messenger"), false)
    assert.throws(
      () => disabled.get("messenger"),
      (err: unknown) =>
        err instanceof AppError && err.code === ERROR_CODES.CHANNEL_UNSUPPORTED
    )

    const enabled = createChannelRegistry({
      messengerEnabled: true,
      messengerAdapter: new MessengerChannelAdapter(),
    })
    assert.equal(enabled.has("messenger"), true)
    assert.equal(enabled.get("messenger").provider, "messenger")
  })

  it("completes Instagram OAuth connect, account selection, and preserves linked Page subscription on disconnect when shared", async () => {
    const subscribedPages: string[] = []
    const unsubscribedPages: string[] = []
    let pageStillShared = true
    const { deps, published } = makeDeps({
      enabled: false,
      instagramEnabled: true,
      config: {
        appId: "meta-app-123",
        appSecret: APP_SECRET,
        redirectUri: "https://api.hangbong.test/integrations/messenger/callback",
        instagramRedirectUri:
          "https://api.hangbong.test/integrations/instagram/callback",
        graphVersion: "v21.0",
        pkceEnabled: true,
        dashboardBaseUrl: "https://app.hangbong.test",
        apiPublicUrl: "https://api.hangbong.test",
      },
    })
    deps.graph.listInstagramAccounts = async () => [
      {
        id: "ig-acct-1",
        username: "demoshop.ig",
        name: "Demo Shop IG",
        pictureUrl: "https://cdn.example.test/ig.jpg",
        linkedPageId: "page-1",
        linkedPageName: "Demo Shop Page",
        accessToken: "page-secret-token-1",
      },
    ]
    deps.graph.subscribe = async (pageId) => {
      subscribedPages.push(pageId)
    }
    deps.graph.unsubscribe = async (pageId) => {
      unsubscribedPages.push(pageId)
    }
    deps.db.upsertInstagramAccount = async (input) =>
      makeConnection({
        provider: "instagram",
        externalAccountId: input.instagramAccountId,
        displayName: input.displayName,
        handle: input.username ? `@${input.username}` : null,
        status: "pending",
        metadata: {
          linkedPageId: input.linkedPageId,
          linkedPageName: input.linkedPageName,
        },
      })
    deps.db.markStatus = async (connectionId, status, lastErrorCode) =>
      makeConnection({
        id: connectionId,
        provider: "instagram",
        externalAccountId: "ig-acct-1",
        displayName: "Demo Shop IG",
        handle: "@demoshop.ig",
        status,
        metadata: { linkedPageId: "page-1", linkedPageName: "Demo Shop Page" },
        lastErrorCode: lastErrorCode ?? null,
      })
    deps.db.getConnection = async () =>
      makeConnection({
        provider: "instagram",
        externalAccountId: "ig-acct-1",
        handle: "@demoshop.ig",
        metadata: { linkedPageId: "page-1", linkedPageName: "Demo Shop Page" },
      })
    deps.db.disconnect = async (_storeId, connectionId) =>
      makeConnection({
        id: connectionId,
        provider: "instagram",
        externalAccountId: "ig-acct-1",
        handle: "@demoshop.ig",
        status: "disconnected",
        metadata: { linkedPageId: "page-1", linkedPageName: "Demo Shop Page" },
      })
    deps.db.hasActivePageSubscription = async () => pageStillShared

    const started = await startInstagramConnect(
      { storeId: STORE_ID, userId: USER_ID },
      deps
    )
    const authUrl = new URL(started.authorizationUrl)
    assert.match(authUrl.searchParams.get("scope") ?? "", /instagram_manage_messages/)
    assert.match(authUrl.searchParams.get("scope") ?? "", /instagram_manage_comments/)
    assert.equal(
      authUrl.searchParams.get("redirect_uri"),
      "https://api.hangbong.test/integrations/instagram/callback"
    )

    const cb = await completeInstagramCallback(
      { code: "meta-code-ig", state: started.state },
      deps
    )
    const cbUrl = new URL(cb.redirectUrl)
    assert.equal(cbUrl.searchParams.get("instagram"), "select")
    const selectionToken = cbUrl.searchParams.get("selectionToken") ?? ""
    assert.ok(selectionToken.length > 0)

    const accounts = await listInstagramSelectableAccounts(
      { storeId: STORE_ID, userId: USER_ID, selectionToken },
      deps
    )
    assert.equal(accounts.length, 1)
    assert.equal(accounts[0]?.instagramAccountId, "ig-acct-1")
    assert.equal(accounts[0]?.linkedPageId, "page-1")

    const active = await selectInstagramAccount(
      {
        storeId: STORE_ID,
        userId: USER_ID,
        selectionToken,
        instagramAccountId: "ig-acct-1",
      },
      deps
    )
    assert.equal(active.provider, "instagram")
    assert.equal(active.status, "active")
    assert.deepEqual(subscribedPages, ["page-1"])
    assert.equal(published.length, 1)

    await disconnectMessengerConnection(
      { storeId: STORE_ID, connectionId: CONNECTION_ID },
      deps
    )
    assert.deepEqual(unsubscribedPages, [])

    pageStillShared = false
    await disconnectMessengerConnection(
      { storeId: STORE_ID, connectionId: CONNECTION_ID },
      deps
    )
    assert.deepEqual(unsubscribedPages, ["page-1"])
  })

  after(async () => {
    if (redis.status === "end") return
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        redis.quit().catch(() => undefined),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 1000)
          timer.unref?.()
        }),
      ])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      redis.disconnect()
    }
  })
})
