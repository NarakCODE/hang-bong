import {
  buildChannelCardFooter,
  buildPostCopyText,
  hasKhmer,
  type PlannedPostNetwork,
  type PlannedPostProblem,
} from "@hangbong/contracts"
import type { PlannedPostContext } from "@hangbong/db"

/** A post this late is not sent: a noon offer should not go out at night. */
export const PLANNED_POST_MAX_DELAY_MS = 3 * 60 * 60_000
export const PLANNED_POST_MAX_ATTEMPTS = 5

/** What stands in the way of the post right now, if anything. */
export function plannedPostBlocker(
  post: { network: PlannedPostNetwork; scheduledAt: Date },
  context: PlannedPostContext,
  now: Date
): PlannedPostProblem | null {
  if (context.store.status === "suspended") return "shop_suspended"
  if (now.getTime() - post.scheduledAt.getTime() > PLANNED_POST_MAX_DELAY_MS) {
    return "missed"
  }
  if (!context.product.active) return "product_hidden"
  if (
    buildChannelCardFooter({ active: true, variants: context.variants }).soldOut
  ) {
    return "sold_out"
  }
  if (post.network !== "telegram") return null
  if (!context.telegram?.connection.handle) return "bot_missing"
  return context.store.channelId ? null : "channel_missing"
}

const NETWORK_NAMES: Record<PlannedPostNetwork, string> = {
  telegram: "Telegram",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
}

const PROBLEM_TEXT: Record<PlannedPostProblem, { en: string; km: string }> = {
  sold_out: {
    en: "The product is sold out.",
    km: "ផលិតផលអស់ស្តុកហើយ។",
  },
  product_hidden: {
    en: "The product is hidden from your shop.",
    km: "ផលិតផលត្រូវបានលាក់ពីហាងរបស់អ្នក។",
  },
  shop_suspended: {
    en: "Your shop is suspended.",
    km: "ហាងរបស់អ្នកត្រូវបានផ្អាក។",
  },
  missed: {
    en: "HangBong could not post on time, and it is now too late.",
    km: "HangBong មិនអាចផុសទាន់ពេលទេ ហើយឥឡូវវាហួសម៉ោងហើយ។",
  },
  bot_missing: {
    en: "Your Telegram bot is not connected.",
    km: "បូត Telegram របស់អ្នកមិនបានភ្ជាប់ទេ។",
  },
  channel_missing: {
    en: "Your shop has no Telegram channel.",
    km: "ហាងរបស់អ្នកមិនទាន់មានឆានែល Telegram ទេ។",
  },
  refused: {
    en: "Telegram refused it. Check that your bot is an admin of the channel and can post messages.",
    km: "Telegram បានបដិសេធ។ សូមពិនិត្យថាបូតរបស់អ្នកជាអ្នកគ្រប់គ្រងឆានែល ហើយអាចផុសសារបាន។",
  },
  unavailable: {
    en: "Telegram could not be reached.",
    km: "មិនអាចភ្ជាប់ទៅ Telegram បានទេ។",
  },
  unconfirmed: {
    en: "Telegram did not confirm it. Check your channel before you post it again.",
    km: "Telegram មិនបានបញ្ជាក់ទេ។ សូមពិនិត្យឆានែលរបស់អ្នក មុនពេលផុសម្តងទៀត។",
  },
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

export type PlannedPostMessage = {
  /** In the dashboard, where every notification is in English. */
  title: string
  body: string
  /** In Telegram, in the language of the caption. */
  telegramHtml: string
}

export function buildStoppedMessage(input: {
  network: PlannedPostNetwork
  caption: string
  product: { name: string; nameKm: string }
  problem: PlannedPostProblem
  calendarUrl: string
}): PlannedPostMessage {
  const isKm = hasKhmer(input.caption)
  const network = NETWORK_NAMES[input.network]
  const name = (isKm && input.product.nameKm) || input.product.name
  const problem = PROBLEM_TEXT[input.problem]
  const title = isKm
    ? `⚠️ មិនបានផុស ${name} ទៅ ${network} ទេ`
    : `⚠️ Not posted to ${network}: ${name}`
  const link = isKm ? "បើកប្រតិទិន" : "Open the calendar"
  return {
    title: `Not posted to ${network} · ${input.product.name}`,
    body: problem.en,
    telegramHtml: [
      `<b>${escapeHtml(title)}</b>`,
      isKm ? problem.km : problem.en,
      "",
      `<a href="${input.calendarUrl}">${link}</a>`,
    ].join("\n"),
  }
}

export function buildReminderMessage(input: {
  network: PlannedPostNetwork
  caption: string
  context: Pick<PlannedPostContext, "product" | "variants">
  shopLink: string
}): PlannedPostMessage {
  const { product, variants } = input.context
  const isKm = hasKhmer(input.caption)
  const network = NETWORK_NAMES[input.network]
  const name = (isKm && product.nameKm) || product.name
  const { price } = buildChannelCardFooter({ active: true, variants })
  const copyText = buildPostCopyText({
    caption: input.caption,
    price,
    shopLink: input.shopLink,
  })
  const title = isKm
    ? `⏰ ដល់ម៉ោងផុស ${name} លើ ${network} ហើយ`
    : `⏰ Time to post on ${network}: ${name}`
  const hint = isKm ? "ចុចលើអត្ថបទដើម្បីចម្លង៖" : "Tap the text to copy it:"
  return {
    title: `Time to post on ${network} · ${product.name}`,
    body: "Copy the caption from your calendar and post it.",
    telegramHtml: [
      `<b>${escapeHtml(title)}</b>`,
      hint,
      "",
      // Telegram copies a code block with one tap.
      `<pre>${escapeHtml(copyText)}</pre>`,
    ].join("\n"),
  }
}
