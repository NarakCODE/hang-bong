import { randomBytes } from "node:crypto"
import { Api } from "grammy"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import sharp from "sharp"

import {
  ERROR_CODES,
  buildPresetBotUiConfig,
  buildPresetUiConfig,
  convertMinorWithRate,
  defaultAiAutoReplyConfig,
  defaultPaymentConfig,
  getBusinessPreset,
  hasStorePermission,
  sanitizeBotUiConfig,
  tierForMode,
  type AiAutoReplyConfig,
  type BotUiConfig,
  type BusinessType,
  type Currency,
  type OnboardingMeta,
  type PaymentConfig,
  type StoreRole,
  type StructuredLocationInputDto,
  type StructuredLocationSnapshotDto,
  type UiConfig,
} from "@hangbong/contracts"
import {
  LocationValidationError,
  resolveMerchantCityFromLocation,
  validateStructuredLocation,
} from "@hangbong/location"
import {
  activateStoreSubscriptionPlan,
  categories,
  decryptSecret,
  deliveryZones,
  disconnectTelegramBotChannelConnection,
  ensureDefaultOrganizationForStore,
  ensureStoreDeliverySettings,
  ensureStoreSubscription,
  findActiveChannelConnectionByExternalAccount,
  getActiveTelegramConnection,
  getDb,
  getStorePaywayCredentials,
  getTelegramSummaryByStoreIds,
  hashWebhookSecret,
  oauthAccounts,
  sha256Hex,
  storeDeliverySettings,
  storeEntitlements,
  storeInvitations,
  storeMembers,
  stores,
  syncTelegramBotChannelConnection,
  users,
  type Store,
  type StoreEntitlement,
  type StoreMember,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import {
  isTelegramBotFileUrl,
  resolveMediaUrl,
  resolveMediaUrlSync,
  uploadMedia,
} from "../../lib/media.js"
import {
  resolveUserProfileMedia,
  type LinkedOAuthRow,
} from "../../lib/profile-pure.js"
import { createRedisSubscriber, redis } from "../../lib/redis.js"
import { TtlCache } from "../../lib/ttl-cache.js"
import {
  assertUserApproved,
  invalidateUserAuthCache,
} from "../../middleware/auth-merchant.js"
import { invalidateStoreAccess } from "../../middleware/rbac.js"
import { publishStoreDeliveryUpdatedEvent } from "../../lib/order-events.js"
import { emitStoreSyncAction } from "../../lib/sync-stream.js"
import { clearStoreTelegramFileCache } from "../../bot/telegram-ui.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { emitStoreNotifications } from "../notifications/service.js"
import {
  STORE_CACHE_INVALIDATE_CHANNEL,
  buildSoftDeletedStorePatch,
  deriveStoreSlugBase,
  parseStoreCacheInvalidationMessage,
  publicCatalogCacheKey,
  shouldSyncTelegramOnSlugChange,
} from "./service-pure.js"

const db = getDb()
type LoadedStore = { store: Store; entitlement: StoreEntitlement }

const storeByIdCache = new TtlCache<LoadedStore>({
  maxEntries: 1_000,
  ttlMs: 30_000,
})
const storeBySlugCache = new TtlCache<LoadedStore>({
  maxEntries: 1_000,
  ttlMs: 30_000,
})

function cacheLoadedStore(row: LoadedStore): LoadedStore {
  storeByIdCache.set(row.store.id, row)
  storeBySlugCache.set(row.store.slug, row)
  return row
}

export function evictLocalStoreCache(storeId: string, slug?: string): void {
  const existing = storeByIdCache.get(storeId)
  storeByIdCache.delete(storeId)
  if (existing) storeBySlugCache.delete(existing.store.slug)
  if (slug) storeBySlugCache.delete(slug)
}

export function publishStoreCacheInvalidation(
  storeId: string,
  slug?: string
): void {
  emitStoreSyncAction({
    storeId,
    entityType: "store",
    entityId: storeId,
    op: "upsert",
  })
  void redis
    .publish(
      STORE_CACHE_INVALIDATE_CHANNEL,
      JSON.stringify({ storeId, ...(slug ? { slug } : {}) })
    )
    .catch(() => {})
}

export function invalidateStoreCache(storeId: string, slug?: string): void {
  evictLocalStoreCache(storeId, slug)
  publishStoreCacheInvalidation(storeId, slug)
}

export async function startStoreCacheSubscriber(): Promise<{
  close: () => Promise<void>
}> {
  const subscriber = createRedisSubscriber()
  subscriber.on("error", () => {})
  subscriber.on("message", (channel, message) => {
    if (channel !== STORE_CACHE_INVALIDATE_CHANNEL) return
    const parsed = parseStoreCacheInvalidationMessage(message)
    if (!parsed) return
    evictLocalStoreCache(parsed.storeId, parsed.slug)
  })
  try {
    await subscriber.subscribe(STORE_CACHE_INVALIDATE_CHANNEL)
  } catch {
    // Non-fatal in test/startup if Redis pub/sub is temporarily unavailable.
  }
  return {
    close: async () => {
      try {
        await subscriber.unsubscribe(STORE_CACHE_INVALIDATE_CHANNEL)
      } catch {
        // Ignore cleanup errors.
      }
      try {
        await subscriber.quit()
      } catch {
        subscriber.disconnect()
      }
    },
  }
}
const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "webhooks",
  "health",
  "media",
  "s",
])

