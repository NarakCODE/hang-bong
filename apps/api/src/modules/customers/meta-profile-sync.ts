import { createHash, randomUUID } from "node:crypto"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

import type {
  InboxConversationItem,
  InboxMessage,
  MessageType,
} from "@hangbong/contracts"
import {
  decryptSecret,
  getChannelConnectionWithCredential,
  hydrateInboxMessageContent,
  syncChannelContactProfile,
} from "@hangbong/db"

import { env } from "../../env.js"
import { uploadMedia, uploadPrivateMedia } from "../../lib/media.js"
import { publishStoreCustomersUpdatedEvent } from "../../lib/order-events.js"
import { redis } from "../../lib/redis.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import {
  normalizeStoredAvatarUrl,
  presentInboxConversationAvatar,
} from "./avatar-sync.js"

const META_PROFILE_SYNC_HIT_TTL_SECONDS = 86_400
const META_PROFILE_SYNC_MISS_TTL_SECONDS = 300
const META_HYDRATION_LOCK_TTL_SECONDS = 600
const MAX_LAZY_META_PROFILE_SYNCS = 10
const MAX_LAZY_META_MESSAGE_HYDRATIONS = 10
const MAX_HYDRATED_ATTACHMENTS_PER_MESSAGE = 5
const META_GRAPH_TIMEOUT_MS = 8_000
const META_MEDIA_TIMEOUT_MS = 15_000
const META_IMAGE_MAX_BYTES = 10_000_000
const META_AUDIO_MAX_BYTES = 25_000_000
const META_MEDIA_MAX_REDIRECTS = 3

const ALLOWED_META_EXACT_HOSTS = new Set([
  "lookaside.fbsbx.com",
  "graph.facebook.com",
])
const ALLOWED_META_SUFFIXES = [
  ".fbcdn.net",
  ".fbsbx.com",
  ".cdninstagram.com",
]

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value)
  }
  return null
}

function splitDisplayName(rawName: string | null | undefined): {
  displayName: string | null
  firstName: string | null
  lastName: string | null
} {
  const cleaned = rawName?.trim().replace(/\s+/g, " ") ?? ""
  if (!cleaned) return { displayName: null, firstName: null, lastName: null }
  const spaceIdx = cleaned.indexOf(" ")
  if (spaceIdx === -1) {
    return { displayName: cleaned, firstName: cleaned, lastName: null }
  }
  return {
    displayName: cleaned,
    firstName: cleaned.slice(0, spaceIdx).trim() || null,
    lastName: cleaned.slice(spaceIdx + 1).trim() || null,
  }
}

function isAllowedMetaMediaUrl(rawUrl: string): URL | null {
  let url: URL
  try {
    url = new URL(rawUrl.trim())
  } catch {
    return null
  }
  if (url.protocol !== "https:") return null
  if (url.username || url.password) return null
  if (url.port && url.port !== "443") return null

  const host = url.hostname.toLowerCase().replace(/\.$/, "")
  if (!host || isIP(host) !== 0) return null
  if (ALLOWED_META_EXACT_HOSTS.has(host)) return url
  if (
    ALLOWED_META_SUFFIXES.some(
      (suffix) => host.endsWith(suffix) && host.length > suffix.length
    )
  ) {
    return url
  }
  return null
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".")
  if (parts.length !== 4) return true
  const octets = parts.map((p) => Number(p))
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b, c] = octets as [number, number, number, number]
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && c === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  return false
}

function isBlockedIpAddress(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase()
  const zoneIdx = trimmed.indexOf("%")
  const clean = zoneIdx >= 0 ? trimmed.slice(0, zoneIdx) : trimmed
  const kind = isIP(clean)
  if (kind === 4) return isBlockedIpv4(clean)
  if (kind !== 6) return true
  if (clean === "::" || clean === "::1") return true
  if (clean.startsWith("::ffff:")) {
    const rest = clean.slice("::ffff:".length)
    if (isIP(rest) === 4) return isBlockedIpv4(rest)
    return true
  }
  if (clean.startsWith("fc") || clean.startsWith("fd")) return true
  if (/^fe[89ab][0-9a-f]:/i.test(clean) || /^fe[89ab][0-9a-f]$/i.test(clean)) {
    return true
  }
  if (clean.startsWith("ff")) return true
  return false
}

