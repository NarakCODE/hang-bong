import { hasPlatformPermission } from "@hangbong/contracts"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"

import { issuedAccessSchema } from "@/lib/api/schemas"
import { loadRootEnv } from "@/lib/load-root-env"
import { parseMembershipList } from "@/lib/models/membership"
import { ensureSystemCaCertificates } from "@/lib/system-ca"
import {
  authProvidersSchema,
  googleOAuthCallbackSchema,
  googleOAuthStartSchema,
  loginResultSchema,
  meSchema,
  readAccessClaims,
  type AuthProviders,
  type SessionUser,
} from "@/lib/models/session"
import type { StoreMembership } from "@/lib/models/workspace"

export const SESSION_COOKIE = "hb_session"
export const PROFILE_COOKIE = "hb_profile"
export const OAUTH_STATE_COOKIE = "hb_oauth_state"
export const MFA_CHALLENGE_COOKIE = "hb_mfa_challenge"

const SESSION_MAX_AGE = 12 * 60 * 60
const API_TIMEOUT_MS = 15_000

export function apiBaseUrl(): string {
  if (process.env.NODE_ENV !== "test") {
    ensureSystemCaCertificates()
    if (process.env.API_PUBLIC_URL === undefined) {
      loadRootEnv()
    }
  }
  const raw = process.env.API_PUBLIC_URL?.trim() || "http://127.0.0.1:4000"
  return raw.replace(/\/$/, "")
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
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/register", {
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

export async function loginWithPassword(email: string, password: string) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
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
    if (!response.ok) return { google: false }
    const payload = (await response.json().catch(() => null)) as unknown
    const parsed = authProvidersSchema.safeParse(
      payload && typeof payload === "object" && "data" in payload
        ? (payload as { data: unknown }).data
        : null
    )
    return parsed.success ? parsed.data : { google: false }
  } catch {
    return { google: false }
  }
}

export async function startGoogleOAuthFlow(input: {
  redirectUri: string
  nextPath?: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/google/start", {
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
      message: errorMessage(payload, "Could not start Google sign-in"),
    }
  }
  const parsed = googleOAuthStartSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      code: "start_failed",
      message: "Google sign-in response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
}

export async function completeGoogleOAuthFlow(input: {
  code: string
  state: string
  redirectUri: string
}) {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/google/callback", {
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
    const code =
      response.status === 503
        ? ("not_configured" as const)
        : response.status === 409
          ? ("conflict" as const)
          : ("failed" as const)
    return {
      ok: false as const,
      code,
      message: errorMessage(payload, "Google sign-in failed"),
    }
  }
  const parsed = googleOAuthCallbackSchema.safeParse(
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  )
  if (!parsed.success) {
    return {
      ok: false as const,
      code: "failed" as const,
      message: "Google sign-in response was not recognized",
    }
  }
  return { ok: true as const, result: parsed.data }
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

const forgotPasswordResponseSchema = z.object({
  ok: z.literal(true),
  message: z.string().min(1),
})

const resetPasswordResponseSchema = z.object({
  ok: z.literal(true),
})

export async function requestPasswordReset(
  email: string
): Promise<
  | { ok: true; message: string }
  | { ok: false; message: string; status?: number }
> {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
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
  const data =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = forgotPasswordResponseSchema.safeParse(data)
  if (!parsed.success) {
    return {
      ok: false as const,
      message: "Password reset response was not recognized",
    }
  }
  return { ok: true as const, message: parsed.data.message }
}

export async function confirmPasswordReset(input: {
  token: string
  password: string
}): Promise<{ ok: true } | { ok: false; message: string; status?: number }> {
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        token: input.token,
        password: input.password,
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

export async function requireUserSession(): Promise<{
  token: string
  user: SessionUser
}> {
  const token = await readSessionToken()
  if (!token || !readAccessClaims(token)) redirect("/session/end")
  let response: Response
  try {
    response = await apiFetch("/api/v1/auth/me", { token })
  } catch {
    throw new Error("HangBong API is unavailable")
  }
  if (response.status === 401) redirect("/session/end")
  if (!response.ok) throw new Error("HangBong API is unavailable")
  const payload = (await response.json().catch(() => null)) as unknown
  const data =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = meSchema.safeParse(data)
  if (!parsed.success) throw new Error("Session response was not recognized")
  const displayName = (await readProfileName()) ?? parsed.data.email
  return {
    token,
    user: {
      id: parsed.data.userId,
      email: parsed.data.email,
      displayName,
      platformRole: parsed.data.platformRole,
      mfaEnabled: parsed.data.mfaEnabled,
      amr: parsed.data.amr,
    },
  }
}

export async function requireAdminSession() {
  const session = await requireUserSession()
  const allowed =
    session.user.mfaEnabled &&
    session.user.amr.includes("otp") &&
    hasPlatformPermission(session.user.platformRole, "stores:read")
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
      user: {
        id: parsedMe.data.userId,
        email: parsedMe.data.email,
        displayName: profileName ?? parsedMe.data.email,
        platformRole: parsedMe.data.platformRole,
        mfaEnabled: parsedMe.data.mfaEnabled,
        amr: parsedMe.data.amr,
      },
    },
    memberships: parseMembershipList(storesPayload),
    requestedStoreId,
  }
}