async function validateStoreLocationInput(
  locationDetail: StructuredLocationInputDto
): Promise<StructuredLocationSnapshotDto> {
  try {
    return await validateStructuredLocation(locationDetail)
  } catch (error) {
    if (error instanceof LocationValidationError) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, error.message)
    }
    throw error
  }
}

export async function createStore(
  userId: string,
  input: {
    name: string
    slug?: string
    location?: string
    locationDetail?: StructuredLocationInputDto
    currency: "USD" | "KHR"
    businessType?: BusinessType
    seedCategories?: boolean
    starterCategories?: string[]
  }
) {
  if (input.slug !== undefined && RESERVED_SLUGS.has(input.slug)) {
    throw new AppError(ERROR_CODES.CONFLICT, 409, "That store slug is reserved")
  }

  const [[ownerUser], [existingMembership]] = await Promise.all([
    db
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
        approvalStatus: users.approvalStatus,
        reviewNote: users.reviewNote,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db
      .select({ id: storeMembers.id })
      .from(storeMembers)
      .innerJoin(stores, eq(stores.id, storeMembers.storeId))
      .where(and(eq(storeMembers.userId, userId), isNull(stores.deletedAt)))
      .limit(1),
  ])
  if (ownerUser) {
    assertUserApproved(ownerUser)
  }
  if (ownerUser && ownerUser.passwordHash === null && !existingMembership) {
    throw new AppError(
      ERROR_CODES.PASSWORD_SETUP_REQUIRED,
      403,
      "Create a password before setting up your first store"
    )
  }

  const preset = getBusinessPreset(input.businessType)
  const payment = defaultPaymentConfig({
    merchantName: input.name,
    currency: input.currency,
  })
  const validatedLocation = input.locationDetail
    ? await validateStoreLocationInput(input.locationDetail)
    : null
  const syncedLocationText =
    input.location?.trim() ||
    (validatedLocation ? validatedLocation.formattedEn.slice(0, 120) : undefined)
  const merchantCity = resolveMerchantCityFromLocation(
    validatedLocation,
    syncedLocationText
  )
  const explicitSlug = input.slug?.trim()
  const baseSlug = explicitSlug ?? deriveStoreSlugBase(input.name, RESERVED_SLUGS)
  const categoryRows = resolveStarterCategories(preset, input)

  const maxAttempts = explicitSlug ? 1 : 5
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidateSlug =
      attempt === 0
        ? baseSlug
        : `${baseSlug.slice(0, 42)}-${randomBytes(2).toString("hex")}`
    try {
      return await db.transaction(async (tx) => {
        const [lockedOwner] = await tx
          .select({
            id: users.id,
            reviewedByUserId: users.reviewedByUserId,
            assignedPlanCode: users.assignedPlanCode,
            assignedPlanCycle: users.assignedPlanCycle,
            assignedPlanDurationDays: users.assignedPlanDurationDays,
            assignedPlanNoExpiry: users.assignedPlanNoExpiry,
            assignedPlanStatus: users.assignedPlanStatus,
            assignedPlanAppliedAt: users.assignedPlanAppliedAt,
          })
          .from(users)
          .where(eq(users.id, userId))
          .for("update")
        const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
          userId,
          storeName: input.name,
          storeSlug: candidateSlug,
        })
        const onboardingMeta: OnboardingMeta = {
          presetVersion: 1,
          completedSteps: ["business_type", "basics"],
          skippedSteps: [],
        }
        const [store] = await tx
          .insert(stores)
          .values({
            organizationId,
            name: input.name,
            slug: candidateSlug,
            location: syncedLocationText,
            locationJson: validatedLocation,
            currency: input.currency,
            status: "draft",
            businessType: preset.id,
            onboardingMetaJson: onboardingMeta,
            botUiConfigJson: buildPresetBotUiConfig(input.name, preset.id),
            uiConfigJson: buildPresetUiConfig(input.name, preset.id),
            aiAutoReplyConfigJson: defaultAiAutoReplyConfig(),
            paymentConfigJson: {
              ...payment,
              merchantCity: merchantCity.length > 0 ? merchantCity : "Phnom Penh",
              currency: input.currency,
            },
          })
          .returning()
        if (!store) throw new Error("store insert failed")
        await tx.insert(storeMembers).values({
          storeId: store.id,
          userId,
          role: "owner",
          receiveOrderAlerts: true,
        })
        const [entitlement] = await tx
          .insert(storeEntitlements)
          .values({
            storeId: store.id,
            plan: "free",
            maxProducts: 20,
            khqrTier: "tier1",
            walletEnabled: true,
          })
          .returning()
        if (!entitlement) throw new Error("entitlement insert failed")
        await ensureStoreSubscription(tx, store.id)

        let effectiveStore = store
        let effectiveEntitlement = entitlement
        if (lockedOwner?.assignedPlanCode && !lockedOwner.assignedPlanAppliedAt) {
          const appliedNow = new Date()
          const durationMode = lockedOwner.assignedPlanNoExpiry
            ? "no_expiry"
            : lockedOwner.assignedPlanDurationDays != null
              ? "custom_days"
              : "cycle"
          const activated = await activateStoreSubscriptionPlan(
            {
              storeId: store.id,
              actorUserId: lockedOwner.reviewedByUserId ?? userId,
              planCode: lockedOwner.assignedPlanCode,
              billingCycle: lockedOwner.assignedPlanCycle ?? "monthly",
              durationMode,
              durationDays: lockedOwner.assignedPlanDurationDays,
              subscriptionStatus:
                lockedOwner.assignedPlanStatus === "trialing"
                  ? "trialing"
                  : "active",
              now: appliedNow,
            },
            { tx }
          )
          effectiveEntitlement = activated.entitlement
          if (activated.entitlement.khqrTier === "tier2") {
            const [tier2Store] = await tx
              .update(stores)
              .set({
                paymentConfigJson: {
                  ...store.paymentConfigJson,
                  tier: "tier2",
                  mode: "dynamic_qr_api",
                },
                updatedAt: appliedNow,
              })
              .where(eq(stores.id, store.id))
              .returning()
            if (tier2Store) effectiveStore = tier2Store
          }
          await tx
            .update(users)
            .set({ assignedPlanAppliedAt: appliedNow, updatedAt: appliedNow })
            .where(eq(users.id, userId))
        }

        await ensureStoreDeliverySettings(tx, store.id)
        if (categoryRows.length > 0) {
          await tx.insert(categories).values(
            categoryRows.map((cat, idx) => ({
              storeId: store.id,
              name: cat.name,
              nameKm: cat.nameKm,
              sortOrder: idx,
              active: true,
            }))
          )
        }
        return toStoreDto(effectiveStore, effectiveEntitlement, {
          botConnected: false,
          botId: null,
          botUsername: null,
        })
      })
    } catch (error) {
      if (pgErrorCode(error) === "23505") {
        if (explicitSlug || attempt === maxAttempts - 1) {
          throw new AppError(
            ERROR_CODES.CONFLICT,
            409,
            "That store slug is already used"
          )
        }
        continue
      }
      throw error
    }
  }
  throw new AppError(ERROR_CODES.CONFLICT, 409, "Could not allocate a store slug")
}

