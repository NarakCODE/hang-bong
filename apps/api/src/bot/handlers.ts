import { randomUUID } from "node:crypto"
import type { Bot, Context } from "grammy"
import sharp from "sharp"

import {
  formatMinor,
  isValidBotButtonUrl,
  formatOrderLinkItems,
  isCatalogDeepLink,
  parseItemsStartPayload,
  parsePostToken,
  parseProductDeepLink,
  type OrderLinkItem,
  type BotMenuAction,
  type BotMenuItem,
  type InboxConversation,
} from "@hangbong/contracts"
import {
  clearConversationAutomationPause,
  CommerceError,
  findStoreConversationByChat,
  getPublicStoreDelivery,
  recordChannelPostVisit,
  recordInboundEvent,
  recordInboundMessage,
  storeAcceptsKhqr,
  updateMessageReactionsByProviderId,
  type Customer,
  type Store,
  type StoreEntitlement,
} from "@hangbong/db"

import { env } from "../env.js"
import { buildViewMenuButtonSpecs } from "../lib/ai-reply-pure.js"
import {
  handleTelegramAiAutoReply,
  handoverTelegramSupportToHuman,
  isAiAutoReplyConfigured,
  type TelegramAiAutoReplyOutcome,
} from "../lib/ai-reply.js"
import { AppError } from "../lib/errors.js"
import { escapeHtml } from "../lib/html.js"
import { redactTelegramSecrets, uploadPrivateMedia } from "../lib/media.js"
import {
  classifyPaymentSlipImage,
  handleTelegramPaymentSlipRule,
} from "../lib/payment-slip-guard.js"
import {
  isPaymentTransferClaimText,
  resolvePaymentSlipLocale,
} from "../lib/payment-slip-guard-pure.js"
import { redis } from "../lib/redis.js"
import { publishInboxEvent } from "../lib/ws-hub.js"
import { enqueueChannelInbound } from "../queues.js"
import { publicCatalog } from "../modules/catalog/service.js"
import { ensureTelegramConnectionForStore } from "../modules/channels/service.js"
import { matchKeywordAutoReply } from "../modules/growth/service.js"
import {
  classifyInboundPrivateMessage,
  shouldClearAutomationPauseForCustomerTrigger,
  shouldRunBotAutomation,
} from "../modules/inbox/handover-pure.js"
import { latestKhqrOrder } from "../modules/orders/service.js"
import { bindStaffLink } from "../modules/stores/service.js"

import {
  handleCheckWalletTopup,
  handleKhqrTopup,
  handleSelectLanguage,
  handleTopupAmountText,
  showLanguage,
  showOrders,
  showProfile,
  showTopupAmountPrompt,
} from "./account.js"
import { handleCartItemAdjust, showCart } from "./cart.js"
import {
  filterCatalogProducts,
  resolveCatalogPageSize,
  resolveCatalogViewPageSize,
  showHome,
  showSearchPrompt,
  updateProductSelection,
} from "./catalog.js"
import { extractTelegramEmojiReactions } from "./handlers-pure.js"
import { isPaymentCallback } from "./payment-error.js"
import { sendPaymentFailure } from "./payment-failure.js"
import {
  checkoutCart,
  handleCancelOrder,
  handleCheckOrderPayment,
  ingestSlip,
  payVariant,
  staffDecision,
} from "./checkout.js"
import {
  getBotCopy,
  resolveBotLocale,
  resolvePersistentActionFromText,
  resolvePersistentMenuItemFromText,
  type BotCopy,
  type BuiltinBotMenuAction,
} from "./i18n.js"
import {
  inlineRows,
  type BotButtonSpec,
} from "./renderer.js"
import {
  AI_SUPPORT_SESSION_TTL_MS,
  clearCart,
  isAiSupportSessionActive,
  patchScreen,
  readScreen,
  type BotScreen,
} from "./state.js"
import {
  BACK_TO_MENU,
  downloadTelegramFile,
  ensureCustomer,
  formatSupportTag,
  isPrivate,
  renderText,
  type BotStoreContext,
} from "./telegram-ui.js"
import {
  classifyBotIntent,
  FALLBACK_MENU_COOLDOWN_SECONDS,
  fallbackMenuCooldownRedisKey,
  formatDeliverySummaryHtml,
  formatLocationSummaryHtml,
  formatProductMatchesHtml,
  resolveReplyLocaleFromText,
} from "./intent-pure.js"
import {
  handleWaiterAddressCapture,
  handleWaiterCallback,
  handleWaiterPhoneCapture,
  showCleanGreetingOrResume,
  startCartInChatCheckout,
} from "./waiter.js"
import { decideTelegramWebhookLane } from "./update-guard-pure.js"
import { isExpiredCallbackError } from "./update-guard.js"

type InboundCapture = {
  customer: Customer
  conversation: InboxConversation | null
  photoBuffer?: Buffer
  duplicateInbound?: boolean
}

const inboundCaptureMap = new WeakMap<Context, InboundCapture>()

