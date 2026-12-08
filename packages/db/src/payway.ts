import { createHmac, timingSafeEqual } from "node:crypto"

import type {
  Currency,
  PaywayEnvironment,
  PaywayOption,
} from "@hangbong/contracts"

const PAYWAY_TIMEOUT_MS = 10_000
export const DEFAULT_PAYWAY_SANDBOX_URL =
  "https://checkout-sandbox.payway.com.kh"
export const DEFAULT_PAYWAY_PRODUCTION_URL = "https://checkout.payway.com.kh"

export function computePaywayHash(
  payloadString: string,
  apiKey: string
): string {
  return createHmac("sha512", apiKey)
    .update(payloadString, "utf8")
    .digest("base64")
}

export function buildPaywayCallbackPayloadString(input: {
  tranId: string
  status: string
  apv?: string
}): string {
  return `${input.tranId}${input.apv ?? ""}${input.status}`
}

export function verifyPaywayCallbackHash(input: {
  tranId: string
  status: string
  apv?: string
  hash: string
  apiKey: string
}): boolean {
  if (!input.hash || !input.apiKey) return false
  const expected = computePaywayHash(
    buildPaywayCallbackPayloadString({
      tranId: input.tranId,
      status: input.status,
      apv: input.apv,
    }),
    input.apiKey
  )
  const left = Buffer.from(expected, "utf8")
  const right = Buffer.from(input.hash, "utf8")
  if (left.length !== right.length) {
    timingSafeEqual(left, left)
    return false
  }
  return timingSafeEqual(left, right)
}

export function formatPaywayAmount(
  amountMinor: number,
  currency: Currency
): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new Error("Amount minor must be a non-negative safe integer")
  }
  if (currency === "KHR") {
    return String(amountMinor)
  }
  return (amountMinor / 100).toFixed(2)
}

export function parsePaywayAmountToMinor(
  amount: number | string,
  currency: Currency
): number {
  const numeric = typeof amount === "number" ? amount : Number(amount)
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw new Error("Invalid PayWay amount")
  }
  return currency === "KHR" ? Math.round(numeric) : Math.round(numeric * 100)
}

function formatReqTime(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join("")
}

export interface PaywayCheckoutInput {
  tranId: string
  amountMinor: number
  currency: Currency
  paymentOption: PaywayOption
  customerFirstName?: string | null
  customerLastName?: string | null
  customerEmail?: string | null
  customerPhone?: string | null
  returnUrl?: string
  cancelUrl?: string
  continueSuccessUrl?: string
  returnParams?: string
  itemsSummary?: string
}

export interface PaywayCheckoutResult {
  tranId: string
  status: "pending" | "error"
  khqrString: string | null
  abapayDeeplink: string | null
  checkoutUrl: string | null
  raw: Record<string, unknown>
  errorMessage?: string
}

export type PaywayCheckResult =
  | {
      state: "settled"
      tranId: string
      apv?: string
      amountMinor: number
      currency: Currency
      raw: Record<string, unknown>
    }
  | { state: "pending"; tranId: string; raw: Record<string, unknown> }
  | {
      state: "failed" | "error"
      tranId: string
      message: string
      raw: Record<string, unknown>
    }

export interface PaywayRefundInput {
  tranId: string
  amountMinor: number
  currency: Currency
  reason?: string
}

export interface PaywayRefundResult {
  ok: boolean
  tranId: string
  refundRef: string | null
  message?: string
  raw: Record<string, unknown>
}

export interface PayWayClient {
  readonly mode: "live" | "mock"
  createCheckout(input: PaywayCheckoutInput): Promise<PaywayCheckoutResult>
  checkTransaction(input: {
    tranId: string
    expectedAmountMinor?: number
    expectedCurrency?: Currency
  }): Promise<PaywayCheckResult>
  refundTransaction(input: PaywayRefundInput): Promise<PaywayRefundResult>
}

function safeJsonObject(text: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(text) as unknown
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return { rawText: text }
  } catch {
    return { rawText: text }
  }
}

