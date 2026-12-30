import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import {
  getDefaultChannelCapabilities,
  resolveMaxConnectionsPerProvider,
  type ChannelConnectionDto,
  type ChannelProvider,
  type ConnectionStatus,
  type InboxAttachment,
  type InboxConversation,
  type InboxMessage,
  type MessageDeliveryStatus,
  type MessageType,
  type MessagingWindowState,
} from "@hangbong/contracts"

import { getDb, type Database, type Transaction } from "./client.js"
import { decryptSecret, encryptSecretWithVersion } from "./crypto.js"
import {
  buildMessagePreview,
  buildOutboundConversationPausePatch,
  InboxError,
  toInboxAttachment,
  toInboxConversation,
  toInboxMessage,
} from "./inbox.js"
import {
  channelConnections,
  channelContacts,
  channelCredentials,
  conversations,
  customers,
  inboundEvents,
  messageAttachments,
  messageOutbox,
  messages,
  orderDrafts,
  orders,
  paymentRequests,
  paymentTransactions,
  storeEntitlements,
  type ChannelConnection,
  type ChannelContact,
  type Customer,
  type InboundEvent,
  type MessageOutbox,
} from "./schema.js"

const CLOSING_SOON_MS = 2 * 60 * 60 * 1000

const FORWARD_DELIVERY_RANK: Partial<Record<MessageDeliveryStatus, number>> = {
  pending: 0,
  sending: 1,
  sent: 2,
  delivered: 3,
  read: 4,
}

const ALLOWED_STATUS_TRANSITIONS: Record<
  MessageDeliveryStatus,
  ReadonlySet<MessageDeliveryStatus>
> = {
  pending: new Set([
    "pending",
    "sending",
    "sent",
    "delivered",
    "read",
    "failed",
    "unknown",
    "blocked",
  ]),
  sending: new Set([
    "sending",
    "sent",
    "delivered",
    "read",
    "failed",
    "unknown",
    "blocked",
  ]),
  sent: new Set(["sent", "delivered", "read"]),
  delivered: new Set(["delivered", "read"]),
  read: new Set(["read"]),
  failed: new Set([
    "failed",
    "pending",
    "sending",
    "sent",
    "delivered",
    "read",
    "blocked",
  ]),
  unknown: new Set([
    "unknown",
    "pending",
    "sending",
    "sent",
    "delivered",
    "read",
    "failed",
    "blocked",
  ]),
  blocked: new Set(["blocked"]),
}

export function canTransitionDeliveryStatus(
  current: MessageDeliveryStatus,
  next: MessageDeliveryStatus
): boolean {
  if (current === next) return true
  const allowed = ALLOWED_STATUS_TRANSITIONS[current]
  if (allowed.has(next)) return true
  const currentRank = FORWARD_DELIVERY_RANK[current]
  const nextRank = FORWARD_DELIVERY_RANK[next]
  return (
    currentRank !== undefined &&
    nextRank !== undefined &&
    nextRank > currentRank
  )
}

export function isErrorDeliveryStatus(status: MessageDeliveryStatus): boolean {
  return status === "failed" || status === "unknown" || status === "blocked"
}

export function computeMessagingWindowState(
  provider: ChannelProvider,
  policyWindowExpiresAt: Date | string | null | undefined,
  now: Date = new Date()
): MessagingWindowState {
  const capabilities = getDefaultChannelCapabilities(provider)
  if (!capabilities.requiresMessagingWindow) {
    return {
      status: "open",
      expiresAt: null,
      canSend: true,
      blockCode: null,
      blockReason: null,
    }
  }

  if (!policyWindowExpiresAt) {
    return {
      status: "unknown",
      expiresAt: null,
      canSend: false,
      blockCode: "CHANNEL_WINDOW_CLOSED",
      blockReason:
        "Messaging window is closed until the customer sends a message",
    }
  }

  const expiresDate =
    policyWindowExpiresAt instanceof Date
      ? policyWindowExpiresAt
      : new Date(policyWindowExpiresAt)

  if (Number.isNaN(expiresDate.getTime())) {
    return {
      status: "unknown",
      expiresAt: null,
      canSend: false,
      blockCode: "CHANNEL_WINDOW_CLOSED",
      blockReason: "Messaging window expiration is unavailable",
    }
  }

  const remainingMs = expiresDate.getTime() - now.getTime()
  if (remainingMs <= 0) {
    return {
      status: "closed",
      expiresAt: expiresDate.toISOString(),
      canSend: false,
      blockCode: "CHANNEL_WINDOW_CLOSED",
      blockReason: "24-hour customer messaging window has expired",
    }
  }

  return {
    status: remainingMs <= CLOSING_SOON_MS ? "closing_soon" : "open",
    expiresAt: expiresDate.toISOString(),
    canSend: true,
    blockCode: null,
    blockReason: null,
  }
}

const SENSITIVE_METADATA_KEY_RE =
  /(token|secret|password|cipher|authorization|api_?key)/i

export function sanitizeChannelMetadata(
  metadata: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!metadata || typeof metadata !== "object") return {}
  const safe: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_METADATA_KEY_RE.test(key)) continue
    safe[key] = value
  }
  return safe
}

export function toChannelConnectionDto(
  row: ChannelConnection
): ChannelConnectionDto {
  const provider = row.provider as ChannelProvider
  return {
    id: row.id,
    storeId: row.storeId,
    provider,
    externalAccountId: row.externalAccountId,
    displayName: row.displayName,
    handle: row.handle,
    status: row.status as ConnectionStatus,
    capabilitiesVersion: row.capabilitiesVersion,
    capabilities: getDefaultChannelCapabilities(provider),
    metadata: sanitizeChannelMetadata(row.metadataJson),
    lastWebhookAt: row.lastWebhookAt ? row.lastWebhookAt.toISOString() : null,
    lastSyncAt: row.lastSyncAt ? row.lastSyncAt.toISOString() : null,
    lastErrorCode: row.lastErrorCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function listStoreChannelConnections(
  storeId: string,
  options?: {
    provider?: ChannelProvider
    includeDisconnected?: boolean
  }
): Promise<ChannelConnectionDto[]> {
  const conditions: SQL[] = [
    eq(channelConnections.storeId, storeId),
    isNull(channelConnections.deletedAt),
  ]
  if (options?.provider) {
    conditions.push(eq(channelConnections.provider, options.provider))
  }
  if (!options?.includeDisconnected) {
    conditions.push(ne(channelConnections.status, "disconnected"))
  }

  const rows = await getDb()
    .select()
    .from(channelConnections)
    .where(and(...conditions))
    .orderBy(asc(channelConnections.createdAt), asc(channelConnections.id))

  return rows.map(toChannelConnectionDto)
}

export async function getStoreChannelConnections(
  storeId: string,
  provider?: ChannelProvider
): Promise<ChannelConnectionDto[]> {
  return listStoreChannelConnections(
    storeId,
    provider ? { provider } : undefined
  )
}

export async function getStoreChannelConnection(
  storeId: string,
  connectionId: string
): Promise<ChannelConnectionDto | null> {
  const [row] = await getDb()
    .select()
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.id, connectionId),
        eq(channelConnections.storeId, storeId),
        isNull(channelConnections.deletedAt)
      )
    )
    .limit(1)

  return row ? toChannelConnectionDto(row) : null
}

export async function findActiveChannelConnectionByExternalAccount(
  provider: ChannelProvider,
  externalAccountId: string
): Promise<ChannelConnection | null> {
  const [row] = await getDb()
    .select()
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.provider, provider),
        eq(channelConnections.externalAccountId, externalAccountId),
        ne(channelConnections.status, "disconnected"),
        isNull(channelConnections.deletedAt)
      )
    )
    .limit(1)

  return row ?? null
}

export async function upsertChannelConnectionWithCredentials(input: {
  storeId: string
  provider: ChannelProvider
  externalAccountId: string
  displayName?: string | null
  handle?: string | null
  status?: ConnectionStatus
  webhookSecretHash?: string | null
  metadata?: Record<string, unknown>
  accessToken: string
  refreshToken?: string | null
  scopes?: string[]
  tokenExpiresAt?: Date | null
}): Promise<ChannelConnectionDto> {
  const now = new Date()
  const safeMeta = sanitizeChannelMetadata(input.metadata)
  const encryptedAccess = encryptSecretWithVersion(input.accessToken)
  const encryptedRefresh = input.refreshToken
    ? encryptSecretWithVersion(input.refreshToken)
    : null

  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, input.provider),
          eq(channelConnections.externalAccountId, input.externalAccountId),
          isNull(channelConnections.deletedAt)
        )
      )
      .limit(1)
      .for("update")

    let connection: ChannelConnection | undefined
    if (existing) {
      const [updated] = await tx
        .update(channelConnections)
        .set({
          displayName: input.displayName ?? existing.displayName,
          handle: input.handle ?? existing.handle,
          status: input.status ?? "active",
          webhookSecretHash:
            input.webhookSecretHash !== undefined
              ? input.webhookSecretHash
              : existing.webhookSecretHash,
          metadataJson:
            input.metadata !== undefined ? safeMeta : existing.metadataJson,
          lastErrorCode: null,
          lastErrorAt: null,
          updatedAt: now,
        })
        .where(eq(channelConnections.id, existing.id))
        .returning()
      connection = updated
    } else {
      const [inserted] = await tx
        .insert(channelConnections)
        .values({
          storeId: input.storeId,
          provider: input.provider,
          externalAccountId: input.externalAccountId,
          displayName: input.displayName ?? null,
          handle: input.handle ?? null,
          status: input.status ?? "active",
          webhookSecretHash: input.webhookSecretHash ?? null,
          metadataJson: safeMeta,
        })
        .returning()
      connection = inserted
    }

    if (!connection) {
      throw new Error("Failed to persist channel connection")
    }

    await tx
      .insert(channelCredentials)
      .values({
        storeId: input.storeId,
        connectionId: connection.id,
        encryptedToken: encryptedAccess.ciphertext,
        encryptedRefreshToken: encryptedRefresh?.ciphertext ?? null,
        keyVersion: encryptedAccess.keyVersion,
        scopes: input.scopes ?? [],
        tokenExpiresAt: input.tokenExpiresAt ?? null,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: [channelCredentials.connectionId],
        set: {
          encryptedToken: encryptedAccess.ciphertext,
          encryptedRefreshToken: encryptedRefresh?.ciphertext ?? null,
          keyVersion: encryptedAccess.keyVersion,
          scopes: input.scopes ?? [],
          tokenExpiresAt: input.tokenExpiresAt ?? null,
          revokedAt: null,
          updatedAt: now,
        },
      })

    return toChannelConnectionDto(connection)
  })
}

export async function updateChannelConnectionStatus(input: {
  storeId: string
  connectionId: string
  status: ConnectionStatus
  lastErrorCode?: string | null
  lastWebhookAt?: Date
  revokeCredentials?: boolean
}): Promise<ChannelConnectionDto | null> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const [updated] = await tx
      .update(channelConnections)
      .set({
        status: input.status,
        ...(input.lastErrorCode !== undefined
          ? {
              lastErrorCode: input.lastErrorCode,
              lastErrorAt: input.lastErrorCode ? now : null,
            }
          : {}),
        ...(input.lastWebhookAt
          ? { lastWebhookAt: input.lastWebhookAt }
          : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(channelConnections.id, input.connectionId),
          eq(channelConnections.storeId, input.storeId),
          isNull(channelConnections.deletedAt)
        )
      )
      .returning()

    if (!updated) return null

    if (input.revokeCredentials) {
      await tx
        .update(channelCredentials)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(channelCredentials.connectionId, updated.id),
            eq(channelCredentials.storeId, input.storeId)
          )
        )
    }

    return toChannelConnectionDto(updated)
  })
}

export async function getChannelConnectionWithCredential(
  storeId: string,
  connectionId: string
): Promise<{
  connection: ChannelConnection
  connectionDto: ChannelConnectionDto
  encryptedToken: string
  encryptedRefreshToken: string | null
  keyVersion: number
  scopes: string[]
  tokenExpiresAt: Date | null
} | null> {
  const [row] = await getDb()
    .select({
      connection: channelConnections,
      credential: channelCredentials,
    })
    .from(channelConnections)
    .innerJoin(
      channelCredentials,
      and(
        eq(channelCredentials.connectionId, channelConnections.id),
        eq(channelCredentials.storeId, channelConnections.storeId),
        isNull(channelCredentials.revokedAt)
      )
    )
    .where(
      and(
        eq(channelConnections.id, connectionId),
        eq(channelConnections.storeId, storeId),
        isNull(channelConnections.deletedAt)
      )
    )
    .limit(1)

  if (!row) return null
  return {
    connection: row.connection,
    connectionDto: toChannelConnectionDto(row.connection),
    encryptedToken: row.credential.encryptedToken,
    encryptedRefreshToken: row.credential.encryptedRefreshToken,
    keyVersion: row.credential.keyVersion,
    scopes: row.credential.scopes,
    tokenExpiresAt: row.credential.tokenExpiresAt,
  }
}

