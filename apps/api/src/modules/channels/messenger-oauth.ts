import { randomBytes } from "node:crypto"

import {
  ERROR_CODES,
  type ChannelConnectionDto,
  type MessengerConnectResponse,
  type MessengerPageOption,
} from "@hangbong/contracts"
import {
  InboxError,
  anonymizeChannelContactForDeletion,
  decryptSecret,
  disconnectChannelConnection,
  encryptSecret,
  findActiveChannelConnectionByExternalAccount,
  getChannelConnectionDecryptedToken,
  getStoreChannelConnection,
  markChannelConnectionStatus,
  upsertMessengerPageConnection,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { createPkcePair } from "../../lib/google-oauth.js"
import { redis } from "../../lib/redis.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"

import {
  exchangeMetaCodeForUserToken,
  listMetaPages,
  subscribeMetaPage,
  unsubscribeMetaPage,
  verifyMetaPageSubscription,
  type MetaGraphConfig,
  type MetaPage,
} from "./messenger-graph.js"
import {
  buildMessengerAuthorizationUrl,
  parseMetaSignedRequest,
} from "./messenger-pure.js"

const OAUTH_STATE_PREFIX = "meta-oauth:"
const PAGE_SELECTION_PREFIX = "meta-page-sel:"
const DELETION_STATUS_PREFIX = "meta-deletion:"
const OAUTH_STATE_TTL_SECONDS = 600
const SELECTION_TTL_SECONDS = 600
const SELECTION_RETRY_TTL_SECONDS = 300
const DELETION_STATUS_TTL_SECONDS = 90 * 24 * 60 * 60

type StoredOAuthState = {
  storeId: string
  userId: string
  codeVerifier: string | null
  redirectUri: string
}

type StoredSelectionPage = {
  id: string
  name: string
  category: string | null
  pictureUrl: string | null
  /** Page access token encrypted at rest; never returned to clients. */
  accessTokenEnc: string
}

type StoredSelection = {
  storeId: string
  userId: string
  pages: StoredSelectionPage[]
}

export type MessengerOAuthDeps = {
  enabled: boolean
  config: {
    appId: string | undefined
    appSecret: string | undefined
    redirectUri: string | undefined
    graphVersion: string
    pkceEnabled: boolean
    dashboardBaseUrl: string
    apiPublicUrl: string
  }
  redis: {
    set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>
    get(key: string): Promise<string | null>
    getdel(key: string): Promise<string | null>
  }
  graph: {
    exchangeCode(input: {
      code: string
      redirectUri: string
      codeVerifier?: string
    }): Promise<string>
    listPages(userToken: string): Promise<MetaPage[]>
    subscribe(pageId: string, pageToken: string): Promise<void>
    verifySubscription(pageId: string, pageToken: string): Promise<boolean>
    unsubscribe(pageId: string, pageToken: string): Promise<void>
  }
  db: {
    upsertPage: typeof upsertMessengerPageConnection
    markStatus: typeof markChannelConnectionStatus
    disconnect: typeof disconnectChannelConnection
    getConnection: typeof getStoreChannelConnection
    getToken: typeof getChannelConnectionDecryptedToken
    findActive: typeof findActiveChannelConnectionByExternalAccount
    anonymize: typeof anonymizeChannelContactForDeletion
  }
  publish(storeId: string, connection: ChannelConnectionDto): void
  randomToken(): string
  now(): Date
}

export function createDefaultMessengerOAuthDeps(): MessengerOAuthDeps {
  const graphConfig = (): MetaGraphConfig => ({
    version: env.META_GRAPH_API_VERSION,
    appId: env.META_APP_ID ?? "",
    appSecret: env.META_APP_SECRET ?? "",
  })
  return {
    enabled: env.OMNICHANNEL_MESSENGER_ENABLED,
    config: {
      appId: env.META_APP_ID,
      appSecret: env.META_APP_SECRET,
      redirectUri: env.META_OAUTH_REDIRECT_URI,
      graphVersion: env.META_GRAPH_API_VERSION,
      pkceEnabled: env.META_OAUTH_PKCE_ENABLED,
      dashboardBaseUrl: env.MINI_APP_BASE_URL,
      apiPublicUrl: env.API_PUBLIC_URL,
    },
    redis: {
      set: (key, value, mode, ttl) => redis.set(key, value, mode, ttl),
      get: (key) => redis.get(key),
      getdel: (key) => redis.getdel(key),
    },
    graph: {
      exchangeCode: (input) => exchangeMetaCodeForUserToken(graphConfig(), input),
      listPages: (token) => listMetaPages(graphConfig(), token),
      subscribe: (pageId, token) => subscribeMetaPage(graphConfig(), pageId, token),
      verifySubscription: (pageId, token) =>
        verifyMetaPageSubscription(graphConfig(), pageId, token),
      unsubscribe: (pageId, token) =>
        unsubscribeMetaPage(graphConfig(), pageId, token),
    },
    db: {
      upsertPage: upsertMessengerPageConnection,
      markStatus: markChannelConnectionStatus,
      disconnect: disconnectChannelConnection,
      getConnection: getStoreChannelConnection,
      getToken: getChannelConnectionDecryptedToken,
      findActive: findActiveChannelConnectionByExternalAccount,
      anonymize: anonymizeChannelContactForDeletion,
    },
    publish: (storeId, connection) =>
      publishInboxEvent(storeId, {
        type: "channel.connection.updated",
        storeId,
        connection,
      }),
    randomToken: () => randomBytes(32).toString("base64url"),
    now: () => new Date(),
  }
}

function assertMessengerEnabled(deps: MessengerOAuthDeps): void {
  if (!deps.enabled) {
    throw new AppError(
      ERROR_CODES.CHANNEL_UNSUPPORTED,
      400,
      "Facebook Messenger is not enabled"
    )
  }
}

function assertOnboardingConfigured(deps: MessengerOAuthDeps): {
  appId: string
  redirectUri: string
} {
  const { appId, appSecret, redirectUri } = deps.config
  if (!appId || !appSecret || !redirectUri) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Facebook Messenger onboarding is not configured"
    )
  }
  return { appId, redirectUri }
}

