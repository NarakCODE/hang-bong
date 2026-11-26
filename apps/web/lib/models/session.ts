import { PLATFORM_ROLES, type PlatformRole } from "@hangbong/contracts"
import { z } from "zod"

export const authMethodSchema = z.enum(["pwd", "oauth", "otp"])
export type AuthMethod = z.infer<typeof authMethodSchema>

export const sessionClaimsSchema = z.object({
  sub: z.uuid(),
  email: z.email(),
  platformRole: z.enum(PLATFORM_ROLES),
  mfaEnabled: z.boolean(),
  amr: z.array(authMethodSchema),
  typ: z.enum(["access", "mfa"]),
  iat: z.number(),
  exp: z.number(),
})

export type SessionClaims = z.infer<typeof sessionClaimsSchema>

export const authUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string().min(1),
  platformRole: z.enum(PLATFORM_ROLES),
  mfaEnabled: z.boolean(),
})

export type AuthUser = z.infer<typeof authUserSchema>

export const loginResultSchema = z.discriminatedUnion("mfaRequired", [
  z.object({
    mfaRequired: z.literal(true),
    challengeToken: z.string().min(20),
  }),
  z.object({
    mfaRequired: z.literal(false),
    accessToken: z.string().min(20),
    user: authUserSchema,
  }),
])

export const authProvidersSchema = z.object({
  google: z.boolean(),
})

export type AuthProviders = z.infer<typeof authProvidersSchema>

export const googleOAuthStartSchema = z.object({
  authorizationUrl: z.string().url(),
  state: z.string().min(16),
})

export const googleOAuthCallbackSchema = z.discriminatedUnion("mfaRequired", [
  z.object({
    mfaRequired: z.literal(true),
    challengeToken: z.string().min(20),
    nextPath: z.string().nullable().optional(),
  }),
  z.object({
    mfaRequired: z.literal(false),
    accessToken: z.string().min(20),
    user: authUserSchema,
    nextPath: z.string().nullable().optional(),
  }),
])

export const meSchema = z.object({
  userId: z.uuid(),
  email: z.email(),
  platformRole: z.enum(PLATFORM_ROLES),
  mfaEnabled: z.boolean(),
  amr: z.array(authMethodSchema),
})

export type MeResponse = z.infer<typeof meSchema>

export type SessionUser = {
  id: string
  email: string
  displayName: string
  platformRole: PlatformRole
  mfaEnabled: boolean
  amr: AuthMethod[]
}

/** Optimistic read of an access token. Signature checks happen on the API. */
export function readAccessClaims(
  token: string | undefined
): SessionClaims | null {
  if (!token) return null
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const body = parts[1]
  if (!body) return null
  try {
    const json = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    ) as unknown
    const parsed = sessionClaimsSchema.safeParse(json)
    if (!parsed.success || parsed.data.typ !== "access") return null
    if (parsed.data.exp < Math.floor(Date.now() / 1000)) return null
    return parsed.data
  } catch {
    return null
  }
}