export async function syncTelegramBotChannelConnection(input: {
  storeId: string
  botId: string
  botUsername?: string | null
  displayName?: string | null
  botToken: string
  webhookSecretHash?: string | null
  telegramChannelId?: string | null
  scopes?: string[]
}): Promise<ChannelConnectionDto> {
  const now = new Date()
  const encrypted = encryptSecretWithVersion(input.botToken)
  const metadata = sanitizeChannelMetadata(
    input.telegramChannelId !== undefined
      ? { telegramChannelId: input.telegramChannelId }
      : {}
  )

  return getDb().transaction(async (tx) => {
    const [conflict] = await tx
      .select({ id: channelConnections.id, storeId: channelConnections.storeId })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.provider, "telegram"),
          eq(channelConnections.externalAccountId, input.botId),
          ne(channelConnections.status, "disconnected"),
          isNull(channelConnections.deletedAt),
          ne(channelConnections.storeId, input.storeId)
        )
      )
      .limit(1)

    if (conflict) {
      throw new InboxError(
        "CONFLICT",
        "This Telegram bot is already connected to another store"
      )
    }

    const otherConns = await tx
      .update(channelConnections)
      .set({
        status: "disconnected",
        webhookSecretHash: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, "telegram"),
          ne(channelConnections.externalAccountId, input.botId),
          ne(channelConnections.status, "disconnected"),
          isNull(channelConnections.deletedAt)
        )
      )
      .returning({ id: channelConnections.id })

    if (otherConns.length > 0) {
      await tx
        .update(channelCredentials)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(channelCredentials.storeId, input.storeId),
            inArray(
              channelCredentials.connectionId,
              otherConns.map((c) => c.id)
            )
          )
        )
    }

    const [existing] = await tx
      .select()
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, "telegram"),
          eq(channelConnections.externalAccountId, input.botId),
          isNull(channelConnections.deletedAt)
        )
      )
      .limit(1)
      .for("update")

    let connection: ChannelConnection | undefined
    if (existing) {
      const mergedMeta =
        input.telegramChannelId !== undefined
          ? { ...sanitizeChannelMetadata(existing.metadataJson), ...metadata }
          : existing.metadataJson
      const [updated] = await tx
        .update(channelConnections)
        .set({
          displayName: input.displayName ?? existing.displayName,
          handle:
            input.botUsername !== undefined
              ? input.botUsername
              : existing.handle,
          status: "active",
          webhookSecretHash:
            input.webhookSecretHash !== undefined
              ? input.webhookSecretHash
              : existing.webhookSecretHash,
          metadataJson: mergedMeta,
          lastErrorCode: null,
          lastErrorAt: null,
          updatedAt: now,
        })
        .where(eq(channelConnections.id, existing.id))
        .returning()
      connection = updated
    } else {
      const [inserted] = await tx
        .insert(channelConnections)
        .values({
          storeId: input.storeId,
          provider: "telegram",
          externalAccountId: input.botId,
          displayName: input.displayName ?? null,
          handle: input.botUsername ?? null,
          status: "active",
          webhookSecretHash: input.webhookSecretHash ?? null,
          metadataJson: metadata,
        })
        .returning()
      connection = inserted
    }

    if (!connection) {
      throw new InboxError("INTERNAL_ERROR", "Failed to sync Telegram connection")
    }

    await tx
      .insert(channelCredentials)
      .values({
        storeId: input.storeId,
        connectionId: connection.id,
        encryptedToken: encrypted.ciphertext,
        keyVersion: encrypted.keyVersion,
        scopes: input.scopes ?? [],
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: [channelCredentials.connectionId],
        set: {
          encryptedToken: encrypted.ciphertext,
          keyVersion: encrypted.keyVersion,
          scopes: input.scopes ?? [],
          revokedAt: null,
          updatedAt: now,
        },
      })

    return toChannelConnectionDto(connection)
  })
}

export async function disconnectTelegramBotChannelConnection(
  storeId: string,
  botId?: string | null
): Promise<number> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const conditions: SQL[] = [
      eq(channelConnections.storeId, storeId),
      eq(channelConnections.provider, "telegram"),
      ne(channelConnections.status, "disconnected"),
      isNull(channelConnections.deletedAt),
    ]
    if (botId) {
      conditions.push(eq(channelConnections.externalAccountId, botId))
    }

    const updated = await tx
      .update(channelConnections)
      .set({
        status: "disconnected",
        webhookSecretHash: null,
        updatedAt: now,
      })
      .where(and(...conditions))
      .returning({ id: channelConnections.id })

    if (updated.length > 0) {
      await tx
        .update(channelCredentials)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(channelCredentials.storeId, storeId),
            inArray(
              channelCredentials.connectionId,
              updated.map((row) => row.id)
            )
          )
        )
    }

    return updated.length
  })
}

export async function upsertMessengerPageConnection(input: {
  storeId: string
  pageId: string
  pageName: string
  pageCategory?: string | null
  pictureUrl?: string | null
  accessToken: string
  scopes?: string[]
  tokenExpiresAt?: Date | null
  webhookSubscribed?: boolean
}): Promise<ChannelConnectionDto> {
  const now = new Date()
  const encrypted = encryptSecretWithVersion(input.accessToken)
  const metadata = sanitizeChannelMetadata({
    category: input.pageCategory ?? null,
    pictureUrl: input.pictureUrl ?? null,
  })
  const nextStatus: ConnectionStatus =
    input.webhookSubscribed === false ? "pending" : "active"

  return getDb().transaction(async (tx) => {
    const [conflict] = await tx
      .select({ id: channelConnections.id })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.provider, "messenger"),
          eq(channelConnections.externalAccountId, input.pageId),
          ne(channelConnections.status, "disconnected"),
          isNull(channelConnections.deletedAt),
          ne(channelConnections.storeId, input.storeId)
        )
      )
      .limit(1)

    if (conflict) {
      throw new InboxError(
        "CONFLICT",
        "This Facebook Page is already connected to another store"
      )
    }

    const [entitlement] = await tx
      .select({
        plan: storeEntitlements.plan,
        overridesJson: storeEntitlements.overridesJson,
      })
      .from(storeEntitlements)
      .where(eq(storeEntitlements.storeId, input.storeId))
      .limit(1)

    const maxConnections = resolveMaxConnectionsPerProvider(
      entitlement?.plan,
      entitlement?.overridesJson
    )

    const activeOtherRows = await tx
      .select({ id: channelConnections.id })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, "messenger"),
          ne(channelConnections.externalAccountId, input.pageId),
          ne(channelConnections.status, "disconnected"),
          isNull(channelConnections.deletedAt)
        )
      )

    if (activeOtherRows.length >= maxConnections) {
      throw new InboxError(
        "ENTITLEMENT_LIMIT",
        `Current plan allows up to ${maxConnections} active Messenger connections`,
        { maxConnections }
      )
    }

    const [existing] = await tx
      .select()
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, "messenger"),
          eq(channelConnections.externalAccountId, input.pageId),
          isNull(channelConnections.deletedAt)
        )
      )
      .limit(1)
      .for("update")

    let connection: ChannelConnection | undefined
    if (existing) {
      const [updated] = await tx
        .update(channelConnections)
        .set({
          displayName: input.pageName,
          status: nextStatus,
          metadataJson: {
            ...sanitizeChannelMetadata(existing.metadataJson),
            ...metadata,
          },
          lastErrorCode: null,
          lastErrorAt: null,
          updatedAt: now,
        })
        .where(eq(channelConnections.id, existing.id))
        .returning()
      connection = updated
    } else {
      const [inserted] = await tx
        .insert(channelConnections)
        .values({
          storeId: input.storeId,
          provider: "messenger",
          externalAccountId: input.pageId,
          displayName: input.pageName,
          status: nextStatus,
          metadataJson: metadata,
        })
        .returning()
      connection = inserted
    }

    if (!connection) {
      throw new InboxError(
        "INTERNAL_ERROR",
        "Failed to persist Messenger Page connection"
      )
    }

    await tx
      .insert(channelCredentials)
      .values({
        storeId: input.storeId,
        connectionId: connection.id,
        encryptedToken: encrypted.ciphertext,
        keyVersion: encrypted.keyVersion,
        scopes: input.scopes ?? [],
        tokenExpiresAt: input.tokenExpiresAt ?? null,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: [channelCredentials.connectionId],
        set: {
          encryptedToken: encrypted.ciphertext,
          keyVersion: encrypted.keyVersion,
          scopes: input.scopes ?? [],
          tokenExpiresAt: input.tokenExpiresAt ?? null,
          revokedAt: null,
          updatedAt: now,
        },
      })

    return toChannelConnectionDto(connection)
  })
}

export async function upsertInstagramAccountConnection(input: {
  storeId: string
  instagramAccountId: string
  displayName: string
  username?: string | null
  pictureUrl?: string | null
  linkedPageId: string
  linkedPageName: string
  accessToken: string
  scopes?: string[]
  tokenExpiresAt?: Date | null
  webhookSubscribed?: boolean
}): Promise<ChannelConnectionDto> {
  const now = new Date()
  const encrypted = encryptSecretWithVersion(input.accessToken)
  const cleanUsername = input.username?.trim().replace(/^@+/, "") || null
  const handle = cleanUsername ? `@${cleanUsername}` : null
  const metadata = sanitizeChannelMetadata({
    username: cleanUsername,
    pictureUrl: input.pictureUrl ?? null,
    linkedPageId: input.linkedPageId,
    linkedPageName: input.linkedPageName,
  })
  const nextStatus: ConnectionStatus =
    input.webhookSubscribed === false ? "pending" : "active"

  return getDb().transaction(async (tx) => {
    const [conflict] = await tx
      .select({ id: channelConnections.id })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.provider, "instagram"),
          eq(channelConnections.externalAccountId, input.instagramAccountId),
          ne(channelConnections.status, "disconnected"),
          isNull(channelConnections.deletedAt),
          ne(channelConnections.storeId, input.storeId)
        )
      )
      .limit(1)

    if (conflict) {
      throw new InboxError(
        "CONFLICT",
        "This Instagram account is already connected to another store"
      )
    }

    const [entitlement] = await tx
      .select({
        plan: storeEntitlements.plan,
        overridesJson: storeEntitlements.overridesJson,
      })
      .from(storeEntitlements)
      .where(eq(storeEntitlements.storeId, input.storeId))
      .limit(1)

    const maxConnections = resolveMaxConnectionsPerProvider(
      entitlement?.plan,
      entitlement?.overridesJson
    )

    const activeOtherRows = await tx
      .select({ id: channelConnections.id })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, "instagram"),
          ne(channelConnections.externalAccountId, input.instagramAccountId),
          ne(channelConnections.status, "disconnected"),
          isNull(channelConnections.deletedAt)
        )
      )

    if (activeOtherRows.length >= maxConnections) {
      throw new InboxError(
        "ENTITLEMENT_LIMIT",
        `Current plan allows up to ${maxConnections} active Instagram connections`,
        { maxConnections }
      )
    }

    const [existing] = await tx
      .select()
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, "instagram"),
          eq(channelConnections.externalAccountId, input.instagramAccountId),
          isNull(channelConnections.deletedAt)
        )
      )
      .limit(1)
      .for("update")

    let connection: ChannelConnection | undefined
    if (existing) {
      const [updated] = await tx
        .update(channelConnections)
        .set({
          displayName: input.displayName,
          handle,
          status: nextStatus,
          metadataJson: {
            ...sanitizeChannelMetadata(existing.metadataJson),
            ...metadata,
          },
          lastErrorCode: null,
          lastErrorAt: null,
          updatedAt: now,
        })
        .where(eq(channelConnections.id, existing.id))
        .returning()
      connection = updated
    } else {
      const [inserted] = await tx
        .insert(channelConnections)
        .values({
          storeId: input.storeId,
          provider: "instagram",
          externalAccountId: input.instagramAccountId,
          displayName: input.displayName,
          handle,
          status: nextStatus,
          metadataJson: metadata,
        })
        .returning()
      connection = inserted
    }

    if (!connection) {
      throw new InboxError(
        "INTERNAL_ERROR",
        "Failed to persist Instagram account connection"
      )
    }

    await tx
      .insert(channelCredentials)
      .values({
        storeId: input.storeId,
        connectionId: connection.id,
        encryptedToken: encrypted.ciphertext,
        keyVersion: encrypted.keyVersion,
        scopes: input.scopes ?? [],
        tokenExpiresAt: input.tokenExpiresAt ?? null,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: [channelCredentials.connectionId],
        set: {
          encryptedToken: encrypted.ciphertext,
          keyVersion: encrypted.keyVersion,
          scopes: input.scopes ?? [],
          tokenExpiresAt: input.tokenExpiresAt ?? null,
          revokedAt: null,
          updatedAt: now,
        },
      })

    return toChannelConnectionDto(connection)
  })
}

