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
const LOCAL_RBAC_TTL_MS = 15_000
const LOCAL_RBAC_MAX_ENTRIES = 5_000

const LOAD_RBAC_LUA = `
local ver = redis.call('GET', KEYS[1]) or '0'
local val = redis.call('GET', 'rbac:' .. ARGV[1] .. ':' .. ver .. ':' .. ARGV[2])
return { ver, val }
`

type CachedMember = {
  memberId: string
  role: StoreRole
  storeStatus: "draft" | "active" | "suspended"
}

const localMemberCache = new Map<
  string,
  { value: CachedMember; expiresAt: number }
>()

function localCacheKey(storeId: string, userId: string): string {
  return `${storeId}:${userId}`
}

function readLocalMember(storeId: string, userId: string): CachedMember | null {
  const key = localCacheKey(storeId, userId)
  const hit = localMemberCache.get(key)
  if (!hit) return null
  if (hit.expiresAt <= Date.now()) {
    localMemberCache.delete(key)
    return null
  }
  return hit.value
}

function writeLocalMember(
  storeId: string,
  userId: string,
  value: CachedMember
): void {
  if (localMemberCache.size >= LOCAL_RBAC_MAX_ENTRIES) {
    const oldest = localMemberCache.keys().next().value
    if (oldest !== undefined) localMemberCache.delete(oldest)
  }
  localMemberCache.set(localCacheKey(storeId, userId), {
    value,
    expiresAt: Date.now() + LOCAL_RBAC_TTL_MS,
  })
}

export async function invalidateStoreAccess(storeId: string): Promise<void> {
  const prefix = `${storeId}:`
  for (const key of localMemberCache.keys()) {
    if (key.startsWith(prefix)) localMemberCache.delete(key)
  }
  await redis.incr(`rbacver:${storeId}`)
}

async function loadMember(
  storeId: string,
  userId: string
): Promise<CachedMember | null> {
  const local = readLocalMember(storeId, userId)
  if (local) return local

  const [rawVersion, cached] = (await redis.eval(
    LOAD_RBAC_LUA,
    1,
    `rbacver:${storeId}`,
    storeId,
    userId
  )) as [string | null, string | null]
  const version = rawVersion ?? "0"
  if (cached) {
    const parsed = JSON.parse(cached) as CachedMember
    writeLocalMember(storeId, userId, parsed)
    return parsed
  }

  const key = `rbac:${storeId}:${version}:${userId}`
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
  writeLocalMember(storeId, userId, value)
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
