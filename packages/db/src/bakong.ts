import { khqrAmountToMinor, type Currency } from "@hangbong/contracts"

export type BakongErrorCode =
  | "missing_token"
  | "unauthorized"
  | "rate_limited"
  | "http_error"

export type BakongCheck =
  | {
      state: "settled"
      hash: string
      amountMinor: number
      currency: Currency
      raw: Record<string, unknown>
    }
  | { state: "pending"; raw: Record<string, unknown> }
  | { state: "mismatch"; raw: Record<string, unknown> }
  | { state: "skipped"; code: "missing_token"; reason: string }
  | {
      state: "error"
      code: Exclude<BakongErrorCode, "missing_token">
      status: number
      retryAfterSeconds?: number
      message: string
      raw: Record<string, unknown>
    }

type BakongPayload = {
  responseCode?: number
  responseMessage?: string
  errorCode?: number | null
  data?: {
    hash?: string
    currency?: string
    amount?: number | string
    fromAccountId?: string
    toAccountId?: string
  } | null
}

const BAKONG_TIMEOUT_MS = 10_000

export function parseRetryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined
  const trimmed = header.trim()
  if (!trimmed) return undefined
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed)
  }
  const timestamp = Date.parse(trimmed)
  if (!Number.isFinite(timestamp)) return undefined
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000))
}

export async function checkTransactionByMd5(input: {
  md5: string
  expectedAmountMinor: number
  expectedCurrency: Currency
  token: string | undefined
  baseUrl: string
  log?: boolean
}): Promise<BakongCheck> {
  const shouldLog = input.log ?? true
  const token = input.token?.trim()
  if (!token) {
    if (shouldLog) {
      console.warn(
        JSON.stringify({
          scope: "bakong-client",
          alert: "bakong_token_missing",
          message: "BAKONG_API_TOKEN is missing; KHQR verification skipped",
        })
      )
    }
    return {
      state: "skipped",
      code: "missing_token",
      reason: "BAKONG_API_TOKEN is not set",
    }
  }
  const response = await fetch(
    `${input.baseUrl.replace(/\/$/, "")}/v1/check_transaction_by_md5`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ md5: input.md5 }),
      signal: AbortSignal.timeout(BAKONG_TIMEOUT_MS),
    }
  )
  const text = await response.text()
  let parsedJson: BakongPayload | null = null
  try {
    parsedJson = JSON.parse(text) as BakongPayload
  } catch {
    parsedJson = null
  }
  const rawRecord: Record<string, unknown> = parsedJson
    ? (parsedJson as Record<string, unknown>)
    : {
        status: response.status,
        nonJson: true,
        body: text.slice(0, 500),
      }
  if (!response.ok) {
    const detail = parsedJson?.responseMessage?.trim() || `HTTP ${response.status}`
    if (response.status === 401) {
      const message = `Bakong API returned 401 Unauthorized (${detail}); BAKONG_API_TOKEN may be expired or invalid`
      if (shouldLog) {
        console.error(
          JSON.stringify({
            scope: "bakong-client",
            alert: "bakong_token_expired",
            status: 401,
            message,
          })
        )
      }
      return {
        state: "error",
        code: "unauthorized",
        status: 401,
        message,
        raw: rawRecord,
      }
    }
    if (response.status === 429) {
      const retryAfterSeconds = parseRetryAfterSeconds(
        response.headers.get("retry-after")
      )
      const message = `Bakong API returned 429 Rate Limited (${detail})${retryAfterSeconds !== undefined ? `; retry after ${retryAfterSeconds}s` : ""}`
      if (shouldLog) {
        console.warn(
          JSON.stringify({
            scope: "bakong-client",
            alert: "bakong_rate_limited",
            status: 429,
            ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            message,
          })
        )
      }
      return {
        state: "error",
        code: "rate_limited",
        status: 429,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        message,
        raw: rawRecord,
      }
    }
    const message = `Bakong API returned HTTP ${response.status} (${detail})`
    if (shouldLog) {
      console.error(
        JSON.stringify({
          scope: "bakong-client",
          alert: "bakong_http_error",
          status: response.status,
          message,
        })
      )
    }
    return {
      state: "error",
      code: "http_error",
      status: response.status,
      message,
      raw: rawRecord,
    }
  }
  const raw = parsedJson
  if (!raw || raw.responseCode !== 0 || !raw.data) {
    return { state: "pending", raw: rawRecord }
  }
  const currency =
    raw.data.currency === "KHR"
      ? "KHR"
      : raw.data.currency === "USD"
        ? "USD"
        : null
  const amount =
    typeof raw.data.amount === "number"
      ? raw.data.amount
      : Number(raw.data.amount)
  if (
    !currency ||
    currency !== input.expectedCurrency ||
    !Number.isFinite(amount)
  ) {
    return { state: "mismatch", raw: raw as Record<string, unknown> }
  }
  const amountMinor = khqrAmountToMinor(amount, currency)
  if (amountMinor !== input.expectedAmountMinor) {
    return { state: "mismatch", raw: raw as Record<string, unknown> }
  }
  return {
    state: "settled",
    hash: raw.data.hash ?? input.md5,
    amountMinor,
    currency,
    raw: raw as Record<string, unknown>,
  }
}