function sniffImageBytes(bytes: Buffer): { mimeType: string; ext: string } | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" }
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { mimeType: "image/png", ext: "png" }
  }
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", ext: "webp" }
  }
  const gif = bytes.subarray(0, 6).toString("ascii")
  if (gif === "GIF87a" || gif === "GIF89a") {
    return { mimeType: "image/gif", ext: "gif" }
  }
  return null
}

function sniffAudioBytes(bytes: Buffer): { mimeType: string; ext: string } | null {
  if (bytes.length < 12) return null
  const head4 = bytes.subarray(0, 4).toString("ascii")
  if (head4 === "OggS") return { mimeType: "audio/ogg", ext: "ogg" }
  if (head4 === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WAVE") {
    return { mimeType: "audio/wav", ext: "wav" }
  }
  if (head4 === "fLaC") return { mimeType: "audio/flac", ext: "flac" }
  if (bytes.subarray(0, 6).toString("ascii") === "#!AMR\n") {
    return { mimeType: "audio/amr", ext: "amr" }
  }
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return { mimeType: "audio/webm", ext: "webm" }
  }
  if (bytes.subarray(4, 8).toString("ascii") === "ftyp") {
    return { mimeType: "audio/mp4", ext: "m4a" }
  }
  if (bytes.subarray(0, 3).toString("ascii") === "ID3") {
    return { mimeType: "audio/mpeg", ext: "mp3" }
  }
  if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0) {
    const layer = (bytes[1]! >> 1) & 0x03
    if (layer === 0) return { mimeType: "audio/aac", ext: "aac" }
    return { mimeType: "audio/mpeg", ext: "mp3" }
  }
  return null
}

async function fetchSafeMetaBytes(
  rawUrl: string,
  maxBytes: number
): Promise<Buffer | null> {
  let currentUrl = rawUrl
  let response: Response | null = null

  for (let hop = 0; hop <= META_MEDIA_MAX_REDIRECTS; hop += 1) {
    const parsed = isAllowedMetaMediaUrl(currentUrl)
    if (!parsed) return null

    const resolved = await lookup(parsed.hostname, { all: true }).catch(() => [])
    if (
      resolved.length === 0 ||
      resolved.some((entry) => isBlockedIpAddress(entry.address))
    ) {
      return null
    }

    const res = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(META_MEDIA_TIMEOUT_MS),
    }).catch(() => null)
    if (!res) return null

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location")
      if (!location || hop === META_MEDIA_MAX_REDIRECTS) return null
      currentUrl = new URL(location, parsed).toString()
      continue
    }

    if (!res.ok) return null
    response = res
    break
  }

  if (!response) return null
  const contentLength = response.headers.get("content-length")
  if (contentLength) {
    const declared = Number(contentLength)
    if (Number.isFinite(declared) && declared > maxBytes) return null
  }
  if (!response.body) {
    const buf = Buffer.from(await response.arrayBuffer())
    return buf.length > 0 && buf.length <= maxBytes ? buf : null
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  if (total === 0) return null
  return Buffer.concat(chunks, total)
}

async function fetchMetaGraphJson(
  url: string,
  accessToken: string
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(META_GRAPH_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as unknown
    const rec = asRecord(body)
    if (!rec || rec.error) return null
    return rec
  } catch {
    return null
  }
}

