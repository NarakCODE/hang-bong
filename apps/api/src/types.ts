import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod"

import type { PlatformRole } from "@hangbong/contracts"

export type ZodApp = Parameters<FastifyPluginAsyncZod>[0]

export type AuthContext = {
  userId: string
  email: string
  platformRole: PlatformRole
  mfaEnabled: boolean
  amr: Array<"pwd" | "oauth" | "otp">
}

export type CustomerContext = {
  id: string
  storeId: string
  telegramUserId: number
  username: string | null
  firstName: string | null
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
    idempotencyRedisKey?: string
    impersonation?: ImpersonationContext
  }
}