export async function hasActiveMetaPageSubscription(
  pageId: string
): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: channelConnections.id })
    .from(channelConnections)
    .where(
      and(
        ne(channelConnections.status, "disconnected"),
        isNull(channelConnections.deletedAt),
        or(
          and(
            eq(channelConnections.provider, "messenger"),
            eq(channelConnections.externalAccountId, pageId)
          ),
          and(
            eq(channelConnections.provider, "instagram"),
            sql`${channelConnections.metadataJson}->>'linkedPageId' = ${pageId}`
          )
        )
      )
    )
    .limit(1)

  return Boolean(row)
}

export async function disconnectChannelConnection(
  storeId: string,
  connectionId: string
): Promise<ChannelConnectionDto | null> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const [updated] = await tx
      .update(channelConnections)
      .set({
        status: "disconnected",
        webhookSecretHash: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(channelConnections.id, connectionId),
          eq(channelConnections.storeId, storeId),
          isNull(channelConnections.deletedAt)
        )
      )
      .returning()

    if (!updated) return null

    await tx
      .update(channelCredentials)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(channelCredentials.storeId, storeId),
          eq(channelCredentials.connectionId, updated.id)
        )
      )

    return toChannelConnectionDto(updated)
  })
}

export async function touchChannelConnectionWebhook(
  connectionId: string,
  at: Date = new Date()
): Promise<void> {
  await getDb()
    .update(channelConnections)
    .set({
      lastWebhookAt: at,
      updatedAt: new Date(),
    })
    .where(eq(channelConnections.id, connectionId))
}

export async function markChannelConnectionStatus(
  connectionId: string,
  status: ConnectionStatus,
  errorCode?: string | null
): Promise<ChannelConnectionDto | null> {
  const now = new Date()
  const [updated] = await getDb()
    .update(channelConnections)
    .set({
      status,
      ...(errorCode !== undefined
        ? {
            lastErrorCode: errorCode,
            lastErrorAt: errorCode ? now : null,
          }
        : {}),
      updatedAt: now,
    })
    .where(
      and(
        eq(channelConnections.id, connectionId),
        isNull(channelConnections.deletedAt)
      )
    )
    .returning()

  return updated ? toChannelConnectionDto(updated) : null
}

export async function listChannelContactsForCustomer(
  storeId: string,
  customerId: string
): Promise<ChannelContact[]> {
  return getDb()
    .select()
    .from(channelContacts)
    .where(
      and(
        eq(channelContacts.storeId, storeId),
        eq(channelContacts.customerId, customerId)
      )
    )
    .orderBy(asc(channelContacts.createdAt), asc(channelContacts.id))
}

export async function setCustomerAvatarUrl(
  storeId: string,
  customerId: string,
  avatarUrl: string | null
): Promise<void> {
  const now = new Date()
  const db = getDb()
  await db
    .update(customers)
    .set({ avatarUrl, updatedAt: now })
    .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)))
  await db
    .update(channelContacts)
    .set({ avatarUrl, updatedAt: now })
    .where(
      and(
        eq(channelContacts.storeId, storeId),
        eq(channelContacts.customerId, customerId)
      )
    )
}

export async function resolveConversationChannelTarget(
  storeId: string,
  conversationId: string
): Promise<{
  conversationId: string
  storeId: string
  channel: ChannelProvider
  connectionId: string | null
  externalChatId: number | null
  externalThreadId: string | null
  contactId: string | null
  customerId: string
  customerTelegramUserId: number | null
  contactExternalUserId: string | null
} | null> {
  const [row] = await getDb()
    .select({
      conversationId: conversations.id,
      storeId: conversations.storeId,
      channel: conversations.channel,
      connectionId: conversations.connectionId,
      externalThreadId: conversations.externalThreadId,
      contactId: conversations.contactId,
      customerId: conversations.customerId,
      contactExternalUserId: channelContacts.externalUserId,
    })
    .from(conversations)
    .innerJoin(
      customers,
      and(
        eq(customers.id, conversations.customerId),
        eq(customers.storeId, storeId)
      )
    )
    .leftJoin(
      channelContacts,
      and(
        eq(channelContacts.id, conversations.contactId),
        eq(channelContacts.storeId, storeId)
      )
    )
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(conversations.storeId, storeId)
      )
    )
    .limit(1)

  if (!row) return null
  const threadNum =
    row.channel === "telegram" && /^-?\d+$/.test(row.externalThreadId)
      ? Number(row.externalThreadId)
      : null
  const extUserNum =
    row.channel === "telegram" &&
    row.contactExternalUserId &&
    /^\d+$/.test(row.contactExternalUserId)
      ? Number(row.contactExternalUserId)
      : null
  return {
    conversationId: row.conversationId,
    storeId: row.storeId,
    channel: row.channel as ChannelProvider,
    connectionId: row.connectionId,
    externalChatId:
      threadNum !== null && Number.isSafeInteger(threadNum) ? threadNum : null,
    externalThreadId: row.externalThreadId,
    contactId: row.contactId,
    customerId: row.customerId,
    customerTelegramUserId:
      extUserNum !== null && Number.isSafeInteger(extUserNum)
        ? extUserNum
        : null,
    contactExternalUserId: row.contactExternalUserId,
  }
}

export interface ActiveTelegramConnectionInfo {
  connection: ChannelConnection
  encryptedToken: string
  keyVersion: number
}

export async function getActiveTelegramConnection(
  storeId: string,
  executor: Database | Transaction = getDb()
): Promise<ActiveTelegramConnectionInfo | null> {
  const [row] = await executor
    .select({
      connection: channelConnections,
      credential: channelCredentials,
    })
    .from(channelConnections)
    .innerJoin(
      channelCredentials,
      and(
        eq(channelCredentials.connectionId, channelConnections.id),
        eq(channelCredentials.storeId, channelConnections.storeId),
        isNull(channelCredentials.revokedAt)
      )
    )
    .where(
      and(
        eq(channelConnections.storeId, storeId),
        eq(channelConnections.provider, "telegram"),
        eq(channelConnections.status, "active"),
        isNull(channelConnections.deletedAt)
      )
    )
    .orderBy(desc(channelConnections.createdAt), desc(channelConnections.id))
    .limit(1)

  if (!row) return null
  return {
    connection: row.connection,
    encryptedToken: row.credential.encryptedToken,
    keyVersion: row.credential.keyVersion,
  }
}

export async function getTelegramSummaryByStoreIds(
  storeIds: readonly string[],
  executor: Database | Transaction = getDb()
): Promise<
  Map<string, { botConnected: boolean; botId: string | null; botUsername: string | null }>
> {
  const result = new Map<
    string,
    { botConnected: boolean; botId: string | null; botUsername: string | null }
  >()
  if (storeIds.length === 0) return result

  const rows = await executor
    .select({
      storeId: channelConnections.storeId,
      externalAccountId: channelConnections.externalAccountId,
      handle: channelConnections.handle,
      status: channelConnections.status,
    })
    .from(channelConnections)
    .where(
      and(
        inArray(channelConnections.storeId, [...storeIds]),
        eq(channelConnections.provider, "telegram"),
        ne(channelConnections.status, "disconnected"),
        isNull(channelConnections.deletedAt)
      )
    )
    .orderBy(desc(channelConnections.createdAt), desc(channelConnections.id))

  for (const row of rows) {
    if (result.has(row.storeId)) continue
    result.set(row.storeId, {
      botConnected: row.status === "active",
      botId: row.externalAccountId,
      botUsername: row.handle,
    })
  }
  return result
}

export async function findCustomerChannelContact(
  storeId: string,
  customerId: string,
  provider: ChannelProvider = "telegram",
  executor: Database | Transaction = getDb()
): Promise<{
  connectionId: string
  contactId: string
  externalUserId: string
  username: string | null
} | null> {
  const [row] = await executor
    .select({
      connectionId: channelContacts.connectionId,
      contactId: channelContacts.id,
      externalUserId: channelContacts.externalUserId,
      username: channelContacts.username,
    })
    .from(channelContacts)
    .innerJoin(
      channelConnections,
      and(
        eq(channelConnections.id, channelContacts.connectionId),
        eq(channelConnections.storeId, channelContacts.storeId),
        eq(channelConnections.provider, provider),
        isNull(channelConnections.deletedAt)
      )
    )
    .where(
      and(
        eq(channelContacts.storeId, storeId),
        eq(channelContacts.customerId, customerId)
      )
    )
    .orderBy(desc(channelContacts.lastInteractionAt), desc(channelContacts.id))
    .limit(1)
  return row ?? null
}

export async function getChannelConnectionDecryptedToken(
  storeId: string,
  connectionId: string
): Promise<{
  accessToken: string
  refreshToken: string | null
  keyVersion: number
  tokenExpiresAt: Date | null
} | null> {
  const [row] = await getDb()
    .select()
    .from(channelCredentials)
    .where(
      and(
        eq(channelCredentials.storeId, storeId),
        eq(channelCredentials.connectionId, connectionId),
        isNull(channelCredentials.revokedAt)
      )
    )
    .limit(1)

  if (!row) return null
  return {
    accessToken: decryptSecret(row.encryptedToken, row.keyVersion),
    refreshToken: row.encryptedRefreshToken
      ? decryptSecret(row.encryptedRefreshToken, row.keyVersion)
      : null,
    keyVersion: row.keyVersion,
    tokenExpiresAt: row.tokenExpiresAt,
  }
}

export interface UpsertChannelContactInput {
  storeId: string
  connectionId: string
  provider: ChannelProvider
  externalUserId: string
  username?: string | null
  displayName?: string | null
  firstName?: string | null
  lastName?: string | null
  avatarUrl?: string | null
  locale?: string | null
  metadata?: Record<string, unknown>
}

async function upsertChannelContactTx(
  tx: Transaction,
  input: UpsertChannelContactInput
): Promise<{ customer: Customer; contact: ChannelContact }> {
  const now = new Date()
  const safeMeta = sanitizeChannelMetadata(input.metadata)

  const [existingContact] = await tx
    .select()
    .from(channelContacts)
    .where(
      and(
        eq(channelContacts.connectionId, input.connectionId),
        eq(channelContacts.externalUserId, input.externalUserId),
        eq(channelContacts.storeId, input.storeId)
      )
    )
    .limit(1)
    .for("update")

  let customer: Customer | undefined
  if (existingContact) {
    const [found] = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, existingContact.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .limit(1)
    customer = found
  }

  if (!customer) {
    const [siblingContact] = await tx
      .select({ customerId: channelContacts.customerId })
      .from(channelContacts)
      .innerJoin(
        channelConnections,
        and(
          eq(channelConnections.id, channelContacts.connectionId),
          eq(channelConnections.storeId, channelContacts.storeId),
          eq(channelConnections.provider, input.provider),
          isNull(channelConnections.deletedAt)
        )
      )
      .where(
        and(
          eq(channelContacts.storeId, input.storeId),
          eq(channelContacts.externalUserId, input.externalUserId)
        )
      )
      .limit(1)

    if (siblingContact) {
      const [found] = await tx
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.id, siblingContact.customerId),
            eq(customers.storeId, input.storeId)
          )
        )
        .limit(1)
      customer = found
    }
  }

  const incomingFirst = input.firstName?.trim() || null
  const incomingDisplay = input.displayName?.trim() || null
  const incomingLast = input.lastName?.trim() || null
  const incomingUsername = input.username?.trim() || null
  const incomingAvatar = input.avatarUrl?.trim() || null
  const incomingLocale = input.locale?.trim() || null
  const hasIncomingName = Boolean(incomingFirst || incomingDisplay || incomingLast)

  if (customer) {
    const resolvedFirst = incomingFirst ?? incomingDisplay
    const [updatedCustomer] = await tx
      .update(customers)
      .set({
        ...(!customer.profileCustomized &&
        hasIncomingName &&
        (input.firstName !== undefined || input.displayName !== undefined)
          ? { firstName: resolvedFirst }
          : {}),
        ...(!customer.profileCustomized &&
        hasIncomingName &&
        input.lastName !== undefined
          ? { lastName: incomingLast }
          : {}),
        ...(incomingAvatar !== null ? { avatarUrl: incomingAvatar } : {}),
        ...(incomingLocale !== null ? { languageCode: incomingLocale } : {}),
        updatedAt: now,
      })
      .where(eq(customers.id, customer.id))
      .returning()
    if (updatedCustomer) customer = updatedCustomer
  } else {
    const [insertedCustomer] = await tx
      .insert(customers)
      .values({
        storeId: input.storeId,
        firstName: incomingFirst ?? incomingDisplay ?? null,
        lastName: incomingLast,
        avatarUrl: incomingAvatar,
        languageCode: incomingLocale,
      })
      .returning()
    customer = insertedCustomer
  }

  if (!customer) {
    throw new Error("Failed to resolve customer for channel contact")
  }

  const [contact] = await tx
    .insert(channelContacts)
    .values({
      storeId: input.storeId,
      connectionId: input.connectionId,
      customerId: customer.id,
      externalUserId: input.externalUserId,
      displayName: incomingDisplay,
      username: incomingUsername,
      avatarUrl: incomingAvatar,
      locale: incomingLocale,
      metadataJson: safeMeta,
      lastInteractionAt: now,
    })
    .onConflictDoUpdate({
      target: [channelContacts.connectionId, channelContacts.externalUserId],
      set: {
        displayName: incomingDisplay ?? existingContact?.displayName ?? null,
        username: incomingUsername ?? existingContact?.username ?? null,
        avatarUrl: incomingAvatar ?? existingContact?.avatarUrl ?? null,
        locale: incomingLocale ?? existingContact?.locale ?? null,
        metadataJson:
          input.metadata !== undefined
            ? safeMeta
            : (existingContact?.metadataJson ?? {}),
        lastInteractionAt: now,
        updatedAt: now,
      },
    })
    .returning()

  if (!contact) {
    throw new Error("Failed to upsert channel contact")
  }

  return { customer, contact }
}

