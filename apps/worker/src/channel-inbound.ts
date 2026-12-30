import { createHash, randomUUID } from "node:crypto"
import { UnrecoverableError, Worker, type Job } from "bullmq"
import { Api } from "grammy"

import {
  QUEUE_NAMES,
  channelInboundJobSchema,
  type ChannelContext,
  type ChannelInboundJob,
  type ChannelProvider,
} from "@hangbong/contracts"
import {
  applyChannelReceiptWatermark,
  claimInboundEventById,
  claimPendingInboundEvents,
  createChannelCheckoutWithPaymentRequest,
  createOutboundMessageWithOutbox,
  decryptSecret,
  getChannelConnectionWithCredential,
  getDb,
  listActiveStoreCategories,
  listCustomerChannelOrders,
  markInboundEventFailedOrQuarantined,
  markInboundEventProcessed,
  priceChannelCart,
  quarantineExpiredInboundEvents,
  recordChannelEchoMessage,
  recordChannelInboundMessage,
  recordInboundMessage,
  searchPublicCatalogItems,
  setCustomerAvatarUrl,
  upsertChannelContact,
  type InboundEvent,
} from "@hangbong/db"

import {
  computeInboundBackoffSeconds,
  downloadAndValidateTelegramPhoto,
  isPrivateTelegramMessageEvent,
  normalizeTelegramInboundUpdate,
  type InboundStoredPhoto,
} from "./channel-inbound-pure.js"
import {
  createRedisCommerceSessionDriver,
  type RedisLikeForCas,
} from "./commerce-session-store.js"
import { env } from "./env.js"
import {
  sniffImageMimeType,
  uploadPrivateMedia,
  uploadPublicMedia,
} from "./media.js"
import {
  downloadAndStoreMetaAudio,
  downloadAndStoreMetaImage,
  fetchSafeMetaImage,
} from "./media-fetch.js"
import {
  fetchMetaCustomerProfile,
  fetchMetaMessageById,
} from "./meta-graph-inbound.js"
import { normalizeMessengerInboundPayload } from "./messenger-inbound-pure.js"
import { channelInboundQueue, channelOutboundQueue } from "./queues.js"
import { publishWorkerInboxFrame } from "./realtime-publish.js"
import { bullConnection, redis } from "./redis.js"
import { redactOutboundSecrets } from "./telegram-outbound-pure.js"

const INBOUND_RECOVERY_JOB_NAME = "inbound-recovery"
const AVATAR_SYNC_HIT_TTL_SECONDS = 86_400
const AVATAR_SYNC_MISS_TTL_SECONDS = 300
const META_PROFILE_CACHE_MISS_SENTINEL = "__miss__"

async function syncTelegramCustomerAvatarInWorker(input: {
  storeId: string
  customerId: string
  currentAvatarUrl: string | null
  telegramUserId: number
  token: string
}): Promise<string | null> {
  const cacheKey = `custavatar:${input.storeId}:${input.telegramUserId}`
  let acquired = false
  try {
    const lock = await redis.set(
      cacheKey,
      "1",
      "EX",
      AVATAR_SYNC_MISS_TTL_SECONDS,
      "NX"
    )
    if (!lock) return input.currentAvatarUrl
    acquired = true

    const api = new Api(input.token)
    let photo: { fileId: string; uniqueId: string } | null = null
    const photos = await api
      .getUserProfilePhotos(input.telegramUserId, { limit: 1 })
      .catch(() => null)
    const sizes = photos?.photos[0]
    const chosen = sizes?.[1] ?? sizes?.[0]
    if (chosen?.file_id) {
      photo = { fileId: chosen.file_id, uniqueId: chosen.file_unique_id }
    } else {
      const chat = await api.getChat(input.telegramUserId).catch(() => null)
      if (chat && "photo" in chat && chat.photo) {
        if (chat.photo.big_file_id) {
          photo = {
            fileId: chat.photo.big_file_id,
            uniqueId: chat.photo.big_file_unique_id,
          }
        } else if (chat.photo.small_file_id) {
          photo = {
            fileId: chat.photo.small_file_id,
            uniqueId: chat.photo.small_file_unique_id,
          }
        }
      }
    }

    if (!photo) {
      if (input.currentAvatarUrl !== null) {
        await setCustomerAvatarUrl(input.storeId, input.customerId, null)
      }
      return null
    }

    const safeTag =
      photo.uniqueId.replace(/[^A-Za-z0-9_-]/g, "") || String(Date.now())
    const objectKey = `stores/${input.storeId}/customers/${input.telegramUserId}-${safeTag}.jpg`
    if (input.currentAvatarUrl?.includes(objectKey)) {
      await redis
        .expire(cacheKey, AVATAR_SYNC_HIT_TTL_SECONDS)
        .catch(() => undefined)
      return input.currentAvatarUrl
    }

    const file = await api.getFile(photo.fileId)
    if (!file.file_path) return input.currentAvatarUrl
    const response = await fetch(
      `https://api.telegram.org/file/bot${input.token}/${file.file_path}`,
      { signal: AbortSignal.timeout(15_000) }
    )
    if (!response.ok) return input.currentAvatarUrl
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length === 0) return input.currentAvatarUrl
    const storedUrl = await uploadPublicMedia(objectKey, bytes, "image/jpeg")
    await setCustomerAvatarUrl(input.storeId, input.customerId, storedUrl)
    await redis
      .expire(cacheKey, AVATAR_SYNC_HIT_TTL_SECONDS)
      .catch(() => undefined)
    return storedUrl
  } catch {
    if (acquired) {
      await redis.del(cacheKey).catch(() => undefined)
    }
    return input.currentAvatarUrl
  }
}

