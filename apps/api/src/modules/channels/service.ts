import { and, eq, isNull, ne } from "drizzle-orm"

import {
  ERROR_CODES,
  resolveMaxConnectionsPerProvider,
  type ChannelConnectionDto,
  type ChannelContext,
  type ChannelEntitlementSummary,
  type ChannelOutboundJob,
  type ChannelProvider,
  type InboxConversation,
  type MessageKind,
} from "@hangbong/contracts"
import {
  channelConnections,
  computeMessagingWindowState,
  decryptSecret,
  getDb,
  getStoreChannelConnection,
  getStoreChannelConnections,
  syncTelegramBotChannelConnection,
  type ChannelConnection,
  type Store,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { enqueueChannelOutbound } from "../../queues.js"

import { loadStore } from "../stores/service.js"
import { defaultChannelRegistry } from "./registry.js"

const db = getDb()

export async function listStoreChannels(storeId: string): Promise<{
  connections: ChannelConnectionDto[]
  supportedProviders: ChannelProvider[]
  entitlements: ChannelEntitlementSummary
  flags: {
    telegramAdapterEnabled: boolean
    durableInboundEnabled: boolean
    messengerEnabled: boolean
  }
}> {
  const [connections, { entitlement }] = await Promise.all([
    getStoreChannelConnections(storeId),
    loadStore(storeId),
  ])
  const activeCountsByProvider: Record<ChannelProvider, number> = {
    telegram: 0,
    messenger: 0,
    instagram: 0,
    whatsapp: 0,
  }
  for (const connection of connections) {
    activeCountsByProvider[connection.provider] += 1
  }
  return {
    connections,
    supportedProviders: defaultChannelRegistry.listProviders(),
    entitlements: {
      plan: entitlement.plan,
      maxConnectionsPerProvider: resolveMaxConnectionsPerProvider(
        entitlement.plan,
        entitlement.overridesJson
      ),
      activeCountsByProvider,
    },
    flags: {
      telegramAdapterEnabled: env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED,
      durableInboundEnabled: env.OMNICHANNEL_DURABLE_INBOUND_ENABLED,
      messengerEnabled: env.OMNICHANNEL_MESSENGER_ENABLED,
    },
  }
}

export async function resolveTelegramWebhookConnection(
  storeId: string,
  botId?: string | null
): Promise<ChannelConnection | null> {
  const conditions = [
    eq(channelConnections.storeId, storeId),
    eq(channelConnections.provider, "telegram"),
    ne(channelConnections.status, "disconnected"),
    isNull(channelConnections.deletedAt),
  ]
  if (botId) {
    conditions.push(eq(channelConnections.externalAccountId, botId))
  }
  const [row] = await db
    .select()
    .from(channelConnections)
    .where(and(...conditions))
    .limit(1)
  return row ?? null
}

export async function ensureTelegramConnectionForStore(
  store: Store
): Promise<ChannelConnectionDto | null> {
  const existing = await getStoreChannelConnections(store.id, "telegram")
  if (existing.length > 0) {
    return existing[0] ?? null
  }
  if (!store.botTokenEncrypted || !store.botId) {
    return null
  }
  return syncTelegramBotChannelConnection({
    storeId: store.id,
    botId: store.botId,
    botUsername: store.botUsername,
    displayName: store.name,
    botToken: decryptSecret(store.botTokenEncrypted),
    webhookSecretHash: store.webhookSecretHash,
    telegramChannelId: store.telegramChannelId,
  })
}

export async function resolveAuthorizedOutboundConnection(input: {
  store: Store
  conversation: Pick<
    InboxConversation,
    "id" | "channel" | "connectionId" | "externalChatId" | "externalThreadId" | "policyWindowExpiresAt"
  >
  messageKind: MessageKind
  isProductCard?: boolean
}): Promise<{
  connection: ChannelConnectionDto
  context: ChannelContext
  externalThreadId: string
}> {
  const provider = input.conversation.channel
  const adapter = defaultChannelRegistry.get(provider)

  let connection: ChannelConnectionDto | null = null
  if (input.conversation.connectionId) {
    connection = await getStoreChannelConnection(
      input.store.id,
      input.conversation.connectionId
    )
  } else {
    const candidates = await getStoreChannelConnections(input.store.id, provider)
    connection = candidates[0] ?? null
    if (!connection && provider === "telegram") {
      connection = await ensureTelegramConnectionForStore(input.store)
    }
  }

  if (!connection || connection.status === "disconnected") {
    throw new AppError(
      ERROR_CODES.CHANNEL_DISCONNECTED,
      409,
      "Channel connection is disconnected"
    )
  }
  if (connection.status === "reauth_required") {
    throw new AppError(
      ERROR_CODES.CHANNEL_REAUTH_REQUIRED,
      409,
      "Channel connection requires re-authentication"
    )
  }

  const windowState = computeMessagingWindowState(
    provider,
    input.conversation.policyWindowExpiresAt
  )
  if (!windowState.canSend) {
    throw new AppError(
      ERROR_CODES.CHANNEL_WINDOW_CLOSED,
      409,
      windowState.blockReason ?? "Messaging window is closed"
    )
  }

  const context: ChannelContext = {
    storeId: input.store.id,
    connectionId: connection.id,
    provider,
    externalAccountId: connection.externalAccountId,
  }
  const caps = await adapter.capabilities(context)
  if (!caps.supportedMessageKinds.includes(input.messageKind)) {
    throw new AppError(
      ERROR_CODES.CHANNEL_POLICY_BLOCKED,
      400,
      `Message kind '${input.messageKind}' is not supported on ${provider}`
    )
  }
  if (input.isProductCard && !caps.supportsProductCard) {
    throw new AppError(
      ERROR_CODES.CHANNEL_POLICY_BLOCKED,
      400,
      `Product cards are not supported on ${provider}`
    )
  }

  const externalThreadId =
    input.conversation.externalThreadId ??
    (input.conversation.externalChatId !== null
      ? String(input.conversation.externalChatId)
      : null)
  if (!externalThreadId) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Conversation is missing external thread identifier"
    )
  }

  return { connection, context, externalThreadId }
}

export async function safeEnqueueChannelOutbound(
  job: ChannelOutboundJob,
  options?: { retryNonce?: string }
): Promise<void> {
  try {
    await enqueueChannelOutbound(job, options)
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "channel-outbound-enqueue",
        storeId: job.storeId,
        connectionId: job.connectionId,
        outboxId: job.outboxId,
        messageId: job.messageId,
        provider: job.provider,
        message: error instanceof Error ? error.message : "Enqueue failed",
      })
    )
  }
}