async function capturePrivateInboundMessage(
  ctx: Context,
  store: Store,
  passedConnectionId: string | null
): Promise<InboundCapture | null> {
  if (!isPrivate(ctx) || !ctx.chat?.id || !ctx.message) return null
  const storeId = store.id
  const text =
    "text" in ctx.message && typeof ctx.message.text === "string"
      ? ctx.message.text
      : null
  const hasPhoto =
    "photo" in ctx.message &&
    Array.isArray(ctx.message.photo) &&
    ctx.message.photo.length > 0
  if (text === null && !hasPhoto) return null

  const customer = await ensureCustomer(ctx, storeId, {
    forceRefresh: text !== null && text.trim().startsWith("/start"),
  })
  if (!customer) return null

  let conversation: InboxConversation | null = null

  if (!hasPhoto && text !== null) {
    const isSlashCommand = text.trim().startsWith("/")
    const isPersistentKeyboardTap =
      !isSlashCommand &&
      resolvePersistentActionFromText(store.botUiConfigJson, text) !== null
    const [existingConversation, screen] = await Promise.all([
      findStoreConversationByChat(storeId, ctx.chat.id).catch((error) => {
        console.error(
          JSON.stringify({
            scope: "bot-inbox",
            event: "lookup_conversation_failed",
            storeId,
            message: redactTelegramSecrets(
              error instanceof Error ? error.message : "Unknown error"
            ),
          })
        )
        return null
      }),
      isSlashCommand || isPersistentKeyboardTap
        ? Promise.resolve(null)
        : readScreen(storeId, ctx.chat.id).catch(() => null),
    ])
    conversation = existingConversation

    const classification = classifyInboundPrivateMessage({
      hasPhoto: false,
      text,
      isPersistentKeyboardTap,
      awaitingSearch: Boolean(screen?.awaitingSearch),
      awaitingTopupAmount: Boolean(screen?.awaitingTopupAmount),
      conversation: existingConversation,
    })

    if (!classification.shouldRecord) {
      const capture: InboundCapture = {
        customer,
        conversation: existingConversation,
      }
      inboundCaptureMap.set(ctx, capture)
      return capture
    }
  } else if (hasPhoto) {
    conversation = await findStoreConversationByChat(storeId, ctx.chat.id).catch(
      () => null
    )
  }

  const lane = decideTelegramWebhookLane({
    update: ctx.update,
    durableInboundEnabled: env.OMNICHANNEL_DURABLE_INBOUND_ENABLED,
  })
  if (lane === "durable_inbox") {
    const connectionId =
      passedConnectionId ??
      (await ensureTelegramConnectionForStore(store).catch(() => null))?.id ??
      null
    if (connectionId) {
      try {
        const { event: inboundEvent, inserted } = await recordInboundEvent({
          storeId,
          connectionId,
          provider: "telegram",
          eventType: hasPhoto ? "message:photo" : "message:text",
          dedupeKey: `tg:upd:${ctx.update.update_id}`,
          payload: ctx.update as unknown as Record<string, unknown>,
          providerEventAt: new Date(ctx.message.date * 1000),
        })
        if (!inserted) {
          const capture: InboundCapture = {
            customer,
            conversation,
            duplicateInbound: true,
          }
          inboundCaptureMap.set(ctx, capture)
          return capture
        }
        if (inboundEvent) {
          await enqueueChannelInbound({
            inboundEventId: inboundEvent.id,
            storeId,
            connectionId,
            provider: "telegram",
          }).catch((error) => {
            console.error(
              JSON.stringify({
                scope: "bot-inbox",
                event: "inbound_enqueue_failed",
                storeId,
                inboundEventId: inboundEvent.id,
                message: redactTelegramSecrets(
                  error instanceof Error ? error.message : "Enqueue failed"
                ),
              })
            )
          })
        }
        const capture: InboundCapture = {
          customer,
          conversation,
        }
        inboundCaptureMap.set(ctx, capture)
        return capture
      } catch (error) {
        console.error(
          JSON.stringify({
            scope: "bot-inbox",
            event: "record_durable_inbound_failed",
            storeId,
            message: redactTelegramSecrets(
              error instanceof Error ? error.message : "Unknown error"
            ),
          })
        )
        // Fall through to legacy synchronous capture so no customer message is lost.
      }
    }
  }

  let photoBuffer: Buffer | undefined
  let attachment:
    | {
        objectKey: string
        mimeType: string
        byteSize: number
        telegramFileId?: string | null
      }
    | undefined

  if (hasPhoto && "photo" in ctx.message && ctx.message.photo) {
    const fileId = ctx.message.photo.at(-1)?.file_id
    if (fileId) {
      try {
        photoBuffer = await downloadTelegramFile(ctx, fileId)
        const normalized = await sharp(photoBuffer, {
          limitInputPixels: 40_000_000,
        })
          .rotate()
          .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 86, mozjpeg: true })
          .toBuffer()
        const objectKey = await uploadPrivateMedia(
          `private/inbox/${storeId}/${randomUUID()}.jpg`,
          normalized,
          "image/jpeg"
        )
        attachment = {
          objectKey,
          mimeType: "image/jpeg",
          byteSize: normalized.length,
          telegramFileId: fileId,
        }
      } catch (error) {
        console.error(
          JSON.stringify({
            scope: "bot-inbox",
            event: "inbound_photo_store_failed",
            storeId,
            message: redactTelegramSecrets(
              error instanceof Error ? error.message : "Unknown error"
            ),
          })
        )
      }
    }
  }

  try {
    const body =
      text !== null
        ? text
        : "caption" in ctx.message && typeof ctx.message.caption === "string"
          ? ctx.message.caption.trim() || null
          : null
    const recorded = await recordInboundMessage({
      storeId,
      customerId: customer.id,
      externalChatId: ctx.chat.id,
      type: hasPhoto ? "image" : "text",
      body,
      providerMessageId: String(ctx.message.message_id),
      ...(attachment ? { attachment } : {}),
    })
    conversation = recorded.conversation
    if (recorded.inserted) {
      publishInboxEvent(storeId, {
        type: "inbox.message.created",
        storeId,
        conversationId: recorded.conversation.id,
        message: recorded.message,
      })
      publishInboxEvent(storeId, {
        type: "inbox.conversation.updated",
        storeId,
        conversation: recorded.conversation,
      })
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "bot-inbox",
        event: "record_inbound_failed",
        storeId,
        message: redactTelegramSecrets(
          error instanceof Error ? error.message : "Unknown error"
        ),
      })
    )
  }

  const capture: InboundCapture = {
    customer,
    conversation,
    ...(photoBuffer ? { photoBuffer } : {}),
  }
  inboundCaptureMap.set(ctx, capture)
  return capture
}

async function resumePausedBot(
  storeId: string,
  conversation: InboxConversation | null
): Promise<InboxConversation | null> {
  if (!conversation || shouldRunBotAutomation(conversation)) return conversation
  try {
    const cleared = await clearConversationAutomationPause({
      storeId,
      conversationId: conversation.id,
    })
    if (!cleared) return conversation
    const resumed: InboxConversation = {
      ...conversation,
      automationPausedAt: null,
      automationPauseExpiresAt: null,
      automationPausedBy: null,
      updatedAt: new Date().toISOString(),
    }
    publishInboxEvent(storeId, {
      type: "inbox.conversation.updated",
      storeId,
      conversation: resumed,
    })
    return resumed
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "bot-inbox",
        event: "resume_automation_failed",
        storeId,
        conversationId: conversation.id,
        message: redactTelegramSecrets(
          error instanceof Error ? error.message : "Unknown error"
        ),
      })
    )
    return conversation
  }
}

function buildMiniAppMenuButton(
  storeSlug: string,
  locale: "en" | "km"
): BotButtonSpec | null {
  const row = buildViewMenuButtonSpecs(storeSlug, env.MINI_APP_BASE_URL, locale)[0]
  return row?.[0] ?? null
}

async function sendMiniAppMenuPrompt(
  ctx: Context,
  store: Store,
  locale: "en" | "km",
  options?: { text?: string; productId?: string; items?: OrderLinkItem[] }
): Promise<void> {
  const km = locale === "km"
  const baseUrl = env.MINI_APP_BASE_URL.trim().replace(/\/+$/, "")
  const storeUrl = `${baseUrl}/s/${encodeURIComponent(store.slug)}`
  const items = options?.items ?? []
  const query =
    items.length > 0
      ? `?live=${encodeURIComponent(formatOrderLinkItems(items))}`
      : options?.productId
        ? `?product=${encodeURIComponent(options.productId)}`
        : ""
  const targetUrl = storeUrl.startsWith("https://")
    ? `${storeUrl}${query}`
    : storeUrl
  const itemsText = km
    ? `<b>${escapeHtml(store.name)}</b>\nទំនិញដែលអ្នកជ្រើសរើសរួចរាល់ហើយ។ ចុច «មើលកន្ត្រក» ដើម្បីពិនិត្យ និងកម្មង់។`
    : `<b>${escapeHtml(store.name)}</b>\nYour items are ready. Tap View cart to check them and order.`
  const text =
    options?.text ??
    (items.length > 0 ? itemsText : null) ??
    (km
      ? `<b>${escapeHtml(store.name)}</b>\nចុច «មើលម៉ឺនុយ» ដើម្បីមើលជម្រើសដែលមាន ជ្រើសចំនួន និងកម្មង់ក្នុង Mini App។`
      : `<b>${escapeHtml(store.name)}</b>\nTap View menu to browse available options, choose quantity, and order in the Mini App.`)
  const rows: BotButtonSpec[][] = targetUrl.startsWith("https://")
    ? [
        [
          {
            text:
              items.length > 0
                ? km
                  ? "🛒 មើលកន្ត្រក"
                  : "🛒 View cart"
                : km
                  ? "📋 មើលម៉ឺនុយ"
                  : "📋 View menu",
            webAppUrl: targetUrl,
            style: "primary",
          },
        ],
      ]
    : []
  await renderText(
    ctx,
    text,
    rows.length > 0
      ? inlineRows(rows, { config: store.botUiConfigJson })
      : undefined
  )
}

