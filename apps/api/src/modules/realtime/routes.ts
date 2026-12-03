import { eq } from "drizzle-orm"

import {
  getDb,
  getUserNotificationSummary,
  listUserNotifications,
  paymentRequests,
} from "@hangbong/db"

import { realtimeHub } from "../../lib/realtime.js"
import {
  requireUser,
  requireUserOrTicket,
} from "../../middleware/auth-merchant.js"
import {
  canSubscribeStoreInbox,
  canSubscribeStoreOrders,
  requireStoreAccess,
} from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"
import {
  isPlatformNotificationEligible,
  issueWsTicket,
} from "../notifications/service.js"

import { registerRealtimeRoutesWithDeps } from "./routes-pure.js"

const db = getDb()

export async function registerRealtimeRoutes(app: ZodApp): Promise<void> {
  await registerRealtimeRoutesWithDeps(app, {
    hub: realtimeHub,
    requireUser,
    requireUserOrTicket,
    requireStoreInboxAccess: requireStoreAccess("inbox:view", { isWrite: false }),
    canSubscribeStoreOrders,
    canSubscribeStoreInbox,
    isPlatformNotificationEligible,
    issueTicket: (auth) => issueWsTicket(auth),
    getUserNotificationSummary,
    listMissedNotifications: async (userId, afterSeq, options) => {
      const result = await listUserNotifications(
        userId,
        { afterSeq, limit: 100 },
        options
      )
      return result.data
    },
    getPublicPaymentSnapshot: async (token) => {
      const [row] = await db
        .select({
          publicToken: paymentRequests.publicToken,
          status: paymentRequests.status,
          verifiedAt: paymentRequests.verifiedAt,
          verificationSource: paymentRequests.verificationSource,
          providerTxRef: paymentRequests.providerTxRef,
        })
        .from(paymentRequests)
        .where(eq(paymentRequests.publicToken, token))
        .limit(1)
      if (!row) return null
      return {
        publicToken: row.publicToken,
        status: row.status,
        verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
        verificationSource: row.verificationSource,
        providerTxRef: row.providerTxRef,
      }
    },
  })
}
