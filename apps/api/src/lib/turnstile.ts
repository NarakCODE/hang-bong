import { ERROR_CODES } from "@hangbong/contracts"

import { env } from "../env.js"
import { AppError } from "./errors.js"

export const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify"
export const TURNSTILE_FAILURE_MESSAGE =
  "Bot verification failed. Please complete the challenge and try again."

export type TurnstileVerificationResult =
  | { ok: true; skipped?: boolean }
  | { ok: false; errorCodes: string[] }

export type TurnstileVerifier = {
  verify: (input: {
    token?: string
    remoteIp?: string
  }) => Promise<TurnstileVerificationResult>
}

export function isTurnstileEnabled(secretKey = env.TURNSTILE_SECRET_KEY): boolean {
  return Boolean(secretKey?.trim())
}

export async function verifyTurnstileToken(input: {
  token?: string
  remoteIp?: string
  secretKey?: string
  fetchFn?: typeof fetch
}): Promise<TurnstileVerificationResult> {
  const secret = (
    input.secretKey !== undefined ? input.secretKey : env.TURNSTILE_SECRET_KEY
  )?.trim()

  if (!secret) {
    return { ok: true, skipped: true }
  }

  const token = input.token?.trim()
  if (!token || token.length > 4096) {
    return { ok: false, errorCodes: ["missing-input-response"] }
  }

  const params = new URLSearchParams({
    secret,
    response: token,
  })
  const remoteIp = input.remoteIp?.trim()
  if (remoteIp) {
    params.set("remoteip", remoteIp)
  }

  const doFetch = input.fetchFn ?? fetch
  let response: Response
  try {
    response = await doFetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(8_000),
    })
  } catch {
    return { ok: false, errorCodes: ["siteverify-unavailable"] }
  }

  if (!response.ok) {
    return { ok: false, errorCodes: [`http-${response.status}`] }
  }

  const payload = (await response.json().catch(() => null)) as {
    success?: unknown
    "error-codes"?: unknown
  } | null

  if (payload?.success === true) {
    return { ok: true }
  }

  const errorCodes = Array.isArray(payload?.["error-codes"])
    ? payload["error-codes"].filter(
        (code): code is string => typeof code === "string"
      )
    : ["verification-failed"]

  return { ok: false, errorCodes }
}

export const defaultTurnstileVerifier: TurnstileVerifier = {
  verify: (input) => verifyTurnstileToken(input),
}

export async function assertTurnstileVerified(
  input: { token?: string; remoteIp?: string },
  deps?: { verifier?: TurnstileVerifier }
): Promise<void> {
  const verifier = deps?.verifier ?? defaultTurnstileVerifier
  const result = await verifier.verify(input)
  if (!result.ok) {
    throw new AppError(ERROR_CODES.FORBIDDEN, 403, TURNSTILE_FAILURE_MESSAGE)
  }
}
