import { z } from "zod"

export const AI_AUTO_REPLY_MODES = [
  "on_demand_support",
  "after_hours_only",
  "always_when_unpaused",
] as const

export const aiAutoReplyModeSchema = z.enum(AI_AUTO_REPLY_MODES)
export type AiAutoReplyMode = z.infer<typeof aiAutoReplyModeSchema>

const hhmmTimeSchema = z
  .string()
  .trim()
  .regex(
    /^([01]\d|2[0-3]):[0-5]\d$/,
    "Time must use 24-hour HH:MM format (00:00–23:59)"
  )

export const aiAutoReplyConfigSchema = z.object({
  enabled: z.boolean().default(false),
  mode: aiAutoReplyModeSchema.default("on_demand_support"),
  timezone: z.literal("Asia/Phnom_Penh").default("Asia/Phnom_Penh"),
  activeStartTime: hhmmTimeSchema.default("18:00"),
  activeEndTime: hhmmTimeSchema.default("08:00"),
  customPolicyNote: z.string().trim().max(2000).default(""),
  dailyReplyCap: z.number().int().min(1).max(1000).default(50),
})

export type AiAutoReplyConfig = z.infer<typeof aiAutoReplyConfigSchema>

export function defaultAiAutoReplyConfig(): AiAutoReplyConfig {
  return {
    enabled: false,
    mode: "on_demand_support",
    timezone: "Asia/Phnom_Penh",
    activeStartTime: "18:00",
    activeEndTime: "08:00",
    customPolicyNote: "",
    dailyReplyCap: 50,
  }
}

export const AI_REPLY_CTA_ACTIONS = [
  "open_store",
  "contact_support",
  "none",
] as const

export const aiReplyCtaActionSchema = z.enum(AI_REPLY_CTA_ACTIONS)
export type AiReplyCtaAction = z.infer<typeof aiReplyCtaActionSchema>

export const aiAutoReplyModelOutputSchema = z.object({
  replyText: z.string().trim().min(1).max(2000),
  needsHuman: z.boolean(),
  matchedProductIds: z.array(z.string().uuid()).max(5),
  ctaAction: aiReplyCtaActionSchema.optional(),
})

export type AiAutoReplyModelOutput = z.infer<
  typeof aiAutoReplyModelOutputSchema
>

export const draftAiReplyResponseSchema = z.object({
  draftText: z.string(),
  needsHuman: z.boolean(),
  matchedProductIds: z.array(z.string()),
})

export type DraftAiReplyResponse = z.infer<typeof draftAiReplyResponseSchema>
