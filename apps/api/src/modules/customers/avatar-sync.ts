import { Api } from "grammy"

import type {
  CustomerSummaryDto,
  InboxConversationItem,
} from "@hangbong/contracts"
import {
  decryptSecret,
  findStoreConversationByChat,
  getActiveTelegramConnection,
} from "@hangbong/db"

import { resolveMediaUrlSync, uploadMedia } from "../../lib/media.js"
import { publishStoreCustomersUpdatedEvent } from "../../lib/order-events.js"
import { redis } from "../../lib/redis.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { updateCustomerAvatar } from "./service.js"

const AVATAR_SYNC_HIT_TTL_SECONDS = 86_400
const AVATAR_SYNC_MISS_TTL_SECONDS = 300
const MAX_LAZY_AVATAR_SYNCS_PER_LIST = 10

export function normalizeStoredAvatarUrl(stored: string): string {
  const idx = stored.indexOf("/media/")
  return idx >= 0 ? `/media/${stored.slice(idx + "/media/".length)}` : stored
}

export function presentInboxConversationAvatar<
  T extends { customer: { avatarUrl: string | null } },
>(conversation: T): T {
  const resolved = resolveMediaUrlSync(conversation.customer.avatarUrl)
  if (resolved === conversation.customer.avatarUrl) return conversation
  return {
    ...conversation,
    customer: {
      ...conversation.customer,
      avatarUrl: resolved,
    },
  }
}

async function resolveTelegramCustomerPhoto(
  api: Api,
  telegramUserId: number
): Promise<{ fileId: string; uniqueId: string } | null> {
  const photos = await api
    .getUserProfilePhotos(telegramUserId, { limit: 1 })
    .catch(() => null)
  const sizes = photos?.photos[0]
  const chosen = sizes?.[1] ?? sizes?.[0]
  if (chosen?.file_id) {
    return { fileId: chosen.file_id, uniqueId: chosen.file_unique_id }
  }
  const chat = await api.getChat(telegramUserId).catch(() => null)
  if (chat && "photo" in chat && chat.photo) {
    if (chat.photo.big_file_id) {
      return {
        fileId: chat.photo.big_file_id,
        uniqueId: chat.photo.big_file_unique_id,
      }
    }
    if (chat.photo.small_file_id) {
      return {
        fileId: chat.photo.small_file_id,
        uniqueId: chat.photo.small_file_unique_id,
      }
    }
  }
  return null
}

async function downloadTelegramPhotoBytes(
  api: Api,
  fileId: string
): Promise<Buffer> {
  const file = await api.getFile(fileId)
  if (!file.file_path) throw new Error("Telegram file path missing")
  const response = await fetch(
    `https://api.telegram.org/file/bot${api.token}/${file.file_path}`,
    { signal: AbortSignal.timeout(15_000) }
  )
  if (!response.ok) throw new Error("Telegram file download failed")
  return Buffer.from(await response.arrayBuffer())
}

async function publishConversationAvatarUpdate(
  storeId: string,
  chatId: number
): Promise<void> {
  const conversation = await findStoreConversationByChat(storeId, chatId).catch(
    () => null
  )
  if (conversation) {
    publishInboxEvent(storeId, {
      type: "inbox.conversation.updated",
      storeId,
      conversation: presentInboxConversationAvatar(conversation),
    })
  }
}

export async function syncTelegramCustomerAvatar(input: {
  api: Api
  storeId: string
  customerId: string
  currentAvatarUrl: string | null
  telegramUserId: number
  chatId?: number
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

    const photo = await resolveTelegramCustomerPhoto(
      input.api,
      input.telegramUserId
    )
    if (!photo) {
      if (input.currentAvatarUrl !== null) {
        await updateCustomerAvatar(input.customerId, null)
        publishStoreCustomersUpdatedEvent(input.storeId, input.customerId)
        await publishConversationAvatarUpdate(
          input.storeId,
          input.chatId ?? input.telegramUserId
        )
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

    const bytes = await downloadTelegramPhotoBytes(input.api, photo.fileId)
    if (bytes.length === 0) return input.currentAvatarUrl
    const stored = await uploadMedia(objectKey, bytes, "image/jpeg")
    const normalized = normalizeStoredAvatarUrl(stored)
    await updateCustomerAvatar(input.customerId, normalized)
    await redis
      .expire(cacheKey, AVATAR_SYNC_HIT_TTL_SECONDS)
      .catch(() => undefined)
    if (normalized !== input.currentAvatarUrl) {
      publishStoreCustomersUpdatedEvent(input.storeId, input.customerId)
      await publishConversationAvatarUpdate(
        input.storeId,
        input.chatId ?? input.telegramUserId
      )
    }
    return normalized
  } catch {
    if (acquired) {
      await redis.del(cacheKey).catch(() => undefined)
    }
    return input.currentAvatarUrl
  }
}

export function triggerMissingTelegramAvatarSyncs(
  storeId: string,
  conversations: readonly InboxConversationItem[]
): void {
  const candidates = conversations
    .filter(
      (conv) =>
        conv.channel === "telegram" &&
        !conv.customer.avatarUrl &&
        conv.customer.telegramUserId !== null &&
        Number.isSafeInteger(conv.customer.telegramUserId)
    )
    .slice(0, MAX_LAZY_AVATAR_SYNCS_PER_LIST)

  if (candidates.length === 0) return

  void (async () => {
    try {
      const active = await getActiveTelegramConnection(storeId)
      if (!active) return
      const token = decryptSecret(active.encryptedToken, active.keyVersion)
      const api = new Api(token)
      const seenCustomerIds = new Set<string>()
      for (const conv of candidates) {
        if (seenCustomerIds.has(conv.customerId)) continue
        seenCustomerIds.add(conv.customerId)
        const tgId = conv.customer.telegramUserId
        if (tgId === null) continue
        const parsedChatId = Number(conv.externalThreadId)
        await syncTelegramCustomerAvatar({
          api,
          storeId,
          customerId: conv.customerId,
          currentAvatarUrl: conv.customer.avatarUrl,
          telegramUserId: tgId,
          chatId: Number.isSafeInteger(parsedChatId) ? parsedChatId : tgId,
        })
      }
    } catch {
      // Best-effort background backfill; never fails inbox reads.
    }
  })()
}

export function triggerMissingCustomerAvatarSyncs(
  storeId: string,
  items: readonly CustomerSummaryDto[]
): void {
  const candidates = items
    .map((item) => {
      if (item.avatarUrl) return null
      const tg = item.channels.find((ch) => ch.provider === "telegram")
      if (!tg) return null
      const tgId = Number(tg.externalUserId)
      if (!Number.isSafeInteger(tgId)) return null
      return {
        customerId: item.id,
        avatarUrl: item.avatarUrl,
        telegramUserId: tgId,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .slice(0, MAX_LAZY_AVATAR_SYNCS_PER_LIST)

  if (candidates.length === 0) return

  void (async () => {
    try {
      const active = await getActiveTelegramConnection(storeId)
      if (!active) return
      const token = decryptSecret(active.encryptedToken, active.keyVersion)
      const api = new Api(token)
      for (const candidate of candidates) {
        await syncTelegramCustomerAvatar({
          api,
          storeId,
          customerId: candidate.customerId,
          currentAvatarUrl: candidate.avatarUrl,
          telegramUserId: candidate.telegramUserId,
          chatId: candidate.telegramUserId,
        })
      }
    } catch {
      // Best-effort background backfill; never fails customer reads.
    }
  })()
}