function resolveStarterCategories(
  preset: ReturnType<typeof getBusinessPreset>,
  input: { seedCategories?: boolean; starterCategories?: string[] }
): Array<{ name: string; nameKm: string }> {
  if (input.seedCategories === false) return []
  if (input.starterCategories && input.starterCategories.length > 0) {
    const kmByLower = new Map(
      preset.starterCategories.map((c) => [c.name.toLowerCase(), c.nameKm])
    )
    const seen = new Set<string>()
    const out: Array<{ name: string; nameKm: string }> = []
    for (const raw of input.starterCategories) {
      const name = raw.trim()
      const key = name.toLowerCase()
      if (!name || seen.has(key)) continue
      seen.add(key)
      out.push({ name, nameKm: kmByLower.get(key) ?? "" })
    }
    return out
  }
  return preset.starterCategories
}

export async function listMyStores(userId: string) {
  const rows = await db
    .select({
      store: stores,
      entitlement: storeEntitlements,
      role: storeMembers.role,
    })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .innerJoin(storeEntitlements, eq(storeEntitlements.storeId, stores.id))
    .where(and(eq(storeMembers.userId, userId), isNull(stores.deletedAt)))
    .orderBy(desc(stores.createdAt))
  const tgMap = await getTelegramSummaryByStoreIds(
    rows.map((row) => row.store.id)
  )
  return Promise.all(
    rows.map(async (row) => ({
      ...(await toStoreDto(row.store, row.entitlement, tgMap.get(row.store.id))),
      role: row.role,
    }))
  )
}

export async function getStore(storeId: string) {
  const row = await loadStore(storeId)
  return toStoreDto(row.store, row.entitlement)
}

