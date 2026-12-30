import type { NormalizedAttachment } from "@hangbong/contracts"

const DEFAULT_META_GRAPH_VERSION = "v22.0"
const META_GRAPH_TIMEOUT_MS = 8_000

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

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

export function splitDisplayName(rawName: string | null | undefined): {
  displayName: string | null
  firstName: string | null
  lastName: string | null
} {
  const cleaned = rawName?.trim().replace(/\s+/g, " ") ?? ""
  if (!cleaned) {
    return { displayName: null, firstName: null, lastName: null }
  }
  const spaceIdx = cleaned.indexOf(" ")
  if (spaceIdx === -1) {
    return { displayName: cleaned, firstName: cleaned, lastName: null }
  }
  const firstName = cleaned.slice(0, spaceIdx).trim() || null
  const lastName = cleaned.slice(spaceIdx + 1).trim() || null
  return {
    displayName: cleaned,
    firstName,
    lastName,
  }
}

export type ResolvedMetaProfile = {
  displayName: string | null
  firstName: string | null
  lastName: string | null
  username: string | null
  profilePicUrl: string | null
  locale: string | null
}

export type HydratedMetaMessage = {
  text: string | null
  attachments: NormalizedAttachment[]
  stickerUrl: string | null
  sharedAttachment: {
    title: string | null
    description: string | null
    url: string | null
  } | null
  customerName: string | null
  customerExternalUserId: string | null
}

