import { cookies, headers as nextHeaders } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"

import {
  invitationPreviewSchema,
  issuedAccessSchema,
  type InvitationPreview,
} from "@/lib/api/schemas"
import {
  buildSignedClientGeoHeader,
  SIGNED_GEO_HEADER_NAME,
} from "@/lib/auth/geo-header"
import { loadRootEnv } from "@/lib/load-root-env"
import { inviteTokenFromPath, isPlatformAdminSession } from "@/lib/models/access"
import type { InviteContext } from "@/lib/models/invitation"
import { parseMembershipList } from "@/lib/models/membership"
import { ensureSystemCaCertificates } from "@/lib/system-ca"
import {
  authProvidersSchema,
  facebookOAuthCallbackSchema,
  facebookOAuthStartSchema,
  forgotPasswordResendResultSchema,
  forgotPasswordStartResultSchema,
  forgotPasswordVerifyResultSchema,
  googleOAuthCallbackSchema,
  googleOAuthStartSchema,
  loginResultSchema,
  meSchema,
  meToSessionUser,
  readAccessClaims,
  registerResendResultSchema,
  registerStartResultSchema,
  registerVerifyResultSchema,
  telegramOAuthCallbackSchema,
  telegramOAuthStartSchema,
  type AuthProviders,
  type SessionUser,
} from "@/lib/models/session"
import type { StoreMembership } from "@/lib/models/workspace"

export const SESSION_COOKIE = "hb_session"
export const PROFILE_COOKIE = "hb_profile"
export const OAUTH_STATE_COOKIE = "hb_oauth_state"
export const TELEGRAM_OAUTH_STATE_COOKIE = "hb_telegram_oauth_state"
export const FACEBOOK_OAUTH_STATE_COOKIE = "hb_facebook_oauth_state"
export const MFA_CHALLENGE_COOKIE = "hb_mfa_challenge"
export const SIGNUP_OTP_COOKIE = "hb_signup_otp"
export const RESET_PASSWORD_OTP_COOKIE = "hb_reset_otp"

const SESSION_MAX_AGE = 12 * 60 * 60
const SIGNUP_OTP_MAX_AGE = 10 * 60
export const RESET_PASSWORD_OTP_MAX_AGE = 10 * 60
const API_TIMEOUT_MS = 15_000

const otpCookiePayloadSchema = z.object({
  token: z.string().trim().min(16).max(512),
  email: z.email(),
  stage: z.enum(["verify", "password"]).default("verify"),
})

export type PendingSignupOtp = z.infer<typeof otpCookiePayloadSchema>
export type PendingPasswordResetOtp = z.infer<typeof otpCookiePayloadSchema>

export function apiBaseUrl(): string {
  if (process.env.NODE_ENV !== "test") {
    ensureSystemCaCertificates()
    if (
      process.env.API_PUBLIC_URL === undefined &&
      process.env.API_URL === undefined
    ) {
      loadRootEnv()
    }
  }
  const primary = process.env.API_PUBLIC_URL?.trim()
  const secondary = primary ? undefined : process.env.API_URL?.trim()
  const configured = primary || secondary
  if (!configured) {
    return "http://127.0.0.1:4000"
  }
  const envKey = primary ? "API_PUBLIC_URL" : "API_URL"
  let parsed: URL
  try {
    parsed = new URL(configured)
  } catch {
    throw new Error(`${envKey} must be a valid http:// or https:// URL`)
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${envKey} must be a valid http:// or https:// URL`)
  }
  return configured.replace(/\/+$/, "")
}

function logApiUnavailable(path: string, error: unknown): void {
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.NODE_ENV !== "production"
  ) {
    return
  }
  console.error("[hangbong/web] API request failed", {
    url: `${apiBaseUrl()}${path}`,
    error,
  })
}

function cookieOptions(secure = process.env.NODE_ENV === "production") {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  }
}

export async function readSessionToken(): Promise<string | undefined> {
  const jar = await cookies()
  return jar.get(SESSION_COOKIE)?.value
}

export async function readActiveStoreId(): Promise<string | undefined> {
  const jar = await cookies()
  return jar.get("hb_active_store")?.value
}

