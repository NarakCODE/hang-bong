import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { describe, it } from "node:test"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import { verifyTelegramInitData } from "../../src/lib/tma-verify.js"

function buildSignedInitData(
  botToken: string,
  fields: Record<string, string>
): string {
  const pairs = Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .sort()
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest()
  const hash = createHmac("sha256", secretKey)
    .update(pairs.join("\n"))
    .digest("hex")
  const params = new URLSearchParams({ ...fields, hash })
  return params.toString()
}

describe("verifyTelegramInitData", () => {
  const token = "123456789:ABCDEF_test_bot_token_1234567890"
  const nowMs = 1_750_000_000_000
  const authDate = String(Math.floor(nowMs / 1000) - 120)

  it("accepts validly signed Telegram Mini App initData", () => {
    const initData = buildSignedInitData(token, {
      auth_date: authDate,
      query_id: "AAEAAAE",
      user: JSON.stringify({
        id: 424242,
        username: "sokha",
        first_name: "Sokha",
        language_code: "km",
      }),
    })

    const user = verifyTelegramInitData(initData, token, nowMs)
    assert.equal(user.id, 424242)
    assert.equal(user.username, "sokha")
    assert.equal(user.first_name, "Sokha")
    assert.equal(user.language_code, "km")
  })

  it("rejects tampered hashes", () => {
    const initData = buildSignedInitData(token, {
      auth_date: authDate,
      user: JSON.stringify({ id: 424242 }),
    }).replace(/hash=[0-9a-f]+/, `hash=${"0".repeat(64)}`)

    assert.throws(
      () => verifyTelegramInitData(initData, token, nowMs),
      (err: unknown) =>
        err instanceof AppError && err.code === ERROR_CODES.TMA_HASH_INVALID
    )
  })

  it("rejects expired auth_date older than 24h", () => {
    const expiredDate = String(Math.floor(nowMs / 1000) - 25 * 3600)
    const initData = buildSignedInitData(token, {
      auth_date: expiredDate,
      user: JSON.stringify({ id: 424242 }),
    })

    assert.throws(
      () => verifyTelegramInitData(initData, token, nowMs),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.TMA_AUTH_DATE_EXPIRED
    )
  })

  it("rejects missing or invalid user payloads", () => {
    const missingUser = buildSignedInitData(token, { auth_date: authDate })
    assert.throws(
      () => verifyTelegramInitData(missingUser, token, nowMs),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.TMA_INIT_DATA_INVALID
    )
  })
})
