import assert from "node:assert/strict"
import { describe, it, mock } from "node:test"

import { checkTransactionByMd5, parseRetryAfterSeconds } from "../src/bakong.js"

describe("parseRetryAfterSeconds", () => {
  it("parses integer seconds and rejects invalid headers", () => {
    assert.equal(parseRetryAfterSeconds("42"), 42)
    assert.equal(parseRetryAfterSeconds(" 15 "), 15)
    assert.equal(parseRetryAfterSeconds(null), undefined)
    assert.equal(parseRetryAfterSeconds("invalid-date"), undefined)
  })
})

describe("checkTransactionByMd5", () => {
  it("warns and returns skipped when BAKONG_API_TOKEN is missing", async () => {
    const warnings: string[] = []
    const warnMock = mock.method(console, "warn", (msg: unknown) => {
      warnings.push(String(msg))
    })

    try {
      const result = await checkTransactionByMd5({
        md5: "abc123",
        expectedAmountMinor: 1000,
        expectedCurrency: "USD",
        token: "   ",
        baseUrl: "https://api-bakong.nbc.gov.kh",
      })
      assert.deepEqual(result, {
        state: "skipped",
        code: "missing_token",
        reason: "BAKONG_API_TOKEN is not set",
      })
      assert.equal(warnings.length, 1)
      const parsed = JSON.parse(warnings[0]!) as Record<string, unknown>
      assert.equal(parsed.scope, "bakong-client")
      assert.equal(parsed.alert, "bakong_token_missing")
    } finally {
      warnMock.mock.restore()
    }
  })

  it("logs expired-token alert on HTTP 401 (JSON and non-JSON) without leaking token", async () => {
    const secretToken = "bakong-super-secret-token-value"
    const errors: string[] = []
    const errMock = mock.method(console, "error", (msg: unknown) => {
      errors.push(String(msg))
    })
    let call = 0
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      call += 1
      if (call === 1) {
        return new Response(
          JSON.stringify({ responseCode: 1, responseMessage: "Token expired" }),
          { status: 401, headers: { "content-type": "application/json" } }
        )
      }
      return new Response("Unauthorized Gateway HTML", {
        status: 401,
        headers: { "content-type": "text/plain" },
      })
    })

    try {
      const jsonRes = await checkTransactionByMd5({
        md5: "md5-1",
        expectedAmountMinor: 1000,
        expectedCurrency: "USD",
        token: secretToken,
        baseUrl: "https://api-bakong.nbc.gov.kh",
      })
      assert.equal(jsonRes.state, "error")
      if (jsonRes.state === "error") {
        assert.equal(jsonRes.code, "unauthorized")
        assert.equal(jsonRes.status, 401)
      }

      const textRes = await checkTransactionByMd5({
        md5: "md5-2",
        expectedAmountMinor: 1000,
        expectedCurrency: "USD",
        token: secretToken,
        baseUrl: "https://api-bakong.nbc.gov.kh",
      })
      assert.equal(textRes.state, "error")
      if (textRes.state === "error") {
        assert.equal(textRes.code, "unauthorized")
        assert.equal(textRes.status, 401)
        assert.equal(textRes.raw.nonJson, true)
      }

      assert.equal(errors.length, 2)
      for (const line of errors) {
        assert.equal(line.includes(secretToken), false)
        const parsed = JSON.parse(line) as Record<string, unknown>
        assert.equal(parsed.alert, "bakong_token_expired")
        assert.equal(parsed.status, 401)
      }
    } finally {
      errMock.mock.restore()
      fetchMock.mock.restore()
    }
  })

  it("logs rate-limited warning with Retry-After on HTTP 429", async () => {
    const warnings: string[] = []
    const warnMock = mock.method(console, "warn", (msg: unknown) => {
      warnings.push(String(msg))
    })
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      return new Response(
        JSON.stringify({ responseMessage: "Too many requests" }),
        {
          status: 429,
          headers: {
            "content-type": "application/json",
            "retry-after": "30",
          },
        }
      )
    })

    try {
      const result = await checkTransactionByMd5({
        md5: "md5-429",
        expectedAmountMinor: 1000,
        expectedCurrency: "USD",
        token: "bakong-token",
        baseUrl: "https://api-bakong.nbc.gov.kh",
      })
      assert.equal(result.state, "error")
      if (result.state === "error") {
        assert.equal(result.code, "rate_limited")
        assert.equal(result.status, 429)
        assert.equal(result.retryAfterSeconds, 30)
      }
      assert.equal(warnings.length, 1)
      const parsed = JSON.parse(warnings[0]!) as Record<string, unknown>
      assert.equal(parsed.alert, "bakong_rate_limited")
      assert.equal(parsed.retryAfterSeconds, 30)
    } finally {
      warnMock.mock.restore()
      fetchMock.mock.restore()
    }
  })

  it("returns settled for matching Bakong response", async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      return new Response(
        JSON.stringify({
          responseCode: 0,
          data: { hash: "tx-hash-1", currency: "USD", amount: 12.5 },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    })

    try {
      const result = await checkTransactionByMd5({
        md5: "md5-ok",
        expectedAmountMinor: 1250,
        expectedCurrency: "USD",
        token: "bakong-token",
        baseUrl: "https://api-bakong.nbc.gov.kh",
      })
      assert.equal(result.state, "settled")
      if (result.state === "settled") {
        assert.equal(result.hash, "tx-hash-1")
        assert.equal(result.amountMinor, 1250)
        assert.equal(result.currency, "USD")
      }
    } finally {
      fetchMock.mock.restore()
    }
  })
})