async function readProfileName(): Promise<string | null> {
  const jar = await cookies()
  const raw = jar.get(PROFILE_COOKIE)?.value
  if (!raw) return null
  try {
    const json = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as {
      displayName?: unknown
    }
    return typeof json.displayName === "string" && json.displayName.trim()
      ? json.displayName
      : null
  } catch {
    return null
  }
}

export async function writeSession(
  token: string,
  displayName: string,
  options?: { secure?: boolean }
) {
  const jar = await cookies()
  const cookieOpts = cookieOptions(options?.secure)
  jar.set(SESSION_COOKIE, token, cookieOpts)
  jar.set(
    PROFILE_COOKIE,
    Buffer.from(JSON.stringify({ displayName }), "utf8").toString("base64url"),
    cookieOpts
  )
}

export async function updateProfileCookie(displayName: string): Promise<void> {
  const jar = await cookies()
  jar.set(
    PROFILE_COOKIE,
    Buffer.from(JSON.stringify({ displayName }), "utf8").toString("base64url"),
    cookieOptions()
  )
}

export function applyNgrokBypassHeader(baseUrl: string, headers: Headers) {
  try {
    const hostname = new URL(baseUrl).hostname.toLowerCase()
    if (/\.ngrok(-free)?\.(dev|app|io)$/.test(hostname)) {
      headers.set("ngrok-skip-browser-warning", "1")
    }
  } catch {
    // Ignore malformed base URL here; fetch reports the request failure.
  }
}

export async function clearSession() {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
  jar.delete(PROFILE_COOKIE)
  jar.delete(MFA_CHALLENGE_COOKIE)
}

export async function readMfaChallengeToken(): Promise<string | undefined> {
  const jar = await cookies()
  return jar.get(MFA_CHALLENGE_COOKIE)?.value
}

export async function clearMfaChallengeToken() {
  const jar = await cookies()
  jar.delete({ name: MFA_CHALLENGE_COOKIE, path: "/login" })
}

async function writeOtpCookie(
  cookieName: string,
  path: string,
  defaultMaxAge: number,
  token: string,
  email: string,
  options?: { stage?: "verify" | "password"; secure?: boolean; maxAge?: number }
) {
  const jar = await cookies()
  jar.set(
    cookieName,
    Buffer.from(
      JSON.stringify({ token, email, stage: options?.stage ?? "verify" }),
      "utf8"
    ).toString("base64url"),
    {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: options?.secure ?? process.env.NODE_ENV === "production",
      path,
      maxAge: options?.maxAge ?? defaultMaxAge,
    }
  )
}

async function readOtpCookie(
  cookieName: string
): Promise<PendingSignupOtp | null> {
  const jar = await cookies()
  const raw = jar.get(cookieName)?.value
  if (!raw) return null
  try {
    const json = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8")
    ) as unknown
    const parsed = otpCookiePayloadSchema.safeParse(json)
    if (!parsed.success) return null
    return parsed.data
  } catch {
    return null
  }
}

async function clearOtpCookie(cookieName: string, path: string) {
  const jar = await cookies()
  jar.delete({ name: cookieName, path })
}

export async function writeSignupOtpCookie(
  token: string,
  email: string,
  options?: { stage?: "verify" | "password"; secure?: boolean; maxAge?: number }
) {
  return writeOtpCookie(
    SIGNUP_OTP_COOKIE,
    "/signup",
    SIGNUP_OTP_MAX_AGE,
    token,
    email,
    options
  )
}

export async function readSignupOtpCookie(): Promise<PendingSignupOtp | null> {
  return readOtpCookie(SIGNUP_OTP_COOKIE)
}

export async function clearSignupOtpCookie() {
  return clearOtpCookie(SIGNUP_OTP_COOKIE, "/signup")
}

export async function writeResetPasswordOtpCookie(
  token: string,
  email: string,
  options?: { stage?: "verify" | "password"; secure?: boolean; maxAge?: number }
) {
  return writeOtpCookie(
    RESET_PASSWORD_OTP_COOKIE,
    "/forgot-password",
    RESET_PASSWORD_OTP_MAX_AGE,
    token,
    email,
    options
  )
}