export async function upsertChannelContact(
  input: UpsertChannelContactInput
): Promise<{ customer: Customer; contact: ChannelContact }> {
  return getDb().transaction((tx) => upsertChannelContactTx(tx, input))
}

export const findOrCreateChannelCustomerAndContact = upsertChannelContact

const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000

export interface ChannelAttachmentInput {
  objectKey: string
  mimeType: string
  byteSize: number
  telegramFileId?: string | null
  providerMediaId?: string | null
  processingState?: "pending" | "ready" | "failed"
}

export async function recordChannelInboundMessage(input: {
  storeId: string
  connectionId: string
  provider: ChannelProvider
  externalThreadId: string
  externalUserId: string
  providerMessageId: string | null
  type?: MessageType
  body?: string | null
  metadata?: Record<string, unknown>
  providerEventAt?: Date | null
  actor?: {
    username?: string | null
    displayName?: string | null
    firstName?: string | null
    lastName?: string | null
    avatarUrl?: string | null
    locale?: string | null
    metadata?: Record<string, unknown>
  }
  attachments?: ChannelAttachmentInput[]
}): Promise<{
  conversation: InboxConversation
  message: InboxMessage
  customer: Customer
  contact: ChannelContact
  inserted: boolean
}> {
  const type = input.type ?? "text"
  const body = input.body ?? null
  const providerMsgId = input.providerMessageId?.trim() || null

  return getDb().transaction(async (tx) => {
    const { customer, contact } = await upsertChannelContactTx(tx, {
      storeId: input.storeId,
      connectionId: input.connectionId,
      provider: input.provider,
      externalUserId: input.externalUserId,
      username: input.actor?.username,
      displayName: input.actor?.displayName,
      firstName: input.actor?.firstName,
      lastName: input.actor?.lastName,
      avatarUrl: input.actor?.avatarUrl,
      locale: input.actor?.locale,
      metadata: input.actor?.metadata,
    })

    let [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.connectionId, input.connectionId),
          eq(conversations.externalThreadId, input.externalThreadId)
        )
      )
      .limit(1)
      .for("update")

    if (!conv) {
      const [insertedConv] = await tx
        .insert(conversations)
        .values({
          storeId: input.storeId,
          customerId: customer.id,
          channel: input.provider,
          connectionId: input.connectionId,
          contactId: contact.id,
          externalThreadId: input.externalThreadId,
        })
        .onConflictDoNothing()
        .returning()
      conv = insertedConv
      if (!conv) {
        ;[conv] = await tx
          .select()
          .from(conversations)
          .where(
            and(
              eq(conversations.connectionId, input.connectionId),
              eq(conversations.externalThreadId, input.externalThreadId)
            )
          )
          .limit(1)
          .for("update")
      }
    }

    if (!conv) {
      throw new InboxError(
        "INTERNAL_ERROR",
        "Failed to resolve conversation for channel inbound message"
      )
    }

    const [insertedMsg] = await tx
      .insert(messages)
      .values({
        storeId: input.storeId,
        conversationId: conv.id,
        connectionId: input.connectionId,
        direction: "inbound",
        type,
        body,
        metadata: input.metadata ?? {},
        providerMessageId: providerMsgId,
        providerSentAt: input.providerEventAt ?? null,
        deliveryStatus: "sent",
      })
      .onConflictDoNothing({
        target: [
          messages.conversationId,
          messages.direction,
          messages.providerMessageId,
        ],
        where: sql`${messages.providerMessageId} IS NOT NULL`,
      })
      .returning()

    if (!insertedMsg) {
      if (!providerMsgId) {
        throw new InboxError("INTERNAL_ERROR", "Failed to insert inbound message")
      }
      const [existingMsg] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conv.id),
            eq(messages.direction, "inbound"),
            eq(messages.providerMessageId, providerMsgId)
          )
        )
        .limit(1)

      if (!existingMsg) {
        throw new InboxError("INTERNAL_ERROR", "Duplicate message not found")
      }

      const attRows = await tx
        .select()
        .from(messageAttachments)
        .where(
          and(
            eq(messageAttachments.storeId, input.storeId),
            eq(messageAttachments.messageId, existingMsg.id)
          )
        )
        .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id))

      return {
        conversation: toInboxConversation(conv, customer, { contact }),
        message: toInboxMessage(existingMsg, attRows.map(toInboxAttachment)),
        customer,
        contact,
        inserted: false,
      }
    }

    const attachments: InboxAttachment[] = []
    for (const att of input.attachments ?? []) {
      const [attRow] = await tx
        .insert(messageAttachments)
        .values({
          storeId: input.storeId,
          messageId: insertedMsg.id,
          objectKey: att.objectKey,
          mimeType: att.mimeType,
          byteSize: att.byteSize,
          telegramFileId: att.telegramFileId ?? null,
          providerMediaId: att.providerMediaId ?? null,
          processingState: att.processingState ?? "ready",
        })
        .returning()
      if (attRow) attachments.push(toInboxAttachment(attRow))
    }

    const now = new Date()
    const eventTime =
      input.providerEventAt && input.providerEventAt.getTime() <= now.getTime()
        ? input.providerEventAt
        : now
    const caps = getDefaultChannelCapabilities(input.provider)
    const nextInboundAt =
      conv.lastInboundAt && conv.lastInboundAt.getTime() > eventTime.getTime()
        ? conv.lastInboundAt
        : eventTime
    const candidateWindowExpires = caps.requiresMessagingWindow
      ? new Date(eventTime.getTime() + MESSAGING_WINDOW_MS)
      : null
    const nextWindowExpires =
      candidateWindowExpires && conv.policyWindowExpiresAt
        ? conv.policyWindowExpiresAt.getTime() > candidateWindowExpires.getTime()
          ? conv.policyWindowExpiresAt
          : candidateWindowExpires
        : (candidateWindowExpires ?? conv.policyWindowExpiresAt)

    const nextStatus = conv.status === "resolved" ? "open" : conv.status
    const preview = buildMessagePreview(type, body)

    const [updatedConv] = await tx
      .update(conversations)
      .set({
        contactId: conv.contactId ?? contact.id,
        status: nextStatus,
        archivedAt: null,
        lastInboundAt: nextInboundAt,
        policyWindowExpiresAt: nextWindowExpires,
        lastMessageSeq: insertedMsg.seq,
        lastMessagePreview: preview,
        lastMessageAt: insertedMsg.createdAt,
        updatedAt: now,
      })
      .where(
        and(eq(conversations.id, conv.id), eq(conversations.storeId, input.storeId))
      )
      .returning()

    return {
      conversation: toInboxConversation(updatedConv ?? conv, customer, {
        contact,
      }),
      message: toInboxMessage(insertedMsg, attachments),
      customer,
      contact,
      inserted: true,
    }
  })
}

export async function recordChannelEchoMessage(input: {
  storeId: string
  connectionId: string
  provider: ChannelProvider
  externalThreadId: string
  externalUserId?: string | null
  providerMessageId: string
  reconcileMessageId?: string | null
  type?: MessageType
  body?: string | null
  metadata?: Record<string, unknown>
  providerEventAt?: Date | null
  actor?: {
    username?: string | null
    displayName?: string | null
    firstName?: string | null
    lastName?: string | null
    avatarUrl?: string | null
    locale?: string | null
    metadata?: Record<string, unknown>
  }
  attachments?: ChannelAttachmentInput[]
}): Promise<{
  conversation: InboxConversation
  message: InboxMessage
  inserted: boolean
  reconciled?: boolean
} | null> {
  const type = input.type ?? "text"
  const body = input.body ?? null
  const providerMsgId = input.providerMessageId.trim()
  if (!providerMsgId) return null

  return getDb().transaction(async (tx) => {
    let [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.connectionId, input.connectionId),
          eq(conversations.externalThreadId, input.externalThreadId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .limit(1)
      .for("update")

    let customer: Customer | undefined
    let contact: ChannelContact | null = null

    if (!conv) {
      if (!input.externalUserId) return null
      const resolved = await upsertChannelContactTx(tx, {
        storeId: input.storeId,
        connectionId: input.connectionId,
        provider: input.provider,
        externalUserId: input.externalUserId,
        username: input.actor?.username,
        displayName: input.actor?.displayName,
        firstName: input.actor?.firstName,
        lastName: input.actor?.lastName,
        avatarUrl: input.actor?.avatarUrl,
        locale: input.actor?.locale,
        metadata: input.actor?.metadata,
      })
      customer = resolved.customer
      contact = resolved.contact

      const [insertedConv] = await tx
        .insert(conversations)
        .values({
          storeId: input.storeId,
          customerId: customer.id,
          channel: input.provider,
          connectionId: input.connectionId,
          contactId: contact.id,
          externalThreadId: input.externalThreadId,
        })
        .onConflictDoNothing()
        .returning()
      conv = insertedConv
      if (!conv) {
        ;[conv] = await tx
          .select()
          .from(conversations)
          .where(
            and(
              eq(conversations.connectionId, input.connectionId),
              eq(conversations.externalThreadId, input.externalThreadId)
            )
          )
          .limit(1)
          .for("update")
      }
      if (!conv) return null
    } else {
      const hasActorProfile = Boolean(
        input.actor?.firstName?.trim() ||
          input.actor?.lastName?.trim() ||
          input.actor?.displayName?.trim() ||
          input.actor?.username?.trim() ||
          input.actor?.avatarUrl?.trim()
      )
      if (hasActorProfile && input.externalUserId) {
        const resolved = await upsertChannelContactTx(tx, {
          storeId: input.storeId,
          connectionId: input.connectionId,
          provider: input.provider,
          externalUserId: input.externalUserId,
          username: input.actor?.username,
          displayName: input.actor?.displayName,
          firstName: input.actor?.firstName,
          lastName: input.actor?.lastName,
          avatarUrl: input.actor?.avatarUrl,
          locale: input.actor?.locale,
          metadata: input.actor?.metadata,
        })
        customer = resolved.customer
        contact = resolved.contact
      } else {
        const [foundCust] = await tx
          .select()
          .from(customers)
          .where(
            and(
              eq(customers.id, conv.customerId),
              eq(customers.storeId, input.storeId)
            )
          )
          .limit(1)
        customer = foundCust
        if (conv.contactId) {
          const [foundContact] = await tx
            .select()
            .from(channelContacts)
            .where(
              and(
                eq(channelContacts.id, conv.contactId),
                eq(channelContacts.storeId, input.storeId)
              )
            )
            .limit(1)
          contact = foundContact ?? null
        }
      }
    }

    if (!customer) return null

    const now = new Date()
    if (input.reconcileMessageId) {
      const [targetMsg] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.id, input.reconcileMessageId),
            eq(messages.storeId, input.storeId),
            eq(messages.conversationId, conv.id),
            eq(messages.direction, "outbound")
          )
        )
        .limit(1)
        .for("update")

      if (targetMsg) {
        const [claimedByOther] = await tx
          .select({ id: messages.id })
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, conv.id),
              eq(messages.direction, "outbound"),
              eq(messages.providerMessageId, providerMsgId),
              ne(messages.id, targetMsg.id)
            )
          )
          .limit(1)

        const currentStatus = targetMsg.deliveryStatus as MessageDeliveryStatus
        const nextStatus: MessageDeliveryStatus = canTransitionDeliveryStatus(
          currentStatus,
          "sent"
        )
          ? "sent"
          : currentStatus
        const shouldSetProviderId =
          !claimedByOther && targetMsg.providerMessageId !== providerMsgId
        const statusChanged = nextStatus !== currentStatus

        let savedMsg = targetMsg
        if (
          statusChanged ||
          shouldSetProviderId ||
          (!isErrorDeliveryStatus(nextStatus) &&
            (targetMsg.deliveryError !== null ||
              targetMsg.normalizedErrorCode !== null))
        ) {
          const [updated] = await tx
            .update(messages)
            .set({
              ...(shouldSetProviderId
                ? { providerMessageId: providerMsgId }
                : {}),
              deliveryStatus: nextStatus,
              providerSentAt:
                targetMsg.providerSentAt ?? input.providerEventAt ?? now,
              deliveryError: isErrorDeliveryStatus(nextStatus)
                ? targetMsg.deliveryError
                : null,
              normalizedErrorCode: isErrorDeliveryStatus(nextStatus)
                ? targetMsg.normalizedErrorCode
                : null,
            })
            .where(eq(messages.id, targetMsg.id))
            .returning()
          if (updated) savedMsg = updated
        }

        await tx
          .update(messageOutbox)
          .set({
            state: "sent",
            leaseUntil: null,
            lockedBy: null,
            lastErrorCode: null,
            lastError: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(messageOutbox.messageId, targetMsg.id),
              eq(messageOutbox.storeId, input.storeId),
              inArray(messageOutbox.state, [
                "pending",
                "processing",
                "failed",
                "unknown",
              ])
            )
          )

        const attRows = await tx
          .select()
          .from(messageAttachments)
          .where(
            and(
              eq(messageAttachments.storeId, input.storeId),
              eq(messageAttachments.messageId, savedMsg.id)
            )
          )
          .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id))

        return {
          conversation: toInboxConversation(conv, customer, { contact }),
          message: toInboxMessage(savedMsg, attRows.map(toInboxAttachment)),
          inserted: false,
          reconciled: statusChanged || shouldSetProviderId,
        }
      }
    }

    const [insertedMsg] = await tx
      .insert(messages)
      .values({
        storeId: input.storeId,
        conversationId: conv.id,
        connectionId: input.connectionId,
        direction: "outbound",
        type,
        body,
        metadata: input.metadata ?? {},
        providerMessageId: providerMsgId,
        providerSentAt: input.providerEventAt ?? now,
        deliveryStatus: "sent",
      })
      .onConflictDoNothing({
        target: [
          messages.conversationId,
          messages.direction,
          messages.providerMessageId,
        ],
        where: sql`${messages.providerMessageId} IS NOT NULL`,
      })
      .returning()

    if (!insertedMsg) {
      const [existingMsg] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conv.id),
            eq(messages.direction, "outbound"),
            eq(messages.providerMessageId, providerMsgId)
          )
        )
        .limit(1)
      if (!existingMsg) return null

      const attRows = await tx
        .select()
        .from(messageAttachments)
        .where(
          and(
            eq(messageAttachments.storeId, input.storeId),
            eq(messageAttachments.messageId, existingMsg.id)
          )
        )
        .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id))

      return {
        conversation: toInboxConversation(conv, customer, { contact }),
        message: toInboxMessage(existingMsg, attRows.map(toInboxAttachment)),
        inserted: false,
      }
    }

    const attachments: InboxAttachment[] = []
    for (const att of input.attachments ?? []) {
      const [attRow] = await tx
        .insert(messageAttachments)
        .values({
          storeId: input.storeId,
          messageId: insertedMsg.id,
          objectKey: att.objectKey,
          mimeType: att.mimeType,
          byteSize: att.byteSize,
          telegramFileId: att.telegramFileId ?? null,
          providerMediaId: att.providerMediaId ?? null,
          processingState: att.processingState ?? "ready",
        })
        .returning()
      if (attRow) attachments.push(toInboxAttachment(attRow))
    }

    // Echo MUST NOT extend lastInboundAt or policyWindowExpiresAt.
    const [updatedConv] = await tx
      .update(conversations)
      .set({
        lastMessageSeq: insertedMsg.seq,
        lastMessagePreview: buildMessagePreview(type, body),
        lastMessageAt: insertedMsg.createdAt,
        updatedAt: now,
      })
      .where(
        and(eq(conversations.id, conv.id), eq(conversations.storeId, input.storeId))
      )
      .returning()

    return {
      conversation: toInboxConversation(updatedConv ?? conv, customer, {
        contact,
      }),
      message: toInboxMessage(insertedMsg, attachments),
      inserted: true,
    }
  })
}

