import { createHash } from "node:crypto"
import { Api, GrammyError, InputFile } from "grammy"

import {
  buildChannelPostKeyboard,
  buildChannelProductCard,
  type PlannedPostProblem,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  claimDuePlannedPosts,
  createNotificationsForStore,
  decryptSecret,
  finishPlannedPost,
  loadPlannedPostContext,
  newChannelPostToken,
  plannedPostRecipients,
  retryPlannedPost,
  saveChannelPost,
  stopLostPlannedPosts,
  type PlannedPostContext,
  type PlannedPostRow,
} from "@hangbong/db"

import { env } from "./env.js"
import { readMediaObject } from "./media.js"
import {
  buildReminderMessage,
  buildStoppedMessage,
  PLANNED_POST_MAX_ATTEMPTS,
  plannedPostBlocker,
  type PlannedPostMessage,
} from "./planned-posts-pure.js"
import { enqueueOutboundBulk } from "./queues.js"
import { redis } from "./redis.js"
import { redactOutboundSecrets } from "./telegram-outbound-pure.js"

const CLAIM_LIMIT = 20
/** Longer than any upload to Telegram takes. */
const LOST_AFTER_MS = 10 * 60_000
const SEND_TIMEOUT_SECONDS = 60

type Photo = { key: string; bytes: Buffer } | { url: string }

/** Uploaded photos are read from storage; others are left to Telegram. */
async function resolveProductPhoto(url: string | null): Promise<Photo | null> {
  const trimmed = url?.trim()
  if (!trimmed || trimmed.includes("api.telegram.org/")) return null
  const path =
    /^r2:(.+)$/.exec(trimmed)?.[1] ??
    /^(stores\/[^?#]+)/.exec(trimmed)?.[1] ??
    /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)?\/media\/([^?#]+)/.exec(
      trimmed
    )?.[1]
  if (path) {
    let key = path
    try {
      key = decodeURIComponent(path)
    } catch {
      // The key is not encoded.
    }
    if (key.startsWith("private/")) return null
    const bytes = await readMediaObject(key)
    return bytes ? { key, bytes } : null
  }
  return trimmed.startsWith("https://") ? { url: trimmed } : null
}

/** The API keeps Telegram's ids for photos here, so they upload only once. */
function cachedPhotoId(storeId: string, url: string): Promise<string | null> {
  const field = createHash("sha256").update(url.trim(), "utf8").digest("hex")
  return redis.hget(`tgfile:${storeId}`, field).catch(() => null)
}

async function sendToChannel(
  post: PlannedPostRow,
  context: PlannedPostContext,
  apiRoot?: string
): Promise<string> {
  const { product, store, telegram, variants } = context
  const channelId = store.channelId!
  const token = newChannelPostToken()
  const card = buildChannelProductCard({
    botUsername: telegram!.connection.handle!,
    postToken: token,
    productId: product.id,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    caption: post.caption,
    active: product.active,
    variants,
  })
  const api = new Api(decryptSecret(telegram!.encryptedToken), {
    ...(apiRoot ? { apiRoot } : {}),
    timeoutSeconds: SEND_TIMEOUT_SECONDS,
  })
  const options = {
    parse_mode: "HTML" as const,
    reply_markup: buildChannelPostKeyboard(card, product.active) as never,
  }

  const cached = product.photoUrl
    ? await cachedPhotoId(post.storeId, product.photoUrl)
    : null
  const photo = cached ? null : await resolveProductPhoto(product.photoUrl)
  const media =
    cached ??
    (photo
      ? "url" in photo
        ? photo.url
        : new InputFile(photo.bytes, photo.key.split("/").pop() || "photo.jpg")
      : null)
  const sent = media
    ? await api.sendPhoto(channelId, media, {
        caption: card.captionHtml,
        ...options,
      })
    : await api.sendMessage(channelId, card.captionHtml, options)

  return saveChannelPost({
    storeId: post.storeId,
    productId: product.id,
    productName: product.name,
    productNameKm: product.nameKm,
    token,
    chatId: channelId,
    messageId: sent.message_id,
    hasPhoto: media !== null,
    caption: post.caption,
    captionGoal: post.captionGoal,
    postedAt: new Date(),
  })
}

function phnomPenhDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh",
  }).format(date)
}

function calendarPath(post: PlannedPostRow): string {
  return `/dashboard/calendar?date=${phnomPenhDate(post.scheduledAt)}&post=${post.id}`
}

