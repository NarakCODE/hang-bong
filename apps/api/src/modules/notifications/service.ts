import type {
  PlatformPermission,
  PlatformRole,
  StorePermission,
  WsTicketResponse,
} from "@hangbong/contracts"
import {
  createNotificationsForPlatform,
  createNotificationsForStore,
  type CreateNotificationPayload,
} from "@hangbong/db"

import { redis } from "../../lib/redis.js"
import { publishUserNotifications } from "../../lib/ws-hub.js"
import {
  WS_TICKET_TTL_SECONDS,
  issueWsTicketWithRedis,
  redeemWsTicketWithRedis,
  wsTicketKey,
  type WsTicketPayload,
} from "../../lib/ws-hub-pure.js"
import type { AuthContext } from "../../types.js"

export { WS_TICKET_TTL_SECONDS, wsTicketKey, type WsTicketPayload }

export function isPlatformNotificationEligible(auth: {
  mfaEnabled: boolean
  amr: Array<"pwd" | "oauth" | "otp">
  platformRole: PlatformRole
}): boolean {
  return (
    auth.mfaEnabled &&
    auth.amr.includes("otp") &&
    auth.platformRole !== "user"
  )
}

export async function issueWsTicket(
  auth: AuthContext,
  redisClient: Pick<typeof redis, "set"> = redis
): Promise<WsTicketResponse> {
  return issueWsTicketWithRedis(auth, redisClient)
}

export async function redeemWsTicket(
  ticket: string,
  redisClient: Pick<typeof redis, "eval"> = redis
): Promise<WsTicketPayload | null> {
  return redeemWsTicketWithRedis(ticket, redisClient)
}

export async function emitStoreNotifications(
  input: CreateNotificationPayload & {
    storeId: string
    permission: StorePermission
    excludeUserId?: string
  }
): Promise<void> {
  try {
    const items = await createNotificationsForStore(input)
    publishUserNotifications(items)
  } catch {
    // Best-effort so notification failures never break domain operations.
  }
}

export async function emitPlatformNotifications(
  input: CreateNotificationPayload & {
    permission: PlatformPermission
    excludeUserId?: string
  }
): Promise<void> {
  try {
    const items = await createNotificationsForPlatform(input)
    publishUserNotifications(items)
  } catch {
    // Best-effort so notification failures never break domain operations.
  }
}