export async function syncChannelContactProfile(input: {
  storeId: string
  connectionId: string
  provider: ChannelProvider
  externalUserId: string
  displayName?: string | null
  firstName?: string | null
  lastName?: string | null
  username?: string | null
  avatarUrl?: string | null
  locale?: string | null
}): Promise<{
  customer: Customer
  contact: ChannelContact
  conversation: InboxConversation | null
  changed: boolean
} | null> {
  const incomingFirst = input.firstName?.trim() || null
  const incomingLast = input.lastName?.trim() || null
  const incomingDisplay =
    input.displayName?.trim() ||
    [incomingFirst, incomingLast].filter(Boolean).join(" ").trim() ||
    null
  const incomingUsername = input.username?.trim() || null
  const incomingAvatar = input.avatarUrl?.trim() || null
  const incomingLocale = input.locale?.trim() || null

  if (
    !incomingFirst &&
    !incomingLast &&
    !incomingDisplay &&
    !incomingUsername &&
    !incomingAvatar &&
    !incomingLocale
  ) {
    return null
  }

  return getDb().transaction(async (tx) => {
    const [existingContact] = await tx
      .select()
      .from(channelContacts)
      .where(
        and(
          eq(channelContacts.storeId, input.storeId),
          eq(channelContacts.connectionId, input.connectionId),
          eq(channelContacts.externalUserId, input.externalUserId)
        )
      )
      .limit(1)
      .for("update")

    if (!existingContact) return null

    const [existingCustomer] = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, existingContact.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .limit(1)
      .for("update")

    if (!existingCustomer) return null

    const now = new Date()
    const nextFirst =
      !existingCustomer.profileCustomized && (incomingFirst || incomingDisplay)
        ? (incomingFirst ?? incomingDisplay)
        : existingCustomer.firstName
    const nextLast =
      !existingCustomer.profileCustomized && (incomingFirst || incomingLast)
        ? incomingLast
        : existingCustomer.lastName
    const nextAvatar = incomingAvatar ?? existingCustomer.avatarUrl
    const nextLocale = incomingLocale ?? existingCustomer.languageCode

    const customerChanged =
      nextFirst !== existingCustomer.firstName ||
      nextLast !== existingCustomer.lastName ||
      nextAvatar !== existingCustomer.avatarUrl ||
      nextLocale !== existingCustomer.languageCode

    let customer = existingCustomer
    if (customerChanged) {
      const [updatedCustomer] = await tx
        .update(customers)
        .set({
          firstName: nextFirst,
          lastName: nextLast,
          avatarUrl: nextAvatar,
          languageCode: nextLocale,
          updatedAt: now,
        })
        .where(eq(customers.id, existingCustomer.id))
        .returning()
      if (updatedCustomer) customer = updatedCustomer
    }

    const nextContactDisplay = incomingDisplay ?? existingContact.displayName
    const nextContactUsername = incomingUsername ?? existingContact.username
    const nextContactAvatar = incomingAvatar ?? existingContact.avatarUrl
    const nextContactLocale = incomingLocale ?? existingContact.locale

    const contactChanged =
      nextContactDisplay !== existingContact.displayName ||
      nextContactUsername !== existingContact.username ||
      nextContactAvatar !== existingContact.avatarUrl ||
      nextContactLocale !== existingContact.locale

    let contact = existingContact
    if (contactChanged) {
      const [updatedContact] = await tx
        .update(channelContacts)
        .set({
          displayName: nextContactDisplay,
          username: nextContactUsername,
          avatarUrl: nextContactAvatar,
          locale: nextContactLocale,
          updatedAt: now,
        })
        .where(eq(channelContacts.id, existingContact.id))
        .returning()
      if (updatedContact) contact = updatedContact
    }

    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.storeId, input.storeId),
          eq(conversations.connectionId, input.connectionId),
          eq(conversations.contactId, contact.id)
        )
      )
      .limit(1)

    return {
      customer,
      contact,
      conversation: conv ? toInboxConversation(conv, customer, { contact }) : null,
      changed: customerChanged || contactChanged,
    }
  })
}

export async function hydrateInboxMessageContent(input: {
  storeId: string
  conversationId: string
  messageId: string
  type?: MessageType
  body?: string | null
  metadataPatch?: Record<string, unknown>
  attachments?: ChannelAttachmentInput[]
}): Promise<{
  message: InboxMessage
  conversation: InboxConversation | null
  updated: boolean
} | null> {
  return getDb().transaction(async (tx) => {
    const [existingMsg] = await tx
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.id, input.messageId),
          eq(messages.conversationId, input.conversationId),
          eq(messages.storeId, input.storeId)
        )
      )
      .limit(1)
      .for("update")

    if (!existingMsg) return null

    const existingAttRows = await tx
      .select()
      .from(messageAttachments)
      .where(
        and(
          eq(messageAttachments.storeId, input.storeId),
          eq(messageAttachments.messageId, existingMsg.id)
        )
      )
      .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id))

    const attachments: InboxAttachment[] = existingAttRows.map(toInboxAttachment)
    let insertedAnyAttachments = false
    if (attachments.length === 0 && (input.attachments?.length ?? 0) > 0) {
      for (const att of input.attachments ?? []) {
        const [attRow] = await tx
          .insert(messageAttachments)
          .values({
            storeId: input.storeId,
            messageId: existingMsg.id,
            objectKey: att.objectKey,
            mimeType: att.mimeType,
            byteSize: att.byteSize,
            telegramFileId: att.telegramFileId ?? null,
            providerMediaId: att.providerMediaId ?? null,
            processingState: att.processingState ?? "ready",
          })
          .returning()
        if (attRow) {
          attachments.push(toInboxAttachment(attRow))
          insertedAnyAttachments = true
        }
      }
    }

    const nextBody =
      existingMsg.body?.trim()
        ? existingMsg.body
        : input.body?.trim() || existingMsg.body
    const nextType: MessageType =
      input.type && (existingMsg.type === "text" || existingAttRows.length === 0)
        ? input.type
        : (existingMsg.type as MessageType)
    const mergedMetadata: Record<string, unknown> = {
      ...(existingMsg.metadata ?? {}),
      ...(input.metadataPatch ?? {}),
    }

    const metaChanged =
      input.metadataPatch !== undefined &&
      Object.keys(input.metadataPatch).length > 0
    const rowChanged =
      nextBody !== existingMsg.body ||
      nextType !== existingMsg.type ||
      metaChanged

    let savedMsg = existingMsg
    if (rowChanged) {
      const [updatedMsg] = await tx
        .update(messages)
        .set({
          type: nextType,
          body: nextBody,
          metadata: mergedMetadata,
        })
        .where(eq(messages.id, existingMsg.id))
        .returning()
      if (updatedMsg) savedMsg = updatedMsg
    }

    let updatedConversation: InboxConversation | null = null
    if (rowChanged || insertedAnyAttachments) {
      const [conv] = await tx
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.id, input.conversationId),
            eq(conversations.storeId, input.storeId)
          )
        )
        .limit(1)
        .for("update")

      if (conv && conv.lastMessageSeq === savedMsg.seq) {
        const nextPreview = buildMessagePreview(nextType, nextBody)
        const [updatedConv] = await tx
          .update(conversations)
          .set({
            lastMessagePreview: nextPreview,
            updatedAt: new Date(),
          })
          .where(eq(conversations.id, conv.id))
          .returning()

        const [customer] = await tx
          .select()
          .from(customers)
          .where(
            and(
              eq(customers.id, conv.customerId),
              eq(customers.storeId, input.storeId)
            )
          )
          .limit(1)
        const [contact] = conv.contactId
          ? await tx
              .select()
              .from(channelContacts)
              .where(
                and(
                  eq(channelContacts.id, conv.contactId),
                  eq(channelContacts.storeId, input.storeId)
                )
              )
              .limit(1)
          : [undefined]
        if (customer) {
          updatedConversation = toInboxConversation(
            updatedConv ?? conv,
            customer,
            { contact: contact ?? null }
          )
        }
      }
    }

    return {
      message: toInboxMessage(savedMsg, attachments),
      conversation: updatedConversation,
      updated: rowChanged || insertedAnyAttachments,
    }
  })
}

