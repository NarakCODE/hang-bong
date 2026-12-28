import { and, eq } from "drizzle-orm"

import {
  CAPTION_DAILY_LIMIT,
  ERROR_CODES,
  type CaptionDraftDto,
  type CaptionEditorDto,
  type CaptionOptions,
  type GeneratedCaptionsDto,
  type SaveCaptionDraftBody,
} from "@hangbong/contracts"
import {
  categories,
  getDb,
  productCaptionDrafts,
  products,
  productVariants,
  stores,
} from "@hangbong/db"

import {
  AI_REPLY_MODEL,
  extractInteractionOutputText,
  getPhnomPenhClock,
} from "../../lib/ai-reply-pure.js"
import {
  callInteractionWithTimeout,
  resolveAiClient,
  type AiGenAiClientLike,
} from "../../lib/ai-reply.js"
import { AppError } from "../../lib/errors.js"
import { redis } from "../../lib/redis.js"

import {
  buildCaptionPrompt,
  buildCaptionSystemInstruction,
  CAPTION_MAX_OUTPUT_TOKENS,
  CAPTION_RESPONSE_JSON_SCHEMA,
  CAPTION_TIMEOUT_MS,
  captionLimitRedisKey,
  parseCaptions,
  type CaptionProductFacts,
} from "./pure.js"

const db = getDb()

function toDraft(
  row: typeof productCaptionDrafts.$inferSelect
): CaptionDraftDto {
  return {
    caption: row.caption,
    goal: row.goal,
    language: row.language,
    tone: row.tone,
    note: row.note,
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function loadProductFacts(
  storeId: string,
  productId: string
): Promise<CaptionProductFacts> {
  const [[row], variants] = await Promise.all([
    db
      .select({
        shopName: stores.name,
        name: products.name,
        nameKm: products.nameKm,
        category: categories.name,
        description: products.description,
      })
      .from(products)
      .innerJoin(stores, eq(stores.id, products.storeId))
      .leftJoin(
        categories,
        and(
          eq(categories.id, products.categoryId),
          eq(categories.storeId, products.storeId)
        )
      )
      .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
      .limit(1),
    db
      .select({ title: productVariants.title })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, productId),
          eq(productVariants.storeId, storeId)
        )
      )
      .limit(20),
  ])
  if (!row) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  }
  return {
    ...row,
    category: row.category ?? "",
    options: variants.length > 1 ? variants.map((variant) => variant.title) : [],
  }
}

export async function getCaptionEditor(
  storeId: string,
  productId: string
): Promise<CaptionEditorDto> {
  const key = captionLimitRedisKey(storeId, getPhnomPenhClock().dateKey)
  const [[draft], used] = await Promise.all([
    db
      .select()
      .from(productCaptionDrafts)
      .where(
        and(
          eq(productCaptionDrafts.productId, productId),
          eq(productCaptionDrafts.storeId, storeId)
        )
      )
      .limit(1),
    redis.get(key).catch(() => null),
  ])
  return {
    draft: draft ? toDraft(draft) : null,
    aiAvailable: resolveAiClient() !== null,
    remainingToday: Math.max(0, CAPTION_DAILY_LIMIT - Number(used ?? 0)),
    dailyLimit: CAPTION_DAILY_LIMIT,
  }
}

export async function saveCaptionDraft(
  storeId: string,
  productId: string,
  input: SaveCaptionDraftBody
): Promise<CaptionDraftDto> {
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1)
  if (!product) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  }
  const values = { ...input, updatedAt: new Date() }
  const [saved] = await db
    .insert(productCaptionDrafts)
    .values({ productId, storeId, ...values })
    .onConflictDoUpdate({
      target: productCaptionDrafts.productId,
      set: values,
    })
    .returning()
  return toDraft(saved!)
}

/** Counts one request against the shop's day, and can give it back. */
async function reserveRequest(
  storeId: string
): Promise<{ remaining: number; release: () => Promise<void> }> {
  const clock = getPhnomPenhClock()
  const key = captionLimitRedisKey(storeId, clock.dateKey)
  let used: number
  try {
    used = await redis.incr(key)
    if (used === 1) await redis.expire(key, clock.secondsUntilNextDay + 3_600)
  } catch {
    throw new AppError(
      ERROR_CODES.INTERNAL,
      503,
      "Captions are not available right now. Please try again."
    )
  }
  const release = async () => {
    await redis.decr(key).catch(() => undefined)
  }
  if (used > CAPTION_DAILY_LIMIT) {
    await release()
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      `This shop has used its ${CAPTION_DAILY_LIMIT} caption requests for today`
    )
  }
  return { remaining: CAPTION_DAILY_LIMIT - used, release }
}

export async function generateCaptions(
  storeId: string,
  productId: string,
  options: CaptionOptions,
  deps?: { aiClient?: AiGenAiClientLike | null; timeoutMs?: number }
): Promise<GeneratedCaptionsDto> {
  const facts = await loadProductFacts(storeId, productId)
  const aiClient = resolveAiClient(deps?.aiClient)
  if (!aiClient) {
    throw new AppError(
      ERROR_CODES.INTERNAL,
      503,
      "The caption writer is not set up on this server"
    )
  }

  const reserved = await reserveRequest(storeId)
  let captions: string[] = []
  try {
    const interaction = await callInteractionWithTimeout(
      aiClient,
      {
        model: AI_REPLY_MODEL,
        store: false,
        system_instruction: buildCaptionSystemInstruction(),
        input: buildCaptionPrompt(facts, options),
        generation_config: { max_output_tokens: CAPTION_MAX_OUTPUT_TOKENS },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: CAPTION_RESPONSE_JSON_SCHEMA,
        },
      },
      deps?.timeoutMs ?? CAPTION_TIMEOUT_MS
    )
    captions = parseCaptions(
      extractInteractionOutputText(interaction) ?? "",
      facts,
      options
    )
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "caption-generate",
        storeId,
        productId,
        message: error instanceof Error ? error.message : "Error",
      })
    )
  }
  if (captions.length === 0) {
    await reserved.release()
    throw new AppError(
      ERROR_CODES.INTERNAL,
      502,
      "Could not write captions this time. Please try again."
    )
  }
  return { captions, remainingToday: reserved.remaining }
}
