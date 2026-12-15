import {
  STORE_ROLES,
  aiAutoReplyConfigSchema,
  businessTypeSchema,
  onboardingMetaSchema,
  paymentConfigSchema,
  uiConfigSchema,
  type StoreRole,
} from "@hangbong/contracts"
import { z } from "zod"

import type { StoreMembership } from "@/lib/models/workspace"

export const rawMembershipSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  location: z.string().nullable(),
  currency: z.enum(["USD", "KHR"]),
  status: z.enum(["draft", "active", "suspended"]),
  businessType: businessTypeSchema.default("general_retail"),
  onboardingMeta: onboardingMetaSchema.optional(),
  logoUrl: z.string().nullable(),
  supportHandle: z.string().nullable(),
  botUsername: z.string().nullable(),
  botConnected: z.boolean(),
  webhookConfigured: z.boolean(),
  uiConfig: uiConfigSchema,
  aiAutoReplyConfig: aiAutoReplyConfigSchema.optional(),
  paymentConfig: paymentConfigSchema,
  entitlement: z.object({
    plan: z.enum(["free", "starter", "growth", "pro"]),
    maxProducts: z.number().int(),
    khqrTier: z.enum(["tier1", "tier2"]),
    walletEnabled: z.boolean(),
  }),
  role: z.enum(STORE_ROLES),
})

export type RawMembership = z.infer<typeof rawMembershipSchema>

export function rawMembershipToStoreMembership(
  row: RawMembership
): StoreMembership {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    location: row.location,
    currency: row.currency,
    status: row.status,
    businessType: row.businessType,
    onboardingMeta: row.onboardingMeta,
    logoUrl: row.logoUrl,
    supportHandle: row.supportHandle,
    botUsername: row.botUsername,
    botConnected: row.botConnected,
    webhookConfigured: row.webhookConfigured,
    uiConfig: row.uiConfig,
    aiAutoReplyConfig: row.aiAutoReplyConfig,
    bakongAccountId: row.paymentConfig.bakongAccountId,
    paymentMode: row.paymentConfig.mode,
    staticQrImageUrl: row.paymentConfig.staticQrImageUrl ?? null,
    plan: row.entitlement.plan,
    maxProducts: row.entitlement.maxProducts,
    role: row.role satisfies StoreRole,
  }
}

export function parseMembershipList(payload: unknown): StoreMembership[] {
  const parsed = z
    .object({ data: z.array(rawMembershipSchema) })
    .safeParse(payload)
  if (!parsed.success) {
    throw new Error("Store list did not match the membership schema")
  }
  return parsed.data.data.map(rawMembershipToStoreMembership)
}