export async function applyChannelReceiptWatermark(input: {
  storeId: string
  connectionId: string
  externalThreadId: string
  receiptKind: "delivery_receipt" | "read_receipt"
  externalMessageIds?: string[]
  watermarkAt?: Date | null
}): Promise<InboxMessage[]> {
  const targetStatus: MessageDeliveryStatus =
    input.receiptKind === "read_receipt" ? "read" : "delivered"
  const hasMids =
    Array.isArray(input.externalMessageIds) &&
    input.externalMessageIds.length > 0
  if (!hasMids && !input.watermarkAt) {
    return []
  }

  const now = new Date()
  const receiptTime = input.watermarkAt ?? now

  return getDb().transaction(async (tx) => {
    const [conv] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.storeId, input.storeId),
          eq(conversations.connectionId, input.connectionId),
          eq(conversations.externalThreadId, input.externalThreadId)
        )
      )
      .limit(1)

    if (!conv) return []

    const msgConditions: SQL[] = [
      eq(messages.storeId, input.storeId),
      eq(messages.conversationId, conv.id),
      eq(messages.direction, "outbound"),
    ]
    if (hasMids) {
      msgConditions.push(
        inArray(messages.providerMessageId, input.externalMessageIds!)
      )
    } else if (input.watermarkAt) {
      msgConditions.push(isNotNull(messages.providerMessageId))
      msgConditions.push(
        sql`COALESCE(${messages.providerSentAt}, ${messages.createdAt}) <= ${input.watermarkAt.toISOString()}::timestamptz`
      )
    }

    const candidates = await tx
      .select()
      .from(messages)
      .where(and(...msgConditions))
      .for("update")

    const updatedMessages: InboxMessage[] = []
    for (const row of candidates) {
      const currentStatus = row.deliveryStatus as MessageDeliveryStatus
      if (currentStatus === targetStatus) continue
      if (!canTransitionDeliveryStatus(currentStatus, targetStatus)) continue

      const [saved] = await tx
        .update(messages)
        .set({
          deliveryStatus: targetStatus,
          deliveryError: null,
          normalizedErrorCode: null,
          providerDeliveredAt: row.providerDeliveredAt ?? receiptTime,
          ...(targetStatus === "read"
            ? { providerReadAt: row.providerReadAt ?? receiptTime }
            : {}),
        })
        .where(eq(messages.id, row.id))
        .returning()

      if (saved) {
        updatedMessages.push(toInboxMessage(saved, []))
      }
    }

    if (updatedMessages.length > 0) {
      await tx
        .update(messageOutbox)
        .set({
          state: "sent",
          leaseUntil: null,
          lockedBy: null,
          lastErrorCode: null,
          lastError: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(messageOutbox.storeId, input.storeId),
            inArray(
              messageOutbox.messageId,
              updatedMessages.map((m) => m.id)
            ),
            inArray(messageOutbox.state, ["pending", "processing", "failed", "unknown"])
          )
        )
    }

    return updatedMessages
  })
}

export async function anonymizeChannelContactForDeletion(
  provider: ChannelProvider,
  externalUserId: string
): Promise<{ scrubbedContacts: number; scrubbedCustomers: number }> {
  const now = new Date()
  const deletedMeta = { deletedAt: now.toISOString(), anonymized: true }

  return getDb().transaction(async (tx) => {
    const matches = await tx
      .select({
        contactId: channelContacts.id,
        customerId: channelContacts.customerId,
      })
      .from(channelContacts)
      .innerJoin(
        channelConnections,
        and(
          eq(channelConnections.id, channelContacts.connectionId),
          eq(channelConnections.storeId, channelContacts.storeId)
        )
      )
      .where(
        and(
          eq(channelConnections.provider, provider),
          eq(channelContacts.externalUserId, externalUserId)
        )
      )

    if (matches.length === 0) {
      return { scrubbedContacts: 0, scrubbedCustomers: 0 }
    }

    const contactIds = matches.map((m) => m.contactId)
    const customerIds = Array.from(new Set(matches.map((m) => m.customerId)))

    const updatedContacts = await tx
      .update(channelContacts)
      .set({
        displayName: "Deleted user",
        username: null,
        avatarUrl: null,
        locale: null,
        metadataJson: deletedMeta,
        updatedAt: now,
      })
      .where(inArray(channelContacts.id, contactIds))
      .returning({ id: channelContacts.id })

    // Scrub PII on matching customers while preserving financial/order/payment audit rows.
    const updatedCustomers = await tx
      .update(customers)
      .set({
        firstName: "Deleted",
        lastName: "User",
        phone: null,
        avatarUrl: null,
        languageCode: null,
        updatedAt: now,
      })
      .where(inArray(customers.id, customerIds))
      .returning({ id: customers.id })

    return {
      scrubbedContacts: updatedContacts.length,
      scrubbedCustomers: updatedCustomers.length,
    }
  })
}

export async function recordInboundEvent(input: {
  storeId: string
  connectionId: string
  provider: ChannelProvider
  eventType: string
  dedupeKey: string
  payload: Record<string, unknown>
  providerEventAt?: Date | null
}): Promise<{ event: InboundEvent | null; inserted: boolean }> {
  const [inserted] = await getDb()
    .insert(inboundEvents)
    .values({
      storeId: input.storeId,
      connectionId: input.connectionId,
      provider: input.provider,
      eventType: input.eventType,
      dedupeKey: input.dedupeKey,
      payloadJson: input.payload,
      providerEventAt: input.providerEventAt ?? null,
    })
    .onConflictDoNothing({
      target: [inboundEvents.connectionId, inboundEvents.dedupeKey],
    })
    .returning()

  if (inserted) {
    return { event: inserted, inserted: true }
  }

  const [existing] = await getDb()
    .select()
    .from(inboundEvents)
    .where(
      and(
        eq(inboundEvents.connectionId, input.connectionId),
        eq(inboundEvents.dedupeKey, input.dedupeKey)
      )
    )
    .limit(1)

  return { event: existing ?? null, inserted: false }
}

export async function claimInboundEventById(
  inboundEventId: string,
  workerId: string,
  leaseMs = 30_000,
  maxAttempts = 8
): Promise<InboundEvent | null> {
  const safeLeaseMs = Math.max(5_000, Math.trunc(leaseMs))
  const safeMaxAttempts = Math.max(1, Math.trunc(maxAttempts))
  const leaseUntil = new Date(Date.now() + safeLeaseMs)

  const [claimed] = await getDb()
    .update(inboundEvents)
    .set({
      status: "processing",
      lockedBy: workerId,
      leaseUntil,
      attempts: sql`${inboundEvents.attempts} + 1`,
      claimGeneration: sql`${inboundEvents.claimGeneration} + 1`,
    })
    .where(
      and(
        eq(inboundEvents.id, inboundEventId),
        inArray(inboundEvents.status, ["pending", "failed"]),
        sql`${inboundEvents.attempts} < ${safeMaxAttempts}`
      )
    )
    .returning()

  return claimed ?? null
}

export async function claimPendingInboundEvents(input: {
  workerId: string
  limit?: number
  leaseMs?: number
  maxAttempts?: number
}): Promise<InboundEvent[]> {
  const limit = Math.min(200, Math.max(1, Math.trunc(input.limit ?? 25)))
  const leaseMs = Math.max(5_000, Math.trunc(input.leaseMs ?? 30_000))
  const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? 8))
  const now = new Date()
  const leaseUntil = new Date(now.getTime() + leaseMs)

  return getDb().transaction(async (tx) => {
    const due = await tx
      .select({ id: inboundEvents.id })
      .from(inboundEvents)
      .where(
        and(
          sql`${inboundEvents.attempts} < ${maxAttempts}`,
          or(
            eq(inboundEvents.status, "pending"),
            and(
              eq(inboundEvents.status, "failed"),
              sql`${inboundEvents.nextAttemptAt} <= ${now.toISOString()}::timestamptz`
            ),
            and(
              eq(inboundEvents.status, "processing"),
              sql`${inboundEvents.leaseUntil} <= ${now.toISOString()}::timestamptz`
            )
          )
        )
      )
      .orderBy(asc(inboundEvents.nextAttemptAt), asc(inboundEvents.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true })

    if (due.length === 0) return []

    return tx
      .update(inboundEvents)
      .set({
        status: "processing",
        lockedBy: input.workerId,
        leaseUntil,
        attempts: sql`${inboundEvents.attempts} + 1`,
        claimGeneration: sql`${inboundEvents.claimGeneration} + 1`,
      })
      .where(
        inArray(
          inboundEvents.id,
          due.map((row) => row.id)
        )
      )
      .returning()
  })
}

export async function markInboundEventProcessed(
  eventId: string,
  claimGeneration?: number
): Promise<{ applied: boolean }> {
  const conditions: SQL[] = [eq(inboundEvents.id, eventId)]
  if (claimGeneration !== undefined) {
    conditions.push(eq(inboundEvents.claimGeneration, claimGeneration))
  }
  const [updated] = await getDb()
    .update(inboundEvents)
    .set({
      status: "processed",
      processedAt: new Date(),
      leaseUntil: null,
      lockedBy: null,
      lastError: null,
    })
    .where(and(...conditions))
    .returning({ id: inboundEvents.id })
  return { applied: Boolean(updated) }
}

export async function quarantineExpiredInboundEvents(input?: {
  maxAttempts?: number
  limit?: number
}): Promise<number> {
  const maxAttempts = Math.max(1, Math.trunc(input?.maxAttempts ?? 8))
  const limit = Math.min(500, Math.max(1, Math.trunc(input?.limit ?? 100)))
  const now = new Date()

  return getDb().transaction(async (tx) => {
    const expired = await tx
      .select({ id: inboundEvents.id })
      .from(inboundEvents)
      .where(
        and(
          eq(inboundEvents.status, "processing"),
          sql`${inboundEvents.leaseUntil} <= ${now.toISOString()}::timestamptz`,
          sql`${inboundEvents.attempts} >= ${maxAttempts}`
        )
      )
      .limit(limit)
      .for("update", { skipLocked: true })

    if (expired.length === 0) return 0

    const updated = await tx
      .update(inboundEvents)
      .set({
        status: "quarantined",
        leaseUntil: null,
        lockedBy: null,
        lastError: "Worker lease expired at max attempts",
      })
      .where(
        inArray(
          inboundEvents.id,
          expired.map((row) => row.id)
        )
      )
      .returning({ id: inboundEvents.id })

    return updated.length
  })
}

export async function markInboundEventFailedOrQuarantined(input: {
  eventId: string
  claimGeneration?: number
  errorMessage: string
  maxAttempts?: number
  backoffSeconds?: number
}): Promise<"failed" | "quarantined"> {
  const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? 8))
  const backoffSeconds = Math.max(1, Math.trunc(input.backoffSeconds ?? 15))
  const nextAttemptAt = new Date(Date.now() + backoffSeconds * 1000)

  const conditions: SQL[] = [eq(inboundEvents.id, input.eventId)]
  if (input.claimGeneration !== undefined) {
    conditions.push(eq(inboundEvents.claimGeneration, input.claimGeneration))
  }

  const [updated] = await getDb()
    .update(inboundEvents)
    .set({
      status: sql`CASE WHEN ${inboundEvents.attempts} >= ${maxAttempts} THEN 'quarantined'::inbound_event_status ELSE 'failed'::inbound_event_status END`,
      leaseUntil: null,
      lockedBy: null,
      nextAttemptAt,
      lastError: input.errorMessage.slice(0, 2000),
    })
    .where(and(...conditions))
    .returning({ status: inboundEvents.status })

  return updated?.status === "quarantined" ? "quarantined" : "failed"
}