export async function updateStoreBasics(
  storeId: string,
  input: {
    name?: string
    slug?: string
    location?: string | null
    locationDetail?: StructuredLocationInputDto | null
    currency?: "USD" | "KHR"
    supportHandle?: string | null
    telegramChannelId?: string | null
    businessType?: BusinessType
    onboardingMeta?: Partial<OnboardingMeta>
  }
) {
  const { store, entitlement } = await loadStore(storeId)
  if (input.slug !== undefined && RESERVED_SLUGS.has(input.slug)) {
    throw new AppError(ERROR_CODES.CONFLICT, 409, "That store slug is reserved")
  }
  const nextLocationJson =
    input.locationDetail === undefined
      ? store.locationJson
      : input.locationDetail === null
        ? null
        : await validateStoreLocationInput(input.locationDetail)
  const nextLocationText =
    input.location !== undefined
      ? input.location
      : input.locationDetail !== undefined
        ? (nextLocationJson?.formattedEn.slice(0, 120) ?? null)
        : store.location
  const currencyChanged = Boolean(
    input.currency && input.currency !== store.currency
  )
  const paywayCreds = currencyChanged
    ? await getStorePaywayCredentials(storeId)
    : null
  const nextPayment = currencyChanged && input.currency
    ? {
        ...store.paymentConfigJson,
        currency: input.currency,
        deliveryFeeMinor: convertMinorWithRate(
          store.paymentConfigJson.deliveryFeeMinor ?? 0,
          store.currency as Currency,
          paywayCreds!.usdToKhrRate
        ).amountMinor,
      }
    : store.paymentConfigJson
  const nextOnboardingMeta: OnboardingMeta = input.onboardingMeta
    ? {
        ...store.onboardingMetaJson,
        ...input.onboardingMeta,
        completedSteps:
          input.onboardingMeta.completedSteps ??
          store.onboardingMetaJson.completedSteps,
        skippedSteps:
          input.onboardingMeta.skippedSteps ??
          store.onboardingMetaJson.skippedSteps,
      }
    : store.onboardingMetaJson
  try {
    let nextQuoteVersion: number | null = null
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(stores)
        .set({
          name: input.name ?? store.name,
          slug: input.slug ?? store.slug,
          location: nextLocationText,
          locationJson: nextLocationJson,
          currency: input.currency ?? store.currency,
          supportHandle:
            input.supportHandle !== undefined
              ? input.supportHandle
              : store.supportHandle,
          telegramChannelId:
            input.telegramChannelId !== undefined
              ? input.telegramChannelId
              : store.telegramChannelId,
          businessType: input.businessType ?? store.businessType,
          onboardingMetaJson: nextOnboardingMeta,
          paymentConfigJson: nextPayment,
          updatedAt: new Date(),
        })
        .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
        .returning()
      if (!row) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
      }
      if (currencyChanged && input.currency && paywayCreds) {
        const deliverySettings = await ensureStoreDeliverySettings(tx, storeId)
        const nextFallbackFeeMinor = convertMinorWithRate(
          deliverySettings.fallbackFlatFeeMinor,
          deliverySettings.fallbackCurrency as Currency,
          paywayCreds.usdToKhrRate
        ).amountMinor
        const [updatedDeliverySettings] = await tx
          .update(storeDeliverySettings)
          .set({
            fallbackCurrency: input.currency,
            fallbackFlatFeeMinor:
              deliverySettings.fallbackCurrency !== input.currency
                ? nextFallbackFeeMinor
                : deliverySettings.fallbackFlatFeeMinor,
            quoteVersion: sql`${storeDeliverySettings.quoteVersion} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(storeDeliverySettings.storeId, storeId))
          .returning({ quoteVersion: storeDeliverySettings.quoteVersion })
        nextQuoteVersion = updatedDeliverySettings?.quoteVersion ?? null

        const zones = await tx
          .select()
          .from(deliveryZones)
          .where(
            and(
              eq(deliveryZones.storeId, storeId),
              isNull(deliveryZones.archivedAt)
            )
          )
        for (const zone of zones) {
          const sourceCurrency = (zone.currency ?? store.currency) as Currency
          if (sourceCurrency === input.currency) continue
          const convertedFee = convertMinorWithRate(
            zone.feeMinor,
            sourceCurrency,
            paywayCreds.usdToKhrRate
          ).amountMinor
          const convertedThreshold =
            zone.freeShippingThresholdMinor !== null
              ? convertMinorWithRate(
                  zone.freeShippingThresholdMinor,
                  sourceCurrency,
                  paywayCreds.usdToKhrRate
                ).amountMinor
              : null
          await tx
            .update(deliveryZones)
            .set({
              currency: input.currency,
              feeMinor: convertedFee,
              freeShippingThresholdMinor: convertedThreshold,
              updatedAt: new Date(),
            })
            .where(eq(deliveryZones.id, zone.id))
        }
      }
      return row
    })
    invalidateStoreCache(storeId, store.slug)
    invalidateStoreCache(storeId, updated.slug)
    await invalidateStoreAccess(storeId)
    if (nextQuoteVersion !== null) {
      publishStoreDeliveryUpdatedEvent(storeId, nextQuoteVersion)
    }
    if (shouldSyncTelegramOnSlugChange(store.slug, input.slug)) {
      await syncTelegram(updated)
    }
    return toStoreDto(updated, entitlement)
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "That store slug is already used"
      )
    }
    throw error
  }
}

export async function disconnectBot(storeId: string) {
  const { store, entitlement } = await loadStore(storeId)
  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (activeTelegram) {
    try {
      const api = new Api(decryptSecret(activeTelegram.encryptedToken))
      await api.deleteWebhook()
    } catch {
      // Best-effort Telegram webhook removal
    }
  }
  const [updated] = await db
    .update(stores)
    .set({
      updatedAt: new Date(),
    })
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  await disconnectTelegramBotChannelConnection(
    storeId,
    activeTelegram?.connection.externalAccountId ?? null
  )
  invalidateStoreCache(storeId, store.slug)
  await invalidateStoreAccess(storeId)
  await clearStoreTelegramFileCache(storeId)
  return toStoreDto(updated, entitlement, {
    botConnected: false,
    botId: activeTelegram?.connection.externalAccountId ?? null,
    botUsername: activeTelegram?.connection.handle ?? null,
  })
}

export async function deleteStore(
  storeId: string,
  actorUserId?: string
): Promise<{ id: string; deleted: true }> {
  const { store } = await loadStore(storeId)
  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (activeTelegram) {
    try {
      const api = new Api(decryptSecret(activeTelegram.encryptedToken))
      await api.deleteWebhook()
    } catch {
      // Best-effort Telegram webhook removal
    }
  }
  const [deleted] = await db
    .update(stores)
    .set(buildSoftDeletedStorePatch(new Date(), actorUserId))
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .returning({ id: stores.id })
  if (!deleted) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  await disconnectTelegramBotChannelConnection(
    storeId,
    activeTelegram?.connection.externalAccountId ?? null
  )
  invalidateStoreCache(storeId, store.slug)
  await invalidateStoreAccess(storeId)
  await clearStoreTelegramFileCache(storeId)
  await redis.del(publicCatalogCacheKey(storeId)).catch(() => {})
  return { id: storeId, deleted: true as const }
}

export async function syncBotLogoFromTelegram(
  storeId: string,
  botId: number | null,
  botToken: string,
  api?: Api
): Promise<string | null> {
  try {
    const client = api ?? new Api(botToken)
    const resolvedBotId =
      botId !== null && Number.isSafeInteger(botId)
        ? botId
        : (await client.getMe()).id
    const photos = await client.getUserProfilePhotos(resolvedBotId, {
      limit: 1,
    })
    const largest = photos.photos[0]?.at(-1)
    if (!largest) return null
    const file = await client.getFile(largest.file_id)
    if (!file.file_path) return null
    // Download the avatar server-side so the Telegram file URL (which embeds
    // the bot token) is never persisted, logged, or returned to any client.
    const response = await fetch(
      `https://api.telegram.org/file/bot${botToken}/${file.file_path}`,
      { signal: AbortSignal.timeout(10_000) }
    )
    if (!response.ok) return null
    const rawBuffer = Buffer.from(await response.arrayBuffer())
    if (rawBuffer.length === 0) return null
    const normalized = await sharp(rawBuffer)
      .resize(256, 256, { fit: "cover" })
      .webp({ quality: 86 })
      .toBuffer()
    const uploaded = await uploadMedia(
      `stores/${storeId}/logo-${Date.now()}.webp`,
      normalized,
      "image/webp"
    )
    if (isTelegramBotFileUrl(uploaded)) return null
    return uploaded
  } catch {
    return null
  }
}

async function configureBotWebhookAndStore(
  store: Awaited<ReturnType<typeof loadStore>>["store"],
  botToken: string,
  options: { requireHttpsWebhook: boolean }
) {
  const api = new Api(botToken)
  let me
  try {
    me = await api.getMe()
  } catch {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      400,
      "Telegram rejected the bot token"
    )
  }
  const existingConn = await findActiveChannelConnectionByExternalAccount(
    "telegram",
    String(me.id)
  )
  if (existingConn && existingConn.storeId !== store.id) {
    throw new AppError(
      ERROR_CODES.CHANNEL_CONFLICT,
      409,
      "This Telegram bot is already connected to another store"
    )
  }
  const webhookSecret = randomBytes(32).toString("hex")
  const webhookUrl = `${env.API_PUBLIC_URL}/webhooks/telegram/${store.id}`
  const isHttpsApi = env.API_PUBLIC_URL.startsWith("https://")
  if (options.requireHttpsWebhook && !isHttpsApi) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "API_PUBLIC_URL must be an https:// URL to register Telegram webhooks"
    )
  }
  let webhookRegistered = false
  try {
    if (isHttpsApi) {
      await api.setWebhook(webhookUrl, {
        secret_token: webhookSecret,
        allowed_updates: ["message", "callback_query", "message_reaction"],
      })
      webhookRegistered = true
    }
    const miniAppUrl = `${env.MINI_APP_BASE_URL}/s/${store.slug}`
    await api.setChatMenuButton({
      menu_button: miniAppUrl.startsWith("https://")
        ? {
            type: "web_app",
            text: store.botUiConfigJson.menuButtonText,
            web_app: { url: miniAppUrl },
          }
        : {
            type: "commands",
          },
    })
    await api.setMyCommands(store.botUiConfigJson.commands)
  } catch {
    throw new AppError(
      ERROR_CODES.TELEGRAM_API_ERROR,
      502,
      "Telegram accepted the token but webhook setup failed"
    )
  }
  const syncedLogoUrl = await syncBotLogoFromTelegram(
    store.id,
    me.id,
    botToken,
    api
  )
  const webhookSecretHash = webhookRegistered
    ? hashWebhookSecret(webhookSecret)
    : null
  const [updated] = await db
    .update(stores)
    .set({
      ...(syncedLogoUrl ? { logoUrl: syncedLogoUrl } : {}),
      status: store.status === "draft" ? "active" : store.status,
      updatedAt: new Date(),
    })
    .where(and(eq(stores.id, store.id), isNull(stores.deletedAt)))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const syncedConn = await syncTelegramBotChannelConnection({
    storeId: updated.id,
    botId: String(me.id),
    botUsername: me.username ?? null,
    displayName: updated.name,
    botToken,
    webhookSecretHash,
    telegramChannelId: updated.telegramChannelId,
  })
  publishInboxEvent(updated.id, {
    type: "channel.connection.updated",
    storeId: updated.id,
    connection: syncedConn,
  })
  invalidateStoreCache(store.id, store.slug)
  await invalidateStoreAccess(store.id)
  await clearStoreTelegramFileCache(store.id)
  return {
    botId: String(me.id),
    botUsername: me.username ?? null,
    webhookUrl,
    status: updated?.status ?? store.status,
  }
}

