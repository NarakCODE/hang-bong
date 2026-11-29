import { randomBytes } from "node:crypto"

import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm"
import argon2 from "argon2"

import { ERROR_CODES } from "@hangbong/contracts"
import { getDb, oauthAccounts, passwordResetTokens, users } from "@hangbong/db"

import { env } from "../../env.js"
import { decryptSecret, encryptSecret, sha256Hex } from "../../lib/crypto.js"
import { defaultEmailTransport, type EmailTransport } from "../../lib/email.js"
import { AppError } from "../../lib/errors.js"
import {
  buildGoogleAuthUrl,
  createOAuthRandomToken,
  createPkcePair,
  exchangeGoogleCode,
  isGoogleOAuthConfigured,
  resolveGoogleRedirectUri,
  sanitizeNextPath,
  verifyGoogleIdToken,
} from "../../lib/google-oauth.js"
import { signJwt, verifyJwt, type AuthMethod } from "../../lib/jwt.js"
import { redis } from "../../lib/redis.js"
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp.js"
import { invalidateUserAuthCache } from "../../middleware/auth-merchant.js"

const db = getDb()
const OAUTH_STATE_TTL_SECONDS = 10 * 60
const OAUTH_STATE_PREFIX = "hb:oauth:google:"

type StoredOAuthState = {
  codeVerifier: string
  nonce: string
  redirectUri: string
  nextPath: string | null
}

export async function registerUser(input: {
  email: string
  password: string
  displayName: string
}) {
  const email = input.email.toLowerCase()
  const passwordHash = await argon2.hash(input.password)
  try {
    const [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash,
        displayName: input.displayName,
        platformRole: "user",
        mfaEnabled: false,
      })
      .returning()
    if (!user) throw new Error("insert failed")
    return issueAccess(user)
  } catch (error) {
    const code =
      typeof error === "object" && error && "code" in error
        ? String(error.code)
        : ""
    if (code === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Email is already registered"
      )
    }
    throw error
  }
}

export async function loginUser(input: { email: string; password: string }) {
  const email = input.email.toLowerCase()
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1)
  if (user && !user.passwordHash) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "This account uses Google sign-in"
    )
  }
  const valid = user?.passwordHash
    ? await argon2.verify(user.passwordHash, input.password)
    : false
  if (!user || !valid) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "Email or password is incorrect"
    )
  }
  if (user.mfaEnabled) {
    const challengeToken = signJwt(
      {
        sub: user.id,
        email: user.email,
        platformRole: user.platformRole,
        mfaEnabled: true,
        amr: ["pwd"],
        typ: "mfa",
        sv: user.sessionVersion,
      },
      5 * 60
    )
    return { mfaRequired: true as const, challengeToken }
  }
  return { mfaRequired: false as const, ...issueAccess(user) }
}

export function getAuthProviders() {
  return {
    google: isGoogleOAuthConfigured(),
  }
}

export async function startGoogleOAuth(input: {
  redirectUri?: string
  nextPath?: string
}) {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Google sign-in is not configured"
    )
  }

  const redirectUri = resolveGoogleRedirectUri(input.redirectUri)
  const nextPath = sanitizeNextPath(input.nextPath)
  const state = createOAuthRandomToken()
  const nonce = createOAuthRandomToken()
  const { codeVerifier, codeChallenge } = createPkcePair()

  const payload: StoredOAuthState = {
    codeVerifier,
    nonce,
    redirectUri,
    nextPath,
  }

  await redis.set(
    `${OAUTH_STATE_PREFIX}${state}`,
    JSON.stringify(payload),
    "EX",
    OAUTH_STATE_TTL_SECONDS
  )

  const authorizationUrl = buildGoogleAuthUrl({
    state,
    codeChallenge,
    nonce,
    redirectUri,
  })

  return { authorizationUrl, state }
}

