import { randomUUID } from "node:crypto"
import type { Bot, Context } from "grammy"
import sharp from "sharp"

import {
  formatMinor,
  parseProductDeepLink,
  type BotMenuAction,
  type InboxConversation,
} from "@hangbong/contracts"
import {
  CommerceError,
  findStoreConversationByChat,
  recordInboundEvent,
  recordInboundMessage,
  updateMessageReactionsByProviderId,
  type Customer,
  type Store,
  type StoreEntitlement,
} from "@hangbong/db"

import { env } from "../env.js"
import { handleTelegramAiAutoReply } from "../lib/ai-reply.js"
import { AppError } from "../lib/errors.js"
import { escapeHtml } from "../lib/html.js"
import { redactTelegramSecrets, uploadPrivateMedia } from "../lib/media.js"
import { redis } from "../lib/redis.js"
import { publishInboxEvent } from "../lib/ws-hub.js"
import { enqueueChannelInbound } from "../queues.js"
import { publicCatalog } from "../modules/catalog/service.js"
import { ensureTelegramConnectionForStore } from "../modules/channels/service.js"
import {
  classifyInboundPrivateMessage,
  shouldRunBotAutomation,
} from "../modules/inbox/handover-pure.js"
import { latestKhqrOrder } from "../modules/orders/service.js"
import { bindStaffLink } from "../modules/stores/service.js"