export async function readResetPasswordOtpCookie(): Promise<PendingPasswordResetOtp | null> {
  return readOtpCookie(RESET_PASSWORD_OTP_COOKIE)
}

export async function clearResetPasswordOtpCookie() {
  return clearOtpCookie(RESET_PASSWORD_OTP_COOKIE, "/forgot-password")
}

async function apiFetch(
  path: string,
  init: RequestInit & { token?: string } = {}
): Promise<Response> {
  const baseUrl = apiBaseUrl()
  const headers = new Headers(init.headers)
  headers.set("accept", "application/json")
  applyNgrokBypassHeader(baseUrl, headers)
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json")
  }
  if (init.token) headers.set("authorization", `Bearer ${init.token}`)
  if (path.startsWith("/api/v1/auth/") && !headers.has(SIGNED_GEO_HEADER_NAME)) {
    try {
      const incomingHeaders = await nextHeaders()
      const signedGeo = buildSignedClientGeoHeader(incomingHeaders)
      if (signedGeo) {
        headers.set(SIGNED_GEO_HEADER_NAME, signedGeo)
      }
    } catch {
      // Ignore if invoked outside a request scope without Next headers.
    }
  }
  try {
    return await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: init.signal ?? AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch (error) {
    logApiUnavailable(path, error)
    throw error
  }
}