async function fetchMetaGraphJson(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetchImpl(url, {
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

function parseProfileRecord(
  rec: Record<string, unknown>
): ResolvedMetaProfile {
  const rawFirst = asNonEmptyString(rec.first_name)
  const rawLast = asNonEmptyString(rec.last_name)
  const rawName = asNonEmptyString(rec.name)
  const username = asNonEmptyString(rec.username)
  const profilePicUrl = asNonEmptyString(rec.profile_pic)
  const locale = asNonEmptyString(rec.locale)

  let firstName = rawFirst
  let lastName = rawLast
  let displayName = rawName

  if (!firstName && !lastName && displayName) {
    const split = splitDisplayName(displayName)
    firstName = split.firstName
    lastName = split.lastName
    displayName = split.displayName
  } else if (!displayName && (firstName || lastName)) {
    displayName = [firstName, lastName].filter(Boolean).join(" ").trim() || null
  }

  return {
    displayName,
    firstName,
    lastName,
    username,
    profilePicUrl,
    locale,
  }
}

function hasAnyProfileName(profile: ResolvedMetaProfile | null): boolean {
  if (!profile) return false
  return Boolean(
    profile.displayName || profile.firstName || profile.lastName || profile.username
  )
}

function hasAnyProfileData(profile: ResolvedMetaProfile | null): boolean {
  if (!profile) return false
  return Boolean(
    hasAnyProfileName(profile) || profile.profilePicUrl || profile.locale
  )
}

/**
 * Resolves a Messenger PSID or Instagram IGSID profile via Meta Graph API.
 *
 * Strategy:
 * 1. Direct User Profile API (`GET /{userId}?fields=...`), with a reduced-fields
 *    retry if `profile_pic` / `locale` is rejected by app permissions.
 * 2. Fallback to the Page Conversations API
 *    (`GET /{pageId}/conversations?platform=...&user_id=...&fields=participants`),
 *    which returns the customer's Facebook/Instagram display name using standard
 *    `pages_messaging` / `instagram_manage_messages` permissions even when
 *    Business Asset User Profile Access is not enabled.
 */
export async function fetchMetaCustomerProfile(input: {
  provider: "messenger" | "instagram"
  externalUserId: string
  pageId?: string | null
  accessToken: string
  graphVersion?: string
  fetchImpl?: typeof fetch
}): Promise<ResolvedMetaProfile | null> {
  const userId = input.externalUserId.trim()
  if (!userId || !input.accessToken) return null

  const ver = input.graphVersion || DEFAULT_META_GRAPH_VERSION
  const doFetch = input.fetchImpl ?? fetch
  const encodedUser = encodeURIComponent(userId)

  let profile: ResolvedMetaProfile | null = null

  const primaryFields =
    input.provider === "instagram"
      ? "name,username,profile_pic"
      : "first_name,last_name,name,profile_pic,locale"
  const fallbackFields =
    input.provider === "instagram" ? "name,username" : "first_name,last_name,name"

  const direct =
    (await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodedUser}?fields=${primaryFields}`,
      input.accessToken,
      doFetch
    )) ??
    (await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodedUser}?fields=${fallbackFields}`,
      input.accessToken,
      doFetch
    ))

  if (direct) {
    profile = parseProfileRecord(direct)
  }

  if (!hasAnyProfileName(profile) && input.pageId?.trim()) {
    const encodedPage = encodeURIComponent(input.pageId.trim())
    const platform = input.provider === "instagram" ? "instagram" : "messenger"
    const convUrl =
      `https://graph.facebook.com/${ver}/${encodedPage}/conversations` +
      `?platform=${platform}&user_id=${encodedUser}&fields=participants&limit=1`
    const convData = await fetchMetaGraphJson(
      convUrl,
      input.accessToken,
      doFetch
    )
    const conversations = Array.isArray(convData?.data) ? convData.data : []
    for (const rawConv of conversations) {
      const conv = asRecord(rawConv)
      const participants = asRecord(conv?.participants)
      const list = Array.isArray(participants?.data) ? participants.data : []
      const match = list
        .map((entry) => asRecord(entry))
        .find((entry) => entry && asNonEmptyString(entry.id) === userId)
      if (match) {
        const fromConv = parseProfileRecord(match)
        profile = {
          displayName: profile?.displayName ?? fromConv.displayName,
          firstName: profile?.firstName ?? fromConv.firstName,
          lastName: profile?.lastName ?? fromConv.lastName,
          username: profile?.username ?? fromConv.username,
          profilePicUrl: profile?.profilePicUrl ?? fromConv.profilePicUrl,
          locale: profile?.locale ?? fromConv.locale,
        }
        break
      }
    }
  }

  return hasAnyProfileData(profile) ? profile : null
}

function classifyGraphAttachment(rawAtt: unknown): NormalizedAttachment | null {
  const att = asRecord(rawAtt)
  if (!att) return null
  const id = asNonEmptyString(att.id)
  const mimeType = asNonEmptyString(att.mime_type)?.toLowerCase() ?? null
  const filename = asNonEmptyString(att.name)
  const byteSize = asFiniteNumber(att.size)
  const fileUrl = asNonEmptyString(att.file_url)
  const imageData = asRecord(att.image_data)
  const videoData = asRecord(att.video_data)

  const imageUrl =
    asNonEmptyString(imageData?.url) ??
    asNonEmptyString(imageData?.preview_url)
  if (imageUrl || (mimeType?.startsWith("image/") && fileUrl)) {
    return {
      kind: "image",
      externalMediaId: id,
      sourceUrl: imageUrl ?? fileUrl,
      mimeType,
      byteSize,
      filename,
    }
  }

  const looksLikeAudioFilename = Boolean(
    filename &&
      (/^audioclip/i.test(filename) ||
        /\.(m4a|mp3|ogg|oga|opus|wav|aac|amr|flac)$/i.test(filename))
  )
  if (
    mimeType?.startsWith("audio/") ||
    (fileUrl && !videoData && looksLikeAudioFilename)
  ) {
    return {
      kind: "audio",
      externalMediaId: id,
      sourceUrl: fileUrl,
      mimeType,
      byteSize,
      filename,
    }
  }

  const videoUrl = asNonEmptyString(videoData?.url)
  if (videoUrl || (mimeType?.startsWith("video/") && fileUrl)) {
    return {
      kind: "video",
      externalMediaId: id,
      sourceUrl: videoUrl ?? fileUrl,
      mimeType,
      byteSize,
      filename,
    }
  }

  if (fileUrl) {
    return {
      kind: "file",
      externalMediaId: id,
      sourceUrl: fileUrl,
      mimeType,
      byteSize,
      filename,
    }
  }

  return null
}

/**
 * Fetches full message details from Meta Graph API (`GET /{mid}`) when a
 * webhook payload (especially outbound echoes from Meta Business Suite or
 * Messenger mobile apps) omits text or attachments.
 */
export async function fetchMetaMessageById(input: {
  provider: "messenger" | "instagram"
  messageId: string
  pageId?: string | null
  accessToken: string
  graphVersion?: string
  fetchImpl?: typeof fetch
}): Promise<HydratedMetaMessage | null> {
  const mid = input.messageId.trim()
  if (!mid || !input.accessToken) return null

  const ver = input.graphVersion || DEFAULT_META_GRAPH_VERSION
  const doFetch = input.fetchImpl ?? fetch
  const encodedMid = encodeURIComponent(mid)

  const fullFields =
    "message,attachments{id,mime_type,name,size,file_url,image_data,video_data},sticker,shares{name,description,link},from,to"
  const minimalFields =
    "message,attachments{id,mime_type,name,size,file_url,image_data,video_data},from,to"

  const data =
    (await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodedMid}?fields=${encodeURIComponent(fullFields)}`,
      input.accessToken,
      doFetch
    )) ??
    (await fetchMetaGraphJson(
      `https://graph.facebook.com/${ver}/${encodedMid}?fields=${encodeURIComponent(minimalFields)}`,
      input.accessToken,
      doFetch
    ))

  if (!data) return null

  const text = asNonEmptyString(data.message)
  const stickerUrl = asNonEmptyString(data.sticker)

  const attachments: NormalizedAttachment[] = []
  const attWrapper = asRecord(data.attachments)
  const rawAttList = Array.isArray(attWrapper?.data) ? attWrapper.data : []
  for (const rawAtt of rawAttList) {
    const classified = classifyGraphAttachment(rawAtt)
    if (classified) attachments.push(classified)
  }

  if (
    stickerUrl &&
    !attachments.some(
      (att) => att.kind === "image" && att.sourceUrl === stickerUrl
    )
  ) {
    attachments.push({
      kind: "image",
      externalMediaId: null,
      sourceUrl: stickerUrl,
      mimeType: null,
      byteSize: null,
      filename: "sticker",
    })
  }

  let sharedAttachment: HydratedMetaMessage["sharedAttachment"] = null
  const sharesWrapper = asRecord(data.shares)
  const shareItems = Array.isArray(sharesWrapper?.data)
    ? sharesWrapper.data
    : []
  const firstShare = asRecord(shareItems[0])
  if (firstShare) {
    const title = asNonEmptyString(firstShare.name)
    const description = asNonEmptyString(firstShare.description)
    const url = asNonEmptyString(firstShare.link)
    if (title || description || url) {
      sharedAttachment = { title, description, url }
    }
  }

  const pageId = input.pageId?.trim() || null
  let customerName: string | null = null
  let customerExternalUserId: string | null = null

  const fromRec = asRecord(data.from)
  const fromId = asNonEmptyString(fromRec?.id)
  const fromName =
    asNonEmptyString(fromRec?.name) ?? asNonEmptyString(fromRec?.username)
  if (fromId && (!pageId || fromId !== pageId)) {
    customerExternalUserId = fromId
    customerName = fromName
  } else {
    const toWrapper = asRecord(data.to)
    const toList = Array.isArray(toWrapper?.data) ? toWrapper.data : []
    for (const rawRecipient of toList) {
      const rec = asRecord(rawRecipient)
      const recId = asNonEmptyString(rec?.id)
      const recName =
        asNonEmptyString(rec?.name) ?? asNonEmptyString(rec?.username)
      if (recId && (!pageId || recId !== pageId)) {
        customerExternalUserId = recId
        customerName = recName
        break
      }
    }
  }

  return {
    text,
    attachments,
    stickerUrl,
    sharedAttachment,
    customerName,
    customerExternalUserId,
  }
}