function buildMockKhqrString(input: {
  merchantId: string
  tranId: string
  amountMinor: number
  currency: Currency
}): string {
  const amount = formatPaywayAmount(input.amountMinor, input.currency)
  const currencyCode = input.currency === "KHR" ? "116" : "840"
  const safeMerchant = input.merchantId.replace(/[^A-Za-z0-9]/g, "").slice(0, 16) || "HANGBONG"
  const safeTran = input.tranId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24)
  return `00020101021229220012aba.payway.kh0106${safeMerchant}520459995303${currencyCode}54${String(amount.length).padStart(2, "0")}${amount}5802KH5908HANGBONG6010PHNOMPENH62${String(safeTran.length + 4).padStart(2, "0")}01${String(safeTran.length).padStart(2, "0")}${safeTran}6304MOCK`
}

export function createMockPaywayClient(config?: {
  merchantId?: string
  apiKey?: string
}): PayWayClient {
  const merchantId = config?.merchantId?.trim() || "MOCK_MERCHANT"
  const apiKey = config?.apiKey?.trim() || "mock-payway-key"

  return {
    mode: "mock",

    async createCheckout(input) {
      const needsQr =
        input.paymentOption === "abapay_khqr" ||
        input.paymentOption === "abapay_deeplink"
      const khqrString = needsQr
        ? buildMockKhqrString({
            merchantId,
            tranId: input.tranId,
            amountMinor: input.amountMinor,
            currency: input.currency,
          })
        : null
      const abapayDeeplink =
        input.paymentOption === "abapay_deeplink" ||
        input.paymentOption === "abapay_khqr"
          ? `abamobilebank://ababank.com?type=payway&tran_id=${encodeURIComponent(input.tranId)}`
          : null
      const checkoutUrl = `https://sandbox.payway.local/checkout/${encodeURIComponent(input.tranId)}?option=${encodeURIComponent(input.paymentOption)}`
      const signature = computePaywayHash(
        `${merchantId}${input.tranId}${formatPaywayAmount(input.amountMinor, input.currency)}`,
        apiKey
      )

      return {
        tranId: input.tranId,
        status: "pending",
        khqrString,
        abapayDeeplink,
        checkoutUrl,
        raw: {
          mock: true,
          merchantId,
          tranId: input.tranId,
          paymentOption: input.paymentOption,
          signature,
        },
      }
    },

    async checkTransaction(input) {
      if (input.tranId.includes("fail")) {
        return {
          state: "failed",
          tranId: input.tranId,
          message: "Mock transaction failed",
          raw: { mock: true, status: 1, tran_id: input.tranId },
        }
      }
      if (input.tranId.includes("pending")) {
        return {
          state: "pending",
          tranId: input.tranId,
          raw: { mock: true, status: 2, tran_id: input.tranId },
        }
      }
      return {
        state: "settled",
        tranId: input.tranId,
        apv: `MOCK-${input.tranId.slice(0, 8).toUpperCase()}`,
        amountMinor: input.expectedAmountMinor ?? 0,
        currency: input.expectedCurrency ?? "USD",
        raw: {
          mock: true,
          status: 0,
          payment_status: "APPROVED",
          tran_id: input.tranId,
        },
      }
    },

    async refundTransaction(input) {
      return {
        ok: true,
        tranId: input.tranId,
        refundRef: `MOCK-REF-${input.tranId}`,
        raw: {
          mock: true,
          status: 0,
          tran_id: input.tranId,
          refund_amount: formatPaywayAmount(input.amountMinor, input.currency),
        },
      }
    },
  }
}