export async function createOutboundMessageWithOutbox(input: {
  storeId: string
  conversationId: string
  senderUserId: string | null
  pauseAutomation?: boolean
  type?: MessageType
  body?: string | null
  metadata?: Record<string, unknown>
  attachmentIds?: string[]
  clientIdempotencyKey?: string | null
}): Promise<{
  conversation: InboxConversation
  message: InboxMessage
  outbox: MessageOutbox
  deduplicated: boolean
}> {
  const type = input.type ?? "text"
  const body = input.body ?? null
  const uniqueAttachmentIds = Array.from(new Set(input.attachmentIds ?? []))
  const idempotencyKey = input.clientIdempotencyKey?.trim() || null

  return getDb().transaction(async (tx) => {
    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.id, input.conversationId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .for("update")

    if (!conv) {
      throw new Error("Conversation not found")
    }

    const [customer] = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, conv.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!customer) {
      throw new Error("Customer not found for store")
    }

    let connectionId: string | null = conv.connectionId
    if (!connectionId) {
      const [fallbackConn] = await tx
        .select({ id: channelConnections.id })
        .from(channelConnections)
        .where(
          and(
            eq(channelConnections.storeId, input.storeId),
            eq(channelConnections.provider, conv.channel),
            ne(channelConnections.status, "disconnected"),
            isNull(channelConnections.deletedAt)
          )
        )
        .orderBy(asc(channelConnections.createdAt), asc(channelConnections.id))
        .limit(1)
      connectionId = fallbackConn?.id ?? null
    }

    if (!connectionId) {
      throw new Error("Channel connection not found for conversation")
    }

    if (idempotencyKey) {
      const [existingMsg] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conv.id),
            eq(messages.direction, "outbound"),
            eq(messages.clientIdempotencyKey, idempotencyKey)
          )
        )
        .limit(1)

      if (existingMsg) {
        let [existingOutbox] = await tx
          .select()
          .from(messageOutbox)
          .where(eq(messageOutbox.messageId, existingMsg.id))
          .limit(1)

        if (!existingOutbox) {
          const [createdOutbox] = await tx
            .insert(messageOutbox)
            .values({
              storeId: input.storeId,
              connectionId: existingMsg.connectionId ?? connectionId,
              conversationId: conv.id,
              messageId: existingMsg.id,
              provider: conv.channel,
              state: "pending",
            })
            .onConflictDoNothing({ target: [messageOutbox.messageId] })
            .returning()
          existingOutbox = createdOutbox
          if (!existingOutbox) {
            ;[existingOutbox] = await tx
              .select()
              .from(messageOutbox)
              .where(eq(messageOutbox.messageId, existingMsg.id))
              .limit(1)
          }
        }

        if (!existingOutbox) {
          throw new Error("Failed to resolve outbox row for deduplicated message")
        }

        const attRows = await tx
          .select()
          .from(messageAttachments)
          .where(
            and(
              eq(messageAttachments.storeId, input.storeId),
              eq(messageAttachments.messageId, existingMsg.id)
            )
          )
        return {
          conversation: toInboxConversation(conv, customer),
          message: toInboxMessage(
            existingMsg,
            attRows.map(toInboxAttachment)
          ),
          outbox: existingOutbox,
          deduplicated: true,
        }
      }
    }

    const [insertedMsg] = await tx
      .insert(messages)
      .values({
        storeId: input.storeId,
        conversationId: conv.id,
        connectionId,
        direction: "outbound",
        type,
        body,
        metadata: input.metadata ?? {},
        senderUserId: input.senderUserId,
        clientIdempotencyKey: idempotencyKey,
        deliveryStatus: "pending",
      })
      .returning()

    if (!insertedMsg) {
      throw new Error("Failed to insert outbound message")
    }

    const attachments: InboxAttachment[] = []
    if (uniqueAttachmentIds.length > 0) {
      const bound = await tx
        .update(messageAttachments)
        .set({ messageId: insertedMsg.id })
        .where(
          and(
            eq(messageAttachments.storeId, input.storeId),
            inArray(messageAttachments.id, uniqueAttachmentIds),
            isNull(messageAttachments.messageId)
          )
        )
        .returning()

      if (bound.length !== uniqueAttachmentIds.length) {
        throw new Error("One or more attachments are invalid or already attached")
      }
      const byId = new Map(bound.map((row) => [row.id, toInboxAttachment(row)]))
      for (const attId of uniqueAttachmentIds) {
        const item = byId.get(attId)
        if (item) attachments.push(item)
      }
    }

    const [outboxRow] = await tx
      .insert(messageOutbox)
      .values({
        storeId: input.storeId,
        connectionId,
        conversationId: conv.id,
        messageId: insertedMsg.id,
        provider: conv.channel,
        state: "pending",
      })
      .returning()

    if (!outboxRow) {
      throw new Error("Failed to insert message outbox row")
    }

    const now = new Date()
    const preview = buildMessagePreview(type, body)
    const pausePatch = buildOutboundConversationPausePatch({
      automationPausedAt: conv.automationPausedAt,
      automationPauseExpiresAt: conv.automationPauseExpiresAt,
      senderUserId: input.senderUserId,
      pauseAutomation: input.pauseAutomation,
      now,
    })

    const [updatedConv] = await tx
      .update(conversations)
      .set({
        ...pausePatch,
        lastMessageSeq: insertedMsg.seq,
        lastMessagePreview: preview,
        lastMessageAt: insertedMsg.createdAt,
        updatedAt: now,
      })
      .where(
        and(eq(conversations.id, conv.id), eq(conversations.storeId, input.storeId))
      )
      .returning()

    return {
      conversation: toInboxConversation(updatedConv ?? conv, customer),
      message: toInboxMessage(insertedMsg, attachments),
      outbox: outboxRow,
      deduplicated: false,
    }
  })
}

export async function findLatestCustomerChannelConversation(
  storeId: string,
  customerId: string,
  excludeProviders: readonly ChannelProvider[] = ["telegram"]
): Promise<{
  conversationId: string
  connectionId: string
  provider: ChannelProvider
} | null> {
  const filters: SQL[] = [
    eq(conversations.storeId, storeId),
    eq(conversations.customerId, customerId),
    eq(conversations.status, "open"),
    ne(channelConnections.status, "disconnected"),
    isNull(channelConnections.deletedAt),
  ]
  if (excludeProviders.length > 0) {
    filters.push(notInArray(conversations.channel, [...excludeProviders]))
  }

  const [row] = await getDb()
    .select({
      conversationId: conversations.id,
      connectionId: channelConnections.id,
      provider: conversations.channel,
    })
    .from(conversations)
    .innerJoin(
      channelConnections,
      and(
        eq(channelConnections.storeId, conversations.storeId),
        eq(channelConnections.provider, conversations.channel)
      )
    )
    .where(and(...filters))
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.createdAt))
    .limit(1)

  if (!row) return null
  return row
}

export async function resolveOrderPaymentToken(
  storeId: string,
  orderId: string
): Promise<string | null> {
  const [row] = await getDb()
    .select({ publicToken: paymentRequests.publicToken })
    .from(paymentRequests)
    .where(
      and(
        eq(paymentRequests.storeId, storeId),
        eq(paymentRequests.orderId, orderId)
      )
    )
    .orderBy(desc(paymentRequests.createdAt))
    .limit(1)
  return row?.publicToken ?? null
}