function buildSupportReplyFooter(copy: BotCopy): Array<Array<BotButtonSpec>> {
  return [
    [
      { text: copy.endAiChatButton, data: "sup:end", icon: "cross" },
      { text: copy.talkToHumanButton, data: "sup:human", icon: "profile" },
    ],
  ]
}

async function sendAiUnavailableNotice(
  ctx: Context,
  store: Store,
  copy: BotCopy
): Promise<void> {
  const supportTag = formatSupportTag(store.supportHandle)
  const lines = [copy.aiSupportUnavailable]
  if (supportTag) {
    lines.push("", `${copy.directContact}: ${escapeHtml(supportTag)}`)
  }
  await renderText(
    ctx,
    lines.join("\n"),
    inlineRows(
      [
        [{ text: copy.talkToHumanButton, data: "sup:human", icon: "profile" }],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ],
      { config: store.botUiConfigJson }
    )
  )
}

async function clearAiSupportIfActive(
  storeId: string,
  chatId: number,
  screen: BotScreen
): Promise<BotScreen> {
  if (screen.aiSupportActiveUntil === null) return screen
  return patchScreen(storeId, chatId, { aiSupportActiveUntil: null }, screen)
}

export function registerBotHandlers(
  bot: Bot,
  store: Store,
  entitlement: StoreEntitlement,
  options?: { connectionId?: string | null }
): void {
  const botCtx: BotStoreContext = { store, entitlement }

  bot.use(async (ctx, next) => {
    const capture = await capturePrivateInboundMessage(
      ctx,
      store,
      options?.connectionId ?? null
    )
    if (capture?.duplicateInbound) {
      return
    }
    if (
      isPrivate(ctx) &&
      ctx.message &&
      "text" in ctx.message &&
      typeof ctx.message.text === "string"
    ) {
      const text = ctx.message.text
      const isPersistentKeyboardTap =
        !text.trim().startsWith("/") &&
        resolvePersistentActionFromText(store.botUiConfigJson, text) !== null
      if (
        shouldClearAutomationPauseForCustomerTrigger({
          conversation: capture?.conversation ?? null,
          text,
          isPersistentKeyboardTap,
        })
      ) {
        const resumed = await resumePausedBot(store.id, capture?.conversation ?? null)
        if (capture && resumed) capture.conversation = resumed
      }
    }
    await next()
  })

  bot.command("start", async (ctx) => {
    if (!isPrivate(ctx)) return
    await handleStart(ctx, botCtx)
  })
  bot.command(["products", "catalog"], async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen) return
    const customer = await ensureCustomer(ctx, store.id)
    if (customer) await openAction(ctx, botCtx, "catalog", customer, screen)
  })
  bot.command("search", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen || !ctx.chat) return
    const customer = await ensureCustomer(ctx, store.id)
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer?.languageCode ?? ctx.from?.language_code
    )
    await sendMiniAppMenuPrompt(ctx, store, locale)
  })
  bot.command("cart", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen || !ctx.chat) return
    const nextScreen = await clearAiSupportIfActive(store.id, ctx.chat.id, screen)
    const customer = await ensureCustomer(ctx, store.id)
    if (customer) await showCart(ctx, botCtx, customer, false, nextScreen)
  })
  for (const cmd of [
    "orders",
    "profile",
    "language",
  ] as const) {
    bot.command(cmd, async (ctx) => {
      if (!isPrivate(ctx)) return
      const screen = await requireStarted(ctx, store.id)
      if (!screen) return
      const customer = await ensureCustomer(ctx, store.id)
      if (customer) await openAction(ctx, botCtx, cmd, customer, screen)
    })
  }
  bot.command("support", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen || !ctx.chat) return
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer) return

    const inlineQuestion = typeof ctx.match === "string" ? ctx.match.trim() : ""
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode ?? ctx.from?.language_code
    )
    const copy = getBotCopy(locale)

    if (
      inlineQuestion &&
      store.aiAutoReplyConfigJson.enabled &&
      isAiAutoReplyConfigured()
    ) {
      const nextUntil = Date.now() + AI_SUPPORT_SESSION_TTL_MS
      const activeScreen = await patchScreen(
        store.id,
        ctx.chat.id,
        {
          aiSupportActiveUntil: nextUntil,
          awaitingSearch: false,
          awaitingTopupAmount: false,
        },
        screen
      )

      let recordedConversation = inboundCaptureMap.get(ctx)?.conversation ?? null
      if (!recordedConversation && ctx.message) {
        try {
          const recorded = await recordInboundMessage({
            storeId: store.id,
            customerId: customer.id,
            externalChatId: ctx.chat.id,
            type: "text",
            body: inlineQuestion,
            providerMessageId: String(ctx.message.message_id),
          })
          recordedConversation = recorded.conversation
          if (recorded.inserted) {
            publishInboxEvent(store.id, {
              type: "inbox.message.created",
              storeId: store.id,
              conversationId: recorded.conversation.id,
              message: recorded.message,
            })
            publishInboxEvent(store.id, {
              type: "inbox.conversation.updated",
              storeId: store.id,
              conversation: recorded.conversation,
            })
          }
        } catch (error) {
          console.error(
            JSON.stringify({
              scope: "bot-inbox",
              event: "record_support_inbound_failed",
              storeId: store.id,
              message: redactTelegramSecrets(
                error instanceof Error ? error.message : "Unknown error"
              ),
            })
          )
        }
      }

      const chatId = ctx.chat.id
      await handleTelegramAiAutoReply({
        ctx,
        store,
        customer,
        conversation: recordedConversation,
        connectionId: options?.connectionId ?? null,
        text: inlineQuestion,
        locale,
        supportSessionActive: true,
        extraButtonRows: buildSupportReplyFooter(copy),
        onOutcome: async (outcome) => {
          if (outcome === "replied") {
            await patchScreen(
              store.id,
              chatId,
              { aiSupportActiveUntil: Date.now() + AI_SUPPORT_SESSION_TTL_MS },
              activeScreen
            )
          } else {
            await patchScreen(
              store.id,
              chatId,
              { aiSupportActiveUntil: null },
              activeScreen
            )
            if (outcome === "cap_exceeded" || outcome === "failed") {
              await sendAiUnavailableNotice(ctx, store, copy)
            }
          }
        },
      })
      return
    }

    await openAction(ctx, botCtx, "support", customer, screen)
  })

  bot.on("message:text", async (ctx) => {
    if (!isPrivate(ctx)) return
    const text = ctx.message.text.trim()
    if (!text || text.startsWith("/")) return
    if (!ctx.chat) return
    const inbound = inboundCaptureMap.get(ctx)
    const matchedItem = resolvePersistentMenuItemFromText(store.botUiConfigJson, text)
    const automationAllowed = shouldRunBotAutomation(
      inbound?.conversation ?? null,
      { isCommand: matchedItem !== null }
    )
    if (!automationAllowed) return
    const customer = inbound?.customer ?? (await ensureCustomer(ctx, store.id))
    if (!customer) return
    if (matchedItem) {
      const startedScreen = await requireStarted(ctx, store.id)
      if (!startedScreen) return
      await openMenuItem(ctx, botCtx, matchedItem, customer, startedScreen)
      return
    }

    let screen = await readScreen(store.id, ctx.chat.id)
    const supportSessionActive = isAiSupportSessionActive(screen)
    if (screen.aiSupportActiveUntil !== null && !supportSessionActive) {
      screen = await patchScreen(
        store.id,
        ctx.chat.id,
        { aiSupportActiveUntil: null },
        screen
      )
    }

    if (screen.waiter?.stage === "contact_phone") {
      if (await handleWaiterPhoneCapture(ctx, botCtx, customer, text, screen)) {
        return
      }
    }
    if (screen.waiter?.stage === "contact_address") {
      if (
        await handleWaiterAddressCapture(
          ctx,
          botCtx,
          customer,
          { address: text },
          screen
        )
      ) {
        return
      }
    }

    if (screen.started) {
      if (screen.awaitingTopupAmount) {
        await handleTopupAmountText(ctx, botCtx, customer, text, screen)
        return
      }
      if (screen.awaitingSearch) {
        const nextScreen = await patchScreen(
          store.id,
          ctx.chat.id,
          {
            searchQuery: null,
            awaitingSearch: false,
          },
          screen
        )
        const locale = resolveBotLocale(
          store.botUiConfigJson,
          nextScreen,
          customer.languageCode ?? ctx.from?.language_code
        )
        await sendMiniAppMenuPrompt(ctx, store, locale)
        return
      }
    }

    const chatId = ctx.chat.id
    const baseLocale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode ?? ctx.from?.language_code
    )
    const locale = resolveReplyLocaleFromText(text, baseLocale)
    const copy = getBotCopy(locale)

    if (isPaymentTransferClaimText(text)) {
      if (supportSessionActive) {
        await patchScreen(
          store.id,
          chatId,
          { aiSupportActiveUntil: null },
          screen
        )
      }
      const slipLocale = resolvePaymentSlipLocale({
        text,
        customerLanguageCode: customer.languageCode ?? ctx.from?.language_code,
        fallbackLocale: locale,
      })
      await handleTelegramPaymentSlipRule({
        ctx,
        store,
        customer,
        conversation: inbound?.conversation ?? null,
        connectionId: options?.connectionId ?? null,
        locale: slipLocale,
        customerMessage: text,
        source: "text_claim",
      })
      return
    }

    const matchedRule = matchKeywordAutoReply(
      store.growthConfigJson?.keywordRules ?? [],
      text
    )
    if (matchedRule) {
      const targetUrl = matchedRule.productId
        ? `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(store.slug)}?product=${encodeURIComponent(matchedRule.productId)}`
        : `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(store.slug)}`
      const replyMarkup = matchedRule.attachStorefrontButton
        ? {
            inline_keyboard: [
              [
                {
                  text: locale === "km" ? "បើកហាង" : "Open Shop",
                  web_app: { url: targetUrl },
                },
              ],
            ],
          }
        : undefined
      await ctx.reply(matchedRule.replyText, {
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      })
      return
    }

    if (!supportSessionActive) {
      const catalogSnapshot = await publicCatalog(store.id).catch(() => null)
      const intent = classifyBotIntent({
        text,
        fallbackLocale: baseLocale,
        catalogProducts: catalogSnapshot?.products,
        supportSessionActive: false,
      })
      const intentLocale = intent.locale
      const km = intentLocale === "km"
      const ensureStartedScreen = async () =>
        screen.started
          ? screen
          : patchScreen(store.id, chatId, { started: true }, screen)

      if (intent.kind === "acknowledgement") {
        return
      }

      if (intent.kind === "greeting") {
        await showCleanGreetingOrResume(ctx, botCtx, customer, screen, {
          locale: intentLocale,
        })
        return
      }

      if (intent.kind === "orders") {
        const startedScreen = await ensureStartedScreen()
        await showOrders(ctx, store, customer, startedScreen)
        return
      }

      if (intent.kind === "support") {
        const startedScreen = await ensureStartedScreen()
        await openAction(ctx, botCtx, "support", customer, startedScreen)
        return
      }

      if (intent.kind === "language" && store.botUiConfigJson.language === "both") {
        const startedScreen = await ensureStartedScreen()
        await showLanguage(ctx, botCtx, customer, startedScreen)
        return
      }

      if (intent.kind === "catalog_browse") {
        await ensureStartedScreen()
        await sendMiniAppMenuPrompt(ctx, store, intentLocale)
        return
      }

      if (intent.kind === "delivery") {
        await ensureStartedScreen()
        const delivery = await getPublicStoreDelivery(store.id)
        const html = formatDeliverySummaryHtml({
          storeName: store.name,
          delivery,
          currency: store.currency,
          locale: intentLocale,
        })
        const menuBtn = buildMiniAppMenuButton(store.slug, intentLocale)
        const rows: BotButtonSpec[][] = [
          ...(menuBtn ? [[menuBtn]] : []),
          [
            {
              text: km ? "💬 ជជែកជាមួយបុគ្គលិក" : "💬 Talk to Team",
              data: "m:support",
            },
          ],
        ]
        await renderText(ctx, html, inlineRows(rows, { config: store.botUiConfigJson }))
        return
      }

      if (intent.kind === "location") {
        await ensureStartedScreen()
        const { html, mapUrl } = formatLocationSummaryHtml({
          storeName: store.name,
          location: store.location,
          locationDetail: store.locationJson,
          locale: intentLocale,
        })
        const menuBtn = buildMiniAppMenuButton(store.slug, intentLocale)
        const rows: BotButtonSpec[][] = []
        if (mapUrl) {
          rows.push([{ text: km ? "🗺 បើកផែនទី" : "🗺 Open Map", url: mapUrl }])
        }
        if (menuBtn) {
          rows.push([menuBtn])
        }
        rows.push([
          {
            text: km ? "💬 ជជែកជាមួយបុគ្គលិក" : "💬 Talk to Team",
            data: "m:support",
          },
        ])
        await renderText(ctx, html, inlineRows(rows, { config: store.botUiConfigJson }))
        return
      }

      if (intent.kind === "product_query") {
        await ensureStartedScreen()
        const html = formatProductMatchesHtml({
          matches: intent.matches,
          currency: store.currency,
          locale: intentLocale,
        })
        const menuBtn = buildMiniAppMenuButton(store.slug, intentLocale)
        const rows: BotButtonSpec[][] = menuBtn ? [[menuBtn]] : []
        await renderText(
          ctx,
          html,
          rows.length > 0
            ? inlineRows(rows, { config: store.botUiConfigJson })
            : undefined
        )
        return
      }
    }

    let aiOutcome: TelegramAiAutoReplyOutcome | null = null
    await handleTelegramAiAutoReply({
      ctx,
      store,
      customer,
      conversation: inbound?.conversation ?? null,
      connectionId: options?.connectionId ?? null,
      text,
      locale,
      supportSessionActive,
      extraButtonRows: supportSessionActive
        ? buildSupportReplyFooter(copy)
        : undefined,
      onOutcome: async (outcome) => {
        aiOutcome = outcome
        if (!supportSessionActive) return
        if (outcome === "replied") {
          await patchScreen(
            store.id,
            chatId,
            { aiSupportActiveUntil: Date.now() + AI_SUPPORT_SESSION_TTL_MS },
            screen
          )
        } else if (
          outcome === "needs_human" ||
          outcome === "cap_exceeded" ||
          outcome === "failed"
        ) {
          await patchScreen(
            store.id,
            chatId,
            { aiSupportActiveUntil: null },
            screen
          )
          if (outcome === "cap_exceeded" || outcome === "failed") {
            await sendAiUnavailableNotice(ctx, store, copy)
          }
        }
      },
    })

    if (
      !supportSessionActive &&
      aiOutcome !== "replied" &&
      aiOutcome !== "needs_human"
    ) {
      const allowed = await redis
        .set(
          fallbackMenuCooldownRedisKey(store.id, chatId),
          "1",
          "EX",
          FALLBACK_MENU_COOLDOWN_SECONDS,
          "NX"
        )
        .then((res) => res === "OK")
        .catch(() => false)
      if (allowed) {
        await showCleanGreetingOrResume(ctx, botCtx, customer, screen, {
          locale,
        })
      }
    }
  })

  bot.on("message:photo", async (ctx) => {
    if (!isPrivate(ctx) || !ctx.chat) return
    const inbound = inboundCaptureMap.get(ctx)
    const customer = inbound?.customer ?? (await ensureCustomer(ctx, store.id))
    if (!customer) return
    const caption = ctx.message.caption?.trim() ?? ""
    const mediaGroupId = ctx.message.media_group_id ?? null
    const pendingOrder = await latestKhqrOrder(store.id, customer.id)
    const isAwaitingSlipPhoto = Boolean(
      pendingOrder &&
        (pendingOrder.paymentStatus === "unpaid" ||
          pendingOrder.paymentStatus === "awaiting_verification" ||
          pendingOrder.paymentStatus === "rejected") &&
        pendingOrder.fulfillmentStatus === "pending"
    )
    const screen = await readScreen(store.id, ctx.chat.id)
    const baseLocale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode ?? ctx.from?.language_code
    )

    if (isAwaitingSlipPhoto) {
      await ingestSlip(ctx, store, screen, {
        customer,
        order: pendingOrder,
        image: inbound?.photoBuffer,
        conversation: inbound?.conversation ?? null,
        connectionId: options?.connectionId ?? null,
        locale: baseLocale,
        caption,
        mediaGroupId,
      })
      return
    }

    if (
      !shouldRunBotAutomation(inbound?.conversation ?? null, {
        isCommand: false,
      })
    ) {
      return
    }

    const slipLocale = resolvePaymentSlipLocale({
      text: caption,
      customerLanguageCode: customer.languageCode ?? ctx.from?.language_code,
      fallbackLocale: baseLocale,
    })

    if (isPaymentTransferClaimText(caption)) {
      await handleTelegramPaymentSlipRule({
        ctx,
        store,
        customer,
        conversation: inbound?.conversation ?? null,
        connectionId: options?.connectionId ?? null,
        locale: slipLocale,
        customerMessage: caption,
        source: "photo_caption_claim",
        mediaGroupId,
      })
      return
    }

    let photoBytes = inbound?.photoBuffer
    if (!photoBytes) {
      const fileId = ctx.message.photo.at(-1)?.file_id
      if (fileId) {
        photoBytes = await downloadTelegramFile(ctx, fileId).catch(() => undefined)
      }
    }

    const visionResult = photoBytes
      ? await classifyPaymentSlipImage({
          image: photoBytes,
          caption: caption || null,
        })
      : null

    if (visionResult === true) {
      await handleTelegramPaymentSlipRule({
        ctx,
        store,
        customer,
        conversation: inbound?.conversation ?? null,
        connectionId: options?.connectionId ?? null,
        locale: slipLocale,
        customerMessage: caption || "Customer sent a payment slip photo.",
        source: "photo_vision_slip",
        mediaGroupId,
      })
      return
    }

    // Fail closed on vision failure/timeout (null); for confirmed non-slip photos with captions,
    // allow normal AI text handling if eligible.
    if (visionResult === false && caption) {
      const supportSessionActive = isAiSupportSessionActive(screen)
      const copy = getBotCopy(baseLocale)
      await handleTelegramAiAutoReply({
        ctx,
        store,
        customer,
        conversation: inbound?.conversation ?? null,
        connectionId: options?.connectionId ?? null,
        text: caption,
        locale: baseLocale,
        supportSessionActive,
        extraButtonRows: supportSessionActive
          ? buildSupportReplyFooter(copy)
          : undefined,
      })
    }
  })

  bot.on("message:contact", async (ctx) => {
    if (!isPrivate(ctx) || !ctx.chat) return
    const phone = ctx.message.contact?.phone_number
    if (!phone) return
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer) return
    const screen = await readScreen(store.id, ctx.chat.id)
    await handleWaiterPhoneCapture(ctx, botCtx, customer, phone, screen)
  })

  bot.on("message:location", async (ctx) => {
    if (!isPrivate(ctx) || !ctx.chat) return
    const loc = ctx.message.location
    if (!loc) return
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer) return
    const screen = await readScreen(store.id, ctx.chat.id)
    const formatted = `Location pin (${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)})`
    await handleWaiterAddressCapture(
      ctx,
      botCtx,
      customer,
      { address: formatted, latitude: loc.latitude, longitude: loc.longitude },
      screen
    )
  })

  bot.on("callback_query:data", async (ctx) => {
    if (!isPrivate(ctx)) {
      await ctx.answerCallbackQuery()
      return
    }
    await onCallback(ctx, botCtx, options?.connectionId ?? null)
  })

  bot.on("message_reaction", async (ctx) => {
    const reactionUpdate = ctx.messageReaction
    if (
      !reactionUpdate ||
      reactionUpdate.chat.type !== "private" ||
      reactionUpdate.user?.is_bot ||
      reactionUpdate.actor_chat
    ) {
      return
    }
    const emojis = extractTelegramEmojiReactions(reactionUpdate.new_reaction)
    const reactedAt = reactionUpdate.date
      ? new Date(reactionUpdate.date * 1000).toISOString()
      : undefined
    const updated = await updateMessageReactionsByProviderId({
      storeId: store.id,
      externalChatId: reactionUpdate.chat.id,
      providerMessageId: String(reactionUpdate.message_id),
      actor: "customer",
      emojis,
      reactedAt,
    }).catch((error) => {
      console.error(
        JSON.stringify({
          scope: "bot-inbox",
          event: "message_reaction_update_failed",
          storeId: store.id,
          message: redactTelegramSecrets(
            error instanceof Error ? error.message : "Unknown error"
          ),
        })
      )
      return null
    })
    if (!updated) return
    publishInboxEvent(store.id, {
      type: "inbox.message.updated",
      storeId: store.id,
      conversationId: updated.conversationId,
      message: updated,
    })
  })
}