async function notifySellers(
  post: PlannedPostRow,
  kind: "reminder" | "stopped",
  message: PlannedPostMessage,
  photo: Photo | null
): Promise<void> {
  const [inserted, chatIds] = await Promise.all([
    createNotificationsForStore({
      storeId: post.storeId,
      permission: "catalog:edit",
      type: `planned_post.${kind}`,
      severity: kind === "stopped" ? "warning" : "info",
      title: message.title,
      body: message.body,
      href: calendarPath(post),
      entityType: "planned_post",
      entityId: post.id,
      dedupeKey: `planned-post:${kind}:${post.id}:${post.scheduledAt.getTime()}`,
    }),
    plannedPostRecipients(post.storeId, post.createdBy),
  ])
  await enqueueOutboundBulk(
    chatIds.map((chatId): TelegramOutboundJob => ({
      groupKey: post.storeId,
      storeId: post.storeId,
      chatId,
      kind: photo ? "photo" : "text",
      text: message.telegramHtml,
      parseMode: "HTML",
      ...(photo
        ? "url" in photo
          ? { photoUrl: photo.url }
          : { attachmentObjectKey: photo.key }
        : {}),
    }))
  )
  await Promise.all(
    inserted.map((item) =>
      redis
        .publish(
          `ws:user:${item.userId}`,
          JSON.stringify({ type: "notification.created", notification: item })
        )
        .catch(() => {})
    )
  )
}

function logProblem(post: PlannedPostRow, event: string, error: unknown): void {
  console.error(
    JSON.stringify({
      scope: "planned-posts",
      event,
      storeId: post.storeId,
      postId: post.id,
      message: redactOutboundSecrets(
        error instanceof Error ? error.message : "Error"
      ),
    })
  )
}

async function stop(
  post: PlannedPostRow,
  problem: PlannedPostProblem,
  product: { name: string; nameKm: string }
): Promise<void> {
  await finishPlannedPost(post.id, { status: "stopped", problem })
  await notifySellers(
    post,
    "stopped",
    buildStoppedMessage({
      network: post.network,
      caption: post.caption,
      product,
      problem,
      calendarUrl: `${env.MINI_APP_BASE_URL}${calendarPath(post)}`.replaceAll(
        "&",
        "&amp;"
      ),
    }),
    null
  ).catch((error) => logProblem(post, "notify-failed", error))
}

/** Null means that the post was not sent, and is worth another try. */
function problemOfSendError(error: unknown): PlannedPostProblem | null {
  // Without an answer from Telegram, the post may already be in the channel.
  if (!(error instanceof GrammyError)) return "unconfirmed"
  if (error.error_code === 401) return "bot_missing"
  if (error.error_code === 429 || error.error_code >= 500) return null
  return "refused"
}

async function runPlannedPost(
  post: PlannedPostRow,
  now: Date,
  apiRoot?: string
): Promise<void> {
  const context = await loadPlannedPostContext(post.storeId, post.productId)
  if (!context) {
    // The shop was deleted, so nobody is left to tell.
    await finishPlannedPost(post.id, {
      status: "stopped",
      problem: "product_hidden",
    })
    return
  }
  const blocker = plannedPostBlocker(post, context, now)
  if (blocker) {
    await stop(post, blocker, context.product)
    return
  }

  if (post.network !== "telegram") {
    const photo = await resolveProductPhoto(context.product.photoUrl)
    await finishPlannedPost(post.id, { status: "reminded" })
    await notifySellers(
      post,
      "reminder",
      buildReminderMessage({
        network: post.network,
        caption: post.caption,
        context,
        shopLink: `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(context.store.slug)}?product=${post.productId}`,
      }),
      photo
    ).catch((error) => logProblem(post, "notify-failed", error))
    return
  }

  try {
    const channelPostId = await sendToChannel(post, context, apiRoot)
    await finishPlannedPost(post.id, { status: "published", channelPostId })
  } catch (error) {
    logProblem(post, "send-failed", error)
    const problem = problemOfSendError(error)
    if (problem) {
      await stop(post, problem, context.product)
    } else if (post.attempts >= PLANNED_POST_MAX_ATTEMPTS) {
      await stop(post, "unavailable", context.product)
    } else {
      await retryPlannedPost(post.id)
    }
  }
}

/** Posts to Telegram, or reminds the seller, for every post now due. */
export async function runPlannedPostsTick(options?: {
  apiRoot?: string
  now?: Date
}): Promise<{ handled: number }> {
  const now = options?.now ?? new Date()
  const lost = await stopLostPlannedPosts(
    new Date(now.getTime() - LOST_AFTER_MS)
  )
  for (const post of lost) {
    const context = await loadPlannedPostContext(post.storeId, post.productId)
    if (context) {
      await stop(post, "unconfirmed", context.product).catch((error) =>
        logProblem(post, "stop-failed", error)
      )
    }
  }

  const due = await claimDuePlannedPosts(CLAIM_LIMIT, now)
  await Promise.all(
    due.map((post) =>
      // A post left in "publishing" by an error here is stopped as lost.
      runPlannedPost(post, now, options?.apiRoot).catch((error) =>
        logProblem(post, "run-failed", error)
      )
    )
  )
  return { handled: due.length }
}
