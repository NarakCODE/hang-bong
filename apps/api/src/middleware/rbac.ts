import type { FastifyReply, FastifyRequest } from "fastify"

import {
  ERROR_CODES,
  WRITE_STORE_PERMISSIONS,
  hasStorePermission,
  type StorePermission,
  type StoreRole,
} from "@hangbong/contracts"
import { and, eq, isNull } from "drizzle-orm"

import {
  adminImpersonationSessions,
  getDb,
  storeMembers,
  stores,
} from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { redis } from "../lib/redis.js"

const db = getDb()

type CachedMember = {
  memberId: string
  role: StoreRole
  storeStatus: "draft" | "active" | "suspended"
}

async function cacheVersion(storeId: string): Promise<string> {
  return (await redis.get(`rbacver:${storeId}`)) ?? "0"
}

export async function invalidateStoreAccess(storeId: string): Promise<void> {
  await redis.incr(`rbacver:${storeId}`)
}

async function loadMember(
  storeId: string,
  userId: string
): Promise<CachedMember | null> {
  const version = await cacheVersion(storeId)
  const key = `rbac:${storeId}:${version}:${userId}`
  const cached = await redis.get(key)
  if (cached) return JSON.parse(cached) as CachedMember
  const [row] = await db
    .select({
      memberId: storeMembers.id,
      role: storeMembers.role,
      storeStatus: stores.status,
    })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .where(
      and(eq(storeMembers.storeId, storeId), eq(storeMembers.userId, userId))
    )
    .limit(1)
  if (!row) return null
  const value: CachedMember = {
    memberId: row.memberId,
    role: row.role,
    storeStatus: row.storeStatus,
  }
  await redis.set(key, JSON.stringify(value), "EX", 60)
  return value
}

async function loadImpersonation(
  request: FastifyRequest,
  storeId: string
): Promise<void> {
  const header = request.headers["x-impersonation-session"]
  if (typeof header !== "string" || header.length === 0) return
  const auth = request.auth
  if (!auth) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const [session] = await db
    .select()
    .from(adminImpersonationSessions)
    .where(
      and(
        eq(adminImpersonationSessions.id, header),
        eq(adminImpersonationSessions.adminUserId, auth.userId),
        eq(adminImpersonationSessions.storeId, storeId),
        isNull(adminImpersonationSessions.revokedAt)
      )
    )
    .limit(1)
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.IMPERSONATION_EXPIRED,
      403,
      "Impersonation session expired"
    )
  }
  request.impersonation = {
    sessionId: session.id,
    adminUserId: session.adminUserId,
    storeId: session.storeId,
    expiresAt: session.expiresAt.toISOString(),
  }
}

export function requireStoreAccess(
  permission: StorePermission | null,
  options: { isWrite: boolean }
) {
  return async function storeAccess(
    request: FastifyRequest,
    _reply: FastifyReply
  ): Promise<void> {
    const storeId = (request.params as { storeId?: string }).storeId
    const auth = request.auth
    if (!storeId || !auth) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
    }
    await loadImpersonation(request, storeId)
    const writeAttempt =
      options.isWrite ||
      (permission !== null && WRITE_STORE_PERMISSIONS.has(permission))
    if (request.impersonation) {
      if (writeAttempt) {
        throw new AppError(
          ERROR_CODES.IMPERSONATION_READ_ONLY,
          403,
          "Impersonation sessions are read-only"
        )
      }
      return
    }
    const member = await loadMember(storeId, auth.userId)
    if (!member) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store access denied")
    }
    if (permission && !hasStorePermission(member.role, permission)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store permission denied")
    }
    if (writeAttempt && member.storeStatus === "suspended") {
      throw new AppError(
        ERROR_CODES.STORE_SUSPENDED,
        403,
        "Suspended stores cannot be changed"
      )
    }
  }
}

export async function assertStoreMember(
  storeId: string,
  userId: string
): Promise<CachedMember> {
  const member = await loadMember(storeId, userId)
  if (!member) {
    throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store access denied")
  }
  return member
}