export async function completeGoogleOAuth(input: {
  code: string
  state: string
  redirectUri?: string
}) {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Google sign-in is not configured"
    )
  }

  const rawState = await redis.getdel(`${OAUTH_STATE_PREFIX}${input.state}`)
  if (!rawState) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google sign-in session expired. Try again."
    )
  }

  let stored: StoredOAuthState
  try {
    stored = JSON.parse(rawState) as StoredOAuthState
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google sign-in session is invalid. Try again."
    )
  }

  if (
    input.redirectUri &&
    input.redirectUri.trim().replace(/\/$/, "") !== stored.redirectUri
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google sign-in redirect URI mismatch"
    )
  }

  const { idToken } = await exchangeGoogleCode({
    code: input.code,
    codeVerifier: stored.codeVerifier,
    redirectUri: stored.redirectUri,
  })

  const profile = await verifyGoogleIdToken(idToken, stored.nonce)

  const user = await db.transaction(async (tx) => {
    const [existingAccount] = await tx
      .select()
      .from(oauthAccounts)
      .where(
        and(
          eq(oauthAccounts.provider, "google"),
          eq(oauthAccounts.providerAccountId, profile.sub)
        )
      )
      .limit(1)

    if (existingAccount) {
      const [linkedUser] = await tx
        .select()
        .from(users)
        .where(eq(users.id, existingAccount.userId))
        .limit(1)
      if (!linkedUser) {
        throw new AppError(
          ERROR_CODES.OAUTH_FAILED,
          401,
          "Linked user account was not found"
        )
      }
      if (
        existingAccount.email !== profile.email ||
        existingAccount.avatarUrl !== profile.picture
      ) {
        await tx
          .update(oauthAccounts)
          .set({
            email: profile.email,
            avatarUrl: profile.picture,
            updatedAt: new Date(),
          })
          .where(eq(oauthAccounts.id, existingAccount.id))
      }
      return linkedUser
    }

    const [existingByEmail] = await tx
      .select()
      .from(users)
      .where(eq(users.email, profile.email))
      .limit(1)

    if (existingByEmail) {
      const [existingProviderLink] = await tx
        .select()
        .from(oauthAccounts)
        .where(
          and(
            eq(oauthAccounts.userId, existingByEmail.id),
            eq(oauthAccounts.provider, "google")
          )
        )
        .limit(1)
      if (
        existingProviderLink &&
        existingProviderLink.providerAccountId !== profile.sub
      ) {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          409,
          "This email is already linked to a different Google account"
        )
      }
      if (!existingProviderLink) {
        await tx.insert(oauthAccounts).values({
          userId: existingByEmail.id,
          provider: "google",
          providerAccountId: profile.sub,
          email: profile.email,
          avatarUrl: profile.picture,
        })
      }
      return existingByEmail
    }

    const [createdUser] = await tx
      .insert(users)
      .values({
        email: profile.email,
        passwordHash: null,
        displayName: profile.name,
        platformRole: "user",
        mfaEnabled: false,
      })
      .returning()

    if (!createdUser) {
      throw new Error("Google user insert failed")
    }

    await tx.insert(oauthAccounts).values({
      userId: createdUser.id,
      provider: "google",
      providerAccountId: profile.sub,
      email: profile.email,
      avatarUrl: profile.picture,
    })

    return createdUser
  })

  if (user.mfaEnabled) {
    const challengeToken = signJwt(
      {
        sub: user.id,
        email: user.email,
        platformRole: user.platformRole,
        mfaEnabled: true,
        amr: ["oauth"],
        typ: "mfa",
        sv: user.sessionVersion,
      },
      5 * 60
    )
    return {
      mfaRequired: true as const,
      challengeToken,
      nextPath: stored.nextPath,
    }
  }

  return {
    mfaRequired: false as const,
    ...issueAccess(user, ["oauth"]),
    nextPath: stored.nextPath,
  }
}

export async function verifyMfa(input: {
  challengeToken: string
  code: string
}) {
  let claims
  try {
    claims = verifyJwt(input.challengeToken)
  } catch {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA challenge expired"
    )
  }
  if (claims.typ !== "mfa") {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA challenge expired"
    )
  }
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, claims.sub))
    .limit(1)
  if (
    !user ||
    typeof claims.sv !== "number" ||
    claims.sv !== user.sessionVersion
  ) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA challenge expired"
    )
  }
  if (!user.mfaSecretEncrypted) {
    throw new AppError(ERROR_CODES.MFA_REQUIRED, 401, "MFA is not configured")
  }
  const secret = decryptSecret(user.mfaSecretEncrypted)
  if (!verifyTotp(secret, input.code)) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA code is incorrect"
    )
  }
  const initialMethod: AuthMethod = claims.amr.includes("oauth")
    ? "oauth"
    : "pwd"
  return issueAccess(user, [initialMethod, "otp"])
}

export async function beginMfaSetup(userId: string, password?: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user)
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  if (user.passwordHash) {
    const valid = password
      ? await argon2.verify(user.passwordHash, password)
      : false
    if (!valid) {
      throw new AppError(
        ERROR_CODES.UNAUTHENTICATED,
        401,
        "Password is incorrect"
      )
    }
  }
  const secret = generateTotpSecret()
  await db
    .update(users)
    .set({
      mfaSecretEncrypted: encryptSecret(secret),
      mfaEnabled: false,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
  invalidateUserAuthCache(user.id)
  return { secret, otpauthUrl: otpauthUrl(secret, user.email) }
}

export async function confirmMfa(userId: string, code: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user?.mfaSecretEncrypted) {
    throw new AppError(ERROR_CODES.MFA_REQUIRED, 400, "Start MFA setup first")
  }
  const secret = decryptSecret(user.mfaSecretEncrypted)
  if (!verifyTotp(secret, code)) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA code is incorrect"
    )
  }
  await db
    .update(users)
    .set({ mfaEnabled: true, updatedAt: new Date() })
    .where(eq(users.id, user.id))
  invalidateUserAuthCache(user.id)
  return issueAccess({ ...user, mfaEnabled: true }, ["pwd", "otp"])
}

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000
const FORGOT_PASSWORD_MESSAGE =
  "If an account with that email exists, we sent a password reset link."
