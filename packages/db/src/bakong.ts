import { khqrAmountToMinor, type Currency } from "@hangbong/contracts"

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
  | { state: "skipped"; reason: string }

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

export async function checkTransactionByMd5(input: {
  md5: string
  expectedAmountMinor: number
  expectedCurrency: Currency
  token: string | undefined
  baseUrl: string
}): Promise<BakongCheck> {
  if (!input.token) {
    return { state: "skipped", reason: "BAKONG_API_TOKEN is not set" }
  }
  const response = await fetch(
    `${input.baseUrl.replace(/\/$/, "")}/v1/check_transaction_by_md5`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${input.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ md5: input.md5 }),
      signal: AbortSignal.timeout(BAKONG_TIMEOUT_MS),
    }
  )
  const text = await response.text()
  let raw: BakongPayload
  try {
    raw = JSON.parse(text) as BakongPayload
  } catch {
    return {
      state: "pending",
      raw: {
        status: response.status,
        nonJson: true,
        body: text.slice(0, 500),
      },
    }
  }
  if (!response.ok || !raw || raw.responseCode !== 0 || !raw.data) {
    return { state: "pending", raw: (raw ?? {}) as Record<string, unknown> }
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
