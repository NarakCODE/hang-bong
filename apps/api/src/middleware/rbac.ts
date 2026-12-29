import type { FastifyReply, FastifyRequest } from "fastify"

import {
  ERROR_CODES,
  WRITE_STORE_PERMISSIONS,
  hasPlatformPermission,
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
import { emitStoreSyncAction } from "../lib/sync-stream.js"
import { TtlCache } from "../lib/ttl-cache.js"
import {
  assertUserApproved,
  loadUserAuth,
} from "./auth-merchant.js"

const db = getDb()
const RBAC_VERSION_TTL_SECONDS = 7 * 24 * 60 * 60

const BUMP_RBAC_VERSION_LUA = `
local ver = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[1])
return ver
`

type CachedMember = {
  memberId: string
  role: StoreRole
  storeStatus: "draft" | "active" | "suspended"
}

const localMemberCache = new TtlCache<CachedMember>({
  maxEntries: 5_000,
  ttlMs: 15_000,
})

function localCacheKey(storeId: string, userId: string): string {
  return `${storeId}:${userId}`
}

function rbacVersionKey(storeId: string): string {
  return `rbac:{${storeId}}:ver`
}

function rbacEntryKey(storeId: string, version: string, userId: string): string {
  return `rbac:{${storeId}}:${version}:${userId}`
}

export function storeRbacChannel(storeId: string): string {
  return `ws:store:${storeId}:rbac`
}

export function clearLocalStoreAccessCache(storeId: string): void {
  localMemberCache.deleteByPrefix(`${storeId}:`)
}

export async function invalidateStoreAccess(storeId: string): Promise<void> {
  localMemberCache.deleteByPrefix(`${storeId}:`)
  emitStoreSyncAction({
    storeId,
    entityType: "team",
    entityId: storeId,
    op: "upsert",
  })
  await redis.eval(
    BUMP_RBAC_VERSION_LUA,
    1,
    rbacVersionKey(storeId),
    String(RBAC_VERSION_TTL_SECONDS)
  )
  void redis
    .publish(
      storeRbacChannel(storeId),
      JSON.stringify({ storeId, ts: Date.now() })
    )
    .catch(() => {})
}

async function loadMember(
  storeId: string,
  userId: string
): Promise<CachedMember | null> {
  const local = localMemberCache.get(localCacheKey(storeId, userId))
  if (local) return local

  const version = (await redis.get(rbacVersionKey(storeId))) ?? "0"
  const key = rbacEntryKey(storeId, version, userId)
  const cached = await redis.get(key)
  if (cached) {
    const parsed = JSON.parse(cached) as CachedMember
    localMemberCache.set(localCacheKey(storeId, userId), parsed)
    return parsed
  }

  const [row] = await db
    .select({
      memberId: storeMembers.id,
      role: storeMembers.role,
      storeStatus: stores.status,
    })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        eq(storeMembers.userId, userId),
        isNull(stores.deletedAt)
      )
    )
    .limit(1)
  if (!row) return null
  const value: CachedMember = {
    memberId: row.memberId,
    role: row.role,
    storeStatus: row.storeStatus,
  }
  localMemberCache.set(localCacheKey(storeId, userId), value)
  await redis.set(key, JSON.stringify(value), "EX", 60)
  return value
}

async function loadImpersonation(
  request: FastifyRequest,
  storeId: string
): Promise<void> {
  const header = request.headers["x-impersonation-session"]
  const isSseRoute = request.url.split("?", 1)[0]?.endsWith("/events") ?? false
  const querySession =
    request.method === "GET" && isSseRoute
      ? (request.query as { impersonationSessionId?: unknown } | undefined)
          ?.impersonationSessionId
      : undefined
  const rawSession =
    typeof header === "string" && header.length > 0
      ? header
      : typeof querySession === "string" && querySession.length > 0
        ? querySession
        : null
  if (!rawSession) return
  const auth = request.auth
  if (!auth) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  if (!auth.mfaEnabled || !auth.amr.includes("otp")) {
    throw new AppError(
      ERROR_CODES.MFA_REQUIRED,
      403,
      "Impersonation requires MFA"
    )
  }
  if (
    !hasPlatformPermission(auth.platformRole, "impersonate:create") &&
    !hasPlatformPermission(auth.platformRole, "stores:read")
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Platform permission denied"
    )
  }
  const [row] = await db
    .select({ session: adminImpersonationSessions })
    .from(adminImpersonationSessions)
    .innerJoin(stores, eq(stores.id, adminImpersonationSessions.storeId))
    .where(
      and(
        eq(adminImpersonationSessions.id, rawSession),
        eq(adminImpersonationSessions.adminUserId, auth.userId),
        eq(adminImpersonationSessions.storeId, storeId),
        isNull(adminImpersonationSessions.revokedAt),
        isNull(stores.deletedAt)
      )
    )
    .limit(1)
  const session = row?.session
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
  options: {
    isWrite: boolean
    /** A second permission that also opens this route. */
    orPermission?: StorePermission
  }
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
    assertUserApproved(auth)
    const allowed =
      permission === null ||
      hasStorePermission(member.role, permission) ||
      (options.orPermission !== undefined &&
        hasStorePermission(member.role, options.orPermission))
    if (!allowed) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store permission denied")
    }
    if (writeAttempt && member.storeStatus === "suspended") {
      throw new AppError(
        ERROR_CODES.STORE_SUSPENDED,
        403,
        "Suspended stores cannot be changed"
      )
    }
    request.storeRole = member.role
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

async function hasValidImpersonationSession(
  userId: string,
  storeId: string,
  impersonationSessionId: string
): Promise<boolean> {
  const user = await loadUserAuth(userId)
  if (
    !user ||
    !user.mfaEnabled ||
    (!hasPlatformPermission(user.platformRole, "impersonate:create") &&
      !hasPlatformPermission(user.platformRole, "stores:read"))
  ) {
    return false
  }
  const [session] = await db
    .select({ expiresAt: adminImpersonationSessions.expiresAt })
    .from(adminImpersonationSessions)
    .innerJoin(stores, eq(stores.id, adminImpersonationSessions.storeId))
    .where(
      and(
        eq(adminImpersonationSessions.id, impersonationSessionId),
        eq(adminImpersonationSessions.adminUserId, userId),
        eq(adminImpersonationSessions.storeId, storeId),
        isNull(adminImpersonationSessions.revokedAt),
        isNull(stores.deletedAt)
      )
    )
    .limit(1)
  return Boolean(session && session.expiresAt.getTime() > Date.now())
}

export async function canSubscribeStoreOrders(
  userId: string,
  storeId: string,
  impersonationSessionId?: string
): Promise<boolean> {
  if (impersonationSessionId) {
    return hasValidImpersonationSession(userId, storeId, impersonationSessionId)
  }

  const [user, member] = await Promise.all([
    loadUserAuth(userId),
    loadMember(storeId, userId),
  ])
  return Boolean(
    user &&
      user.approvalStatus === "approved" &&
      member &&
      hasStorePermission(member.role, "orders:view")
  )
}

export async function canSubscribeStoreInbox(
  userId: string,
  storeId: string,
  impersonationSessionId?: string
): Promise<boolean> {
  if (impersonationSessionId) {
    return hasValidImpersonationSession(userId, storeId, impersonationSessionId)
  }

  const [user, member] = await Promise.all([
    loadUserAuth(userId),
    loadMember(storeId, userId),
  ])
  return Boolean(
    user &&
      user.approvalStatus === "approved" &&
      member &&
      (member.storeStatus === "active" || member.storeStatus === "draft") &&
      hasStorePermission(member.role, "inbox:view")
  )
}