async function requireStarted(
  ctx: Context,
  storeId: string
): Promise<BotScreen | null> {
  const chatId = ctx.chat?.id
  if (!chatId) return null
  const screen = await readScreen(storeId, chatId)
  if (screen.started) return screen
  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({
      text: "Send /start first to begin.",
    })
  }
  await renderText(ctx, "Please send /start to start the bot.", inlineRows([]))
  return null
}

async function handleStart(
  ctx: Context,
  botCtx: BotStoreContext
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  const payload = typeof ctx.match === "string" ? ctx.match.trim() : ""

  const captured = inboundCaptureMap.get(ctx)
  const [customer, screen] = await Promise.all([
    chat
      ? (captured?.customer ??
        ensureCustomer(ctx, store.id, { forceRefresh: true }))
      : Promise.resolve(null),
    chat
      ? patchScreen(store.id, chat, {
          started: true,
          categoryId: null,
          searchQuery: null,
          awaitingSearch: false,
          awaitingTopupAmount: false,
          aiSupportActiveUntil: null,
          page: 0,
        })
      : Promise.resolve(null),
  ])

  if (chat && payload.startsWith("link_")) {
    try {
      await bindStaffLink({
        storeId: store.id,
        token: payload.slice("link_".length),
        telegramChatId: chat,
        telegramUsername: ctx.from?.username,
      })
      await renderText(
        ctx,
        "This chat will receive staff alerts for the store.",
        inlineRows([BACK_TO_MENU])
      )
      return
    } catch (error) {
      const message =
        error instanceof AppError ? error.message : "Could not link Telegram."
      await renderText(ctx, message, inlineRows([BACK_TO_MENU]))
      return
    }
  }

  const postToken = parsePostToken(payload)
  if (postToken && customer) {
    // Tracking must never keep a customer out of the shop.
    await recordChannelPostVisit({
      storeId: store.id,
      customerId: customer.id,
      token: postToken,
    }).catch((error) => {
      console.error(
        JSON.stringify({
          scope: "channel-post-visit",
          storeId: store.id,
          message: error instanceof Error ? error.message : "Error",
        })
      )
    })
  }

  const linkedItems = parseItemsStartPayload(payload)
  if (linkedItems.length > 0) {
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen ?? undefined,
      customer?.languageCode ?? ctx.from?.language_code
    )
    await sendMiniAppMenuPrompt(ctx, store, locale, { items: linkedItems })
    return
  }

  const deepLinkedProductId = parseProductDeepLink(payload)
  if (deepLinkedProductId) {
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen ?? undefined,
      customer?.languageCode ?? ctx.from?.language_code
    )
    await sendMiniAppMenuPrompt(ctx, store, locale, {
      productId: deepLinkedProductId,
    })
    return
  }
  if (isCatalogDeepLink(payload)) {
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen ?? undefined,
      customer?.languageCode ?? ctx.from?.language_code
    )
    await sendMiniAppMenuPrompt(ctx, store, locale)
    return
  }
  await showCleanGreetingOrResume(ctx, botCtx, customer, screen ?? undefined)
}