function errorMessage(payload: unknown, fallback: string): string {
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

export async function registerWithPassword(input: {
  email: string
  password: string
  displayName: string
  turnstileToken?: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        displayName: input.displayName,
        ...(input.turnstileToken
          ? { turnstileToken: input.turnstileToken }
          : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      message: errorMessage(payload, "Account registration failed"),
    }
  }
  const parsed = issuedAccessSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Registration response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function startEmailSignup(input: {
  email: string
  turnstileToken?: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/register/start", {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        ...(input.turnstileToken
          ? { turnstileToken: input.turnstileToken }
          : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Could not start account verification"),
    }
  }
  const parsed = registerStartResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Verification response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function verifyEmailSignupOtp(input: {
  verificationToken: string
  code: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/register/verify", {
      method: "POST",
      body: JSON.stringify(input),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Verification code was not accepted"),
    }
  }
  const parsed = registerVerifyResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Verification response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function completeEmailSignup(input: {
  completionToken: string
  displayName?: string
  password: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/register/complete", {
      method: "POST",
      body: JSON.stringify(input),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Account registration failed"),
    }
  }
  const parsed = issuedAccessSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Registration response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function resendEmailSignupOtp(input: {
  verificationToken: string
  turnstileToken?: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/register/resend", {
      method: "POST",
      body: JSON.stringify({
        verificationToken: input.verificationToken,
        ...(input.turnstileToken
          ? { turnstileToken: input.turnstileToken }
          : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Could not resend verification code"),
    }
  }
  const parsed = registerResendResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Verification response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function loginWithPassword(
  email: string,
  password: string,
  turnstileToken?: string
) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      message: errorMessage(payload, "Sign-in failed"),
    }
  }
  const parsed = loginResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Sign-in response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function fetchAuthProviders(): Promise<AuthProviders> {
  try {
    const response = await apiFetch("/api/v1/auth/providers")
    if (!response.ok) return { google: false, telegram: false, facebook: false }
    const payload = (await response.json().catch(() => null)) as unknown
    const parsed = authProvidersSchema.safeParse(
      payload && typeof payload === "object" && "data" in payload
        ? (payload as { data: unknown }).data
        : null
    )
    return parsed.success
      ? parsed.data
      : { google: false, telegram: false, facebook: false }
  } catch {
    return { google: false, telegram: false, facebook: false }
  }
}

async function startOAuthFlow(
  providerName: "Google" | "Telegram" | "Facebook",
  path: string,
  schema: typeof googleOAuthStartSchema,
  input: {
    redirectUri: string
    nextPath?: string
  }
) {
  let response: Response
  try {
    response = await apiFetch(path, {
      method: "POST",
      body: JSON.stringify(input),
    })
  } catch {
    return {
      ok: false as const,
      code: "unavailable",
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const code = response.status === 503 ? "not_configured" : "start_failed"
    return {
      ok: false as const,
      code,
      message: errorMessage(payload, `Could not start ${providerName} sign-in`),
    }
  }
  const parsed = schema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      code: "start_failed",
      message: `${providerName} sign-in response was not recognized`,
    }
  }
  return { ok: true as const, result: parsed.data }
}

async function completeOAuthFlow(
  providerName: "Google" | "Telegram" | "Facebook",
  path: string,
  schema: typeof googleOAuthCallbackSchema,
  input: {
    code: string
    state: string
    redirectUri: string
  }
) {
  let response: Response
  try {
    response = await apiFetch(path, {
      method: "POST",
      body: JSON.stringify(input),
    })
  } catch {
    return {
      ok: false as const,
      code: "unavailable" as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const apiErrorCode =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      payload.error &&
      typeof payload.error === "object" &&
      "code" in payload.error
        ? String((payload.error as { code?: unknown }).code)
        : undefined
    const code =
      apiErrorCode === "REGION_NOT_SUPPORTED"
        ? ("region_not_supported" as const)
        : apiErrorCode === "REGION_VERIFICATION_REQUIRED"
          ? ("region_verification_required" as const)
          : response.status === 503
            ? ("not_configured" as const)
            : response.status === 409
              ? ("conflict" as const)
              : ("failed" as const)
    return {
      ok: false as const,
      code,
      message: errorMessage(payload, `${providerName} sign-in failed`),
    }
  }
  const parsed = schema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      code: "failed" as const,
      message: `${providerName} sign-in response was not recognized`,
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function startGoogleOAuthFlow(input: {
  redirectUri: string
  nextPath?: string
}) {
  return startOAuthFlow(
    "Google",
    "/api/v1/auth/google/start",
    googleOAuthStartSchema,
    input
  )
}

export async function completeGoogleOAuthFlow(input: {
  code: string
  state: string
  redirectUri: string
}) {
  return completeOAuthFlow(
    "Google",
    "/api/v1/auth/google/callback",
    googleOAuthCallbackSchema,
    input
  )
}

export async function startTelegramOAuthFlow(input: {
  redirectUri: string
  nextPath?: string
}) {
  return startOAuthFlow(
    "Telegram",
    "/api/v1/auth/telegram/start",
    telegramOAuthStartSchema,
    input
  )
}

export async function completeTelegramOAuthFlow(input: {
  code: string
  state: string
  redirectUri: string
}) {
  return completeOAuthFlow(
    "Telegram",
    "/api/v1/auth/telegram/callback",
    telegramOAuthCallbackSchema,
    input
  )
}

export async function startFacebookOAuthFlow(input: {
  redirectUri: string
  nextPath?: string
}) {
  return startOAuthFlow(
    "Facebook",
    "/api/v1/auth/facebook/start",
    facebookOAuthStartSchema,
    input
  )
}

export async function completeFacebookOAuthFlow(input: {
  code: string
  state: string
  redirectUri: string
}) {
  return completeOAuthFlow(
    "Facebook",
    "/api/v1/auth/facebook/callback",
    facebookOAuthCallbackSchema,
    input
  )
}

export async function verifyMfaCode(challengeToken: string, code: string) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ challengeToken, code }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      message: errorMessage(payload, "Verification code was not accepted"),
    }
  }
  const data =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = loginResultSchema.safeParse(
    data && typeof data === "object" ? { mfaRequired: false, ...data } : null
  )
  if (!parsed.success || parsed.data.mfaRequired) {
    return {
      ok: false as const,
      message: "Verification response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

const resetPasswordResponseSchema = z.object({
  ok: z.literal(true),
})

export async function requestPasswordReset(
  email: string,
  turnstileToken?: string
) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({
        email,
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const fallback =
      response.status === 429
        ? "Too many reset attempts. Try again shortly."
        : "Could not send reset instructions"
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, fallback),
    }
  }
  const parsed = forgotPasswordStartResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Password reset response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function verifyPasswordResetOtp(input: {
  verificationToken: string
  code: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/forgot-password/verify", {
      method: "POST",
      body: JSON.stringify(input),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Verification code was not accepted"),
    }
  }
  const parsed = forgotPasswordVerifyResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Password reset verification response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function resendPasswordResetOtp(input: {
  verificationToken: string
  turnstileToken?: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/forgot-password/resend", {
      method: "POST",
      body: JSON.stringify({
        verificationToken: input.verificationToken,
        ...(input.turnstileToken
          ? { turnstileToken: input.turnstileToken }
          : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const fallback =
      response.status === 429
        ? "Too many reset attempts. Try again shortly."
        : "Could not resend verification code"
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, fallback),
    }
  }
  const parsed = forgotPasswordResendResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Verification response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function confirmPasswordReset(input: {
  token: string
  password: string
  turnstileToken?: string
}): Promise<{ ok: true } | { ok: false; message: string; status?: number }> {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        token: input.token,
        password: input.password,
        ...(input.turnstileToken
          ? { turnstileToken: input.turnstileToken }
          : {}),
      }),
    })
  } catch {
    return {
      ok: false as const,
      message: "HangBong API is unavailable",
    }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const fallback =
      response.status === 429
        ? "Too many reset attempts. Try again shortly."
        : response.status === 400
          ? "Password reset link is invalid or has expired"
          : "Could not reset password"
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, fallback),
    }
  }
  const data =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = resetPasswordResponseSchema.safeParse(data)
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Password reset response was not recognized",
    }
  }
  return { ok: true as const }
}

