import { and, desc, eq } from "drizzle-orm"

import {
  CAPTION_DAILY_LIMIT,
  ERROR_CODES,
  type CaptionDraftDto,
  type CaptionDraftListDto,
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
  CAPTION_RETRY_MIN_MS,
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

/** Whether AI can write for this shop, and how often it still may today. */
async function captionAllowance(
  storeId: string
): Promise<Omit<CaptionEditorDto, "draft">> {
  const key = captionLimitRedisKey(storeId, getPhnomPenhClock().dateKey)
  const used = await redis.get(key).catch(() => null)
  return {
    aiAvailable: resolveAiClient() !== null,
    remainingToday: Math.max(0, CAPTION_DAILY_LIMIT - Number(used ?? 0)),
    dailyLimit: CAPTION_DAILY_LIMIT,
  }
}

export async function getCaptionEditor(
  storeId: string,
  productId: string
): Promise<CaptionEditorDto> {
  const [[draft], allowance] = await Promise.all([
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
    captionAllowance(storeId),
  ])
  return { draft: draft ? toDraft(draft) : null, ...allowance }
}

export async function listCaptionDrafts(
  storeId: string
): Promise<CaptionDraftListDto> {
  const [rows, allowance] = await Promise.all([
    db
      .select({
        draft: productCaptionDrafts,
        productName: products.name,
        productNameKm: products.nameKm,
      })
      .from(productCaptionDrafts)
      .innerJoin(products, eq(products.id, productCaptionDrafts.productId))
      .where(eq(productCaptionDrafts.storeId, storeId))
      .orderBy(
        desc(productCaptionDrafts.updatedAt),
        productCaptionDrafts.productId
      )
      .limit(1_000),
    captionAllowance(storeId),
  ])
  return {
    drafts: rows.map(({ draft, ...product }) => ({
      productId: draft.productId,
      ...product,
      ...toDraft(draft),
    })),
    ...allowance,
  }
}

/** Deleting a draft that is already gone is fine: the result is the same. */
export async function deleteCaptionDraft(
  storeId: string,
  productId: string
): Promise<void> {
  await db
    .delete(productCaptionDrafts)
    .where(
      and(
        eq(productCaptionDrafts.productId, productId),
        eq(productCaptionDrafts.storeId, storeId)
      )
    )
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
  const deadline = Date.now() + (deps?.timeoutMs ?? CAPTION_TIMEOUT_MS)
  // The checks can refuse the only caption, so there is time for another try.
  const write = async (timeoutMs: number): Promise<string[]> => {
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
      timeoutMs
    )
    return parseCaptions(
      extractInteractionOutputText(interaction) ?? "",
      facts,
      options
    )
  }
  let captions: string[] = []
  try {
    captions = await write(deadline - Date.now())
    const left = deadline - Date.now()
    if (captions.length === 0 && left >= CAPTION_RETRY_MIN_MS) {
      captions = await write(left)
    }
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
      "Could not write a caption this time. Please try again."
    )
  }
  return { captions, remainingToday: reserved.remaining }
}