const BUILTIN_BOT_MENU_ACTIONS = new Set<string>([
  "catalog",
  "orders",
  "wallet",
  "profile",
  "language",
  "transactions",
  "keys",
  "support",
  "miniapp",
])

function isBuiltinBotMenuAction(value: string): value is BuiltinBotMenuAction {
  return BUILTIN_BOT_MENU_ACTIONS.has(value)
}

async function openMenuItem(
  ctx: Context,
  botCtx: BotStoreContext,
  item: BotMenuItem,
  customer: Customer,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  if (!isPrivate(ctx) || !chat) return

  if (item.action === "reply") {
    await clearAiSupportIfActive(store.id, chat, screen)
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode
    )
    const copy = getBotCopy(locale)
    const replyBody = item.replyText?.trim() || "Thanks for reaching out!"
    await renderText(
      ctx,
      escapeHtml(replyBody),
      inlineRows([[{ text: copy.menuButton, data: "m:home", icon: "home" }]], {
        config: store.botUiConfigJson,
      })
    )
    return
  }

  if (item.action === "url") {
    const nextScreen = await clearAiSupportIfActive(store.id, chat, screen)
    if (item.url && isValidBotButtonUrl(item.url)) {
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        nextScreen,
        customer.languageCode
      )
      const copy = getBotCopy(locale)
      await renderText(
        ctx,
        `<b>${escapeHtml(item.label)}</b>`,
        inlineRows(
          [
            [
              {
                text: item.label,
                url: item.url,
                icon: "language",
                fallbackEmoji: "🔗",
              },
            ],
            [{ text: copy.menuButton, data: "m:home", icon: "home" }],
          ],
          { config: store.botUiConfigJson }
        )
      )
      return
    }
    await showHome(ctx, botCtx, customer, nextScreen)
    return
  }

  await openAction(ctx, botCtx, item.action, customer, screen)
}