export async function connectBot(storeId: string, botToken: string) {
  const { store } = await loadStore(storeId)
  return configureBotWebhookAndStore(store, botToken, {
    requireHttpsWebhook: false,
  })
}

export async function reconnectBot(storeId: string) {
  const { store } = await loadStore(storeId)
  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (!activeTelegram) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "No bot token saved. Connect a bot token first."
    )
  }
  return configureBotWebhookAndStore(
    store,
    decryptSecret(activeTelegram.encryptedToken),
    { requireHttpsWebhook: true }
  )
}

export async function createOwnerLink(storeId: string, userId: string) {
  await loadStore(storeId)
  const activeTelegram = await getActiveTelegramConnection(storeId)
  const botUsername = activeTelegram?.connection.handle?.trim()
  if (!botUsername) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Connect a bot before linking Telegram"
    )
  }
  const token = randomBytes(18).toString("base64url")
  await redis.set(
    `owner-link:${token}`,
    JSON.stringify({ storeId, userId }),
    "EX",
    600
  )
  return {
    url: `https://t.me/${botUsername}?start=link_${token}`,
    expiresInSeconds: 600,
  }
}

export async function bindStaffLink(input: {
  storeId: string
  token: string
  telegramChatId: number
  telegramUsername?: string
}) {
  const raw = await redis.get(`owner-link:${input.token}`)
  if (!raw) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Link expired")
  }
  const parsed = JSON.parse(raw) as { storeId: string; userId: string }
  if (parsed.storeId !== input.storeId) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Link belongs to another store"
    )
  }
  try {
    const [member] = await db
      .update(storeMembers)
      .set({
        telegramChatId: input.telegramChatId,
        telegramUsername: input.telegramUsername ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(storeMembers.storeId, input.storeId),
          eq(storeMembers.userId, parsed.userId)
        )
      )
      .returning()
    if (!member) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        404,
        "Staff membership not found"
      )
    }
    await redis.del(`owner-link:${input.token}`)
    await invalidateStoreAccess(input.storeId)
    return member
  } catch (error) {
    if (error instanceof AppError) throw error
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "This Telegram account is already linked to another staff member"
      )
    }
    throw error
  }
}