import {
  handleCheckWalletTopup,
  handleKhqrTopup,
  handleSelectLanguage,
  handleStaticTestTopup,
  handleTopupAmountText,
  showKeys,
  showLanguage,
  showOrders,
  showProfile,
  showTopupAmountPrompt,
  showTransactions,
  showWallet,
} from "./account.js"
import { handleCartItemAdjust, handleProductAddToCart, showCart } from "./cart.js"
import {
  filterCatalogProducts,
  resolveCatalogPageSize,
  resolveCatalogViewPageSize,
  showCatalog,
  showHome,
  showProduct,
  showSearchPrompt,
  updateProductSelection,
} from "./catalog.js"
import { extractTelegramEmojiReactions } from "./handlers-pure.js"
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
} from "./i18n.js"
import {
  inlineRows,
  miniAppKeyboard,
  persistentKeyboard,
  type BotButtonSpec,
} from "./renderer.js"
import {
  clearCart,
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

  const customer = await ensureCustomer(ctx, storeId)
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
    const query = typeof ctx.match === "string" ? ctx.match.trim() : ""
    if (!query) {
      await showSearchPrompt(ctx, botCtx, screen)
      return
    }
    const [customer, nextScreen] = await Promise.all([
      ensureCustomer(ctx, store.id),
      patchScreen(
        store.id,
        ctx.chat.id,
        {
          searchQuery: query.slice(0, 80),
          awaitingSearch: false,
          categoryId: null,
          imageIndex: 0,
          page: 0,
        },
        screen
      ),
    ])
    if (!customer) return
    await showCatalog(ctx, botCtx, false, nextScreen)
  })
  bot.command("cart", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen) return
    const customer = await ensureCustomer(ctx, store.id)
    if (customer) await showCart(ctx, botCtx, customer, false, screen)
  })
  for (const cmd of [
    "orders",
    "wallet",
    "profile",
    "language",
    "transactions",
    "keys",
    "support",
  ] as const) {
    bot.command(cmd, async (ctx) => {
      if (!isPrivate(ctx)) return
      const screen = await requireStarted(ctx, store.id)
      if (!screen) return
      const customer = await ensureCustomer(ctx, store.id)
      if (customer) await openAction(ctx, botCtx, cmd, customer, screen)
    })
  }

  bot.on("message:text", async (ctx) => {
    if (!isPrivate(ctx)) return
    const text = ctx.message.text.trim()
    if (!text || text.startsWith("/")) return
    if (!ctx.chat) return
    const inbound = inboundCaptureMap.get(ctx)
    const automationAllowed = shouldRunBotAutomation(
      inbound?.conversation ?? null,
      { isCommand: false }
    )
    if (!automationAllowed) return
    const customer = inbound?.customer ?? (await ensureCustomer(ctx, store.id))
    if (!customer) return

    const action = resolvePersistentActionFromText(store.botUiConfigJson, text)
    if (action) {
      const startedScreen = await requireStarted(ctx, store.id)
      if (!startedScreen) return
      await openAction(ctx, botCtx, action, customer, startedScreen)
      return
    }

    const screen = await readScreen(store.id, ctx.chat.id)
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
            searchQuery: text.slice(0, 80),
            awaitingSearch: false,
            categoryId: null,
            imageIndex: 0,
            page: 0,
          },
          screen
        )
        await showCatalog(ctx, botCtx, false, nextScreen)
        return
      }
    }

    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode ?? ctx.from?.language_code
    )
    await handleTelegramAiAutoReply({
      ctx,
      store,
      customer,
      conversation: inbound?.conversation ?? null,
      connectionId: options?.connectionId ?? null,
      text,
      locale,
    })
  })

  bot.on("message:photo", async (ctx) => {
    if (!isPrivate(ctx) || !ctx.chat) return
    const inbound = inboundCaptureMap.get(ctx)
    const customer = inbound?.customer ?? (await ensureCustomer(ctx, store.id))
    if (!customer) return
    const pendingOrder = await latestKhqrOrder(store.id, customer.id)
    const isAwaitingSlipPhoto = Boolean(
      pendingOrder &&
        pendingOrder.paymentStatus === "unpaid" &&
        pendingOrder.fulfillmentStatus === "pending"
    )
    if (
      !shouldRunBotAutomation(inbound?.conversation ?? null, {
        isCommand: false,
        isAwaitingSlipPhoto,
      })
    ) {
      return
    }
    const screen = isAwaitingSlipPhoto
      ? await readScreen(store.id, ctx.chat.id)
      : await requireStarted(ctx, store.id)
    if (!screen) return
    await ingestSlip(ctx, store, screen, {
      customer,
      order: pendingOrder,
      image: inbound?.photoBuffer,
    })
  })

  bot.on("callback_query:data", async (ctx) => {
    if (!isPrivate(ctx)) {
      await ctx.answerCallbackQuery()
      return
    }
    await onCallback(ctx, botCtx)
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

  const [customer, screen] = await Promise.all([
    chat ? ensureCustomer(ctx, store.id) : Promise.resolve(null),
    chat
      ? patchScreen(store.id, chat, {
          started: true,
          categoryId: null,
          searchQuery: null,
          awaitingSearch: false,
          awaitingTopupAmount: false,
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

  if (chat) {
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer?.languageCode
    )
    const copy = getBotCopy(locale)
    await ctx
      .reply(copy.interfaceSynced, {
        reply_markup: persistentKeyboard(store.botUiConfigJson, locale),
      })
      .catch(() => undefined)
  }

  const deepLinkedProductId = parseProductDeepLink(payload)
  if (deepLinkedProductId) {
    await showProduct(ctx, botCtx, deepLinkedProductId, screen ?? undefined)
    return
  }
  if ((payload === "products" || payload === "catalog") && customer && screen) {
    await showCatalog(ctx, botCtx, false, screen)
    return
  }
  await showHome(ctx, botCtx, customer, screen ?? undefined)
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

  if (action === "catalog") {
    const nextScreen = await patchScreen(
      store.id,
      chat,
      {
        categoryId: null,
        searchQuery: null,
        awaitingSearch: false,
        awaitingTopupAmount: false,
        imageIndex: 0,
        page: 0,
      },
      screen
    )
    await showCatalog(ctx, botCtx, Boolean(ctx.callbackQuery), nextScreen)
    return
  }
  if (action === "orders") {
    await showOrders(ctx, store, customer, screen)
    return
  }
  if (action === "wallet") {
    await showWallet(ctx, botCtx, customer, screen)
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
  if (action === "transactions") {
    await showTransactions(ctx, store, customer, screen)
    return
  }
  if (action === "keys") {
    await showKeys(ctx, store, customer, screen)
    return
  }
  if (action === "miniapp") {
    const miniAppUrl = `${env.MINI_APP_BASE_URL}/s/${store.slug}`
    if (miniAppUrl.startsWith("https://")) {
      await renderText(
        ctx,
        "Open the shop.",
        miniAppKeyboard(store.botUiConfigJson.menuButtonText, miniAppUrl, {
          config: store.botUiConfigJson,
        })
      )
    } else {
      const nextScreen = await patchScreen(
        store.id,
        chat,
        {
          categoryId: null,
          searchQuery: null,
          awaitingSearch: false,
          page: 0,
        },
        screen
      )
      await showCatalog(ctx, botCtx, false, nextScreen)
    }
    return
  }

  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const supportTag = formatSupportTag(store.supportHandle)
  const supportLines = [
    `<b>${copy.supportTitle}</b>`,
    "",
    escapeHtml(store.botUiConfigJson.supportText || copy.supportDefault),
  ]
  if (supportTag) {
    supportLines.push("", `${copy.directContact}: ${escapeHtml(supportTag)}`)
  }
  await renderText(
    ctx,
    supportLines.join("\n"),
    inlineRows(
      [
        [{ text: copy.browseShop, data: "m:catalog", icon: "catalog" }],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ],
      { config: store.botUiConfigJson }
    )
  )
}

async function onCallback(
  ctx: Context,
  botCtx: BotStoreContext
): Promise<void> {
  const { store } = botCtx
  const data = ctx.callbackQuery?.data ?? ""
  const chat = ctx.chat?.id
  if (!chat) return

  if (data.startsWith("ord:approve:") || data.startsWith("ord:reject:")) {
    await staffDecision(ctx, store, data)
    return
  }

  const screen = await requireStarted(ctx, store.id)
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
    if (data === "m:home") {
      if (!(await answerOnce())) return
      await showHome(ctx, botCtx, customer, screen)
    } else if (data === "m:cart") {
      if (!(await answerOnce())) return
      await showCart(ctx, botCtx, customer, false, screen)
    } else if (data === "m:search") {
      if (!(await answerOnce())) return
      await showSearchPrompt(ctx, botCtx, screen)
    } else if (data === "sc:clear") {
      if (!(await answerOnce())) return
      const nextScreen = await patchScreen(
        store.id,
        chat,
        {
          searchQuery: null,
          awaitingSearch: false,
          categoryId: null,
          imageIndex: 0,
          page: 0,
        },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data === "lang:en" || data === "lang:km") {
      await handleSelectLanguage(
        ctx,
        botCtx,
        customer,
        data === "lang:km" ? "km" : "en",
        screen
      )
      return
    } else if (data === "cv:list" || data === "cv:image") {
      if (!(await answerOnce())) return
      const catalogView = data === "cv:image" ? "image" : "list"
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { catalogView, imageIndex: 0, page: 0 },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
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
      const parsed = Number.parseInt(data.slice(3), 10)
      const nextScreen = await patchScreen(
        store.id,
        chat,
        {
          page: Number.isInteger(parsed) && parsed >= 0 ? parsed : 0,
          imageIndex: 0,
        },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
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
    } else if (data.startsWith("m:")) {
      if (!(await answerOnce())) return
      await openAction(
        ctx,
        botCtx,
        data.slice(2) as BotMenuAction,
        customer,
        screen
      )
    } else if (data.startsWith("g:")) {
      if (!(await answerOnce())) return
      const categoryId = data.slice(2) === "all" ? null : data.slice(2)
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { categoryId, awaitingSearch: false, imageIndex: 0, page: 0 },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data.startsWith("n:")) {
      if (!(await answerOnce())) return
      const page = Number(data.slice(2))
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { page: Number.isInteger(page) && page >= 0 ? page : 0 },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data.startsWith("pa:")) {
      const parts = data.slice(3).split(":")
      const variantId = parts[0] ?? ""
      const parsedQty = parts[1] ? Number.parseInt(parts[1], 10) : 1
      const qty =
        Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 20
          ? parsedQty
          : 1
      await handleProductAddToCart(ctx, botCtx, variantId, qty, screen)
      return
    } else if (data.startsWith("ci:")) {
      await handleCartItemAdjust(ctx, botCtx, customer, data.slice(3), screen)
      return
    } else if (data === "co:wallet" || data === "co:khqr") {
      const method = data === "co:wallet" ? "wallet" : "khqr_direct"
      await checkoutCart(ctx, botCtx, customer, method, screen)
      return
    } else if (data === "co:clear") {
      const cleared = await clearCart(store.id, chat, screen)
      await ctx.answerCallbackQuery({ text: "Cart cleared" })
      await showCart(ctx, botCtx, customer, true, cleared)
      return
    } else if (data.startsWith("p:")) {
      if (!(await answerOnce())) return
      await showProduct(ctx, botCtx, data.slice(2), screen)
    } else if (data.startsWith("v:")) {
      await updateProductSelection(ctx, botCtx, { variantId: data.slice(2) }, screen)
      return
    } else if (data.startsWith("b:")) {
      if (!(await answerOnce())) return
      await showCatalog(ctx, botCtx, true, screen)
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
    } else if (data.startsWith("ft:")) {
      await handleStaticTestTopup(ctx, botCtx, customer, Number(data.slice(3)), screen)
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
      const fallbackKhqrData = data.startsWith("w:")
        ? `k:${data.slice(2)}`
        : data === "co:wallet"
          ? "co:khqr"
          : null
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
      actionRows.push([{ text: copy.topUpWallet, data: "m:wallet", icon: "wallet" }])
      actionRows.push([
        { text: copy.shopButton, data: "m:catalog", icon: "catalog" },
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