async function downloadAndStoreTelegramPhoto(input: {
  storeId: string
  token: string
  fileId: string
}): Promise<InboundStoredPhoto> {
  const api = new Api(input.token)
  return downloadAndValidateTelegramPhoto(
    { storeId: input.storeId, fileId: input.fileId },
    {
      getFile: (fileId) => api.getFile(fileId),
      fetchFile: (filePath) =>
        fetch(`https://api.telegram.org/file/bot${input.token}/${filePath}`, {
          signal: AbortSignal.timeout(15_000),
        }),
      sniffImage: sniffImageMimeType,
      uploadPrivate: uploadPrivateMedia,
    }
  )
}

import {
  processNormalizedMessengerEvents,
  type MessengerInboundDeps,
  type ResolvedWorkerMetaActor,
} from "./messenger-inbound-processor.js"

async function resolveMetaCustomerProfileInWorker(input: {
  storeId: string
  provider: "messenger" | "instagram"
  externalUserId: string
  pageId: string
  accessToken: string
}): Promise<ResolvedWorkerMetaActor | null> {
  const safeUserId = input.externalUserId.trim()
  if (!safeUserId) return null

  const cacheKey = `metaprofile:${input.storeId}:${input.provider}:${safeUserId}`
  try {
    const cached = await redis.get(cacheKey).catch(() => null)
    if (cached === META_PROFILE_CACHE_MISS_SENTINEL) return null
    if (cached) {
      return JSON.parse(cached) as ResolvedWorkerMetaActor
    }
  } catch {
    // Cache read error: fall through to Graph API lookup.
  }

  const profile = await fetchMetaCustomerProfile({
    provider: input.provider,
    externalUserId: safeUserId,
    pageId: input.pageId,
    accessToken: input.accessToken,
    graphVersion: env.META_GRAPH_API_VERSION,
  }).catch(() => null)

  if (!profile) {
    await redis
      .set(
        cacheKey,
        META_PROFILE_CACHE_MISS_SENTINEL,
        "EX",
        AVATAR_SYNC_MISS_TTL_SECONDS
      )
      .catch(() => undefined)
    return null
  }

  let storedAvatarUrl: string | null = null
  if (profile.profilePicUrl) {
    try {
      const fetched = await fetchSafeMetaImage(profile.profilePicUrl)
      const safeTag =
        safeUserId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "user"
      const hash = createHash("sha256")
        .update(fetched.bytes)
        .digest("hex")
        .slice(0, 16)
      const objectKey = `stores/${input.storeId}/customers/${input.provider}-${safeTag}-${hash}.${fetched.ext}`
      storedAvatarUrl = await uploadPublicMedia(
        objectKey,
        fetched.bytes,
        fetched.mimeType
      )
    } catch {
      storedAvatarUrl = null
    }
  }

  const resolved: ResolvedWorkerMetaActor = {
    displayName: profile.displayName,
    firstName: profile.firstName,
    lastName: profile.lastName,
    username: profile.username,
    avatarUrl: storedAvatarUrl,
    locale: profile.locale,
  }

  const hasNameOrAvatar = Boolean(
    resolved.displayName ||
      resolved.firstName ||
      resolved.lastName ||
      resolved.username ||
      resolved.avatarUrl
  )
  await redis
    .set(
      cacheKey,
      hasNameOrAvatar
        ? JSON.stringify(resolved)
        : META_PROFILE_CACHE_MISS_SENTINEL,
      "EX",
      hasNameOrAvatar ? AVATAR_SYNC_HIT_TTL_SECONDS : AVATAR_SYNC_MISS_TTL_SECONDS
    )
    .catch(() => undefined)

  return hasNameOrAvatar ? resolved : null
}