async function openAction(
  ctx: Context,
  botCtx: BotStoreContext,
  action: BotMenuAction,
  customer: Customer,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  if (!isPrivate(ctx) || !chat) return

  if (action !== "support") {
    screen = await clearAiSupportIfActive(store.id, chat, screen)
  }

  if (action === "catalog" || action === "miniapp") {
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode
    )
    await sendMiniAppMenuPrompt(ctx, store, locale)
    return
  }
  if (action === "orders") {
    await showOrders(ctx, store, customer, screen)
    return
  }
  if (
    action === "wallet" ||
    action === "transactions" ||
    action === "keys" ||
    action === "reply" ||
    action === "url"
  ) {
    await showHome(ctx, botCtx, customer, screen)
    return
  }
  if (action === "profile") {
    await showProfile(ctx, botCtx, customer, screen)
    return
  }
  if (action === "language") {
    await showLanguage(ctx, botCtx, customer, screen)
    return
  }

  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const aiAvailable =
    store.aiAutoReplyConfigJson.enabled && isAiAutoReplyConfigured()
  const supportTag = formatSupportTag(store.supportHandle)
  const supportLines = [
    `<b>${copy.supportTitle}</b>`,
    "",
    escapeHtml(store.botUiConfigJson.supportText || copy.supportDefault),
  ]
  if (aiAvailable) {
    supportLines.push("", escapeHtml(copy.supportAiHint))
  }
  if (supportTag) {
    supportLines.push("", `${copy.directContact}: ${escapeHtml(supportTag)}`)
  }
  const supportActionRow: BotButtonSpec[] = aiAvailable
    ? [
        {
          text: copy.askAiButton,
          data: "sup:ai",
          icon: "support",
          style: "primary",
        },
        { text: copy.talkToHumanButton, data: "sup:human", icon: "profile" },
      ]
    : [{ text: copy.talkToHumanButton, data: "sup:human", icon: "profile" }]
  const supportMenuBtn = buildMiniAppMenuButton(store.slug, locale)
  await renderText(
    ctx,
    supportLines.join("\n"),
    inlineRows(
      [
        supportActionRow,
        [
          ...(supportMenuBtn ? [supportMenuBtn] : []),
          { text: copy.menuButton, data: "m:home", icon: "home" },
        ],
      ],
      { config: store.botUiConfigJson }
    )
  )
}

