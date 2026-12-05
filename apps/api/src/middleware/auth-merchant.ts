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
import { redis } from "../lib/redis.js"
import { TtlCache } from "../lib/ttl-cache.js"
import { redeemWsTicketWithRedis } from "../lib/ws-hub-pure.js"
import type { AuthContext } from "../types.js"

const db = getDb()

export type CachedUserAuth = {
  id: string
  email: string | null
  displayName: string
  avatarUrl: string | null
  platformRole: AuthContext["platformRole"]
  mfaEnabled: boolean
  sessionVersion: number
}

const userAuthCache = new TtlCache<CachedUserAuth>({
  maxEntries: 5_000,
  ttlMs: 15_000,
})

export function invalidateUserAuthCache(userId: string): void {
  userAuthCache.delete(userId)
}

export async function loadUserAuth(userId: string): Promise<CachedUserAuth | null> {
  const hit = userAuthCache.get(userId)
  if (hit) return hit
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      platformRole: users.platformRole,
      mfaEnabled: users.mfaEnabled,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user) return null
  userAuthCache.set(userId, user)
  return user
}

export async function verifyUserSessionVersion(
  userId: string,
  expectedVersion: number
): Promise<boolean> {
  const [user] = await db
    .select({ sessionVersion: users.sessionVersion })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  return Boolean(user && user.sessionVersion === expectedVersion)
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
  request.auth = {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    platformRole: user.platformRole,
    mfaEnabled: user.mfaEnabled,
    amr: claims.amr,
    sessionVersion: user.sessionVersion,
  }
}

export async function requireUserOrTicket(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  if (readToken(request)) {
    await requireUser(request, reply)
    return
  }
  const ticket = (request.query as { ticket?: unknown } | undefined)?.ticket
  if (typeof ticket !== "string" || ticket.length === 0) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const ticketData = await redeemWsTicketWithRedis(ticket, redis)
  if (!ticketData) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const user = await loadUserAuth(ticketData.userId)
  if (!user || user.sessionVersion !== ticketData.sessionVersion) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  request.auth = {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    platformRole: user.platformRole,
    mfaEnabled: user.mfaEnabled,
    amr: ticketData.mfaVerified ? ["otp"] : ["pwd"],
    sessionVersion: user.sessionVersion,
  }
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
