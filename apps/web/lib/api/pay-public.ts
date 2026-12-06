"use server"

import {
  PAYWAY_METHODS,
  PAYWAY_OPTIONS,
  paywayCheckoutResponseSchema,
  publicPaymentRequestSchema,
  submitOrderPaymentProofBodySchema,
  type PaywayCheckoutResponse,
  type PaywayOption,
  type PublicPaymentRequest,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiBaseUrl, applyNgrokBypassHeader } from "@/lib/auth/dal"

const API_TIMEOUT_MS = 15_000

const publicPaywayFieldsSchema = publicPaymentRequestSchema.extend({
  usdToKhrRate: z.number().int().positive().optional(),
  enabledMethods: z.array(z.enum(PAYWAY_METHODS)).optional(),
  abapayDeeplink: z.string().nullable().optional(),
  checkoutUrl: z.string().nullable().optional(),
  paidMinor: z.number().int().nonnegative().optional(),
  refundedMinor: z.number().int().nonnegative().optional(),
})

export type PublicPaymentStatusRecord = PublicPaymentRequest &
  Pick<
    z.infer<typeof publicPaywayFieldsSchema>,
    | "usdToKhrRate"
    | "enabledMethods"
    | "abapayDeeplink"
    | "checkoutUrl"
    | "paidMinor"
    | "refundedMinor"
  >

export type PublicPayResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string }

const publicCheckResponseSchema = z.union([
  z.object({
    paymentRequest: publicPaywayFieldsSchema,
    status: z.string().optional(),
    applied: z.boolean().optional(),
  }),
  publicPaywayFieldsSchema.transform((paymentRequest) => ({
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
  fallbackError: string,
  body?: unknown
): Promise<PublicPayResult<T>> {
  const baseUrl = apiBaseUrl()
  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)
  if (body !== undefined) {
    headers.set("content-type", "application/json")
  }

  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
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
): Promise<PublicPayResult<PublicPaymentStatusRecord>> {
  const trimmed = token.trim()
  if (!trimmed) {
    return { ok: false, status: 404, message: "Payment link is invalid." }
  }
  return publicRequest(
    `/api/v1/pay/${encodeURIComponent(trimmed)}`,
    publicPaywayFieldsSchema,
    "GET",
    "This payment link could not be found."
  )
}

export async function checkPublicPaymentRequest(token: string): Promise<
  PublicPayResult<{
    paymentRequest: PublicPaymentStatusRecord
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

const publicCheckoutBodySchema = z.object({
  paymentOption: z.enum(PAYWAY_OPTIONS),
})

export async function submitPublicPaymentProof(
  token: string,
  body: z.input<typeof submitOrderPaymentProofBodySchema>
): Promise<PublicPayResult<PublicPaymentStatusRecord>> {
  const trimmed = token.trim()
  if (!trimmed) {
    return { ok: false, status: 404, message: "Payment link is invalid." }
  }
  const parsed = submitOrderPaymentProofBodySchema.safeParse(body)
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      message: parsed.error.issues[0]?.message ?? "Invalid payment proof.",
    }
  }
  return publicRequest(
    `/api/v1/pay/${encodeURIComponent(trimmed)}/proof`,
    publicPaywayFieldsSchema,
    "POST",
    "Could not submit payment proof right now.",
    parsed.data
  )
}

export async function initiatePublicPaywayCheckout(
  token: string,
  paymentOption: PaywayOption
): Promise<PublicPayResult<PaywayCheckoutResponse>> {
  const trimmed = token.trim()
  if (!trimmed) {
    return { ok: false, status: 404, message: "Payment link is invalid." }
  }
  const parsed = publicCheckoutBodySchema.safeParse({ paymentOption })
  if (!parsed.success) {
    return { ok: false, status: 400, message: "Unsupported payment option." }
  }
  return publicRequest(
    `/api/v1/pay/${encodeURIComponent(trimmed)}/payway/checkout`,
    paywayCheckoutResponseSchema,
    "POST",
    "Could not start ABA PayWay checkout.",
    parsed.data
  )
}
