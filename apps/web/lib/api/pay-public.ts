"use server"

import {
  publicPaymentRequestSchema,
  type PublicPaymentRequest,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiBaseUrl, applyNgrokBypassHeader } from "@/lib/auth/dal"

const API_TIMEOUT_MS = 15_000

export type PublicPayResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string }

const publicCheckResponseSchema = z.union([
  z.object({
    paymentRequest: publicPaymentRequestSchema,
    status: z.string().optional(),
    applied: z.boolean().optional(),
  }),
  publicPaymentRequestSchema.transform((paymentRequest) => ({
    paymentRequest,
    status: paymentRequest.status,
    applied: paymentRequest.status === "verified",
  })),
])

function readErrorMessage(payload: unknown, fallback: string): string {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object" &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message
  }
  return fallback
}

async function publicRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  method: "GET" | "POST",
  fallbackError: string
): Promise<PublicPayResult<T>> {
  const baseUrl = apiBaseUrl()
  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)

  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch {
    return {
      ok: false,
      status: 0,
      message: "HangBong payment service is unavailable.",
    }
  }

  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      message: readErrorMessage(payload, fallbackError),
    }
  }

  const parsed = z.object({ data: schema }).safeParse(payload)
  if (!parsed.success) {
    return {
      ok: false,
      status: 502,
      message: "Payment response did not match expected format.",
    }
  }

  return { ok: true, data: parsed.data.data }
}

export async function fetchPublicPaymentRequest(
  token: string
): Promise<PublicPayResult<PublicPaymentRequest>> {
  const trimmed = token.trim()
  if (!trimmed) {
    return { ok: false, status: 404, message: "Payment link is invalid." }
  }
  return publicRequest(
    `/api/v1/pay/${encodeURIComponent(trimmed)}`,
    publicPaymentRequestSchema,
    "GET",
    "This payment link could not be found."
  )
}

export async function checkPublicPaymentRequest(token: string): Promise<
  PublicPayResult<{
    paymentRequest: PublicPaymentRequest
    status?: string
    applied?: boolean
  }>
> {
  const trimmed = token.trim()
  if (!trimmed) {
    return { ok: false, status: 404, message: "Payment link is invalid." }
  }
  return publicRequest(
    `/api/v1/pay/${encodeURIComponent(trimmed)}/check`,
    publicCheckResponseSchema,
    "POST",
    "Could not verify payment right now."
  )
}