export async function updateBotUi(storeId: string, config: BotUiConfig) {
  const { store, entitlement } = await loadStore(storeId)
  const sanitizedConfig = sanitizeBotUiConfig(config)
  const [updated] = await db
    .update(stores)
    .set({ botUiConfigJson: sanitizedConfig, updatedAt: new Date() })
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  invalidateStoreCache(storeId, store.slug)
  const telegramSynced = await syncTelegram(updated)
  return {
    ...(await toStoreDto(updated, entitlement)),
    telegramSynced,
  }
}

export async function updateUi(storeId: string, config: UiConfig) {
  const { store, entitlement } = await loadStore(storeId)
  const [updated] = await db
    .update(stores)
    .set({ uiConfigJson: config, updatedAt: new Date() })
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .returning()
  if (!updated)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  invalidateStoreCache(storeId, store.slug)
  return toStoreDto(updated, entitlement)
}

/** Updates a store's AI auto-reply schedule, policy note, and daily cap configuration. */
export async function updateAiAutoReplyConfig(
  storeId: string,
  config: AiAutoReplyConfig
) {
  const { store, entitlement } = await loadStore(storeId)
  const [updated] = await db
    .update(stores)
    .set({ aiAutoReplyConfigJson: config, updatedAt: new Date() })
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  invalidateStoreCache(storeId, store.slug)
  return toStoreDto(updated, entitlement)
}