export async function requireUserSession(
  sessionEndPath = "/session/end"
): Promise<{
  token: string
  user: SessionUser
}> {
  const token = await readSessionToken()
  if (!token || !readAccessClaims(token)) redirect(sessionEndPath)
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/me", { token })
  } catch {
    throw new Error("HangBong API is unavailable")
  }
  if (response.status === 401) redirect(sessionEndPath)
  if (!response.ok) throw new Error("HangBong API is unavailable")
  const payload = (await response.json().catch(() => null)) as unknown
  const data =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = meSchema.safeParse(data)
  if (!parsed.success) throw new Error("Session response was not recognized")
  const fallbackName = await readProfileName()
  return {
    token,
    user: meToSessionUser(parsed.data, fallbackName),
  }
}

/** Returns null when the link is unknown, cancelled or replaced. */
export async function loadInvitationPreview(
  inviteToken: string
): Promise<InvitationPreview | null> {
  let response: Response
  try {
    response = await apiFetch(
      `/api/v1/invitations/${encodeURIComponent(inviteToken)}`
    )
  } catch {
    throw new Error("HangBong API is unavailable")
  }
  if (response.status === 404) return null
  if (!response.ok) throw new Error("HangBong API is unavailable")
  const payload = (await response.json().catch(() => null)) as unknown
  const parsed = z
    .object({ data: invitationPreviewSchema })
    .safeParse(payload)
  if (!parsed.success) throw new Error("Invitation response was not recognized")
  return parsed.data.data
}

/** Lets the sign-in pages greet someone who arrived from an invitation. */
export async function loadInviteContext(
  nextPath: string | null
): Promise<InviteContext | null> {
  const inviteToken = inviteTokenFromPath(nextPath)
  if (!inviteToken) return null
  const preview = await loadInvitationPreview(inviteToken).catch(() => null)
  if (preview?.status !== "pending") return null
  return { email: preview.email, storeName: preview.storeName }
}

export async function requireAdminSession() {
  const session = await requireUserSession()
  const allowed = isPlatformAdminSession(
    session.user.platformRole,
    session.user.mfaEnabled,
    session.user.amr
  )
  if (!allowed) redirect("/dashboard")
  return session
}