const DEFAULT_MESSENGER_INBOUND_DEPS: MessengerInboundDeps = {
  downloadImage: downloadAndStoreMetaImage,
  downloadAudio: downloadAndStoreMetaAudio,
  recordInbound: recordChannelInboundMessage,
  recordEcho: recordChannelEchoMessage,
  applyReceipt: applyChannelReceiptWatermark,
  markProcessed: markInboundEventProcessed,
  publishFrame: publishWorkerInboxFrame,
  commerceDeps: {
    isEnabled: () => env.MESSENGER_COMMERCE_ENABLED,
    searchCatalog: searchPublicCatalogItems,
    listCategories: listActiveStoreCategories,
    priceCart: priceChannelCart,
    createCheckout: createChannelCheckoutWithPaymentRequest,
    listCustomerOrders: listCustomerChannelOrders,
    sessionDriver: createRedisCommerceSessionDriver(
      redis as unknown as RedisLikeForCas
    ),
    createReply: createOutboundMessageWithOutbox,
    enqueueOutbound: async (job) => {
      await channelOutboundQueue.add("send", job, {
        jobId: `outbox:${job.outboxId}`,
      })
    },
    publishFrame: publishWorkerInboxFrame,
    storefrontBaseUrl: env.MINI_APP_BASE_URL,
  },
}

export async function processClaimedMessengerInboundEvent(
  inboundEvent: InboundEvent,
  ctx: ChannelContext,
  deps: MessengerInboundDeps = DEFAULT_MESSENGER_INBOUND_DEPS
): Promise<{ processed: boolean; insertedMessages: number }> {
  const normalized = normalizeMessengerInboundPayload(
    ctx,
    inboundEvent.payloadJson,
    inboundEvent.dedupeKey
  )
  return processNormalizedMessengerEvents(
    inboundEvent.id,
    normalized,
    deps,
    inboundEvent.claimGeneration
  )
}

