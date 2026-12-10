import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod"

import type {
  PlatformRole,
  StoreRole,
  UserApprovalStatus,
} from "@hangbong/contracts"
import type { Customer, Store, StoreEntitlement } from "@hangbong/db"

export type ZodApp = Parameters<FastifyPluginAsyncZod>[0]

export type AuthContext = {
  userId: string
  email: string | null
  displayName: string
  avatarUrl?: string | null
  platformRole: PlatformRole
  approvalStatus: UserApprovalStatus
  reviewNote: string | null
  mfaEnabled: boolean
  amr: Array<"pwd" | "oauth" | "otp">
  sessionVersion: number
}

export type CustomerContext = {
  id: string
  storeId: string
  telegramUserId: number
  username: string | null
  firstName: string | null
}

export type IdempotencyRecordContext = {
  id: string
  scopeKey: string
  idempotencyKey: string
}

export type TmaStoreContext = {
  store: Store
  entitlement: StoreEntitlement
}

export type ImpersonationContext = {
  sessionId: string
  adminUserId: string
  storeId: string
  expiresAt: string
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext
    customer?: CustomerContext
    tmaStore?: TmaStoreContext
    tmaCustomer?: Customer
    idempotencyRecord?: IdempotencyRecordContext
    impersonation?: ImpersonationContext
    storeRole?: StoreRole
    securityErrorCode?: string
  }
}
