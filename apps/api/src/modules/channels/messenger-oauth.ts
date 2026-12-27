import { randomBytes } from "node:crypto"

import {
  ERROR_CODES,
  type ChannelConnectionDto,
  type InstagramAccountOption,
  type InstagramConnectResponse,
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
  hasActiveMetaPageSubscription,
  markChannelConnectionStatus,
  upsertInstagramAccountConnection,
  upsertMessengerPageConnection,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { createPkcePair } from "../../lib/google-oauth.js"
import { redis } from "../../lib/redis.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"

import {
  exchangeMetaCodeForUserToken,
  listMetaInstagramAccounts,
  listMetaPages,
  subscribeMetaPage,
  unsubscribeMetaPage,
  verifyMetaPageSubscription,
  type MetaGraphConfig,
  type MetaInstagramAccount,
  type MetaPage,
} from "./messenger-graph.js"
import {
  INSTAGRAM_OAUTH_SCOPES,
  buildInstagramAuthorizationUrl,
  buildMessengerAuthorizationUrl,
  parseMetaSignedRequest,
} from "./messenger-pure.js"

const OAUTH_STATE_PREFIX = "meta-oauth:"
const PAGE_SELECTION_PREFIX = "meta-page-sel:"
const IG_SELECTION_PREFIX = "meta-ig-sel:"
const DELETION_STATUS_PREFIX = "meta-deletion:"
const OAUTH_STATE_TTL_SECONDS = 600
const SELECTION_TTL_SECONDS = 600
const SELECTION_RETRY_TTL_SECONDS = 300
const DELETION_STATUS_TTL_SECONDS = 90 * 24 * 60 * 60

type StoredOAuthState = {
  provider?: "messenger" | "instagram"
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

type StoredInstagramAccount = {
  id: string
  username: string | null
  name: string
  pictureUrl: string | null
  linkedPageId: string
  linkedPageName: string
  /** Linked Page access token encrypted at rest; never returned to clients. */
  accessTokenEnc: string
}

type StoredInstagramSelection = {
  storeId: string
  userId: string
  accounts: StoredInstagramAccount[]
}

export type MessengerOAuthDeps = {
  enabled: boolean
  instagramEnabled?: boolean
  config: {
    appId: string | undefined
    appSecret: string | undefined
    redirectUri: string | undefined
    instagramRedirectUri?: string | undefined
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
    listInstagramAccounts?: (userToken: string) => Promise<MetaInstagramAccount[]>
    subscribe(pageId: string, pageToken: string): Promise<void>
    verifySubscription(pageId: string, pageToken: string): Promise<boolean>
    unsubscribe(pageId: string, pageToken: string): Promise<void>
  }
  db: {
    upsertPage: typeof upsertMessengerPageConnection
    upsertInstagramAccount?: typeof upsertInstagramAccountConnection
    hasActivePageSubscription?: typeof hasActiveMetaPageSubscription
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
    instagramEnabled: env.OMNICHANNEL_INSTAGRAM_ENABLED,
    config: {
      appId: env.META_APP_ID,
      appSecret: env.META_APP_SECRET,
      redirectUri: env.META_OAUTH_REDIRECT_URI,
      instagramRedirectUri: env.META_INSTAGRAM_OAUTH_REDIRECT_URI,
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
      listInstagramAccounts: (token) =>
        listMetaInstagramAccounts(graphConfig(), token),
      subscribe: (pageId, token) => subscribeMetaPage(graphConfig(), pageId, token),
      verifySubscription: (pageId, token) =>
        verifyMetaPageSubscription(graphConfig(), pageId, token),
      unsubscribe: (pageId, token) =>
        unsubscribeMetaPage(graphConfig(), pageId, token),
    },
    db: {
      upsertPage: upsertMessengerPageConnection,
      upsertInstagramAccount: upsertInstagramAccountConnection,
      hasActivePageSubscription: hasActiveMetaPageSubscription,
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

function assertInstagramEnabled(deps: MessengerOAuthDeps): void {
  if (!deps.instagramEnabled) {
    throw new AppError(
      ERROR_CODES.CHANNEL_UNSUPPORTED,
      400,
      "Instagram is not enabled"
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

function assertInstagramOnboardingConfigured(deps: MessengerOAuthDeps): {
  appId: string
  redirectUri: string
} {
  const { appId, appSecret, instagramRedirectUri, redirectUri } = deps.config
  const effectiveRedirectUri = instagramRedirectUri ?? redirectUri
  if (!appId || !appSecret || !effectiveRedirectUri) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Instagram onboarding is not configured"
    )
  }
  return { appId, redirectUri: effectiveRedirectUri }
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
    provider: "messenger",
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

export async function startInstagramConnect(
  input: { storeId: string; userId: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<InstagramConnectResponse> {
  assertInstagramEnabled(deps)
  const { appId, redirectUri } = assertInstagramOnboardingConfigured(deps)

  const state = deps.randomToken()
  const pkce = deps.config.pkceEnabled ? createPkcePair() : null
  const stored: StoredOAuthState = {
    provider: "instagram",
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
    authorizationUrl: buildInstagramAuthorizationUrl({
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
  input: {
    code?: string
    state?: string
    error?: string
    fallbackProvider?: "messenger" | "instagram"
  },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<{ redirectUrl: string }> {
  const fallbackProvider = input.fallbackProvider ?? "messenger"
  const fallbackEnabled =
    fallbackProvider === "instagram" ? Boolean(deps.instagramEnabled) : deps.enabled

  if (!deps.enabled && !deps.instagramEnabled) {
    return {
      redirectUrl: settingsRedirect(deps, {
        [fallbackProvider]: "error",
        reason: "unsupported",
      }),
    }
  }
  if (!input.state) {
    return {
      redirectUrl: settingsRedirect(deps, {
        [fallbackProvider]: "error",
        reason: fallbackEnabled ? "state_invalid" : "unsupported",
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
        [fallbackProvider]: "error",
        reason: fallbackEnabled ? "state_expired" : "unsupported",
      }),
    }
  }

  const provider: "messenger" | "instagram" = stored.provider ?? fallbackProvider
  const providerEnabled =
    provider === "instagram" ? Boolean(deps.instagramEnabled) : deps.enabled
  if (!providerEnabled) {
    return {
      redirectUrl: settingsRedirect(deps, {
        [provider]: "error",
        reason: "unsupported",
      }),
    }
  }

  if (input.error || !input.code) {
    return {
      redirectUrl: settingsRedirect(deps, {
        [provider]: "error",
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

    if (provider === "instagram") {
      if (!deps.graph.listInstagramAccounts) {
        return {
          redirectUrl: settingsRedirect(deps, {
            instagram: "error",
            reason: "exchange_failed",
          }),
        }
      }
      const accounts = await deps.graph.listInstagramAccounts(userToken)
      if (accounts.length === 0) {
        return {
          redirectUrl: settingsRedirect(deps, {
            instagram: "error",
            reason: "no_accounts",
          }),
        }
      }
      const selectionToken = deps.randomToken()
      const selection: StoredInstagramSelection = {
        storeId: stored.storeId,
        userId: stored.userId,
        accounts: accounts.map((account) => ({
          id: account.id,
          username: account.username,
          name: account.name,
          pictureUrl: account.pictureUrl,
          linkedPageId: account.linkedPageId,
          linkedPageName: account.linkedPageName,
          accessTokenEnc: encryptSecret(account.accessToken),
        })),
      }
      await deps.redis.set(
        `${IG_SELECTION_PREFIX}${selectionToken}`,
        JSON.stringify(selection),
        "EX",
        SELECTION_TTL_SECONDS
      )
      return {
        redirectUrl: settingsRedirect(deps, {
          instagram: "select",
          selectionToken,
        }),
      }
    }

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
        [provider]: "error",
        reason: "exchange_failed",
      }),
    }
  }
}

export async function completeInstagramCallback(
  input: { code?: string; state?: string; error?: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<{ redirectUrl: string }> {
  return completeMessengerCallback(
    { ...input, fallbackProvider: "instagram" },
    deps
  )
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

function parseInstagramSelection(
  raw: string | null
): StoredInstagramSelection | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredInstagramSelection
  } catch {
    return null
  }
}

function instagramSelectionNotFound(): AppError {
  return new AppError(
    ERROR_CODES.NOT_FOUND,
    404,
    "Instagram account selection expired. Reconnect Instagram to continue."
  )
}

export async function listInstagramSelectableAccounts(
  input: { storeId: string; userId: string; selectionToken: string },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<InstagramAccountOption[]> {
  assertInstagramEnabled(deps)
  const selection = parseInstagramSelection(
    await deps.redis.get(`${IG_SELECTION_PREFIX}${input.selectionToken}`)
  )
  if (
    !selection ||
    selection.storeId !== input.storeId ||
    selection.userId !== input.userId
  ) {
    throw instagramSelectionNotFound()
  }
  const options: InstagramAccountOption[] = []
  for (const account of selection.accounts) {
    const active = await deps.db.findActive("instagram", account.id)
    options.push({
      instagramAccountId: account.id,
      username: account.username,
      name: account.name,
      pictureUrl: account.pictureUrl,
      linkedPageId: account.linkedPageId,
      linkedPageName: account.linkedPageName,
      alreadyConnectedToStoreId:
        active && active.storeId === input.storeId ? active.storeId : null,
    })
  }
  return options
}

export async function selectInstagramAccount(
  input: {
    storeId: string
    userId: string
    selectionToken: string
    instagramAccountId: string
  },
  deps: MessengerOAuthDeps = createDefaultMessengerOAuthDeps()
): Promise<ChannelConnectionDto> {
  assertInstagramEnabled(deps)
  assertInstagramOnboardingConfigured(deps)
  if (!deps.db.upsertInstagramAccount) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Instagram onboarding is not configured"
    )
  }

  const key = `${IG_SELECTION_PREFIX}${input.selectionToken}`
  const rawSelection = await deps.redis.getdel(key)
  const selection = parseInstagramSelection(rawSelection)
  if (
    !selection ||
    selection.storeId !== input.storeId ||
    selection.userId !== input.userId
  ) {
    if (rawSelection && selection) {
      await deps.redis.set(key, rawSelection, "EX", SELECTION_RETRY_TTL_SECONDS)
    }
    throw instagramSelectionNotFound()
  }
  const account = selection.accounts.find(
    (candidate) => candidate.id === input.instagramAccountId
  )
  if (!account) {
    await deps.redis.set(
      key,
      JSON.stringify(selection),
      "EX",
      SELECTION_RETRY_TTL_SECONDS
    )
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Selected Instagram account is not available for this authorization"
    )
  }

  const pageToken = decryptSecret(account.accessTokenEnc)

  let pending: ChannelConnectionDto
  try {
    pending = await deps.db.upsertInstagramAccount({
      storeId: input.storeId,
      instagramAccountId: account.id,
      displayName: account.name,
      username: account.username,
      pictureUrl: account.pictureUrl,
      linkedPageId: account.linkedPageId,
      linkedPageName: account.linkedPageName,
      accessToken: pageToken,
      scopes: [...INSTAGRAM_OAUTH_SCOPES],
      tokenExpiresAt: null,
      webhookSubscribed: false,
    })
  } catch (error) {
    if (error instanceof InboxError) {
      if (error.code === "CONFLICT") {
        throw new AppError(
          ERROR_CODES.CHANNEL_CONFLICT,
          409,
          "This Instagram account is already connected to another store"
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
    await deps.graph.subscribe(account.linkedPageId, pageToken)
    const verified = await deps.graph.verifySubscription(
      account.linkedPageId,
      pageToken
    )
    if (!verified) {
      throw new Error("subscription not verified")
    }
  } catch {
    await deps.db
      .markStatus(pending.id, "pending", "SUBSCRIPTION_FAILED")
      .catch(() => null)
    await deps.redis
      .set(key, JSON.stringify(selection), "EX", SELECTION_RETRY_TTL_SECONDS)
      .catch(() => null)
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Instagram webhook subscription could not be verified. Try again."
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
  if (existing.provider !== "messenger" && existing.provider !== "instagram") {
    throw new AppError(
      ERROR_CODES.CHANNEL_UNSUPPORTED,
      400,
      "Only Messenger and Instagram connections can be disconnected here"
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

  const pageIdToUnsubscribe =
    disconnected.provider === "instagram"
      ? typeof disconnected.metadata.linkedPageId === "string" &&
        disconnected.metadata.linkedPageId
        ? disconnected.metadata.linkedPageId
        : null
      : disconnected.externalAccountId

  if (credential && pageIdToUnsubscribe) {
    const stillMapped = deps.db.hasActivePageSubscription
      ? await deps.db.hasActivePageSubscription(pageIdToUnsubscribe)
      : Boolean(await deps.db.findActive("messenger", pageIdToUnsubscribe))
    if (!stillMapped) {
      await deps.graph
        .unsubscribe(pageIdToUnsubscribe, credential.accessToken)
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
  const [messengerResult, instagramResult] = await Promise.all([
    deps.db.anonymize("messenger", parsed.userId),
    deps.db.anonymize("instagram", parsed.userId),
  ])
  const code = randomBytes(12).toString("hex")
  await deps.redis.set(
    `${DELETION_STATUS_PREFIX}${code}`,
    JSON.stringify({
      status: "completed",
      completedAt: deps.now().toISOString(),
      scrubbedContacts:
        messengerResult.scrubbedContacts + instagramResult.scrubbedContacts,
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