export function createLivePaywayClient(config: {
  merchantId: string
  apiKey: string
  baseUrl?: string
}): PayWayClient {
  const merchantId = config.merchantId.trim()
  const apiKey = config.apiKey.trim()
  const baseUrl = (config.baseUrl ?? DEFAULT_PAYWAY_SANDBOX_URL).replace(
    /\/$/,
    ""
  )

  return {
    mode: "live",

    async createCheckout(input) {
      const reqTime = formatReqTime()
      const amount = formatPaywayAmount(input.amountMinor, input.currency)
      const firstname = input.customerFirstName?.trim() || "Customer"
      const lastname = input.customerLastName?.trim() || "HangBong"
      const phone = input.customerPhone?.trim() || ""
      const email = input.customerEmail?.trim() || ""
      const returnParams = input.returnParams ?? ""
      const returnUrl = input.returnUrl
        ? Buffer.from(input.returnUrl, "utf8").toString("base64")
        : ""
      const cancelUrl = input.cancelUrl ?? ""
      const continueSuccessUrl = input.continueSuccessUrl ?? ""
      const items = input.itemsSummary
        ? Buffer.from(input.itemsSummary, "utf8").toString("base64")
        : ""

      const payloadString = [
        reqTime,
        merchantId,
        input.tranId,
        amount,
        items,
        "",
        firstname,
        lastname,
        email,
        phone,
        "",
        input.paymentOption,
        returnUrl,
        cancelUrl,
        continueSuccessUrl,
        "",
        returnParams,
        "",
        "",
        input.currency,
      ].join("")
      const hash = computePaywayHash(payloadString, apiKey)

      try {
        const response = await fetch(
          `${baseUrl}/api/payment-gateway/v1/payments/purchase`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              req_time: reqTime,
              merchant_id: merchantId,
              tran_id: input.tranId,
              amount,
              items: items || undefined,
              firstname,
              lastname,
              email: email || undefined,
              phone: phone || undefined,
              payment_option: input.paymentOption,
              return_url: returnUrl || undefined,
              cancel_url: cancelUrl || undefined,
              continue_success_url: continueSuccessUrl || undefined,
              return_params: returnParams || undefined,
              currency: input.currency,
              hash,
            }),
            signal: AbortSignal.timeout(PAYWAY_TIMEOUT_MS),
          }
        )

        const raw = safeJsonObject(await response.text())
        const qrString =
          typeof raw.qrString === "string"
            ? raw.qrString
            : typeof raw.qr_string === "string"
              ? raw.qr_string
              : null
        const abapayDeeplink =
          typeof raw.abapay_deeplink === "string"
            ? raw.abapay_deeplink
            : typeof raw.abapayDeeplink === "string"
              ? raw.abapayDeeplink
              : null
        const checkoutUrl =
          typeof raw.checkout_qr_url === "string"
            ? raw.checkout_qr_url
            : typeof raw.checkout_url === "string"
              ? raw.checkout_url
              : null

        if (!response.ok) {
          const desc =
            typeof (raw.status as { message?: unknown } | undefined)?.message ===
            "string"
              ? String((raw.status as { message?: unknown }).message)
              : `PayWay HTTP ${response.status}`
          return {
            tranId: input.tranId,
            status: "error",
            khqrString: null,
            abapayDeeplink: null,
            checkoutUrl: null,
            raw,
            errorMessage: desc,
          }
        }

        return {
          tranId: input.tranId,
          status: "pending",
          khqrString: qrString,
          abapayDeeplink,
          checkoutUrl,
          raw,
        }
      } catch (error) {
        return {
          tranId: input.tranId,
          status: "error",
          khqrString: null,
          abapayDeeplink: null,
          checkoutUrl: null,
          raw: {},
          errorMessage:
            error instanceof Error ? error.message : "PayWay request failed",
        }
      }
    },

    async checkTransaction(input) {
      const reqTime = formatReqTime()
      const hash = computePaywayHash(`${reqTime}${merchantId}${input.tranId}`, apiKey)

      try {
        const response = await fetch(
          `${baseUrl}/api/payment-gateway/v1/payments/check-transaction-2`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              req_time: reqTime,
              merchant_id: merchantId,
              tran_id: input.tranId,
              hash,
            }),
            signal: AbortSignal.timeout(PAYWAY_TIMEOUT_MS),
          }
        )

        const raw = safeJsonObject(await response.text())
        if (!response.ok) {
          return {
            state: "error",
            tranId: input.tranId,
            message: `PayWay HTTP ${response.status}`,
            raw,
          }
        }

        const dataObj =
          raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
            ? (raw.data as Record<string, unknown>)
            : raw
        const paymentStatus = String(
          dataObj.payment_status ?? raw.payment_status ?? ""
        ).toUpperCase()
        const statusCode =
          dataObj.payment_status_code ??
          (raw.status && typeof raw.status === "object"
            ? (raw.status as Record<string, unknown>).code
            : raw.status)

        if (
          paymentStatus === "APPROVED" ||
          paymentStatus === "COMPLETED" ||
          statusCode === 0 ||
          statusCode === "0" ||
          statusCode === "00"
        ) {
          const currency: Currency =
            String(
              dataObj.payment_currency ?? input.expectedCurrency ?? "USD"
            ).toUpperCase() === "KHR"
              ? "KHR"
              : "USD"
          const amountRaw =
            dataObj.total_amount ?? dataObj.payment_amount ?? dataObj.amount
          const amountMinor =
            amountRaw !== undefined && amountRaw !== null
              ? parsePaywayAmountToMinor(
                  typeof amountRaw === "number" || typeof amountRaw === "string"
                    ? amountRaw
                    : 0,
                  currency
                )
              : (input.expectedAmountMinor ?? 0)
          return {
            state: "settled",
            tranId: input.tranId,
            apv: typeof dataObj.apv === "string" ? dataObj.apv : undefined,
            amountMinor,
            currency,
            raw,
          }
        }

        if (
          paymentStatus === "DECLINED" ||
          paymentStatus === "CANCELLED" ||
          paymentStatus === "REFUNDED"
        ) {
          return {
            state: "failed",
            tranId: input.tranId,
            message: `PayWay status: ${paymentStatus}`,
            raw,
          }
        }

        return {
          state: "pending",
          tranId: input.tranId,
          raw,
        }
      } catch (error) {
        return {
          state: "error",
          tranId: input.tranId,
          message:
            error instanceof Error
              ? error.message
              : "PayWay check request failed",
          raw: {},
        }
      }
    },

    async refundTransaction(input) {
      const reqTime = formatReqTime()
      const amount = formatPaywayAmount(input.amountMinor, input.currency)
      const hash = computePaywayHash(
        `${reqTime}${merchantId}${input.tranId}${amount}`,
        apiKey
      )

      try {
        const response = await fetch(
          `${baseUrl}/api/payment-gateway/v1/payments/refund`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              req_time: reqTime,
              merchant_id: merchantId,
              tran_id: input.tranId,
              amount,
              reason: input.reason ?? undefined,
              hash,
            }),
            signal: AbortSignal.timeout(PAYWAY_TIMEOUT_MS),
          }
        )
        const raw = safeJsonObject(await response.text())
        if (!response.ok) {
          return {
            ok: false,
            tranId: input.tranId,
            refundRef: null,
            message: `PayWay refund HTTP ${response.status}`,
            raw,
          }
        }
        const statusObj =
          raw.status && typeof raw.status === "object"
            ? (raw.status as Record<string, unknown>)
            : null
        const code = statusObj?.code ?? raw.status
        const ok = code === undefined || code === 0 || code === "0" || code === "00"
        return {
          ok,
          tranId: input.tranId,
          refundRef:
            typeof raw.refund_id === "string"
              ? raw.refund_id
              : typeof raw.tran_id === "string"
                ? raw.tran_id
                : null,
          message: ok
            ? undefined
            : typeof statusObj?.message === "string"
              ? statusObj.message
              : "PayWay refund rejected",
          raw,
        }
      } catch (error) {
        return {
          ok: false,
          tranId: input.tranId,
          refundRef: null,
          message:
            error instanceof Error ? error.message : "PayWay refund failed",
          raw: {},
        }
      }
    },
  }
}

export function resolvePaywayClient(opts: {
  environment: PaywayEnvironment
  merchantId?: string | null
  apiKey?: string | null
  baseUrl?: string
  mockMode?: boolean
}): PayWayClient {
  const allowMock =
    opts.environment !== "production" && process.env.NODE_ENV !== "production"
  const forceMock =
    allowMock &&
    (opts.mockMode === true || process.env.PAYWAY_MOCK_MODE === "true")
  const merchantId = opts.merchantId?.trim() || ""
  const apiKey = opts.apiKey?.trim() || ""
  if (
    forceMock ||
    (allowMock && opts.environment === "sandbox" && (!merchantId || !apiKey))
  ) {
    return createMockPaywayClient({ merchantId, apiKey })
  }
  if (!merchantId || !apiKey) {
    throw new Error("ABA PayWay merchantId and apiKey are required")
  }
  const baseUrl =
    opts.baseUrl ??
    (opts.environment === "production"
      ? DEFAULT_PAYWAY_PRODUCTION_URL
      : DEFAULT_PAYWAY_SANDBOX_URL)
  return createLivePaywayClient({ merchantId, apiKey, baseUrl })
}