const INVALID_RESET_LINK_MESSAGE =
  "Password reset link is invalid or has expired"

export type AuthLogger = {
  info: (obj: Record<string, unknown>, msg: string) => void
  error: (obj: Record<string, unknown>, msg: string) => void
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function buildPasswordResetEmailHtml(
  displayName: string,
  resetUrl: string
): string {
  const safeName = escapeHtml(displayName)
  const safeUrl = escapeHtml(resetUrl)
  return [
    `<p>Hi ${safeName},</p>`,
    "<p>We received a request to reset your HangBong password. This link expires in 30 minutes and can only be used once.</p>",
    `<p><a href="${safeUrl}">Reset password</a></p>`,
    `<p>If the button does not work, copy and paste this URL into your browser:<br />${safeUrl}</p>`,
    "<p>If you did not request a password reset, you can safely ignore this email.</p>",
  ].join("\n")
}

function buildPasswordResetEmailText(
  displayName: string,
  resetUrl: string
): string {
  return [
    `Hi ${displayName},`,
    "",
    "We received a request to reset your HangBong password. This link expires in 30 minutes and can only be used once.",
    "",
    `Reset password: ${resetUrl}`,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n")
}

export async function requestPasswordReset(
  input: { email: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const email = input.email.trim().toLowerCase()
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)

  if (!user || user.passwordHash === null) {
    return { ok: true as const, message: FORGOT_PASSWORD_MESSAGE }
  }

  const rawToken = randomBytes(32).toString("base64url")
  const tokenHash = sha256Hex(rawToken)
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS)

  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: sql`NOW()` })
      .where(
        and(
          eq(passwordResetTokens.userId, user.id),
          isNull(passwordResetTokens.usedAt)
        )
      )
    await tx.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    })
  })

  if (!emailTransport.isEmailConfigured()) {
    if (env.NODE_ENV !== "production") {
      logger?.info(
        { userId: user.id },
        "Email not configured; skipping password reset email in non-production"
      )
    }
    return { ok: true as const, message: FORGOT_PASSWORD_MESSAGE }
  }

  const resetUrl = `${env.MINI_APP_BASE_URL}/reset-password?token=${encodeURIComponent(rawToken)}`
  try {
    await emailTransport.sendEmail({
      to: user.email,
      subject: "Reset your HangBong password",
      html: buildPasswordResetEmailHtml(user.displayName, resetUrl),
      text: buildPasswordResetEmailText(user.displayName, resetUrl),
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error"
    logger?.error(
      { userId: user.id, error: detail },
      "Failed to send password reset email"
    )
    await db
      .update(passwordResetTokens)
      .set({ usedAt: sql`NOW()` })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt)
        )
      )
      .catch(() => undefined)
  }

  return { ok: true as const, message: FORGOT_PASSWORD_MESSAGE }
}

export async function resetPassword(input: {
  token: string
  password: string
}) {
  const rawToken = input.token.trim()
  const tokenHash = sha256Hex(rawToken)

  const resetUserId = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: sql`NOW()` })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, sql`NOW()`)
        )
      )
      .returning({ userId: passwordResetTokens.userId })

    if (!claimed) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        INVALID_RESET_LINK_MESSAGE
      )
    }

    const passwordHash = await argon2.hash(input.password)
    const [updatedUser] = await tx
      .update(users)
      .set({
        passwordHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(eq(users.id, claimed.userId), isNotNull(users.passwordHash))
      )
      .returning({ id: users.id })

    if (!updatedUser) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        INVALID_RESET_LINK_MESSAGE
      )
    }
    return updatedUser.id
  })

  invalidateUserAuthCache(resetUserId)

  return { ok: true as const }
}

function issueAccess(
  user: {
    id: string
    email: string
    displayName: string
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    mfaEnabled: boolean
    sessionVersion: number
  },
  amr: AuthMethod[] = ["pwd"]
) {
  const accessToken = signJwt(
    {
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
      mfaEnabled: user.mfaEnabled,
      amr,
      typ: "access",
      sv: user.sessionVersion,
    },
    12 * 60 * 60
  )
  return {
    accessToken,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      platformRole: user.platformRole,
      mfaEnabled: user.mfaEnabled,
    },
  }
}
