import { z } from "zod"

import { channelProviderSchema } from "./channels.js"
import { CURRENCIES } from "./money.js"
import { cursorQuerySchema, pageMetaSchema } from "./pagination.js"
import {
  orderFulfillmentStatusSchema,
  orderPaymentStatusSchema,
} from "./schemas.js"

export const CUSTOMER_STATUS_FILTERS = ["active", "archived", "all"] as const
export const customerStatusFilterSchema = z.enum(CUSTOMER_STATUS_FILTERS)
export type CustomerStatusFilter = z.infer<typeof customerStatusFilterSchema>

export const customerListQuerySchema = cursorQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
  status: customerStatusFilterSchema.default("active"),
  provider: channelProviderSchema.optional(),
})
export type CustomerListQuery = z.infer<typeof customerListQuerySchema>

export const updateCustomerBodySchema = z
  .object({
    firstName: z.string().trim().max(80).nullable().optional(),
    lastName: z.string().trim().max(80).nullable().optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    archived: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.firstName !== undefined ||
      value.lastName !== undefined ||
      value.phone !== undefined ||
      value.notes !== undefined ||
      value.archived !== undefined,
    { message: "At least one field must be provided" }
  )
export type UpdateCustomerBody = z.infer<typeof updateCustomerBodySchema>

export const customerChannelContactDtoSchema = z.object({
  id: z.string().uuid(),
  provider: channelProviderSchema,
  externalUserId: z.string(),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  locale: z.string().nullable(),
  lastInteractionAt: z.string().nullable(),
})
export type CustomerChannelContactDto = z.infer<
  typeof customerChannelContactDtoSchema
>

export const customerOrderItemDtoSchema = z.object({
  id: z.string().uuid(),
  orderNumber: z.string(),
  paymentStatus: orderPaymentStatusSchema,
  fulfillmentStatus: orderFulfillmentStatusSchema,
  currency: z.enum(CURRENCIES),
  totalMinor: z.number().int().nonnegative(),
  createdAt: z.string(),
})
export type CustomerOrderItemDto = z.infer<typeof customerOrderItemDtoSchema>

export const customerSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  languageCode: z.string().nullable(),
  profileCustomized: z.boolean(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  orderCount: z.number().int().nonnegative(),
  totalSpentUsdMinor: z.number().int().nonnegative(),
  totalSpentKhrMinor: z.number().int().nonnegative(),
  lastOrderAt: z.string().nullable(),
  lastInteractionAt: z.string().nullable(),
  conversationId: z.string().uuid().nullable(),
  primaryChannel: customerChannelContactDtoSchema.nullable(),
  channels: z.array(customerChannelContactDtoSchema),
})
export type CustomerSummaryDto = z.infer<typeof customerSummaryDtoSchema>

export const customerDetailDtoSchema = customerSummaryDtoSchema.extend({
  recentOrders: z.array(customerOrderItemDtoSchema),
})
export type CustomerDetailDto = z.infer<typeof customerDetailDtoSchema>

export const customerListCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  archived: z.number().int().nonnegative(),
})
export type CustomerListCounts = z.infer<typeof customerListCountsSchema>

export const customerListMetaSchema = pageMetaSchema.extend({
  counts: customerListCountsSchema.optional(),
})
export type CustomerListMeta = z.infer<typeof customerListMetaSchema>