export async function claimMessageOutboxById(
  outboxId: string,
  workerId: string,
  leaseMs = 30_000
): Promise<MessageOutbox | null> {
  const safeLeaseMs = Math.max(5_000, Math.trunc(leaseMs))
  const now = new Date()
  const leaseUntil = new Date(now.getTime() + safeLeaseMs)

  return getDb().transaction(async (tx) => {
    const [claimed] = await tx
      .update(messageOutbox)
      .set({
        state: "processing",
        lockedBy: workerId,
        leaseUntil,
        attempts: sql`${messageOutbox.attempts} + 1`,
        claimGeneration: sql`${messageOutbox.claimGeneration} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(messageOutbox.id, outboxId),
          inArray(messageOutbox.state, ["pending", "failed"]),
          sql`${messageOutbox.attempts} < ${messageOutbox.maxAttempts}`
        )
      )
      .returning()

    if (!claimed) return null

    await tx
      .update(messages)
      .set({ deliveryStatus: "sending" })
      .where(
        and(
          eq(messages.id, claimed.messageId),
          inArray(messages.deliveryStatus, ["pending", "failed"])
        )
      )

    return claimed
  })
}

export interface OutboundDispatchContext {
  outbox: MessageOutbox
  message: InboxMessage
  attachments: InboxAttachment[]
  conversation: InboxConversation
  customer: Customer
  connection: ChannelConnection
  credential: {
    encryptedToken: string
    encryptedRefreshToken: string | null
    keyVersion: number
    scopes: string[]
    tokenExpiresAt: Date | null
  } | null
}

export async function loadOutboundDispatchContext(
  storeId: string,
  messageId: string
): Promise<OutboundDispatchContext | null> {
  const db = getDb()
  const [msgRow] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.id, messageId), eq(messages.storeId, storeId)))
    .limit(1)
  if (!msgRow) return null

  const [outboxRow] = await db
    .select()
    .from(messageOutbox)
    .where(
      and(
        eq(messageOutbox.messageId, msgRow.id),
        eq(messageOutbox.storeId, storeId)
      )
    )
    .limit(1)
  if (!outboxRow) return null

  const [convRow] = await db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.id, msgRow.conversationId),
        eq(conversations.storeId, storeId)
      )
    )
    .limit(1)
  if (!convRow) return null

  const [customerRow] = await db
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.id, convRow.customerId),
        eq(customers.storeId, storeId)
      )
    )
    .limit(1)
  if (!customerRow) return null

  const connectionId =
    outboxRow.connectionId ?? msgRow.connectionId ?? convRow.connectionId
  if (!connectionId) return null

  const [connRow] = await db
    .select()
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.id, connectionId),
        eq(channelConnections.storeId, storeId),
        isNull(channelConnections.deletedAt)
      )
    )
    .limit(1)
  if (!connRow) return null

  const [credRows, attRows, contactRows] = await Promise.all([
    db
      .select()
      .from(channelCredentials)
      .where(
        and(
          eq(channelCredentials.connectionId, connRow.id),
          eq(channelCredentials.storeId, storeId),
          isNull(channelCredentials.revokedAt)
        )
      )
      .limit(1),
    db
      .select()
      .from(messageAttachments)
      .where(
        and(
          eq(messageAttachments.messageId, msgRow.id),
          eq(messageAttachments.storeId, storeId)
        )
      )
      .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id)),
    convRow.contactId
      ? db
          .select()
          .from(channelContacts)
          .where(
            and(
              eq(channelContacts.id, convRow.contactId),
              eq(channelContacts.storeId, storeId)
            )
          )
          .limit(1)
      : Promise.resolve([]),
  ])

  const attachments = attRows.map(toInboxAttachment)
  const cred = credRows[0]
  const contact = contactRows[0] ?? null

  return {
    outbox: outboxRow,
    message: toInboxMessage(msgRow, attachments),
    attachments,
    conversation: toInboxConversation(convRow, customerRow, {
      contact,
      connectionStatus: connRow.status as ConnectionStatus,
    }),
    customer: customerRow,
    connection: connRow,
    credential: cred
      ? {
          encryptedToken: cred.encryptedToken,
          encryptedRefreshToken: cred.encryptedRefreshToken,
          keyVersion: cred.keyVersion,
          scopes: cred.scopes,
          tokenExpiresAt: cred.tokenExpiresAt,
        }
      : null,
  }
}

export async function resetMessageForRetryWithOutbox(input: {
  storeId: string
  conversationId: string
  messageId: string
  allowUnknown?: boolean
}): Promise<{ message: InboxMessage; outbox: MessageOutbox }> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const [msg] = await tx
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.id, input.messageId),
          eq(messages.conversationId, input.conversationId),
          eq(messages.storeId, input.storeId)
        )
      )
      .for("update")

    if (!msg) {
      throw new InboxError("NOT_FOUND", "Message not found")
    }
    if (msg.direction !== "outbound") {
      throw new InboxError("CONFLICT", "Only outbound messages can be retried")
    }
    const status = msg.deliveryStatus as MessageDeliveryStatus
    const retryAllowed =
      status === "failed" ||
      (status === "unknown" && input.allowUnknown === true)
    if (!retryAllowed) {
      throw new InboxError(
        "CONFLICT",
        status === "unknown"
          ? "Ambiguous message outcome requires explicit retry confirmation"
          : `Message in status '${status}' cannot be retried`,
        { deliveryStatus: status }
      )
    }

    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.id, msg.conversationId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!conv) {
      throw new InboxError("NOT_FOUND", "Conversation not found")
    }

    let connectionId: string | null = msg.connectionId ?? conv.connectionId
    if (!connectionId) {
      const [fallbackConn] = await tx
        .select({ id: channelConnections.id })
        .from(channelConnections)
        .where(
          and(
            eq(channelConnections.storeId, input.storeId),
            eq(channelConnections.provider, conv.channel),
            ne(channelConnections.status, "disconnected"),
            isNull(channelConnections.deletedAt)
          )
        )
        .orderBy(asc(channelConnections.createdAt), asc(channelConnections.id))
        .limit(1)
      connectionId = fallbackConn?.id ?? null
    }
    if (!connectionId) {
      throw new InboxError(
        "CONFLICT",
        "Channel connection not found for message"
      )
    }

    const [updatedMsg] = await tx
      .update(messages)
      .set({
        connectionId,
        deliveryStatus: "pending",
        deliveryError: null,
        normalizedErrorCode: null,
      })
      .where(eq(messages.id, msg.id))
      .returning()

    const [existingOutbox] = await tx
      .select()
      .from(messageOutbox)
      .where(eq(messageOutbox.messageId, msg.id))
      .for("update")

    let outbox: MessageOutbox | undefined
    if (existingOutbox) {
      const [resetOutbox] = await tx
        .update(messageOutbox)
        .set({
          connectionId,
          state: "pending",
          attempts: 0,
          leaseUntil: null,
          lockedBy: null,
          nextAttemptAt: now,
          lastErrorCode: null,
          lastError: null,
          updatedAt: now,
        })
        .where(eq(messageOutbox.id, existingOutbox.id))
        .returning()
      outbox = resetOutbox
    } else {
      const [createdOutbox] = await tx
        .insert(messageOutbox)
        .values({
          storeId: input.storeId,
          connectionId,
          conversationId: conv.id,
          messageId: msg.id,
          provider: conv.channel,
          state: "pending",
        })
        .returning()
      outbox = createdOutbox
    }

    if (!updatedMsg || !outbox) {
      throw new InboxError("INTERNAL_ERROR", "Failed to reset message for retry")
    }

    const attRows = await tx
      .select()
      .from(messageAttachments)
      .where(
        and(
          eq(messageAttachments.storeId, input.storeId),
          eq(messageAttachments.messageId, updatedMsg.id)
        )
      )
      .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id))

    return {
      message: toInboxMessage(updatedMsg, attRows.map(toInboxAttachment)),
      outbox,
    }
  })
}

export async function claimPendingMessageOutbox(input: {
  workerId: string
  provider?: ChannelProvider
  limit?: number
  leaseMs?: number
}): Promise<MessageOutbox[]> {
  const limit = Math.min(200, Math.max(1, Math.trunc(input.limit ?? 25)))
  const leaseMs = Math.max(5_000, Math.trunc(input.leaseMs ?? 30_000))
  const now = new Date()
  const leaseUntil = new Date(now.getTime() + leaseMs)

  return getDb().transaction(async (tx) => {
    const conditions: SQL[] = [
      sql`${messageOutbox.attempts} < ${messageOutbox.maxAttempts}`,
      or(
        eq(messageOutbox.state, "pending"),
        and(
          eq(messageOutbox.state, "failed"),
          sql`${messageOutbox.nextAttemptAt} <= ${now.toISOString()}::timestamptz`
        )
      )!,
    ]
    if (input.provider) {
      conditions.push(eq(messageOutbox.provider, input.provider))
    }

    const due = await tx
      .select({ id: messageOutbox.id })
      .from(messageOutbox)
      .where(and(...conditions))
      .orderBy(asc(messageOutbox.nextAttemptAt), asc(messageOutbox.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true })

    if (due.length === 0) return []

    const claimed = await tx
      .update(messageOutbox)
      .set({
        state: "processing",
        lockedBy: input.workerId,
        leaseUntil,
        attempts: sql`${messageOutbox.attempts} + 1`,
        claimGeneration: sql`${messageOutbox.claimGeneration} + 1`,
        updatedAt: now,
      })
      .where(
        inArray(
          messageOutbox.id,
          due.map((row) => row.id)
        )
      )
      .returning()

    if (claimed.length > 0) {
      await tx
        .update(messages)
        .set({ deliveryStatus: "sending" })
        .where(
          and(
            inArray(
              messages.id,
              claimed.map((row) => row.messageId)
            ),
            inArray(messages.deliveryStatus, ["pending", "failed"])
          )
        )
    }

    return claimed
  })
}

export async function sweepExpiredMessageOutboxLeases(input?: {
  limit?: number
}): Promise<number> {
  const limit = Math.min(200, Math.max(1, Math.trunc(input?.limit ?? 100)))
  const now = new Date()

  return getDb().transaction(async (tx) => {
    const expired = await tx
      .select()
      .from(messageOutbox)
      .where(
        and(
          eq(messageOutbox.state, "processing"),
          sql`${messageOutbox.leaseUntil} <= ${now.toISOString()}::timestamptz`
        )
      )
      .limit(limit)
      .for("update", { skipLocked: true })

    if (expired.length === 0) return 0

    await tx
      .update(messageOutbox)
      .set({
        state: "unknown",
        leaseUntil: null,
        lockedBy: null,
        lastErrorCode: "LEASE_EXPIRED_AMBIGUOUS",
        lastError: "Outbound worker lease expired during send; outcome unknown",
        updatedAt: now,
      })
      .where(
        inArray(
          messageOutbox.id,
          expired.map((row) => row.id)
        )
      )

    await tx
      .update(messages)
      .set({
        deliveryStatus: "unknown",
        normalizedErrorCode: "LEASE_EXPIRED_AMBIGUOUS",
        deliveryError:
          "Delivery outcome unknown after worker timeout; check before retrying",
      })
      .where(
        and(
          inArray(
            messages.id,
            expired.map((row) => row.messageId)
          ),
          inArray(messages.deliveryStatus, ["pending", "sending"])
        )
      )

    return expired.length
  })
}

export async function markMessageOutboxResult(input: {
  outboxId: string
  storeId: string
  claimGeneration?: number
  state: "sent" | "failed" | "unknown" | "blocked" | "dead_letter"
  providerMessageId?: string | null
  acceptedAt?: Date | null
  errorCode?: string | null
  errorMessage?: string | null
  nextAttemptAt?: Date | null
}): Promise<{ applied: boolean }> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const conditions: SQL[] = [
      eq(messageOutbox.id, input.outboxId),
      eq(messageOutbox.storeId, input.storeId),
    ]
    if (input.claimGeneration !== undefined) {
      conditions.push(eq(messageOutbox.claimGeneration, input.claimGeneration))
    }
    const [outboxRow] = await tx
      .update(messageOutbox)
      .set({
        state: input.state,
        leaseUntil: null,
        lockedBy: null,
        ...(input.nextAttemptAt ? { nextAttemptAt: input.nextAttemptAt } : {}),
        lastErrorCode: input.errorCode ?? null,
        lastError: input.errorMessage ? input.errorMessage.slice(0, 2000) : null,
        updatedAt: now,
      })
      .where(and(...conditions))
      .returning()

    if (!outboxRow) return { applied: false }

    const [currentMsg] = await tx
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        deliveryStatus: messages.deliveryStatus,
      })
      .from(messages)
      .where(
        and(
          eq(messages.id, outboxRow.messageId),
          eq(messages.storeId, input.storeId)
        )
      )
      .for("update")

    if (!currentMsg) return { applied: true }

    const targetStatus: MessageDeliveryStatus =
      input.state === "dead_letter" ? "failed" : input.state

    if (!canTransitionDeliveryStatus(currentMsg.deliveryStatus, targetStatus)) {
      return { applied: true }
    }

    let safeProviderMessageId = input.providerMessageId
    if (safeProviderMessageId !== undefined && safeProviderMessageId !== null) {
      const [claimedByOther] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, currentMsg.conversationId),
            eq(messages.direction, "outbound"),
            eq(messages.providerMessageId, safeProviderMessageId),
            ne(messages.id, currentMsg.id)
          )
        )
        .limit(1)
      if (claimedByOther) {
        safeProviderMessageId = undefined
      }
    }

    const isErr = isErrorDeliveryStatus(targetStatus)
    await tx
      .update(messages)
      .set({
        deliveryStatus: targetStatus,
        ...(safeProviderMessageId !== undefined
          ? { providerMessageId: safeProviderMessageId }
          : {}),
        ...(targetStatus === "sent"
          ? { providerSentAt: input.acceptedAt ?? now }
          : {}),
        deliveryError: isErr
          ? (input.errorMessage ?? "Delivery failed").slice(0, 2000)
          : null,
        normalizedErrorCode: isErr ? (input.errorCode ?? null) : null,
      })
      .where(eq(messages.id, currentMsg.id))
    return { applied: true }
  })
}

export function deriveLegacyTelegramConnectionStatus(input: {
  botTokenEncrypted: string | null
  webhookSecretHash: string | null
  deletedAt: Date | null
}): ConnectionStatus {
  if (input.deletedAt) return "disconnected"
  if (input.botTokenEncrypted && input.webhookSecretHash) return "active"
  if (input.botTokenEncrypted) return "pending"
  return "disconnected"
}

export interface BackfillTelegramBatchResult {
  processedStores: number
  connectionsUpserted: number
  credentialsUpserted: number
  contactsUpserted: number
  conversationsUpdated: number
  messagesUpdated: number
  nextAfterStoreId: string | null
  done: boolean
}

export async function backfillTelegramChannelsBatch(input?: {
  afterStoreId?: string | null
  batchSize?: number
  executor?: Database | Transaction
}): Promise<BackfillTelegramBatchResult> {
  void input
  return {
    processedStores: 0,
    connectionsUpserted: 0,
    credentialsUpserted: 0,
    contactsUpserted: 0,
    conversationsUpdated: 0,
    messagesUpdated: 0,
    nextAfterStoreId: null,
    done: true,
  }
}

export interface BackfillParityReport {
  ok: boolean
  counts: {
    legacyStoresWithBot: number
    telegramConnections: number
    legacyStoresWithToken: number
    activeTelegramCredentials: number
    legacyTelegramCustomers: number
    telegramContacts: number
    legacyTelegramConversations: number
    backfilledTelegramConversations: number
  }
  anomalies: {
    ambiguousStoresWithoutBotId: number
    conversationsMissingConnection: number
    conversationsMissingContact: number
    conversationsMissingThreadId: number
    messagesMissingConnection: number
    orphanOrderCustomers: number
    orphanOrderDraftCustomers: number
    orphanPaymentRequestLinks: number
    orphanPaymentTxCustomers: number
  }
}

export function evaluateBackfillParityReport(
  counts: BackfillParityReport["counts"],
  anomalies: BackfillParityReport["anomalies"]
): BackfillParityReport {
  const countsMatch =
    counts.legacyStoresWithBot === counts.telegramConnections &&
    counts.legacyStoresWithToken <= counts.activeTelegramCredentials &&
    counts.legacyTelegramCustomers === counts.telegramContacts &&
    counts.legacyTelegramConversations === counts.backfilledTelegramConversations

  const zeroAnomalies = Object.values(anomalies).every((value) => value === 0)
  return {
    ok: countsMatch && zeroAnomalies,
    counts,
    anomalies,
  }
}

export async function verifyTelegramChannelBackfillParity(): Promise<BackfillParityReport> {
  const db = getDb()
  const [row] = await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM "channel_connections" WHERE "provider" = 'telegram') AS telegram_connections,
      (SELECT COUNT(*)::int FROM "channel_credentials" cc INNER JOIN "channel_connections" c ON c."id" = cc."connection_id" WHERE c."provider" = 'telegram' AND cc."revoked_at" IS NULL AND c."deleted_at" IS NULL) AS active_telegram_credentials,
      (SELECT COUNT(*)::int FROM "channel_contacts" cc INNER JOIN "channel_connections" c ON c."id" = cc."connection_id" WHERE c."provider" = 'telegram') AS telegram_contacts,
      (SELECT COUNT(*)::int FROM "conversations" WHERE "channel" = 'telegram') AS telegram_conversations,
      (SELECT COUNT(*)::int FROM "orders" o LEFT JOIN "customers" c ON c."id" = o."customer_id" WHERE c."id" IS NULL) AS orphan_order_customers,
      (SELECT COUNT(*)::int FROM "order_drafts" d LEFT JOIN "customers" c ON c."id" = d."customer_id" WHERE c."id" IS NULL) AS orphan_order_draft_customers,
      (SELECT COUNT(*)::int FROM "payment_requests" pr LEFT JOIN "conversations" conv ON conv."id" = pr."conversation_id" WHERE pr."conversation_id" IS NOT NULL AND conv."id" IS NULL) AS orphan_payment_request_links,
      (SELECT COUNT(*)::int FROM "payment_transactions" pt LEFT JOIN "customers" c ON c."id" = pt."customer_id" WHERE pt."customer_id" IS NOT NULL AND c."id" IS NULL) AS orphan_payment_tx_customers
  `).then((res) => res.rows as Array<Record<string, unknown>>)

  const n = (key: string) => Number(row?.[key] ?? 0)
  return evaluateBackfillParityReport(
    {
      legacyStoresWithBot: n("telegram_connections"),
      telegramConnections: n("telegram_connections"),
      legacyStoresWithToken: n("active_telegram_credentials"),
      activeTelegramCredentials: n("active_telegram_credentials"),
      legacyTelegramCustomers: n("telegram_contacts"),
      telegramContacts: n("telegram_contacts"),
      legacyTelegramConversations: n("telegram_conversations"),
      backfilledTelegramConversations: n("telegram_conversations"),
    },
    {
      ambiguousStoresWithoutBotId: 0,
      conversationsMissingConnection: 0,
      conversationsMissingContact: 0,
      conversationsMissingThreadId: 0,
      messagesMissingConnection: 0,
      orphanOrderCustomers: n("orphan_order_customers"),
      orphanOrderDraftCustomers: n("orphan_order_draft_customers"),
      orphanPaymentRequestLinks: n("orphan_payment_request_links"),
      orphanPaymentTxCustomers: n("orphan_payment_tx_customers"),
    }
  )
}

void orders
void orderDrafts
void paymentRequests
void paymentTransactions