async function processClaimedInboundEvent(
  inboundEvent: InboundEvent
): Promise<{ processed: boolean; insertedMessages: number }> {
  if (
    inboundEvent.provider !== "telegram" &&
    !(inboundEvent.provider === "messenger" && env.OMNICHANNEL_MESSENGER_ENABLED) &&
    !(inboundEvent.provider === "instagram" && env.OMNICHANNEL_INSTAGRAM_ENABLED)
  ) {
    throw new UnrecoverableError(
      `CHANNEL_UNSUPPORTED: provider '${inboundEvent.provider}' is not enabled`
    )
  }

  const connWithCred = await getChannelConnectionWithCredential(
    inboundEvent.storeId,
    inboundEvent.connectionId
  )
  if (!connWithCred) {
    throw new UnrecoverableError("Channel connection or credential missing")
  }

  const accessToken = decryptSecret(
    connWithCred.encryptedToken,
    connWithCred.keyVersion
  )

  const ctx: ChannelContext = {
    storeId: inboundEvent.storeId,
    connectionId: inboundEvent.connectionId,
    provider: inboundEvent.provider as ChannelProvider,
    externalAccountId: connWithCred.connection.externalAccountId,
  }

  if (
    inboundEvent.provider === "messenger" ||
    inboundEvent.provider === "instagram"
  ) {
    const metadata = connWithCred.connection.metadataJson as
      | Record<string, unknown>
      | undefined
    const linkedPageId =
      inboundEvent.provider === "instagram" &&
      typeof metadata?.linkedPageId === "string" &&
      metadata.linkedPageId
        ? metadata.linkedPageId
        : connWithCred.connection.externalAccountId
    return processClaimedMessengerInboundEvent(inboundEvent, ctx, {
      ...DEFAULT_MESSENGER_INBOUND_DEPS,
      resolveProfile: ({ storeId, provider, externalUserId }) =>
        resolveMetaCustomerProfileInWorker({
          storeId,
          provider,
          externalUserId,
          pageId: linkedPageId,
          accessToken,
        }),
      hydrateMessage: ({ provider, messageId }) =>
        fetchMetaMessageById({
          provider,
          messageId,
          pageId: linkedPageId,
          accessToken,
          graphVersion: env.META_GRAPH_API_VERSION,
        }),
      commentDeps: {
        accessToken,
        pageId: connWithCred.connection.externalAccountId,
        dmPageId: linkedPageId,
      },
    })
  }

  const normalized = normalizeTelegramInboundUpdate(
    ctx,
    inboundEvent.payloadJson
  )

  let insertedMessages = 0
  for (const event of normalized) {
    if (!isPrivateTelegramMessageEvent(event)) {
      continue
    }

    const { customer, contact } = await upsertChannelContact({
      storeId: event.storeId,
      connectionId: event.connectionId,
      provider: "telegram",
      externalUserId: event.actor.externalUserId,
      username: event.actor.username,
      displayName: event.actor.displayName,
      firstName: event.actor.firstName,
      lastName: event.actor.lastName,
      locale: event.actor.locale,
    })

    const tgUserId = Number(event.actor.externalUserId)
    const syncedAvatarUrl = Number.isSafeInteger(tgUserId)
      ? await syncTelegramCustomerAvatarInWorker({
          storeId: event.storeId,
          customerId: customer.id,
          currentAvatarUrl: customer.avatarUrl,
          telegramUserId: tgUserId,
          token: accessToken,
        })
      : customer.avatarUrl

    let attachment:
      | {
          objectKey: string
          mimeType: string
          byteSize: number
          telegramFileId?: string | null
          providerMediaId?: string | null
        }
      | undefined

    const firstAtt = event.attachments[0]
    if (event.messageKind === "image" && firstAtt?.externalMediaId) {
      attachment = await downloadAndStoreTelegramPhoto({
        storeId: event.storeId,
        token: accessToken,
        fileId: firstAtt.externalMediaId,
      })
    }

    const numericChatId = Number(event.externalThreadId)
    const recorded = await recordInboundMessage({
      storeId: event.storeId,
      customerId: customer.id,
      channel: "telegram",
      externalChatId: Number.isSafeInteger(numericChatId)
        ? numericChatId
        : null,
      connectionId: event.connectionId,
      contactId: contact.id,
      externalThreadId: event.externalThreadId,
      type: event.messageKind === "image" ? "image" : "text",
      body: event.text,
      providerMessageId: event.externalMessageId,
      providerSentAt: event.providerEventAt
        ? new Date(event.providerEventAt)
        : null,
      ...(attachment ? { attachment } : {}),
    })

    const emittedConversation =
      syncedAvatarUrl !== recorded.conversation.customer.avatarUrl
        ? {
            ...recorded.conversation,
            customer: {
              ...recorded.conversation.customer,
              avatarUrl: syncedAvatarUrl,
            },
          }
        : recorded.conversation

    if (recorded.inserted) {
      insertedMessages += 1
      await publishWorkerInboxFrame(event.storeId, {
        type: "inbox.message.created",
        storeId: event.storeId,
        conversationId: emittedConversation.id,
        message: recorded.message,
      }).catch(() => {})
      await publishWorkerInboxFrame(event.storeId, {
        type: "inbox.conversation.updated",
        storeId: event.storeId,
        conversation: emittedConversation,
      }).catch(() => {})
    } else if (syncedAvatarUrl !== recorded.conversation.customer.avatarUrl) {
      await publishWorkerInboxFrame(event.storeId, {
        type: "inbox.conversation.updated",
        storeId: event.storeId,
        conversation: emittedConversation,
      }).catch(() => {})
    }
  }

  await markInboundEventProcessed(inboundEvent.id, inboundEvent.claimGeneration)
  return { processed: true, insertedMessages }
}