async function fetchMetaProfileFromGraph(input: {
  provider: "messenger" | "instagram"
  externalUserId: string
  pageId: string
  accessToken: string
}): Promise<{
  displayName: string | null
  firstName: string | null
  lastName: string | null
  username: string | null
  profilePicUrl: string | null
  locale: string | null
} | null> {
  const ver = env.META_GRAPH_API_VERSION
  const encodedUser = encodeURIComponent(input.externalUserId)
  const primaryFields =
    input.provider === "instagram"
      ? "name,username,profile_pic"
      : "first_name,last_name,name,profile_pic,locale"
  const fallbackFields =
    input.provider === "instagram" ? "name,username" : "first_name,last_name,name"

  const direct =
    (await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodedUser}?fields=${primaryFields}`,
      input.accessToken
    )) ??
    (await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodedUser}?fields=${fallbackFields}`,
      input.accessToken
    ))

  let firstName = asNonEmptyString(direct?.first_name)
  let lastName = asNonEmptyString(direct?.last_name)
  let displayName = asNonEmptyString(direct?.name)
  let username = asNonEmptyString(direct?.username)
  const profilePicUrl = asNonEmptyString(direct?.profile_pic)
  const locale = asNonEmptyString(direct?.locale)

  if (!firstName && !lastName && displayName) {
    const split = splitDisplayName(displayName)
    firstName = split.firstName
    lastName = split.lastName
    displayName = split.displayName
  } else if (!displayName && (firstName || lastName)) {
    displayName = [firstName, lastName].filter(Boolean).join(" ").trim() || null
  }

  if (!displayName && !firstName && !username && input.pageId) {
    const platform = input.provider === "instagram" ? "instagram" : "messenger"
    const convData = await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodeURIComponent(input.pageId)}/conversations` +
        `?platform=${platform}&user_id=${encodedUser}&fields=participants&limit=1`,
      input.accessToken
    )
    const convs = Array.isArray(convData?.data) ? convData.data : []
    for (const rawConv of convs) {
      const participants = asRecord(asRecord(rawConv)?.participants)
      const list = Array.isArray(participants?.data) ? participants.data : []
      const match = list
        .map((entry) => asRecord(entry))
        .find((entry) => entry && asNonEmptyString(entry.id) === input.externalUserId)
      if (match) {
        const name = asNonEmptyString(match.name)
        const uname = asNonEmptyString(match.username)
        if (name) {
          const split = splitDisplayName(name)
          displayName = split.displayName
          firstName = split.firstName
          lastName = split.lastName
        }
        if (uname) username = uname
        break
      }
    }
  }

  if (!displayName && !firstName && !lastName && !username && !profilePicUrl) {
    return null
  }
  return { displayName, firstName, lastName, username, profilePicUrl, locale }
}

/**
 * Lazily backfills missing Facebook Messenger / Instagram customer names and
 * avatars for conversations opened or listed in Inbox.
 */
export function triggerMissingMetaProfileSyncs(
  storeId: string,
  conversations: readonly InboxConversationItem[]
): void {
  const candidates = conversations
    .filter((conv) => {
      if (conv.channel !== "messenger" && conv.channel !== "instagram") {
        return false
      }
      if (!conv.connectionId) return false
      const externalUserId =
        conv.customer.externalUserId?.trim() || conv.externalThreadId.trim()
      if (!externalUserId) return false
      const missingName =
        !conv.customer.firstName?.trim() && !conv.customer.lastName?.trim()
      const missingAvatar = !conv.customer.avatarUrl
      return missingName || missingAvatar
    })
    .slice(0, MAX_LAZY_META_PROFILE_SYNCS)

  if (candidates.length === 0) return

  void (async () => {
    try {
      const credsByConnection = new Map<
        string,
        { accessToken: string; pageId: string } | null
      >()
      const seenKeys = new Set<string>()

      for (const conv of candidates) {
        const provider = conv.channel as "messenger" | "instagram"
        const connectionId = conv.connectionId
        if (!connectionId) continue
        const externalUserId =
          conv.customer.externalUserId?.trim() || conv.externalThreadId.trim()
        if (!externalUserId) continue

        const dedupeKey = `${connectionId}:${externalUserId}`
        if (seenKeys.has(dedupeKey)) continue
        seenKeys.add(dedupeKey)

        const cacheKey = `metaprofile:api:${storeId}:${provider}:${externalUserId}`
        const lock = await redis
          .set(cacheKey, "1", "EX", META_PROFILE_SYNC_MISS_TTL_SECONDS, "NX")
          .catch(() => null)
        if (!lock) continue

        let cred = credsByConnection.get(connectionId)
        if (cred === undefined) {
          const row = await getChannelConnectionWithCredential(
            storeId,
            connectionId
          ).catch(() => null)
          if (row) {
            const meta = asRecord(row.connection.metadataJson)
            const linkedPageId =
              provider === "instagram" && asNonEmptyString(meta?.linkedPageId)
                ? asNonEmptyString(meta?.linkedPageId)!
                : row.connection.externalAccountId
            cred = {
              accessToken: decryptSecret(row.encryptedToken, row.keyVersion),
              pageId: linkedPageId,
            }
          } else {
            cred = null
          }
          credsByConnection.set(connectionId, cred)
        }
        if (!cred) continue

        const profile = await fetchMetaProfileFromGraph({
          provider,
          externalUserId,
          pageId: cred.pageId,
          accessToken: cred.accessToken,
        })
        if (!profile) continue

        let storedAvatarUrl: string | null = null
        if (profile.profilePicUrl && !conv.customer.avatarUrl) {
          const bytes = await fetchSafeMetaBytes(
            profile.profilePicUrl,
            META_IMAGE_MAX_BYTES
          )
          const sniffed = bytes ? sniffImageBytes(bytes) : null
          if (bytes && sniffed) {
            const safeTag =
              externalUserId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) ||
              "user"
            const hash = createHash("sha256")
              .update(bytes)
              .digest("hex")
              .slice(0, 16)
            const objectKey = `stores/${storeId}/customers/${provider}-${safeTag}-${hash}.${sniffed.ext}`
            const uploaded = await uploadMedia(
              objectKey,
              bytes,
              sniffed.mimeType
            ).catch(() => null)
            if (uploaded) {
              storedAvatarUrl = normalizeStoredAvatarUrl(uploaded)
            }
          }
        }

        const synced = await syncChannelContactProfile({
          storeId,
          connectionId,
          provider,
          externalUserId,
          displayName: profile.displayName,
          firstName: profile.firstName,
          lastName: profile.lastName,
          username: profile.username,
          avatarUrl: storedAvatarUrl,
          locale: profile.locale,
        }).catch(() => null)

        if (synced?.changed) {
          await redis
            .expire(cacheKey, META_PROFILE_SYNC_HIT_TTL_SECONDS)
            .catch(() => undefined)
          publishStoreCustomersUpdatedEvent(storeId, synced.customer.id)
          if (synced.conversation) {
            publishInboxEvent(storeId, {
              type: "inbox.conversation.updated",
              storeId,
              conversation: presentInboxConversationAvatar(synced.conversation),
            })
          }
        }
      }
    } catch {
      // Best-effort background backfill; never blocks inbox reads.
    }
  })()
}

/**
 * Lazily hydrates previously stored blank Messenger / Instagram messages
 * (e.g., historical voice notes or outbound echoes saved before attachment
 * hydration was enabled) by querying Meta Graph API `GET /{mid}`.
 */
export function triggerMissingMetaMessageHydrations(
  storeId: string,
  conversation: Pick<
    InboxConversationItem,
    "id" | "channel" | "connectionId" | "externalThreadId" | "customer"
  >,
  messages: readonly InboxMessage[]
): void {
  if (
    (conversation.channel !== "messenger" &&
      conversation.channel !== "instagram") ||
    !conversation.connectionId
  ) {
    return
  }

  const candidates = messages
    .filter((msg) => {
      if (msg.body?.trim()) return false
      if (msg.attachments.length > 0) return false
      if (!msg.providerMessageId?.trim()) return false
      if (msg.metadata?.hydrationAttempted === true) return false
      return true
    })
    .slice(0, MAX_LAZY_META_MESSAGE_HYDRATIONS)

  if (candidates.length === 0) return

  const provider = conversation.channel
  const connectionId = conversation.connectionId

  void (async () => {
    try {
      const connRow = await getChannelConnectionWithCredential(
        storeId,
        connectionId
      ).catch(() => null)
      if (!connRow) return

      const accessToken = decryptSecret(
        connRow.encryptedToken,
        connRow.keyVersion
      )
      const meta = asRecord(connRow.connection.metadataJson)
      const linkedPageId =
        provider === "instagram" && asNonEmptyString(meta?.linkedPageId)
          ? asNonEmptyString(meta?.linkedPageId)!
          : connRow.connection.externalAccountId
      const ver = env.META_GRAPH_API_VERSION

      let recoveredCustomerName: string | null = null

      for (const msg of candidates) {
        const mid = msg.providerMessageId?.trim()
        if (!mid) continue

        const lockKey = `metahydrate:${storeId}:${msg.id}`
        const lock = await redis
          .set(lockKey, "1", "EX", META_HYDRATION_LOCK_TTL_SECONDS, "NX")
          .catch(() => null)
        if (!lock) continue

        const fullFields =
          "message,attachments{id,mime_type,name,size,file_url,image_data,video_data},sticker,shares{name,description,link},from,to"
        const minimalFields =
          "message,attachments{id,mime_type,name,size,file_url,image_data,video_data},from,to"

        const data =
          (await fetchMetaGraphJson(
            `https://graph.facebook.com/${ver}/${encodeURIComponent(mid)}?fields=${encodeURIComponent(fullFields)}`,
            accessToken
          )) ??
          (await fetchMetaGraphJson(
            `https://graph.facebook.com/${ver}/${encodeURIComponent(mid)}?fields=${encodeURIComponent(minimalFields)}`,
            accessToken
          ))

        const metadataPatch: Record<string, unknown> = {
          hydrationAttempted: true,
        }
        let body: string | null = null
        let nextType: MessageType | undefined
        const storedAttachments: Array<{
          objectKey: string
          mimeType: string
          byteSize: number
          providerMediaId?: string | null
        }> = []

        if (data) {
          body = asNonEmptyString(data.message)
          const stickerUrl = asNonEmptyString(data.sticker)
          if (stickerUrl) metadataPatch.isSticker = true

          const rawAttachments: Array<{
            kind: "image" | "audio" | "video" | "file"
            url: string | null
            id: string | null
            filename: string | null
          }> = []

          const attWrapper = asRecord(data.attachments)
          const attList = Array.isArray(attWrapper?.data) ? attWrapper.data : []
          for (const entry of attList) {
            const att = asRecord(entry)
            if (!att) continue
            const id = asNonEmptyString(att.id)
            const mime = asNonEmptyString(att.mime_type)?.toLowerCase() ?? null
            const filename = asNonEmptyString(att.name)
            const fileUrl = asNonEmptyString(att.file_url)
            const imageData = asRecord(att.image_data)
            const videoData = asRecord(att.video_data)
            const imageUrl =
              asNonEmptyString(imageData?.url) ??
              asNonEmptyString(imageData?.preview_url)

            if (imageUrl || (mime?.startsWith("image/") && fileUrl)) {
              rawAttachments.push({
                kind: "image",
                url: imageUrl ?? fileUrl,
                id,
                filename,
              })
            } else if (
              mime?.startsWith("audio/") ||
              (fileUrl &&
                !videoData &&
                filename &&
                (/^audioclip/i.test(filename) ||
                  /\.(m4a|mp3|ogg|oga|opus|wav|aac|amr|flac)$/i.test(filename)))
            ) {
              rawAttachments.push({
                kind: "audio",
                url: fileUrl,
                id,
                filename,
              })
            } else if (
              asNonEmptyString(videoData?.url) ||
              (mime?.startsWith("video/") && fileUrl)
            ) {
              rawAttachments.push({
                kind: "video",
                url: asNonEmptyString(videoData?.url) ?? fileUrl,
                id,
                filename,
              })
            } else if (fileUrl) {
              rawAttachments.push({
                kind: "file",
                url: fileUrl,
                id,
                filename,
              })
            }
          }

          if (
            stickerUrl &&
            !rawAttachments.some(
              (att) => att.kind === "image" && att.url === stickerUrl
            )
          ) {
            rawAttachments.push({
              kind: "image",
              url: stickerUrl,
              id: null,
              filename: "sticker",
            })
          }

          let hasImage = false
          let hasAudio = false
          let downloadedCount = 0

          for (const att of rawAttachments) {
            if (
              att.kind === "image" &&
              att.url &&
              downloadedCount < MAX_HYDRATED_ATTACHMENTS_PER_MESSAGE
            ) {
              const bytes = await fetchSafeMetaBytes(
                att.url,
                META_IMAGE_MAX_BYTES
              )
              const sniffed = bytes ? sniffImageBytes(bytes) : null
              if (bytes && sniffed) {
                const objectKey = await uploadPrivateMedia(
                  `private/inbox/${storeId}/${randomUUID()}.${sniffed.ext}`,
                  bytes,
                  sniffed.mimeType
                ).catch(() => null)
                if (objectKey) {
                  storedAttachments.push({
                    objectKey,
                    mimeType: sniffed.mimeType,
                    byteSize: bytes.length,
                    providerMediaId: att.id,
                  })
                  hasImage = true
                  downloadedCount += 1
                }
              } else {
                metadataPatch.attachmentDownloadFailed = true
                metadataPatch.attachmentKind ??= "image"
              }
            } else if (
              att.kind === "audio" &&
              att.url &&
              downloadedCount < MAX_HYDRATED_ATTACHMENTS_PER_MESSAGE
            ) {
              const bytes = await fetchSafeMetaBytes(
                att.url,
                META_AUDIO_MAX_BYTES
              )
              const sniffed = bytes ? sniffAudioBytes(bytes) : null
              if (bytes && sniffed) {
                const objectKey = await uploadPrivateMedia(
                  `private/inbox/${storeId}/${randomUUID()}.${sniffed.ext}`,
                  bytes,
                  sniffed.mimeType
                ).catch(() => null)
                if (objectKey) {
                  storedAttachments.push({
                    objectKey,
                    mimeType: sniffed.mimeType,
                    byteSize: bytes.length,
                    providerMediaId: att.id,
                  })
                  hasAudio = true
                  downloadedCount += 1
                }
              } else {
                metadataPatch.attachmentDownloadFailed = true
                metadataPatch.attachmentKind ??= "audio"
              }
            } else if (att.kind === "video" || att.kind === "file") {
              metadataPatch.attachmentKind ??= att.kind
              if (att.filename) metadataPatch.attachmentFilename ??= att.filename
            }
          }

          const shares = asRecord(data.shares)
          const firstShare = asRecord(
            Array.isArray(shares?.data) ? shares.data[0] : null
          )
          if (firstShare) {
            const title = asNonEmptyString(firstShare.name)
            const url = asNonEmptyString(firstShare.link)
            if (title || url) {
              metadataPatch.sharedAttachment = { kind: "share", title, url }
              metadataPatch.attachmentKind ??= "share"
            }
          }

          if (hasAudio && !hasImage) {
            nextType = "audio"
          } else if (hasImage) {
            nextType = "image"
          } else if (
            rawAttachments.some((att) => att.kind === "audio") ||
            metadataPatch.attachmentKind === "audio"
          ) {
            nextType = "audio"
          } else if (
            rawAttachments.some((att) => att.kind === "image") ||
            metadataPatch.attachmentKind === "image"
          ) {
            nextType = "image"
          }

          if (
            body ||
            storedAttachments.length > 0 ||
            metadataPatch.sharedAttachment ||
            metadataPatch.attachmentKind
          ) {
            metadataPatch.hydratedFromGraph = true
          }

          if (!recoveredCustomerName) {
            const fromRec = asRecord(data.from)
            const fromId = asNonEmptyString(fromRec?.id)
            const fromName =
              asNonEmptyString(fromRec?.name) ??
              asNonEmptyString(fromRec?.username)
            if (fromId && fromId !== linkedPageId && fromName) {
              recoveredCustomerName = fromName
            } else {
              const toList = Array.isArray(asRecord(data.to)?.data)
                ? (asRecord(data.to)?.data as unknown[])
                : []
              for (const rawRecipient of toList) {
                const rec = asRecord(rawRecipient)
                const recId = asNonEmptyString(rec?.id)
                const recName =
                  asNonEmptyString(rec?.name) ?? asNonEmptyString(rec?.username)
                if (recId && recId !== linkedPageId && recName) {
                  recoveredCustomerName = recName
                  break
                }
              }
            }
          }
        }

        const hydrated = await hydrateInboxMessageContent({
          storeId,
          conversationId: conversation.id,
          messageId: msg.id,
          ...(nextType ? { type: nextType } : {}),
          ...(body ? { body } : {}),
          metadataPatch,
          ...(storedAttachments.length > 0
            ? { attachments: storedAttachments }
            : {}),
        }).catch(() => null)

        if (hydrated?.updated) {
          publishInboxEvent(storeId, {
            type: "inbox.message.updated",
            storeId,
            conversationId: conversation.id,
            message: hydrated.message,
          })
          if (hydrated.conversation) {
            publishInboxEvent(storeId, {
              type: "inbox.conversation.updated",
              storeId,
              conversation: presentInboxConversationAvatar(
                hydrated.conversation
              ),
            })
          }
        }
      }

      if (
        recoveredCustomerName &&
        !conversation.customer.firstName?.trim() &&
        !conversation.customer.lastName?.trim()
      ) {
        const externalUserId =
          conversation.customer.externalUserId?.trim() ||
          conversation.externalThreadId.trim()
        if (externalUserId) {
          const split = splitDisplayName(recoveredCustomerName)
          const synced = await syncChannelContactProfile({
            storeId,
            connectionId,
            provider,
            externalUserId,
            displayName: split.displayName,
            firstName: split.firstName,
            lastName: split.lastName,
          }).catch(() => null)
          if (synced?.changed) {
            publishStoreCustomersUpdatedEvent(storeId, synced.customer.id)
            if (synced.conversation) {
              publishInboxEvent(storeId, {
                type: "inbox.conversation.updated",
                storeId,
                conversation: presentInboxConversationAvatar(
                  synced.conversation
                ),
              })
            }
          }
        }
      }
    } catch {
      // Best-effort background hydration; never blocks inbox reads.
    }
  })()
}
