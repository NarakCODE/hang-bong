"use server"

import {
  markAllReadBodySchema,
  notificationItemSchema,
  notificationListMetaSchema,
  notificationListQuerySchema,
  type MarkAllReadBody,
  type NotificationListQuery,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import { invalidInput, requireUuid, settle } from "@/lib/api/result"

const markAllReadResponseSchema = z.object({
  updatedCount: z.number().int().min(0),
  readAt: z.string(),
})

export async function listNotifications(
  query?: Partial<NotificationListQuery>
) {
  return settle(() => {
    const parsed = notificationListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage("/api/v1/notifications", notificationItemSchema, {
      query: {
        beforeSeq: parsed.data.beforeSeq,
        afterSeq: parsed.data.afterSeq,
        limit: parsed.data.limit,
        unreadOnly: parsed.data.unreadOnly,
        storeId: parsed.data.storeId,
      },
      metaSchema: notificationListMetaSchema,
    })
  })
}

export async function markNotificationRead(id: string) {
  return settle(() => {
    const validId = requireUuid(id, "Notification id")
    return apiData(
      `/api/v1/notifications/${encodeURIComponent(validId)}/read`,
      notificationItemSchema,
      { method: "PATCH" }
    )
  })
}

export async function markAllNotificationsRead(input: MarkAllReadBody) {
  return settle(() => {
    const parsed = markAllReadBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData("/api/v1/notifications/read-all", markAllReadResponseSchema, {
      method: "POST",
      body: parsed.data,
    })
  })
}