async function onCallback(
  ctx: Context,
  botCtx: BotStoreContext,
  connectionId?: string | null
): Promise<void> {
  const { store } = botCtx
  const data = ctx.callbackQuery?.data ?? ""
  const chat = ctx.chat?.id
  if (!chat) return

  if (data.startsWith("ord:approve:") || data.startsWith("ord:reject:")) {
    await staffDecision(ctx, store, data)
    return
  }

  const existingConversation = await findStoreConversationByChat(
    store.id,
    chat
  ).catch(() => null)
  if (
    shouldClearAutomationPauseForCustomerTrigger({
      conversation: existingConversation,
      isCustomerCallback: true,
    })
  ) {
    await resumePausedBot(store.id, existingConversation)
  }

  const screen = data.startsWith("w:")
    ? await patchScreen(store.id, chat, { started: true })
    : await requireStarted(ctx, store.id)
  if (!screen) return

  const customer = await ensureCustomer(ctx, store.id)
  if (!customer) {
    await ctx.answerCallbackQuery()
    return
  }

  let answered = false
  let expiredCallback = false
  const answerOnce = async (
    options?: Parameters<Context["answerCallbackQuery"]>[0]
  ): Promise<boolean> => {
    if (answered) return !expiredCallback
    answered = true
    try {
      await ctx.answerCallbackQuery(options)
      return true
    } catch (error) {
      if (isExpiredCallbackError(error)) {
        expiredCallback = true
        return false
      }
      return true
    }
  }

  const lockKey = `botlock:${store.id}:${chat}`
  const lockToken = randomUUID()
  const acquired = await redis
    .set(lockKey, lockToken, "PX", 10_000, "NX")
    .catch(() => "OK")
  if (acquired !== "OK") {
    await answerOnce({ text: "Updating..." })
    return
  }

  try {
    if (
      data.startsWith("w:") &&
      (await handleWaiterCallback(ctx, botCtx, customer, data, screen, answerOnce))
    ) {
      return
    }
    if (data === "m:home") {
      if (!(await answerOnce())) return
      const nextScreen = await clearAiSupportIfActive(store.id, chat, screen)
      await showHome(ctx, botCtx, customer, nextScreen)
    } else if (data === "m:cart") {
      if (!(await answerOnce())) return
      const nextScreen = await clearAiSupportIfActive(store.id, chat, screen)
      await showCart(ctx, botCtx, customer, false, nextScreen)
    } else if (data === "m:search") {
      if (!(await answerOnce())) return
      const nextScreen = await clearAiSupportIfActive(store.id, chat, screen)
      await showSearchPrompt(ctx, botCtx, nextScreen)
    } else if (data === "sup:ai") {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      const copy = getBotCopy(locale)
      if (!store.aiAutoReplyConfigJson.enabled || !isAiAutoReplyConfigured()) {
        await sendAiUnavailableNotice(ctx, store, copy)
        return
      }
      await patchScreen(
        store.id,
        chat,
        {
          aiSupportActiveUntil: Date.now() + AI_SUPPORT_SESSION_TTL_MS,
          awaitingSearch: false,
          awaitingTopupAmount: false,
        },
        screen
      )
      await renderText(
        ctx,
        escapeHtml(copy.aiSupportPrompt),
        inlineRows(buildSupportReplyFooter(copy), {
          config: store.botUiConfigJson,
        })
      )
    } else if (data === "sup:end") {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      const copy = getBotCopy(locale)
      await clearAiSupportIfActive(store.id, chat, screen)
      const endMenuBtn = buildMiniAppMenuButton(store.slug, locale)
      await renderText(
        ctx,
        escapeHtml(copy.aiSupportEnded),
        inlineRows(
          [
            [
              ...(endMenuBtn ? [endMenuBtn] : []),
              { text: copy.menuButton, data: "m:home", icon: "home" },
            ],
          ],
          { config: store.botUiConfigJson }
        )
      )
    } else if (data === "sup:human") {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      const copy = getBotCopy(locale)
      await clearAiSupportIfActive(store.id, chat, screen)
      await handoverTelegramSupportToHuman({
        store,
        customer,
        chatId: chat,
        connectionId: connectionId ?? null,
        customerMessage: "Customer requested human support via Telegram /support.",
      }).catch(() => null)
      const supportTag = formatSupportTag(store.supportHandle)
      const lines = [escapeHtml(copy.humanHandoverConfirmed)]
      if (supportTag) {
        lines.push("", `${copy.directContact}: ${escapeHtml(supportTag)}`)
      }
      const humanMenuBtn = buildMiniAppMenuButton(store.slug, locale)
      await renderText(
        ctx,
        lines.join("\n"),
        inlineRows(
          [
            [
              ...(humanMenuBtn ? [humanMenuBtn] : []),
              { text: copy.menuButton, data: "m:home", icon: "home" },
            ],
          ],
          { config: store.botUiConfigJson }
        )
      )
    } else if (data === "sc:clear") {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
    } else if (data === "lang:en" || data === "lang:km") {
      const nextScreen = await clearAiSupportIfActive(store.id, chat, screen)
      await handleSelectLanguage(
        ctx,
        botCtx,
        customer,
        data === "lang:km" ? "km" : "en",
        nextScreen
      )
      return
    } else if (data === "cv:list" || data === "cv:image") {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
    } else if (data === "cvp:list" || data === "cvp:image") {
      const catalogView = data === "cvp:image" ? "image" : "list"
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { catalogView, imageIndex: 0, page: 0 },
        screen
      )
      await ctx.answerCallbackQuery({
        text:
          catalogView === "image"
            ? "Switched to Image view"
            : "Switched to List view",
      })
      await showProfile(ctx, botCtx, customer, nextScreen, true)
      return
    } else if (data.startsWith("iv:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
    } else if (data === "q:imgpage") {
      const catalog = await publicCatalog(store.id)
      const filtered = filterCatalogProducts(catalog, screen)
      const pageSize = resolveCatalogViewPageSize("image", store.botUiConfigJson)
      const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
      const current = Math.min(screen.page, pageCount - 1) + 1
      await ctx.answerCallbackQuery({
        text: `Page ${current} of ${pageCount} (${filtered.length} products)`,
      })
      return
    } else if (data === "q:page") {
      const catalog = await publicCatalog(store.id)
      const filtered = filterCatalogProducts(catalog, screen)
      const pageSize = resolveCatalogPageSize(store.botUiConfigJson)
      const pageCount = Math.max(
        1,
        Math.ceil(filtered.length / pageSize)
      )
      const current = Math.min(screen.page, pageCount - 1) + 1
      await ctx.answerCallbackQuery({
        text: `Page ${current} of ${pageCount} (${filtered.length} products)`,
      })
      return
    } else if (data === "q:oos") {
      await ctx.answerCallbackQuery({
        text: "This item is currently out of stock.",
      })
      return
    } else if (data === "q:noop") {
      await ctx.answerCallbackQuery({ text: `Quantity: ${screen.qty}` })
      return
    } else if (data === "q:-") {
      await updateProductSelection(ctx, botCtx, { qtyDelta: -1 }, screen)
      return
    } else if (data === "q:+") {
      await updateProductSelection(ctx, botCtx, { qtyDelta: 1 }, screen)
      return
    } else if (data.startsWith("mb:")) {
      if (!(await answerOnce())) return
      const idx = Number.parseInt(data.slice(3), 10)
      const item =
        Number.isInteger(idx) && idx >= 0
          ? store.botUiConfigJson.persistentMenu[idx]
          : undefined
      if (item) {
        await openMenuItem(ctx, botCtx, item, customer, screen)
      } else {
        await showHome(ctx, botCtx, customer, screen)
      }
    } else if (data.startsWith("m:")) {
      if (!(await answerOnce())) return
      const action = data.slice(2)
      if (isBuiltinBotMenuAction(action)) {
        await openAction(ctx, botCtx, action, customer, screen)
      } else {
        await showHome(ctx, botCtx, customer, screen)
      }
    } else if (data.startsWith("g:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
    } else if (data.startsWith("n:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
    } else if (data.startsWith("pa:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
      return
    } else if (data.startsWith("ci:")) {
      await handleCartItemAdjust(ctx, botCtx, customer, data.slice(3), screen)
      return
    } else if (data === "co:wallet" || data === "co:khqr") {
      const method = data === "co:wallet" ? "wallet" : "khqr_direct"
      await checkoutCart(ctx, botCtx, customer, method, screen)
      return
    } else if (data === "co:cod") {
      if (!(await answerOnce())) return
      await startCartInChatCheckout(ctx, botCtx, customer, screen)
      return
    } else if (data === "co:clear") {
      const cleared = await clearCart(store.id, chat, screen)
      await ctx.answerCallbackQuery({ text: "Cart cleared" })
      await showCart(ctx, botCtx, customer, true, cleared)
      return
    } else if (data.startsWith("p:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale, {
        productId: data.slice(2),
      })
    } else if (data.startsWith("v:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
      return
    } else if (data.startsWith("b:")) {
      if (!(await answerOnce())) return
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode ?? ctx.from?.language_code
      )
      await sendMiniAppMenuPrompt(ctx, store, locale)
    } else if (data.startsWith("k:") || data.startsWith("w:")) {
      const method = data.startsWith("k:") ? "khqr_direct" : "wallet"
      const parts = data.slice(2).split(":")
      const variantId = parts[0] ?? ""
      const parsedQty = parts[1] ? Number.parseInt(parts[1], 10) : 1
      const qty =
        Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 99
          ? parsedQty
          : 1
      await payVariant(ctx, botCtx, customer, variantId, method, qty, screen)
    } else if (data.startsWith("s:")) {
      await ctx.answerCallbackQuery({
        text: "Send the transfer slip as a photo in this chat.",
      })
      return
    } else if (data.startsWith("c:")) {
      await handleCheckOrderPayment(ctx, store.id, customer, data.slice(2), screen)
      return
    } else if (data.startsWith("x:")) {
      await handleCancelOrder(ctx, store.id, customer, data.slice(2), screen)
      return
    } else if (data === "wpg:khqr") {
      await showTopupAmountPrompt(ctx, botCtx, screen)
      return
    } else if (data.startsWith("us:")) {
      await ctx.answerCallbackQuery({
        text: "Send your transfer slip photo in this chat.",
      })
      return
    } else if (data.startsWith("t:")) {
      await handleKhqrTopup(ctx, botCtx, customer, Number(data.slice(2)), screen)
      return
    } else if (data.startsWith("u:")) {
      await handleCheckWalletTopup(ctx, store.id, customer, data.slice(2), screen)
      return
    } else {
      await answerOnce()
      return
    }
    await answerOnce()
  } catch (error) {
    if (error instanceof CommerceError && error.code === "INSUFFICIENT_WALLET") {
      const details = error.details as
        | { balanceMinor?: number; amountMinor?: number }
        | undefined
      const balanceLabel =
        typeof details?.balanceMinor === "number"
          ? formatMinor(details.balanceMinor, store.currency)
          : formatMinor(0, store.currency)
      const neededLabel =
        typeof details?.amountMinor === "number"
          ? formatMinor(details.amountMinor, store.currency)
          : null
      const khqrData =
        data === "w:pay:wallet"
          ? "w:pay:khqr_direct"
          : data === "co:wallet"
            ? "co:khqr"
            : null
      const fallbackKhqrData =
        khqrData && (await storeAcceptsKhqr(store)) ? khqrData : null
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode
      )
      const copy = getBotCopy(locale)
      const actionRows: Array<Array<BotButtonSpec>> = []
      if (fallbackKhqrData) {
        actionRows.push([
          { text: copy.payKhqrShort, data: fallbackKhqrData, icon: "khqr" },
        ])
      }
      const walletMenuBtn = buildMiniAppMenuButton(store.slug, locale)
      actionRows.push([
        ...(walletMenuBtn ? [walletMenuBtn] : []),
        { text: copy.menuButton, data: "m:home", icon: "home" },
      ])
      await answerOnce({ text: copy.notEnoughWalletTitle })
      await renderText(
        ctx,
        neededLabel
          ? `<b>${copy.notEnoughWalletTitle}</b>\n${copy.walletBalance}: <b>${escapeHtml(balanceLabel)}</b> · ${copy.total}: <b>${escapeHtml(neededLabel)}</b>`
          : `<b>${copy.notEnoughWalletTitle}</b>\n${copy.walletBalance}: <b>${escapeHtml(balanceLabel)}</b>`,
        inlineRows(actionRows, { config: store.botUiConfigJson })
      )
      return
    }
    if (isPaymentCallback(data)) {
      // The tap was already answered with "Generating KHQR...", and Telegram
      // shows only one answer per tap, so the reason has to be a chat message.
      await answerOnce()
      await sendPaymentFailure(ctx, botCtx, customer, data, error, screen)
      return
    }
    const message =
      error instanceof AppError || error instanceof CommerceError
        ? error.message
        : "That action failed."
    await answerOnce({ text: message.slice(0, 180) })
  } finally {
    await redis
      .eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        1,
        lockKey,
        lockToken
      )
      .catch(() => undefined)
  }
}