async function runInboundEventWithErrorHandling(
  inboundEvent: InboundEvent
): Promise<{ processed: boolean; insertedMessages: number }> {
  try {
    return await processClaimedInboundEvent(inboundEvent)
  } catch (error) {
    const safeMsg = redactOutboundSecrets(
      error instanceof Error ? error.message : "Inbound processing failed"
    ).slice(0, 500)
    if (error instanceof UnrecoverableError) {
      await markInboundEventFailedOrQuarantined({
        eventId: inboundEvent.id,
        claimGeneration: inboundEvent.claimGeneration,
        errorMessage: safeMsg,
        maxAttempts: 1,
      }).catch(() => {})
      throw error
    }
    const status = await markInboundEventFailedOrQuarantined({
      eventId: inboundEvent.id,
      claimGeneration: inboundEvent.claimGeneration,
      errorMessage: safeMsg,
      maxAttempts: 8,
      backoffSeconds: computeInboundBackoffSeconds(inboundEvent.attempts),
    }).catch(() => "failed" as const)
    if (status === "quarantined") {
      throw new UnrecoverableError(safeMsg)
    }
    throw new Error(safeMsg)
  }
}

export async function runChannelInboundRecoverySweep(
  workerId: string
): Promise<{
  quarantined: number
  requeued: number
  reclaimedExpired: number
}> {
  const quarantined = await quarantineExpiredInboundEvents({
    maxAttempts: 8,
    limit: 100,
  })

  let reclaimedExpired = 0
  const expiredClaimed = await claimPendingInboundEvents({
    workerId,
    limit: 25,
    leaseMs: env.CHANNEL_LEASE_MS,
    maxAttempts: 8,
  })
  for (const item of expiredClaimed) {
    await runInboundEventWithErrorHandling(item).catch(() => {})
    reclaimedExpired += 1
  }

  const pool = getDb().$client
  const now = new Date()
  const stalePendingCutoff = new Date(now.getTime() - 5_000)

  const dueRes = await pool.query<{
    id: string
    store_id: string
    connection_id: string
    provider: string
    attempts: number
  }>(
    `SELECT id, store_id, connection_id, provider, attempts
     FROM inbound_events
     WHERE attempts < 8
       AND (
         (status = 'pending' AND created_at <= $1)
         OR (status = 'failed' AND next_attempt_at <= $2 AND lease_until IS NULL)
       )
     ORDER BY next_attempt_at ASC, created_at ASC
     LIMIT 100`,
    [stalePendingCutoff, now]
  )

  let requeued = 0
  for (const row of dueRes.rows) {
    await channelInboundQueue
      .add(
        "inbound",
        {
          inboundEventId: row.id,
          storeId: row.store_id,
          connectionId: row.connection_id,
          provider: row.provider as ChannelProvider,
        },
        { jobId: `inbound:${row.id}:r${row.attempts}` }
      )
      .then(() => {
        requeued += 1
      })
      .catch(() => {})
  }

  return { quarantined, requeued, reclaimedExpired }
}

export async function scheduleChannelInboundRecovery(): Promise<void> {
  await channelInboundQueue.upsertJobScheduler(
    "channel-inbound-recovery",
    { every: 20_000 },
    {
      name: INBOUND_RECOVERY_JOB_NAME,
      data: {} as unknown as ChannelInboundJob,
    }
  )
}

export function startChannelInboundWorker(): Worker<ChannelInboundJob> {
  const workerId = `channel-inbound:${process.pid}:${randomUUID().slice(0, 8)}`

  return new Worker<ChannelInboundJob>(
    QUEUE_NAMES.channelInbound,
    async (job: Job<ChannelInboundJob>) => {
      if (job.name === INBOUND_RECOVERY_JOB_NAME) {
        return runChannelInboundRecoverySweep(workerId)
      }

      const data = channelInboundJobSchema.parse(job.data)
      const claimed = await claimInboundEventById(
        data.inboundEventId,
        workerId,
        env.CHANNEL_LEASE_MS,
        8
      )
      if (!claimed) {
        return { skipped: true }
      }
      return runInboundEventWithErrorHandling(claimed)
    },
    {
      connection: bullConnection(),
      concurrency: env.INBOUND_DISPATCH_CONCURRENCY,
    }
  )
}

export function logChannelInboundFailure(
  job: Job<ChannelInboundJob> | undefined,
  error: Error
): void {
  console.error(
    JSON.stringify({
      scope: "channel-inbound",
      jobId: job?.id ?? null,
      storeId: job?.data?.storeId ?? null,
      inboundEventId: job?.data?.inboundEventId ?? null,
      name: error.name,
      message: redactOutboundSecrets(error.message),
    })
  )
}
