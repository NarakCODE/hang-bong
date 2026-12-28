"use server"

import {
  createLiveCaptureBodySchema,
  createLiveSessionBodySchema,
  liveBuyerMergedCartSchema,
  liveCommentCaptureSchema,
  liveSessionSchema,
  replyLiveCaptureBodySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

function storeLivePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

const createCaptureResultSchema = z
  .object({
    capture: liveCommentCaptureSchema,
    cart: liveBuyerMergedCartSchema.nullable().optional(),
    checkoutUrl: z.string().nullable().optional(),
  })
  .or(
    liveCommentCaptureSchema.transform((capture) => ({
      capture,
      cart: null,
      checkoutUrl: null,
    }))
  )

const dismissCaptureResultSchema = z
  .object({
    capture: liveCommentCaptureSchema,
  })
  .or(
    liveCommentCaptureSchema.transform((capture) => ({
      capture,
    }))
  )
  .or(
    z.object({ dismissed: z.boolean() }).transform(() => ({
      capture: null,
    }))
  )

const replyCaptureResultSchema = z
  .object({
    capture: liveCommentCaptureSchema,
    checkoutUrl: z.string().nullable().optional(),
  })
  .or(
    liveCommentCaptureSchema.transform((capture) => ({
      capture,
      checkoutUrl: null,
    }))
  )

export async function createLiveSessionAction(
  storeId: string,
  input: z.input<typeof createLiveSessionBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = createLiveSessionBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storeLivePath(storeId, "/live-sessions"), liveSessionSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function endLiveSessionAction(
  storeId: string,
  sessionId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      storeLivePath(
        storeId,
        `/live-sessions/${requireUuid(sessionId, "Session id")}/end`
      ),
      liveSessionSchema,
      { method: "POST", body: {}, ...call }
    )
  )
}

export async function captureLiveCommentAction(
  storeId: string,
  sessionId: string,
  input: z.input<typeof createLiveCaptureBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = createLiveCaptureBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storeLivePath(
        storeId,
        `/live-sessions/${requireUuid(sessionId, "Session id")}/captures`
      ),
      createCaptureResultSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function dismissLiveCaptureAction(
  storeId: string,
  captureId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      storeLivePath(
        storeId,
        `/live-comments/${requireUuid(captureId, "Capture id")}/dismiss`
      ),
      dismissCaptureResultSchema,
      { method: "POST", body: {}, ...call }
    )
  )
}

export async function replyLiveCaptureAction(
  storeId: string,
  captureId: string,
  input: z.input<typeof replyLiveCaptureBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = replyLiveCaptureBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storeLivePath(
        storeId,
        `/live-comments/${requireUuid(captureId, "Capture id")}/reply`
      ),
      replyCaptureResultSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}
