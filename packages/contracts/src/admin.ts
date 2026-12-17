import { z } from "zod"

import {
  countryAccessModeSchema,
  countryAccessPolicySourceSchema,
  marketCapabilitySchema,
} from "./markets.js"
import { cursorQuerySchema } from "./pagination.js"

export const adminOverviewQueuesSchema = z.object({
  pendingUsers: z.number().int().nonnegative().nullable(),
  pendingBillingSlips: z.number().int().nonnegative().nullable(),
  pendingKyc: z.number().int().nonnegative(),
  deadLetterOutbox: z.number().int().nonnegative(),
})

export const adminOverviewStoresSchema = z.object({
  total: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  draft: z.number().int().nonnegative(),
  suspended: z.number().int().nonnegative(),
  unhealthyWebhooks: z.number().int().nonnegative(),
})

export const adminOverviewActivity24hSchema = z.object({
  orders24h: z.number().int().nonnegative(),
  gmv24hMinorUsd: z.number().int().nonnegative(),
})

export const adminOverviewGeoPolicySchema = z.object({
  mode: countryAccessModeSchema,
  source: countryAccessPolicySourceSchema,
  allowedCountries: z.array(z.string()),
})

export const adminOverviewRevenue30dSchema = z.object({
  usdMinor: z.number().int().nonnegative(),
  khrMinor: z.number().int().nonnegative(),
  approvedCount: z.number().int().nonnegative(),
})

export const adminOverviewSchema = z.object({
  queues: adminOverviewQueuesSchema,
  stores: adminOverviewStoresSchema,
  activity24h: adminOverviewActivity24hSchema,
  geoPolicy: adminOverviewGeoPolicySchema.nullable(),
  revenue30d: adminOverviewRevenue30dSchema.nullable(),
  generatedAt: z.string(),
})
export type AdminOverviewDto = z.infer<typeof adminOverviewSchema>

export const createImpersonationBodySchema = z
  .object({
    reason: z.string().trim().min(1).max(300).optional(),
  })
  .default({})
export type CreateImpersonationBody = z.infer<
  typeof createImpersonationBodySchema
>

export const revokeImpersonationResultSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  revokedAt: z.string(),
})
export type RevokeImpersonationResultDto = z.infer<
  typeof revokeImpersonationResultSchema
>

export const ADMIN_KYC_STATUSES = ["pending", "approved", "rejected"] as const
export const adminKycStatusSchema = z.enum(ADMIN_KYC_STATUSES)
export type AdminKycStatus = z.infer<typeof adminKycStatusSchema>

export const adminKycQuerySchema = z.object({
  status: adminKycStatusSchema.optional(),
  storeId: z.uuid().optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
})
export type AdminKycQuery = z.infer<typeof adminKycQuerySchema>

export const adminAuditLogQuerySchema = cursorQuerySchema.extend({
  storeId: z.uuid().optional(),
  actorUserId: z.uuid().optional(),
  action: z.string().trim().min(1).max(80).optional(),
  targetType: z.string().trim().min(1).max(80).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
})
export type AdminAuditLogQuery = z.infer<typeof adminAuditLogQuerySchema>

export const revokeUserSessionsResultSchema = z.object({
  userId: z.uuid(),
  sessionVersion: z.number().int().positive(),
  revokedAt: z.string(),
})
export type RevokeUserSessionsResultDto = z.infer<
  typeof revokeUserSessionsResultSchema
>

export const OUTBOX_EVENT_STATUSES = [
  "pending",
  "processing",
  "processed",
  "dead_letter",
] as const
export const outboxEventStatusSchema = z.enum(OUTBOX_EVENT_STATUSES)
export type OutboxEventStatus = z.infer<typeof outboxEventStatusSchema>

export const adminDeadLetterOutboxQuerySchema = z.object({
  storeId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  minAttempts: z.coerce.number().int().min(1).max(10).optional(),
})
export type AdminDeadLetterOutboxQuery = z.infer<
  typeof adminDeadLetterOutboxQuerySchema
>

export const adminRequeueOutboxBodySchema = z
  .object({
    ids: z.array(z.uuid()).min(1).max(100).optional(),
    storeId: z.uuid().optional(),
    limit: z.number().int().min(1).max(200).default(50),
    includeAll: z.boolean().optional(),
  })
  .refine(
    (data) => Boolean(data.ids?.length || data.storeId || data.includeAll),
    "Specify ids, storeId, or includeAll=true"
  )
export type AdminRequeueOutboxBody = z.infer<typeof adminRequeueOutboxBodySchema>

export const adminDeadLetterOutboxItemSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  eventType: z.string(),
  aggregateType: z.string(),
  aggregateId: z.uuid(),
  dedupeKey: z.string(),
  payload: z.record(z.string(), z.unknown()),
  status: outboxEventStatusSchema,
  attempts: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive(),
  claimGeneration: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
  processedAt: z.string().nullable(),
  createdAt: z.string(),
})
export type AdminDeadLetterOutboxItemDto = z.infer<
  typeof adminDeadLetterOutboxItemSchema
>

export const adminRequeueOutboxResultSchema = z.object({
  count: z.number().int().nonnegative(),
  events: z.array(adminDeadLetterOutboxItemSchema),
})
export type AdminRequeueOutboxResultDto = z.infer<
  typeof adminRequeueOutboxResultSchema
>

export const effectiveCountryPolicyConfigSchema = z.object({
  mode: countryAccessModeSchema,
  allowedCountries: z.array(z.string()),
  source: countryAccessPolicySourceSchema,
  envDefaults: z.object({
    mode: countryAccessModeSchema,
    allowedCountries: z.array(z.string()),
  }),
  updatedAt: z.string().nullable(),
})
export type EffectiveCountryPolicyConfigDto = z.infer<
  typeof effectiveCountryPolicyConfigSchema
>

export const adminCountryAccessPolicyDtoSchema = z.object({
  config: effectiveCountryPolicyConfigSchema,
  markets: z.array(marketCapabilitySchema),
})
export type AdminCountryAccessPolicyDto = z.infer<
  typeof adminCountryAccessPolicyDtoSchema
>

export const adminGeoVerificationTokenResultSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  countryCode: z.string().nullable(),
})
export type AdminGeoVerificationTokenResultDto = z.infer<
  typeof adminGeoVerificationTokenResultSchema
>
