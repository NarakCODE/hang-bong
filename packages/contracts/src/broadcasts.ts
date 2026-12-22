import { z } from "zod"

import { cursorQuerySchema, pageMetaSchema } from "./pagination.js"

export const BROADCAST_AUDIENCE_MODES = [
  "all_telegram",
  "labels",
  "leads_no_orders",
  "repeat_buyers",
] as const
export const broadcastAudienceModeSchema = z.enum(BROADCAST_AUDIENCE_MODES)
export type BroadcastAudienceMode = z.infer<typeof broadcastAudienceModeSchema>

export const BROADCAST_STATUSES = [
  "scheduled",
  "queued",
  "sending",
  "completed",
  "failed",
] as const
export const broadcastStatusSchema = z.enum(BROADCAST_STATUSES)
export type BroadcastStatus = z.infer<typeof broadcastStatusSchema>

export const BROADCAST_RECIPIENT_STATUSES = ["pending", "sent", "failed"] as const
export const broadcastRecipientStatusSchema = z.enum(
  BROADCAST_RECIPIENT_STATUSES
)
export type BroadcastRecipientStatus = z.infer<
  typeof broadcastRecipientStatusSchema
>

export const broadcastAudienceInputSchema = z.object({
  audienceMode: broadcastAudienceModeSchema.default("all_telegram"),
  includeLabelIds: z.array(z.string().uuid()).max(20).default([]),
  excludeLabelIds: z.array(z.string().uuid()).max(20).default([]),
})
export type BroadcastAudienceInput = z.infer<
  typeof broadcastAudienceInputSchema
>

export const createBroadcastBodySchema = broadcastAudienceInputSchema
  .extend({
    title: z.string().trim().min(1).max(80),
    messageText: z.string().trim().min(1).max(2000),
    photoUrl: z
      .string()
      .trim()
      .url()
      .max(2000)
      .refine((v) => v.startsWith("https://") || v.startsWith("http://"), {
        message: "Photo URL must use http:// or https://",
      })
      .nullable()
      .optional(),
    attachmentObjectKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[a-zA-Z0-9/._-]+$/, "Invalid attachment object key")
      .nullable()
      .optional(),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
    ctaLabel: z.string().trim().max(48).nullable().optional(),
    ctaUrl: z
      .string()
      .trim()
      .url()
      .max(2000)
      .refine((v) => v.startsWith("https://") || v.startsWith("http://"), {
        message: "CTA URL must use http:// or https://",
      })
      .nullable()
      .optional(),
  })
  .refine(
    (value) => {
      const hasLabel = Boolean(value.ctaLabel?.trim())
      const hasUrl = Boolean(value.ctaUrl?.trim())
      return hasLabel === hasUrl
    },
    { message: "Button label and button URL must both be provided together" }
  )
  .refine(
    (value) =>
      value.audienceMode !== "labels" || value.includeLabelIds.length > 0,
    { message: "Select at least one label when targeting by labels" }
  )
export type CreateBroadcastBody = z.infer<typeof createBroadcastBodySchema>

export const updateBroadcastBodySchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    messageText: z.string().trim().min(1).max(2000).optional(),
    photoUrl: z
      .string()
      .trim()
      .url()
      .max(2000)
      .refine((v) => v.startsWith("https://") || v.startsWith("http://"), {
        message: "Photo URL must use http:// or https://",
      })
      .nullable()
      .optional(),
    attachmentObjectKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[a-zA-Z0-9/._-]+$/, "Invalid attachment object key")
      .nullable()
      .optional(),
    scheduledAt: z.string().datetime({ offset: true }).optional(),
    ctaLabel: z.string().trim().max(48).nullable().optional(),
    ctaUrl: z
      .string()
      .trim()
      .url()
      .max(2000)
      .refine((v) => v.startsWith("https://") || v.startsWith("http://"), {
        message: "CTA URL must use http:// or https://",
      })
      .nullable()
      .optional(),
    audienceMode: broadcastAudienceModeSchema.optional(),
    includeLabelIds: z.array(z.string().uuid()).max(20).optional(),
    excludeLabelIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update",
  })
export type UpdateBroadcastBody = z.infer<typeof updateBroadcastBodySchema>

export const deleteBroadcastDtoSchema = z.object({
  id: z.string().uuid(),
  deleted: z.literal(true),
})
export type DeleteBroadcastDto = z.infer<typeof deleteBroadcastDtoSchema>

export const broadcastListQuerySchema = cursorQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
  status: broadcastStatusSchema.optional(),
})
export type BroadcastListQuery = z.infer<typeof broadcastListQuerySchema>

export const broadcastAudiencePreviewDtoSchema = z.object({
  recipientCount: z.number().int().nonnegative(),
})
export type BroadcastAudiencePreviewDto = z.infer<
  typeof broadcastAudiencePreviewDtoSchema
>

export const broadcastMediaUploadDtoSchema = z.object({
  objectKey: z.string(),
  url: z.string(),
  mimeType: z.string(),
  byteSize: z.number().int().nonnegative(),
})
export type BroadcastMediaUploadDto = z.infer<
  typeof broadcastMediaUploadDtoSchema
>

export const broadcastDtoSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  createdByUserId: z.string().uuid().nullable(),
  title: z.string(),
  messageText: z.string(),
  photoUrl: z.string().nullable(),
  attachmentObjectKey: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  ctaUrl: z.string().nullable(),
  audienceMode: broadcastAudienceModeSchema,
  includeLabelIds: z.array(z.string().uuid()),
  excludeLabelIds: z.array(z.string().uuid()),
  status: broadcastStatusSchema,
  totalRecipients: z.number().int().nonnegative(),
  sentCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  scheduledAt: z.string().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type BroadcastDto = z.infer<typeof broadcastDtoSchema>

export const broadcastRecipientItemDtoSchema = z.object({
  id: z.string().uuid(),
  customerId: z.string().uuid(),
  externalUserId: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  username: z.string().nullable(),
  status: broadcastRecipientStatusSchema,
  providerMessageId: z.string().nullable(),
  errorMessage: z.string().nullable(),
  sentAt: z.string().nullable(),
})
export type BroadcastRecipientItemDto = z.infer<
  typeof broadcastRecipientItemDtoSchema
>

export const broadcastDetailDtoSchema = broadcastDtoSchema.extend({
  recipients: z.array(broadcastRecipientItemDtoSchema),
})
export type BroadcastDetailDto = z.infer<typeof broadcastDetailDtoSchema>

export const broadcastListMetaSchema = pageMetaSchema
export type BroadcastListMeta = z.infer<typeof broadcastListMetaSchema>