export async function updatePayment(storeId: string, config: PaymentConfig) {
  const { store, entitlement } = await loadStore(storeId)
  if (config.currency !== store.currency) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Payment currency must match the store currency"
    )
  }
  const next = { ...config, tier: tierForMode(config.mode) }
  const [updated] = await db
    .update(stores)
    .set({ paymentConfigJson: next, updatedAt: new Date() })
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .returning()
  if (!updated)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  await db
    .update(storeEntitlements)
    .set({ khqrTier: next.tier, updatedAt: new Date() })
    .where(eq(storeEntitlements.storeId, storeId))
  if (config.deliveryFeeMinor !== store.paymentConfigJson.deliveryFeeMinor) {
    await ensureStoreDeliverySettings(db, storeId)
    const [updatedSettings] = await db
      .update(storeDeliverySettings)
      .set({
        fallbackFlatFeeMinor: config.deliveryFeeMinor,
        fallbackCurrency: store.currency,
        quoteVersion: sql`${storeDeliverySettings.quoteVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(storeDeliverySettings.storeId, storeId))
      .returning({ quoteVersion: storeDeliverySettings.quoteVersion })
    if (updatedSettings) {
      publishStoreDeliveryUpdatedEvent(storeId, updatedSettings.quoteVersion)
    }
  }
  invalidateStoreCache(storeId, store.slug)
  return toStoreDto(updated, { ...entitlement, khqrTier: next.tier })
}

async function loadMemberOAuthRowsMap(
  userIds: string[]
): Promise<Map<string, LinkedOAuthRow[]>> {
  const uniqueIds = Array.from(new Set(userIds))
  if (uniqueIds.length === 0) return new Map()
  const rows = await db
    .select({
      userId: oauthAccounts.userId,
      provider: oauthAccounts.provider,
      avatarUrl: oauthAccounts.avatarUrl,
      email: oauthAccounts.email,
      username: oauthAccounts.username,
    })
    .from(oauthAccounts)
    .where(inArray(oauthAccounts.userId, uniqueIds))
  const byUser = new Map<string, LinkedOAuthRow[]>()
  for (const row of rows) {
    const existing = byUser.get(row.userId)
    if (existing) existing.push(row)
    else byUser.set(row.userId, [row])
  }
  return byUser
}

export async function listMembers(storeId: string) {
  const rows = await db
    .select({
      member: storeMembers,
      email: users.email,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
    })
    .from(storeMembers)
    .innerJoin(users, eq(users.id, storeMembers.userId))
    .where(eq(storeMembers.storeId, storeId))
    .orderBy(storeMembers.createdAt)
  const oauthByUser = await loadMemberOAuthRowsMap(
    rows.map((row) => row.member.userId)
  )
  return rows.map((row) => {
    const resolved = resolveUserProfileMedia(
      row.avatarUrl ?? null,
      oauthByUser.get(row.member.userId) ?? [],
      resolveMediaUrlSync
    )
    return toMemberDto(
      row.member,
      row.email,
      row.displayName,
      resolved.avatarUrl
    )
  })
}

export async function updateMember(
  storeId: string,
  actorRole: StoreRole,
  memberId: string,
  patch: { role?: StoreRole; receiveOrderAlerts?: boolean }
) {
  const [member] = await db
    .select()
    .from(storeMembers)
    .where(
      and(eq(storeMembers.id, memberId), eq(storeMembers.storeId, storeId))
    )
    .limit(1)
  if (!member)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Member not found")
  if (patch.role) {
    assertCanAssign(actorRole, patch.role)
    if (member.role === "owner" && patch.role !== "owner") {
      const owners = await db
        .select({ id: storeMembers.id })
        .from(storeMembers)
        .where(
          and(eq(storeMembers.storeId, storeId), eq(storeMembers.role, "owner"))
        )
      if (owners.length <= 1) {
        throw new AppError(ERROR_CODES.CONFLICT, 409, "A store needs one owner")
      }
    }
  }
  const [updated] = await db
    .update(storeMembers)
    .set({
      role: patch.role ?? member.role,
      receiveOrderAlerts: patch.receiveOrderAlerts ?? member.receiveOrderAlerts,
      updatedAt: new Date(),
    })
    .where(eq(storeMembers.id, member.id))
    .returning()
  await invalidateStoreAccess(storeId)
  const [[user], oauthByUser] = await Promise.all([
    db
      .select({
        email: users.email,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(eq(users.id, member.userId))
      .limit(1),
    loadMemberOAuthRowsMap([member.userId]),
  ])
  const resolved = resolveUserProfileMedia(
    user?.avatarUrl ?? null,
    oauthByUser.get(member.userId) ?? [],
    resolveMediaUrlSync
  )
  return toMemberDto(
    updated ?? member,
    user?.email ?? "",
    user?.displayName ?? "",
    resolved.avatarUrl
  )
}

export async function createInvitation(input: {
  storeId: string
  actorRole: StoreRole
  actorUserId: string
  email: string
  role: StoreRole
}) {
  assertCanAssign(input.actorRole, input.role)
  const token = randomBytes(24).toString("base64url")
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  const [invitation] = await db
    .insert(storeInvitations)
    .values({
      storeId: input.storeId,
      email: input.email.toLowerCase(),
      role: input.role,
      tokenHash: sha256Hex(token),
      invitedByUserId: input.actorUserId,
      expiresAt,
    })
    .returning()
  if (!invitation) throw new Error("invitation insert failed")
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt.toISOString(),
    token,
  }
}

export async function listInvitations(storeId: string) {
  const rows = await db
    .select()
    .from(storeInvitations)
    .where(eq(storeInvitations.storeId, storeId))
    .orderBy(desc(storeInvitations.createdAt))
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }))
}

export async function acceptInvitation(token: string, userId: string) {
  const [row] = await db
    .select({ invitation: storeInvitations })
    .from(storeInvitations)
    .innerJoin(stores, eq(stores.id, storeInvitations.storeId))
    .where(
      and(
        eq(storeInvitations.tokenHash, sha256Hex(token)),
        isNull(stores.deletedAt)
      )
    )
    .limit(1)
  const invitation = row?.invitation
  if (
    !invitation ||
    invitation.acceptedAt ||
    invitation.expiresAt.getTime() < Date.now()
  ) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      404,
      "Invitation is expired or unknown"
    )
  }
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user || !user.email || user.email !== invitation.email) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "This invitation was sent to another email"
    )
  }
  if (user.approvalStatus === "rejected") {
    assertUserApproved(user)
  }
  const shouldAutoApprove = user.approvalStatus === "pending"
  await db.transaction(async (tx) => {
    await tx
      .insert(storeMembers)
      .values({
        storeId: invitation.storeId,
        userId,
        role: invitation.role,
        receiveOrderAlerts: true,
      })
      .onConflictDoUpdate({
        target: [storeMembers.storeId, storeMembers.userId],
        set: { role: invitation.role, updatedAt: new Date() },
      })
    await tx
      .update(storeInvitations)
      .set({ acceptedAt: new Date() })
      .where(eq(storeInvitations.id, invitation.id))
    if (shouldAutoApprove) {
      await tx
        .update(users)
        .set({
          approvalStatus: "approved",
          reviewedAt: new Date(),
          reviewNote: "Auto-approved via store staff invitation",
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, userId), eq(users.approvalStatus, "pending")))
    }
  })
  if (shouldAutoApprove) {
    invalidateUserAuthCache(userId)
  }
  await invalidateStoreAccess(invitation.storeId)
  await emitStoreNotifications({
    storeId: invitation.storeId,
    permission: "team:view",
    excludeUserId: userId,
    type: "team.invite_accepted",
    severity: "info",
    title: "Team invitation accepted",
    body: `${user.displayName || user.email} joined as ${invitation.role}.`,
    href: "/dashboard/team",
    entityType: "store_invitation",
    entityId: invitation.id,
    metadata: {
      invitationId: invitation.id,
      userId,
      role: invitation.role,
    },
    dedupeKey: `invite:accepted:${invitation.id}`,
  })
  return { storeId: invitation.storeId, role: invitation.role }
}

export async function memberByTelegram(
  storeId: string,
  telegramChatId: number
) {
  const [member] = await db
    .select()
    .from(storeMembers)
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        eq(storeMembers.telegramChatId, telegramChatId)
      )
    )
    .limit(1)
  return member ?? null
}

export async function alertRecipients(
  storeId: string,
  permission: "payment:verify" | "orders:fulfill"
) {
  const rows = await db
    .select()
    .from(storeMembers)
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        eq(storeMembers.receiveOrderAlerts, true),
        sql`${storeMembers.telegramChatId} IS NOT NULL`
      )
    )
  return rows.filter(
    (member) =>
      member.telegramChatId !== null &&
      hasStorePermission(member.role, permission)
  )
}

/** Lists store owners and managers who have linked a Telegram chat for alerts. */
export async function ownerManagerTelegramAlertRecipients(storeId: string) {
  return db
    .select()
    .from(storeMembers)
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        inArray(storeMembers.role, ["owner", "manager"]),
        sql`${storeMembers.telegramChatId} IS NOT NULL`
      )
    )
}

export async function loadStore(storeId: string): Promise<LoadedStore> {
  const [row] = await db
    .select({ store: stores, entitlement: storeEntitlements })
    .from(stores)
    .innerJoin(storeEntitlements, eq(storeEntitlements.storeId, stores.id))
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!row) throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  return cacheLoadedStore(row)
}

export async function loadStoreCached(storeId: string): Promise<LoadedStore> {
  const hit = storeByIdCache.get(storeId)
  if (hit) return hit
  return loadStore(storeId)
}

export async function loadStoreBySlug(slug: string): Promise<LoadedStore> {
  const [row] = await db
    .select({ store: stores, entitlement: storeEntitlements })
    .from(stores)
    .innerJoin(storeEntitlements, eq(storeEntitlements.storeId, stores.id))
    .where(and(eq(stores.slug, slug), isNull(stores.deletedAt)))
    .limit(1)
  if (!row) throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  return cacheLoadedStore(row)
}

export async function loadStoreBySlugCached(slug: string): Promise<LoadedStore> {
  const hit = storeBySlugCache.get(slug)
  if (hit) return hit
  return loadStoreBySlug(slug)
}

async function syncTelegram(store: Store): Promise<boolean> {
  const activeTelegram = await getActiveTelegramConnection(store.id)
  if (!activeTelegram) return false
  try {
    const api = new Api(decryptSecret(activeTelegram.encryptedToken))
    await api.setMyCommands(store.botUiConfigJson.commands)
    const miniAppUrl = `${env.MINI_APP_BASE_URL}/s/${store.slug}`
    await api.setChatMenuButton({
      menu_button: miniAppUrl.startsWith("https://")
        ? {
            type: "web_app",
            text: store.botUiConfigJson.menuButtonText,
            web_app: { url: miniAppUrl },
          }
        : {
            type: "commands",
          },
    })
    return true
  } catch {
    return false
  }
}

function assertCanAssign(actor: StoreRole, target: StoreRole): void {
  if (actor === "owner") return
  if (actor === "manager" && target !== "owner" && target !== "manager") return
  throw new AppError(ERROR_CODES.FORBIDDEN, 403, "You cannot assign that role")
}

export async function toStoreDto(
  store: Store,
  entitlement: StoreEntitlement,
  telegramSummary?: {
    botConnected: boolean
    botId: string | null
    botUsername: string | null
  }
) {
  const [logoUrl, coverImageUrl, staticQrImageUrl, resolvedTelegram] =
    await Promise.all([
      resolveMediaUrl(store.logoUrl),
      resolveMediaUrl(store.uiConfigJson.coverImageUrl ?? null),
      resolveMediaUrl(store.paymentConfigJson.staticQrImageUrl ?? null),
      telegramSummary
        ? Promise.resolve(telegramSummary)
        : getTelegramSummaryByStoreIds([store.id]).then(
            (map) =>
              map.get(store.id) ?? {
                botConnected: false,
                botId: null,
                botUsername: null,
              }
          ),
    ])
  const paymentConfig = staticQrImageUrl
    ? { ...store.paymentConfigJson, staticQrImageUrl }
    : store.paymentConfigJson
  const uiConfig = coverImageUrl
    ? { ...store.uiConfigJson, coverImageUrl }
    : store.uiConfigJson
  return {
    id: store.id,
    name: store.name,
    slug: store.slug,
    location: store.location,
    locationDetail: store.locationJson ?? null,
    currency: store.currency,
    status: store.status,
    businessType: store.businessType,
    onboardingMeta: store.onboardingMetaJson,
    logoUrl,
    supportHandle: store.supportHandle,
    telegramChannelId: store.telegramChannelId,
    botId: resolvedTelegram.botId,
    botUsername: resolvedTelegram.botUsername,
    botConnected: resolvedTelegram.botConnected,
    webhookConfigured: resolvedTelegram.botConnected,
    botUiConfig: sanitizeBotUiConfig(store.botUiConfigJson),
    uiConfig,
    aiAutoReplyConfig:
      store.aiAutoReplyConfigJson ?? defaultAiAutoReplyConfig(),
    paymentConfig,
    entitlement: {
      plan: entitlement.plan,
      maxProducts: entitlement.maxProducts,
      khqrTier: entitlement.khqrTier,
      walletEnabled: entitlement.walletEnabled,
    },
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
  }
}

function toMemberDto(
  member: StoreMember,
  email: string | null,
  displayName: string,
  avatarUrl: string | null = null
) {
  return {
    id: member.id,
    userId: member.userId,
    email: email ?? "",
    displayName,
    avatarUrl,
    role: member.role,
    telegramLinked: member.telegramChatId !== null,
    telegramUsername: member.telegramUsername,
    receiveOrderAlerts: member.receiveOrderAlerts,
    createdAt: member.createdAt.toISOString(),
  }
}
