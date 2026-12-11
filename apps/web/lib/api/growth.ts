"use server"

import {
  applyBotFlowTemplateBodySchema,
  createStoreWebhookBodySchema,
  customerAcquisitionDtoSchema,
  publicOrderTrackingDtoSchema,
  storeGrowthConfigSchema,
  storeWebhookCreatedDtoSchema,
  storeWebhookDeliveryDtoSchema,
  storeWebhookDtoSchema,
  updateStoreGrowthConfigBodySchema,
  updateStoreWebhookBodySchema,
} from "@hangbong/contracts"
import type { z } from "zod"

import { apiBaseUrl, applyNgrokBypassHeader } from "@/lib/auth/dal"
import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function updateStoreGrowthSettingsAction(
  storeId: string,
  input: z.input<typeof updateStoreGrowthConfigBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = updateStoreGrowthConfigBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/growth-settings"), storeGrowthConfigSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

export async function applyBotFlowTemplateAction(
  storeId: string,
  input: z.input<typeof applyBotFlowTemplateBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = applyBotFlowTemplateBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/growth-settings/apply-template"),
      storeGrowthConfigSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function createStoreWebhookAction(
  storeId: string,
  input: z.input<typeof createStoreWebhookBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createStoreWebhookBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/webhooks"), storeWebhookCreatedDtoSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function updateStoreWebhookAction(
  storeId: string,
  webhookId: string,
  input: z.input<typeof updateStoreWebhookBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = updateStoreWebhookBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, `/webhooks/${requireUuid(webhookId, "Webhook id")}`),
      storeWebhookDtoSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function deleteStoreWebhookAction(
  storeId: string,
  webhookId: string,
  call?: ApiCall
) {
  return settle(async () =>
    apiData(
      storePath(storeId, `/webhooks/${requireUuid(webhookId, "Webhook id")}`),
      storeWebhookDtoSchema.pick({ id: true }).or(
        (await import("zod")).z.object({ deleted: (await import("zod")).z.literal(true) })
      ),
      { method: "DELETE", ...call }
    )
  )
}

export async function sendTestStoreWebhookAction(
  storeId: string,
  webhookId: string,
  call?: ApiCall
) {
  return settle(async () => {
    const { z: zod } = await import("zod")
    return apiData(
      storePath(
        storeId,
        `/webhooks/${requireUuid(webhookId, "Webhook id")}/test`
      ),
      zod.object({ queued: zod.literal(true), deliveryId: zod.string() }),
      { method: "POST", body: {}, ...call }
    )
  })
}

export async function fetchPublicOrderTracking(trackingToken: string) {
  const clean = trackingToken.trim()
  if (!clean) {
    return { ok: false as const, status: 404, message: "Tracking link not found" }
  }
  const baseUrl = apiBaseUrl()
  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)

  try {
    const response = await fetch(
      `${baseUrl}/api/v1/public/track/${encodeURIComponent(clean)}`,
      { method: "GET", headers, cache: "no-store", signal: AbortSignal.timeout(12_000) }
    )
    const json = (await response.json().catch(() => null)) as {
      data?: unknown
      error?: { message?: string }
    } | null
    if (!response.ok || !json?.data) {
      return {
        ok: false as const,
        status: response.status,
        message: json?.error?.message ?? "Order tracking link unavailable",
      }
    }
    const parsed = publicOrderTrackingDtoSchema.safeParse(json.data)
    if (!parsed.success) {
      return {
        ok: false as const,
        status: 500,
        message: "Malformed tracking response",
      }
    }
    return { ok: true as const, data: parsed.data }
  } catch {
    return {
      ok: false as const,
      status: 503,
      message: "Could not load tracking status",
    }
  }
}

export {
  customerAcquisitionDtoSchema,
  storeWebhookDeliveryDtoSchema,
  storeWebhookDtoSchema,
}
