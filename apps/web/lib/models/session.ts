import {
  PLATFORM_ROLES,
  userApprovalStatusSchema,
  type PlatformRole,
  type UserApprovalStatus,
} from "@hangbong/contracts"
import { z } from "zod"

export const authMethodSchema = z.enum(["pwd", "oauth", "otp"])
export type AuthMethod = z.infer<typeof authMethodSchema>

export const oauthProviderNameSchema = z.enum(["google", "telegram", "facebook"])
export type OAuthProviderName = z.infer<typeof oauthProviderNameSchema>

export const avatarSourceSchema = z.enum([
  "custom",
  "google",
  "telegram",
  "facebook",
  "none",
])
export type AvatarSource = z.infer<typeof avatarSourceSchema>

export const sessionClaimsSchema = z.object({
  sub: z.uuid(),
  email: z.email().nullable(),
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
  email: z.email().nullable(),
  displayName: z.string().min(1),
  avatarUrl: z.string().nullable().optional(),
  googleAvatarUrl: z.string().nullable().optional(),
  avatarSource: avatarSourceSchema.optional(),
  linkedProviders: z.array(oauthProviderNameSchema).optional(),
  hasPassword: z.boolean().optional(),
  platformRole: z.enum(PLATFORM_ROLES),
  mfaEnabled: z.boolean(),
  onboardingComplete: z.boolean(),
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

export const registerStartResultSchema = z.object({
  verificationToken: z.string().min(16),
  email: z.email(),
  expiresInSeconds: z.number().int().positive(),
  resendCooldownSeconds: z.number().int().nonnegative(),
})

export type RegisterStartResult = z.infer<typeof registerStartResultSchema>

export const registerResendResultSchema = z.object({
  expiresInSeconds: z.number().int().positive(),
  resendCooldownSeconds: z.number().int().nonnegative(),
})

export type RegisterResendResult = z.infer<typeof registerResendResultSchema>

export const registerVerifyResultSchema = z.object({
  completionToken: z.string().min(16),
  email: z.email(),
  expiresInSeconds: z.number().int().positive(),
})

export type RegisterVerifyResult = z.infer<typeof registerVerifyResultSchema>

export const forgotPasswordStartResultSchema = z.object({
  ok: z.literal(true),
  verificationToken: z.string().min(16),
  email: z.email(),
  expiresInSeconds: z.number().int().positive(),
  resendCooldownSeconds: z.number().int().nonnegative(),
  message: z.string().min(1),
})

export type ForgotPasswordStartResult = z.infer<
  typeof forgotPasswordStartResultSchema
>

export const forgotPasswordResendResultSchema = z.object({
  expiresInSeconds: z.number().int().positive(),
  resendCooldownSeconds: z.number().int().nonnegative(),
})

export type ForgotPasswordResendResult = z.infer<
  typeof forgotPasswordResendResultSchema
>

export const forgotPasswordVerifyResultSchema = z.object({
  resetToken: z.string().min(20),
  email: z.email(),
  expiresInSeconds: z.number().int().positive(),
})

export type ForgotPasswordVerifyResult = z.infer<
  typeof forgotPasswordVerifyResultSchema
>

export const authProvidersSchema = z.object({
  google: z.boolean(),
  telegram: z.boolean().default(false),
  facebook: z.boolean().default(false),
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

export const telegramOAuthStartSchema = googleOAuthStartSchema
export const telegramOAuthCallbackSchema = googleOAuthCallbackSchema
export const facebookOAuthStartSchema = googleOAuthStartSchema
export const facebookOAuthCallbackSchema = googleOAuthCallbackSchema

export const meSchema = z.object({
  userId: z.uuid(),
  email: z.email().nullable(),
  displayName: z.string().min(1).optional(),
  avatarUrl: z.string().nullable().optional(),
  googleAvatarUrl: z.string().nullable().optional(),
  avatarSource: avatarSourceSchema.optional(),
  linkedProviders: z.array(oauthProviderNameSchema).optional(),
  hasPassword: z.boolean().optional(),
  platformRole: z.enum(PLATFORM_ROLES),
  mfaEnabled: z.boolean(),
  amr: z.array(authMethodSchema),
  approvalStatus: userApprovalStatusSchema.optional().default("approved"),
  reviewNote: z.string().nullable().optional(),
  reviewedAt: z.string().nullable().optional(),
  onboardingComplete: z.boolean(),
})

export type MeResponse = z.infer<typeof meSchema>

export type SessionUser = {
  id: string
  email: string | null
  displayName: string
  avatarUrl?: string | null
  googleAvatarUrl?: string | null
  avatarSource?: AvatarSource
  linkedProviders?: OAuthProviderName[]
  hasPassword?: boolean
  platformRole: PlatformRole
  mfaEnabled: boolean
  amr: AuthMethod[]
  approvalStatus?: UserApprovalStatus
  reviewNote?: string | null
  reviewedAt?: string | null
  onboardingComplete: boolean
}

export function meToSessionUser(
  me: MeResponse,
  fallbackDisplayName?: string | null
): SessionUser {
  return {
    id: me.userId,
    email: me.email,
    displayName: me.displayName ?? fallbackDisplayName ?? me.email ?? "Merchant",
    avatarUrl: me.avatarUrl ?? null,
    googleAvatarUrl: me.googleAvatarUrl ?? null,
    avatarSource: me.avatarSource ?? "none",
    linkedProviders: me.linkedProviders ?? [],
    hasPassword: me.hasPassword ?? false,
    platformRole: me.platformRole,
    mfaEnabled: me.mfaEnabled,
    amr: me.amr,
    approvalStatus: me.approvalStatus,
    reviewNote: me.reviewNote ?? null,
    reviewedAt: me.reviewedAt ?? null,
    onboardingComplete: me.onboardingComplete,
  }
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