export async function loadMemberships(
  token: string
): Promise<StoreMembership[]> {
  let response: Response
  try {
    response = await apiFetch("/api/v1/stores", { token })
  } catch {
    throw new Error("HangBong API is unavailable")
  }
  if (response.status === 401) redirect("/session/end")
  if (!response.ok) throw new Error("HangBong API is unavailable")
  const payload = (await response.json().catch(() => null)) as unknown
  return parseMembershipList(payload)
}

export async function loadDashboardBootstrap(): Promise<{
  session: { token: string; user: SessionUser }
  memberships: StoreMembership[]
  requestedStoreId: string | undefined
}> {
  const token = await readSessionToken()
  if (!token || !readAccessClaims(token)) redirect("/session/end")

  const [meRes, storesRes, profileName, requestedStoreId] = await Promise.all([
    apiFetch("/api/v1/auth/me", { token }).catch(() => null),
    apiFetch("/api/v1/stores", { token }).catch(() => null),
    readProfileName(),
    readActiveStoreId(),
  ])

  if (!meRes || !storesRes) {
    throw new Error("HangBong API is unavailable")
  }
  if (meRes.status === 401 || storesRes.status === 401) {
    redirect("/session/end")
  }
  if (!meRes.ok || !storesRes.ok) {
    throw new Error("HangBong API is unavailable")
  }

  const [mePayload, storesPayload] = (await Promise.all([
    meRes.json().catch(() => null),
    storesRes.json().catch(() => null),
  ])) as [unknown, unknown]

  const meData =
    mePayload && typeof mePayload === "object" && "data" in mePayload
      ? (mePayload as { data: unknown }).data
      : null
  const parsedMe = meSchema.safeParse(meData)
  if (!parsedMe.success) throw new Error("Session response was not recognized")

  return {
    session: {
      token,
      user: meToSessionUser(parsedMe.data, profileName),
    },
    memberships: parseMembershipList(storesPayload),
    requestedStoreId,
  }
}

async function postPassword(
  token: string,
  path: string,
  body: Record<string, string>,
  fallbackMessage: string
) {
  let response: Response
  try {
    response = await apiFetch(path, {
      method: "POST",
      token,
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false as const, message: "HangBong API is unavailable" }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, fallbackMessage),
    }
  }
  const parsed = issuedAccessSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return { ok: false as const, message: "Password response was not recognized" }
  }
  return { ok: true as const, result: parsed.data }
}

export async function setupInitialPassword(token: string, password: string) {
  return postPassword(
    token,
    "/api/v1/auth/password/setup",
    { password },
    "Could not save password"
  )
}

export async function changePassword(
  token: string,
  input: { currentPassword: string; newPassword: string }
) {
  return postPassword(
    token,
    "/api/v1/auth/password/change",
    input,
    "Could not change password"
  )
}

export async function startBindEmail(token: string, email: string) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/email/bind/start", {
      method: "POST",
      token,
      body: JSON.stringify({ email }),
    })
  } catch {
    return { ok: false as const, message: "HangBong API is unavailable" }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Could not send verification code"),
    }
  }
  const parsed = registerStartResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return { ok: false as const, message: "Email verification response was not recognized" }
  }
  return { ok: true as const, result: parsed.data }
}

export async function resendBindEmailOtp(
  token: string,
  verificationToken: string
) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/email/bind/resend", {
      method: "POST",
      token,
      body: JSON.stringify({ verificationToken }),
    })
  } catch {
    return { ok: false as const, message: "HangBong API is unavailable" }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Could not resend verification code"),
    }
  }
  const parsed = registerResendResultSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return { ok: false as const, message: "Resend response was not recognized" }
  }
  return { ok: true as const, result: parsed.data }
}

export async function verifyBindEmailOtp(
  token: string,
  verificationToken: string,
  code: string
) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/email/bind/verify", {
      method: "POST",
      token,
      body: JSON.stringify({ verificationToken, code }),
    })
  } catch {
    return { ok: false as const, message: "HangBong API is unavailable" }
  }
  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      message: errorMessage(payload, "Verification code was not accepted"),
    }
  }
  const parsed = issuedAccessSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return { ok: false as const, message: "Email bind response was not recognized" }
  }
  return { ok: true as const, result: parsed.data }
}
