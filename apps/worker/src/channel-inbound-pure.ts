import { randomUUID } from "node:crypto"
import { UnrecoverableError } from "bullmq"
import { GrammyError } from "grammy"
import type { Update, User } from "grammy/types"

import type {
  ChannelContext,
  NormalizedActor,
  NormalizedAttachment,
  NormalizedChannelEvent,
} from "@hangbong/contracts"

function buildActor(from: User | undefined, fallbackId: string): NormalizedActor {
  if (!from) {
    return {
      externalUserId: fallbackId,
      username: null,
      displayName: null,
      firstName: null,
      lastName: null,
      avatarUrl: null,
      locale: null,
    }
  }
  const firstName = from.first_name?.trim() || null
  const lastName = from.last_name?.trim() || null
  const displayName =
    [firstName, lastName].filter((v): v is string => Boolean(v)).join(" ") ||
    null
  return {
    externalUserId: String(from.id),
    username: from.username?.trim() || null,
    displayName,
    firstName,
    lastName,
    avatarUrl: null,
    locale: from.language_code?.trim() || null,
  }
}

export function normalizeTelegramInboundUpdate(
  ctx: ChannelContext,
  payload: unknown,
  now: Date = new Date()
): NormalizedChannelEvent[] {
  if (!payload || typeof payload !== "object") return []
  const update = payload as Partial<Update>
  const updateId =
    typeof update.update_id === "number" ? update.update_id : null
  if (updateId === null) return []

  const receivedAt = now.toISOString()
  const dedupeKey = `tg:upd:${updateId}`
  const msg = update.message ?? update.edited_message
  if (msg) {
    const threadId = String(msg.chat.id)
    const caption =
      "caption" in msg && typeof msg.caption === "string"
        ? msg.caption.trim() || null
        : null
    const hasText = "text" in msg && typeof msg.text === "string"
    const hasPhoto =
      "photo" in msg && Array.isArray(msg.photo) && msg.photo.length > 0
    const largestPhoto = hasPhoto ? msg.photo?.at(-1) : undefined

    const attachments: NormalizedAttachment[] = largestPhoto
      ? [
          {
            kind: "image",
            externalMediaId: largestPhoto.file_id,
            sourceUrl: null,
            mimeType: "image/jpeg",
            byteSize: largestPhoto.file_size ?? null,
            filename: null,
          },
        ]
      : []

    return [
      {
        kind: "message",
        provider: "telegram",
        storeId: ctx.storeId,
        connectionId: ctx.connectionId,
        dedupeKey,
        providerEventAt: new Date(msg.date * 1000).toISOString(),
        receivedAt,
        providerMetadata: {
          updateId,
          chatType: msg.chat.type,
          isEdited: Boolean(update.edited_message),
        },
        externalThreadId: threadId,
        externalMessageId: String(msg.message_id),
        replyToExternalMessageId: msg.reply_to_message
          ? String(msg.reply_to_message.message_id)
          : null,
        actor: buildActor(msg.from, threadId),
        messageKind: hasPhoto ? "image" : hasText ? "text" : "unsupported",
        text: hasText ? (msg.text ?? null) : caption,
        attachments,
      },
    ]
  }

  return [
    {
      kind: "unsupported",
      provider: "telegram",
      storeId: ctx.storeId,
      connectionId: ctx.connectionId,
      dedupeKey,
      providerEventAt: null,
      receivedAt,
      providerMetadata: { updateId },
      externalThreadId: null,
      rawEventType:
        Object.keys(update).find((key) => key !== "update_id") ?? "unknown",
      reason: "Update does not contain a customer inbox message",
    },
  ]
}

export function isPrivateTelegramMessageEvent(
  event: NormalizedChannelEvent
): event is Extract<NormalizedChannelEvent, { kind: "message" }> {
  if (event.kind !== "message") return false
  if (event.messageKind !== "text" && event.messageKind !== "image") {
    return false
  }
  const chatType = event.providerMetadata.chatType
  return chatType === "private"
}

export function computeInboundBackoffSeconds(
  attempts: number,
  rng: () => number = Math.random
): number {
  const baseSec = Math.min(300, 5 * 2 ** Math.max(0, attempts - 1))
  const jitter = 0.75 + 0.5 * Math.min(1, Math.max(0, rng()))
  return Math.max(5, Math.round(baseSec * jitter))
}

export const MAX_INBOUND_PHOTO_BYTES = 10_000_000

export type InboundStoredPhoto = {
  objectKey: string
  mimeType: string
  byteSize: number
  telegramFileId: string
  providerMediaId: string
}

export type TelegramPhotoDownloadDeps = {
  getFile: (fileId: string) => Promise<{ file_path?: string }>
  fetchFile: (filePath: string) => Promise<{
    ok: boolean
    status: number
    arrayBuffer: () => Promise<ArrayBuffer>
  }>
  sniffImage: (bytes: Buffer) => {
    mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"
    ext: "jpg" | "png" | "webp" | "gif"
  } | null
  uploadPrivate: (
    key: string,
    bytes: Buffer,
    contentType: string
  ) => Promise<string>
  maxBytes?: number
  idFactory?: () => string
}

export async function downloadAndValidateTelegramPhoto(
  input: { storeId: string; fileId: string },
  deps: TelegramPhotoDownloadDeps
): Promise<InboundStoredPhoto> {
  let file: { file_path?: string }
  try {
    file = await deps.getFile(input.fileId)
  } catch (error) {
    if (
      error instanceof GrammyError &&
      (error.error_code === 400 || error.error_code === 404)
    ) {
      throw new UnrecoverableError(
        `Telegram file metadata rejected (${error.error_code})`
      )
    }
    throw error
  }

  if (!file.file_path) {
    throw new UnrecoverableError("Telegram file path missing")
  }

  const response = await deps.fetchFile(file.file_path)
  if (!response.ok) {
    if (response.status === 400 || response.status === 404) {
      throw new UnrecoverableError(
        `Telegram file not found (${response.status})`
      )
    }
    throw new Error(`Telegram file download failed (${response.status})`)
  }

  const bytes = Buffer.from(await response.arrayBuffer())
  const maxBytes = deps.maxBytes ?? MAX_INBOUND_PHOTO_BYTES
  if (bytes.length === 0 || bytes.length > maxBytes) {
    throw new UnrecoverableError("Telegram photo exceeds size bounds")
  }

  const sniffed = deps.sniffImage(bytes)
  if (!sniffed) {
    throw new UnrecoverableError(
      "Telegram photo payload is not a supported image"
    )
  }

  const id = (deps.idFactory ?? randomUUID)()
  const objectKey = await deps.uploadPrivate(
    `private/inbox/${input.storeId}/${id}.${sniffed.ext}`,
    bytes,
    sniffed.mimeType
  )
  return {
    objectKey,
    mimeType: sniffed.mimeType,
    byteSize: bytes.length,
    telegramFileId: input.fileId,
    providerMediaId: input.fileId,
  }
}
