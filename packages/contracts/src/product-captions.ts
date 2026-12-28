import { z } from "zod"

export const CAPTION_GOALS = [
  "new_arrival",
  "promotion",
  "restock",
  "clearance",
] as const
export const captionGoalSchema = z.enum(CAPTION_GOALS)
export type CaptionGoal = z.infer<typeof captionGoalSchema>

export const CAPTION_LANGUAGES = ["km", "en", "both"] as const
export const captionLanguageSchema = z.enum(CAPTION_LANGUAGES)
export type CaptionLanguage = z.infer<typeof captionLanguageSchema>

export const CAPTION_TONES = ["friendly", "polite", "short"] as const
export const captionToneSchema = z.enum(CAPTION_TONES)
export type CaptionTone = z.infer<typeof captionToneSchema>

/** Leaves room for the price and stock lines under Telegram's 1,024 limit. */
export const CAPTION_MAX_LENGTH = 700
export const CAPTION_NOTE_MAX_LENGTH = 300
/** How often one shop can ask for captions in a day. */
export const CAPTION_DAILY_LIMIT = 10

export const captionTextSchema = z.string().trim().min(1).max(CAPTION_MAX_LENGTH)

export const captionOptionsSchema = z.object({
  goal: captionGoalSchema,
  language: captionLanguageSchema,
  tone: captionToneSchema,
  /** Facts only the seller knows, such as the terms of a promotion. */
  note: z.string().trim().max(CAPTION_NOTE_MAX_LENGTH).default(""),
})
export type CaptionOptions = z.infer<typeof captionOptionsSchema>

export const saveCaptionDraftBodySchema = captionOptionsSchema.extend({
  caption: captionTextSchema,
})
export type SaveCaptionDraftBody = z.infer<typeof saveCaptionDraftBodySchema>

export const captionDraftSchema = captionOptionsSchema.extend({
  caption: z.string(),
  updatedAt: z.string(),
})
export type CaptionDraftDto = z.infer<typeof captionDraftSchema>

const captionAllowanceSchema = z.object({
  /** False when the server has no AI key: captions can still be typed. */
  aiAvailable: z.boolean(),
  remainingToday: z.number().int().nonnegative(),
  dailyLimit: z.number().int().positive(),
})

export const captionEditorSchema = captionAllowanceSchema.extend({
  draft: captionDraftSchema.nullable(),
})
export type CaptionEditorDto = z.infer<typeof captionEditorSchema>

export const storeCaptionDraftSchema = captionDraftSchema.extend({
  productId: z.uuid(),
  productName: z.string(),
  productNameKm: z.string(),
})
export type StoreCaptionDraftDto = z.infer<typeof storeCaptionDraftSchema>

/** Every draft of a shop, last edited first, and what AI can still write. */
export const captionDraftListSchema = captionAllowanceSchema.extend({
  drafts: z.array(storeCaptionDraftSchema),
})
export type CaptionDraftListDto = z.infer<typeof captionDraftListSchema>

export const generatedCaptionsSchema = z.object({
  captions: z.array(z.string()).min(1),
  remainingToday: z.number().int().nonnegative(),
})
export type GeneratedCaptionsDto = z.infer<typeof generatedCaptionsSchema>

/** Without a caption, the post uses the product's name and description. */
export const postToChannelBodySchema = z
  .object({
    caption: captionTextSchema.optional(),
    goal: captionGoalSchema.optional(),
  })
  .nullish()
export type PostToChannelBody = z.infer<typeof postToChannelBodySchema>