function settingsRedirect(
  deps: MessengerOAuthDeps,
  params: Record<string, string>
): string {
  const url = new URL("/dashboard/settings", deps.config.dashboardBaseUrl)
  url.searchParams.set("tab", "channels")
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return url.toString()
}

export async function startMessengerConnect(
  input: { storeId: string; userId: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<MessengerConnectResponse> {
  assertMessengerEnabled(deps)
  const { appId, redirectUri } = assertOnboardingConfigured(deps)

  const state = deps.randomToken()
  const pkce = deps.config.pkceEnabled ? createPkcePair() : null
  const stored: StoredOAuthState = {
    storeId: input.storeId,
    userId: input.userId,
    codeVerifier: pkce?.codeVerifier ?? null,
    redirectUri,
  }
  await deps.redis.set(
    `${OAUTH_STATE_PREFIX}${state}`,
    JSON.stringify(stored),
    "EX",
    OAUTH_STATE_TTL_SECONDS
  )

  return {
    authorizationUrl: buildMessengerAuthorizationUrl({
      graphVersion: deps.config.graphVersion,
      appId,
      redirectUri,
      state,
      codeChallenge: pkce?.codeChallenge,
    }),
    state,
  }
}

/**
 * Browser callback. Always resolves to a dashboard redirect URL; the only
 * value placed in it is an opaque single-use selection token (never a token
 * issued by Meta).
 */
export async function completeMessengerCallback(
  input: { code?: string; state?: string; error?: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<{ redirectUrl: string }> {
  if (!deps.enabled) {
    return {
      redirectUrl: settingsRedirect(deps, {
        messenger: "error",
        reason: "unsupported",
      }),
    }
  }
  if (!input.state) {
    return {
      redirectUrl: settingsRedirect(deps, {
        messenger: "error",
        reason: "state_invalid",
      }),
    }
  }

  const raw = await deps.redis.getdel(`${OAUTH_STATE_PREFIX}${input.state}`)
  let stored: StoredOAuthState | null = null
  if (raw) {
    try {
      stored = JSON.parse(raw) as StoredOAuthState
    } catch {
      stored = null
    }
  }
  if (!stored) {
    return {
      redirectUrl: settingsRedirect(deps, {
        messenger: "error",
        reason: "state_expired",
      }),
    }
  }

  if (input.error || !input.code) {
    return {
      redirectUrl: settingsRedirect(deps, {
        messenger: "error",
        reason: "denied",
      }),
    }
  }

  try {
    const userToken = await deps.graph.exchangeCode({
      code: input.code,
      redirectUri: stored.redirectUri,
      ...(stored.codeVerifier ? { codeVerifier: stored.codeVerifier } : {}),
    })
    const pages = await deps.graph.listPages(userToken)
    if (pages.length === 0) {
      return {
        redirectUrl: settingsRedirect(deps, {
          messenger: "error",
          reason: "no_pages",
        }),
      }
    }
    const selectionToken = deps.randomToken()
    const selection: StoredSelection = {
      storeId: stored.storeId,
      userId: stored.userId,
      pages: pages.map((page) => ({
        id: page.id,
        name: page.name,
        category: page.category,
        pictureUrl: page.pictureUrl,
        accessTokenEnc: encryptSecret(page.accessToken),
      })),
    }
    await deps.redis.set(
      `${PAGE_SELECTION_PREFIX}${selectionToken}`,
      JSON.stringify(selection),
      "EX",
      SELECTION_TTL_SECONDS
    )
    return {
      redirectUrl: settingsRedirect(deps, {
        messenger: "select",
        selectionToken,
      }),
    }
  } catch {
    return {
      redirectUrl: settingsRedirect(deps, {
        messenger: "error",
        reason: "exchange_failed",
      }),
    }
  }
}

function parseSelection(raw: string | null): StoredSelection | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredSelection
  } catch {
    return null
  }
}

function selectionNotFound(): AppError {
  return new AppError(
    ERROR_CODES.NOT_FOUND,
    404,
    "Page selection expired. Reconnect Facebook to continue."
  )
}

export async function listMessengerSelectablePages(
  input: { storeId: string; userId: string; selectionToken: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<MessengerPageOption[]> {
  assertMessengerEnabled(deps)
  const selection = parseSelection(
    await deps.redis.get(`${PAGE_SELECTION_PREFIX}${input.selectionToken}`)
  )
  if (
    !selection ||
    selection.storeId !== input.storeId ||
    selection.userId !== input.userId
  ) {
    throw selectionNotFound()
  }
  const options: MessengerPageOption[] = []
  for (const page of selection.pages) {
    const active = await deps.db.findActive("messenger", page.id)
    options.push({
      pageId: page.id,
      name: page.name,
      category: page.category,
      pictureUrl: page.pictureUrl,
      // Only ever reveals the caller's own store; other tenants are never named.
      alreadyConnectedToStoreId:
        active && active.storeId === input.storeId ? active.storeId : null,
    })
  }
  return options
}

export async function selectMessengerPage(
  input: {
    storeId: string
    userId: string
    selectionToken: string
    pageId: string
  },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<ChannelConnectionDto> {
  assertMessengerEnabled(deps)
  assertOnboardingConfigured(deps)

  const key = `${PAGE_SELECTION_PREFIX}${input.selectionToken}`
  const rawSelection = await deps.redis.getdel(key)
  const selection = parseSelection(rawSelection)
  if (
    !selection ||
    selection.storeId !== input.storeId ||
    selection.userId !== input.userId
  ) {
    // A mismatched caller must not burn the legitimate owner's token.
    if (rawSelection && selection) {
      await deps.redis.set(key, rawSelection, "EX", SELECTION_RETRY_TTL_SECONDS)
    }
    throw selectionNotFound()
  }
  const page = selection.pages.find((candidate) => candidate.id === input.pageId)
  if (!page) {
    await deps.redis.set(
      key,
      JSON.stringify(selection),
      "EX",
      SELECTION_RETRY_TTL_SECONDS
    )
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Selected Page is not available for this authorization"
    )
  }

  const pageToken = decryptSecret(page.accessTokenEnc)

  let pending: ChannelConnectionDto
  try {
    pending = await deps.db.upsertPage({
      storeId: input.storeId,
      pageId: page.id,
      pageName: page.name,
      pageCategory: page.category,
      pictureUrl: page.pictureUrl,
      accessToken: pageToken,
      scopes: ["pages_messaging", "pages_show_list", "pages_manage_metadata"],
      tokenExpiresAt: null,
      webhookSubscribed: false,
    })
  } catch (error) {
    if (error instanceof InboxError) {
      if (error.code === "CONFLICT") {
        throw new AppError(
          ERROR_CODES.CHANNEL_CONFLICT,
          409,
          "This Facebook Page is already connected to another store"
        )
      }
      if (error.code === "ENTITLEMENT_LIMIT") {
        throw new AppError(
          ERROR_CODES.ENTITLEMENT_LIMIT,
          409,
          error.message,
          error.details
        )
      }
    }
    throw error
  }

  try {
    await deps.graph.subscribe(page.id, pageToken)
    const verified = await deps.graph.verifySubscription(page.id, pageToken)
    if (!verified) {
      throw new Error("subscription not verified")
    }
  } catch {
    await deps.db
      .markStatus(pending.id, "pending", "SUBSCRIPTION_FAILED")
      .catch(() => null)
    // Keep the selection usable so the merchant can retry without re-login.
    await deps.redis
      .set(key, JSON.stringify(selection), "EX", SELECTION_RETRY_TTL_SECONDS)
      .catch(() => null)
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Facebook webhook subscription could not be verified. Try again."
    )
  }

  const active =
    (await deps.db.markStatus(pending.id, "active", null)) ?? pending
  deps.publish(input.storeId, active)
  return active
}

export async function disconnectMessengerConnection(
  input: { storeId: string; connectionId: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<ChannelConnectionDto> {
  const existing = await deps.db.getConnection(input.storeId, input.connectionId)
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Channel connection not found")
  }
  if (existing.provider !== "messenger") {
    throw new AppError(
      ERROR_CODES.CHANNEL_UNSUPPORTED,
      400,
      "Only Messenger connections can be disconnected here"
    )
  }

  // Resolve the credential before it is revoked so the Page can be unsubscribed.
  const credential = await deps.db
    .getToken(input.storeId, input.connectionId)
    .catch(() => null)

  const disconnected = await deps.db.disconnect(input.storeId, input.connectionId)
  if (!disconnected) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Channel connection not found")
  }

  if (credential) {
    const stillMapped = await deps.db.findActive(
      "messenger",
      disconnected.externalAccountId
    )
    if (!stillMapped) {
      await deps.graph
        .unsubscribe(disconnected.externalAccountId, credential.accessToken)
        .catch(() => undefined)
    }
  }

  deps.publish(input.storeId, disconnected)
  return disconnected
}

export async function handleMessengerDataDeletion(
  input: { signedRequest: unknown },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<{ url: string; confirmation_code: string }> {
  const parsed = parseMetaSignedRequest(input.signedRequest, deps.config.appSecret)
  if (!parsed) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Invalid deletion request signature"
    )
  }
  const result = await deps.db.anonymize("messenger", parsed.userId)
  const code = randomBytes(12).toString("hex")
  await deps.redis.set(
    `${DELETION_STATUS_PREFIX}${code}`,
    JSON.stringify({
      status: "completed",
      completedAt: deps.now().toISOString(),
      scrubbedContacts: result.scrubbedContacts,
    }),
    "EX",
    DELETION_STATUS_TTL_SECONDS
  )
  return {
    url: `${deps.config.apiPublicUrl}/api/v1/integrations/messenger/data-deletion/status?code=${code}`,
    confirmation_code: code,
  }
}

export async function getMessengerDeletionStatus(
  code: string,
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<{ status: "completed" | "unknown"; completedAt: string | null }> {
  if (!/^[a-f0-9]{24}$/.test(code)) {
    return { status: "unknown", completedAt: null }
  }
  const raw = await deps.redis.get(`${DELETION_STATUS_PREFIX}${code}`)
  if (!raw) return { status: "unknown", completedAt: null }
  try {
    const parsed = JSON.parse(raw) as { completedAt?: string }
    return { status: "completed", completedAt: parsed.completedAt ?? null }
  } catch {
    return { status: "unknown", completedAt: null }
  }
}
