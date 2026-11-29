import type { FastifyReply, FastifyRequest } from "fastify"

import {
  ERROR_CODES,
  hasPlatformPermission,
  type PlatformPermission,
} from "@hangbong/contracts"
import { eq } from "drizzle-orm"
import { getDb, users } from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { verifyJwt } from "../lib/jwt.js"
import type { AuthContext } from "../types.js"

const db = getDb()
const USER_AUTH_CACHE_TTL_MS = 15_000
const USER_AUTH_CACHE_MAX_ENTRIES = 5_000

type CachedUserAuth = {
  id: string
  email: string
  platformRole: AuthContext["platformRole"]
  mfaEnabled: boolean
  sessionVersion: number
}

const userAuthCache = new Map<
  string,
  { value: CachedUserAuth; expiresAt: number }
>()

export function invalidateUserAuthCache(userId: string): void {
  userAuthCache.delete(userId)
}

async function loadUserAuth(userId: string): Promise<CachedUserAuth | null> {
  const hit = userAuthCache.get(userId)
  if (hit) {
    if (hit.expiresAt > Date.now()) return hit.value
    userAuthCache.delete(userId)
  }
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      platformRole: users.platformRole,
      mfaEnabled: users.mfaEnabled,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user) return null
  if (userAuthCache.size >= USER_AUTH_CACHE_MAX_ENTRIES) {
    const oldest = userAuthCache.keys().next().value
    if (oldest !== undefined) userAuthCache.delete(oldest)
  }
  userAuthCache.set(userId, {
    value: user,
    expiresAt: Date.now() + USER_AUTH_CACHE_TTL_MS,
  })
  return user
}

function readToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim()
  }
  const cookie = request.cookies.hb_session
  return cookie && cookie.length > 0 ? cookie : null
}

export async function requireUser(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const token = readToken(request)
  if (!token) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  let claims
  try {
    claims = verifyJwt(token)
  } catch {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  if (claims.typ !== "access") {
    throw new AppError(
      ERROR_CODES.MFA_REQUIRED,
      401,
      "Finish multi-factor sign-in"
    )
  }
  const user = await loadUserAuth(claims.sub)
  if (
    !user ||
    typeof claims.sv !== "number" ||
    claims.sv !== user.sessionVersion
  ) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const auth: AuthContext = {
    userId: user.id,
    email: user.email,
    platformRole: user.platformRole,
    mfaEnabled: user.mfaEnabled,
    amr: claims.amr,
  }
  request.auth = auth
}

export function requirePlatformPermission(permission: PlatformPermission) {
  return async function requirePlatform(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    await requireUser(request, reply)
    const auth = request.auth
    if (!auth) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
    }
    if (!auth.mfaEnabled || !auth.amr.includes("otp")) {
      throw new AppError(
        ERROR_CODES.MFA_REQUIRED,
        403,
        "Platform admin routes require MFA"
      )
    }
    if (!hasPlatformPermission(auth.platformRole, permission)) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Platform permission denied"
      )
    }
  }
}
