import { randomBytes } from "node:crypto"

import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm"
import argon2 from "argon2"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  decryptSecret,
  encryptSecret,
  getDb,
  oauthAccounts,
  passwordResetTokens,
  sha256Hex,
  storeMembers,
  users,
} from "@hangbong/db"

import { env } from "../../env.js"
import type { AuthContext } from "../../types.js"
import { defaultEmailTransport, type EmailTransport } from "../../lib/email.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import { escapeHtml } from "../../lib/html.js"
import { publishSessionRevoked } from "../../lib/ws-hub.js"
import {
  SIGNUP_COMPLETE_TTL_SECONDS,
  SIGNUP_OTP_EMAIL_SUBJECT,
  SIGNUP_OTP_RESEND_COOLDOWN_SECONDS,
  SIGNUP_OTP_TTL_SECONDS,
  buildSignupCompleteRedisKey,
  buildSignupOtpEmailHtml,
  buildSignupOtpEmailText,
  buildSignupOtpRedisKey,
  evaluateSignupOtpAttempt,
  evaluateSignupOtpResend,
  generateSixDigitOtp,
  parsePendingSignupRecord,
  parseVerifiedSignupRecord,
  resolveRemainingTtlSeconds,
  verifySignupOtpHash,
  type PendingSignupRecord,
  type VerifiedSignupRecord,
} from "../../lib/signup-otp-pure.js"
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
import {
  buildTelegramAuthUrl,
  exchangeTelegramCode,
  isTelegramOAuthConfigured,
  resolveTelegramRedirectUri,
  verifyTelegramIdToken,
} from "../../lib/telegram-oauth.js"
import { signJwt, verifyJwt, type AuthMethod } from "../../lib/jwt.js"
import { redis } from "../../lib/redis.js"
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp.js"
import { invalidateUserAuthCache } from "../../middleware/auth-merchant.js"

const db = getDb()

async function hasCompletedOnboarding(userId: string): Promise<boolean> {
  const [membership] = await db
    .select({ id: storeMembers.id })
    .from(storeMembers)
    .where(eq(storeMembers.userId, userId))
    .limit(1)
  return Boolean(membership)
}

export async function getSessionUser(auth: AuthContext) {
  return {
    ...auth,
    onboardingComplete: await hasCompletedOnboarding(auth.userId),
  }
}

const OAUTH_STATE_TTL_SECONDS = 10 * 60
const OAUTH_STATE_PREFIX = "hb:oauth:google:"
const TELEGRAM_OAUTH_STATE_PREFIX = "hb:oauth:telegram:"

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
    return issueAccess(user, ["pwd"], false)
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

export async function startEmailRegistration(
  input: {
    email: string
    displayName: string
  },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const email = input.email.trim().toLowerCase()
  const displayName = input.displayName.trim()
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)
  if (existing) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Email is already registered"
    )
  }

  const code = generateSixDigitOtp()
  const verificationToken = randomBytes(32).toString("base64url")
  const redisKey = buildSignupOtpRedisKey(verificationToken)
  const record: PendingSignupRecord = {
    email,
    displayName,
    otpHash: sha256Hex(code),
    attempts: 0,
    resendCount: 0,
    lastSentAt: Date.now(),
  }

  await redis.set(
    redisKey,
    JSON.stringify(record),
    "EX",
    SIGNUP_OTP_TTL_SECONDS
  )

  if (!emailTransport.isEmailConfigured()) {
    if (env.NODE_ENV === "production") {
      await redis.del(redisKey).catch(() => undefined)
      throw new AppError(
        ERROR_CODES.INTERNAL,
        503,
        "Email verification is temporarily unavailable"
      )
    }
    logger?.info(
      { email, code },
      "Email not configured; skipping signup verification email in non-production"
    )
  } else {
    try {
      await emailTransport.sendEmail({
        to: email,
        subject: SIGNUP_OTP_EMAIL_SUBJECT,
        html: buildSignupOtpEmailHtml(displayName, code),
        text: buildSignupOtpEmailText(displayName, code),
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown error"
      logger?.error(
        { email, error: detail },
        "Failed to send signup verification email"
      )
      await redis.del(redisKey).catch(() => undefined)
      throw new AppError(
        ERROR_CODES.INTERNAL,
        502,
        "Could not send verification email. Try again."
      )
    }
  }

  return {
    verificationToken,
    email,
    expiresInSeconds: SIGNUP_OTP_TTL_SECONDS,
    resendCooldownSeconds: SIGNUP_OTP_RESEND_COOLDOWN_SECONDS,
  }
}

export async function resendEmailRegistrationOtp(
  input: { verificationToken: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger
  const redisKey = buildSignupOtpRedisKey(input.verificationToken.trim())
  const record = parsePendingSignupRecord(await redis.get(redisKey))
  if (!record) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start signup again."
    )
  }

  const decision = evaluateSignupOtpResend(record, Date.now())
  if (!decision.allowed) {
    if (decision.reason === "max_resends") {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        429,
        "Too many code requests. Start signup again."
      )
    }
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      "Please wait before requesting another code."
    )
  }

  const code = generateSixDigitOtp()
  if (!emailTransport.isEmailConfigured()) {
    if (env.NODE_ENV === "production") {
      throw new AppError(
        ERROR_CODES.INTERNAL,
        503,
        "Email verification is temporarily unavailable"
      )
    }
    logger?.info(
      { email: record.email, code },
      "Email not configured; skipping signup verification resend email in non-production"
    )
  } else {
    try {
      await emailTransport.sendEmail({
        to: record.email,
        subject: SIGNUP_OTP_EMAIL_SUBJECT,
        html: buildSignupOtpEmailHtml(record.displayName, code),
        text: buildSignupOtpEmailText(record.displayName, code),
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown error"
      logger?.error(
        { email: record.email, error: detail },
        "Failed to resend signup verification email"
      )
      throw new AppError(
        ERROR_CODES.INTERNAL,
        502,
        "Could not send verification email. Try again."
      )
    }
  }

  const updatedRecord: PendingSignupRecord = {
    ...record,
    otpHash: sha256Hex(code),
    attempts: 0,
    resendCount: record.resendCount + 1,
    lastSentAt: Date.now(),
  }

  await redis.set(
    redisKey,
    JSON.stringify(updatedRecord),
    "EX",
    SIGNUP_OTP_TTL_SECONDS
  )

  return {
    expiresInSeconds: SIGNUP_OTP_TTL_SECONDS,
    resendCooldownSeconds: SIGNUP_OTP_RESEND_COOLDOWN_SECONDS,
  }
}

export async function verifyEmailRegistrationOtp(input: {
  verificationToken: string
  code: string
}) {
  const redisKey = buildSignupOtpRedisKey(input.verificationToken.trim())
  const record = parsePendingSignupRecord(await redis.get(redisKey))
  if (!record) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification code expired. Start signup again."
    )
  }

  if (!verifySignupOtpHash(input.code, record.otpHash)) {
    const attempt = evaluateSignupOtpAttempt(record.attempts)
    if (attempt.exhausted) {
      await redis.del(redisKey)
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Too many incorrect attempts. Start signup again."
      )
    }
    const remainingTtl = resolveRemainingTtlSeconds(await redis.ttl(redisKey))
    await redis.set(
      redisKey,
      JSON.stringify({ ...record, attempts: attempt.nextAttempts }),
      "EX",
      remainingTtl
    )
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification code is incorrect"
    )
  }

  const deleted = await redis.del(redisKey)
  if (deleted === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification code expired. Start signup again."
    )
  }

  const completionToken = randomBytes(32).toString("base64url")
  const completeKey = buildSignupCompleteRedisKey(completionToken)
  const verifiedRecord: VerifiedSignupRecord = {
    email: record.email,
    displayName: record.displayName,
  }

  await redis.set(
    completeKey,
    JSON.stringify(verifiedRecord),
    "EX",
    SIGNUP_COMPLETE_TTL_SECONDS
  )

  return {
    completionToken,
    email: record.email,
    expiresInSeconds: SIGNUP_COMPLETE_TTL_SECONDS,
  }
}

export async function completeEmailRegistration(input: {
  completionToken: string
  password: string
}) {
  const completeKey = buildSignupCompleteRedisKey(input.completionToken.trim())
  const record = parseVerifiedSignupRecord(await redis.get(completeKey))
  if (!record) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start signup again."
    )
  }

  const deleted = await redis.del(completeKey)
  if (deleted === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start signup again."
    )
  }

  const passwordHash = await argon2.hash(input.password)
  try {
    const [user] = await db
      .insert(users)
      .values({
        email: record.email,
        passwordHash,
        displayName: record.displayName,
        platformRole: "user",
        mfaEnabled: false,
      })
      .returning()
    if (!user) throw new Error("insert failed")
    return issueAccess(user, ["pwd"], false)
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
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
      "This account uses social sign-in"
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
  return {
    mfaRequired: false as const,
    ...(await issueAccessForUser(user, ["pwd"])),
  }
}

export function getAuthProviders() {
  return {
    google: isGoogleOAuthConfigured(),
    telegram: isTelegramOAuthConfigured(),
  }
}

async function createOAuthSessionState(
  prefix: string,
  redirectUri: string,
  nextPathInput?: string
): Promise<{
  state: string
  nonce: string
  codeChallenge: string
}> {
  const nextPath = sanitizeNextPath(nextPathInput)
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
    `${prefix}${state}`,
    JSON.stringify(payload),
    "EX",
    OAUTH_STATE_TTL_SECONDS
  )

  return { state, nonce, codeChallenge }
}

async function consumeOAuthSessionState(input: {
  prefix: string
  state: string
  providerLabel: string
  redirectUri?: string
}): Promise<StoredOAuthState> {
  const rawState = await redis.getdel(`${input.prefix}${input.state}`)
  if (!rawState) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      `${input.providerLabel} sign-in session expired. Try again.`
    )
  }

  let stored: StoredOAuthState
  try {
    stored = JSON.parse(rawState) as StoredOAuthState
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      `${input.providerLabel} sign-in session is invalid. Try again.`
    )
  }

  if (
    input.redirectUri &&
    input.redirectUri.trim().replace(/\/$/, "") !== stored.redirectUri
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      `${input.providerLabel} sign-in redirect URI mismatch`
    )
  }

  return stored
}

async function finishOAuthSignIn(
  user: {
    id: string
    email: string | null
    displayName: string
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    mfaEnabled: boolean
    sessionVersion: number
  },
  nextPath: string | null
) {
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
      nextPath,
    }
  }

  return {
    mfaRequired: false as const,
    ...(await issueAccessForUser(user, ["oauth"])),
    nextPath,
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
  const { state, nonce, codeChallenge } = await createOAuthSessionState(
    OAUTH_STATE_PREFIX,
    redirectUri,
    input.nextPath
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

  const stored = await consumeOAuthSessionState({
    prefix: OAUTH_STATE_PREFIX,
    state: input.state,
    providerLabel: "Google",
    redirectUri: input.redirectUri,
  })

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

  return finishOAuthSignIn(user, stored.nextPath)
}

export async function startTelegramOAuth(input: {
  redirectUri?: string
  nextPath?: string
}) {
  if (!isTelegramOAuthConfigured()) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Telegram sign-in is not configured"
    )
  }

  const redirectUri = resolveTelegramRedirectUri(input.redirectUri)
  const { state, nonce, codeChallenge } = await createOAuthSessionState(
    TELEGRAM_OAUTH_STATE_PREFIX,
    redirectUri,
    input.nextPath
  )

  const authorizationUrl = buildTelegramAuthUrl({
    state,
    codeChallenge,
    nonce,
    redirectUri,
  })

  return { authorizationUrl, state }
}

export async function completeTelegramOAuth(input: {
  code: string
  state: string
  redirectUri?: string
}) {
  if (!isTelegramOAuthConfigured()) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Telegram sign-in is not configured"
    )
  }

  const stored = await consumeOAuthSessionState({
    prefix: TELEGRAM_OAUTH_STATE_PREFIX,
    state: input.state,
    providerLabel: "Telegram",
    redirectUri: input.redirectUri,
  })

  const { idToken } = await exchangeTelegramCode({
    code: input.code,
    codeVerifier: stored.codeVerifier,
    redirectUri: stored.redirectUri,
  })

  const profile = await verifyTelegramIdToken(idToken, stored.nonce)

  const user = await db.transaction(async (tx) => {
    const [existingAccount] = await tx
      .select()
      .from(oauthAccounts)
      .where(
        and(
          eq(oauthAccounts.provider, "telegram"),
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
        existingAccount.username !== profile.username ||
        existingAccount.externalUserId !== profile.telegramId ||
        existingAccount.avatarUrl !== profile.picture
      ) {
        await tx
          .update(oauthAccounts)
          .set({
            username: profile.username,
            externalUserId: profile.telegramId,
            avatarUrl: profile.picture,
            updatedAt: new Date(),
          })
          .where(eq(oauthAccounts.id, existingAccount.id))
      }
      return linkedUser
    }

    const [createdUser] = await tx
      .insert(users)
      .values({
        email: null,
        passwordHash: null,
        displayName: profile.name,
        platformRole: "user",
        mfaEnabled: false,
      })
      .returning()

    if (!createdUser) {
      throw new Error("Telegram user insert failed")
    }

    await tx.insert(oauthAccounts).values({
      userId: createdUser.id,
      provider: "telegram",
      providerAccountId: profile.sub,
      email: null,
      username: profile.username,
      externalUserId: profile.telegramId,
      avatarUrl: profile.picture,
    })

    return createdUser
  })

  return finishOAuthSignIn(user, stored.nextPath)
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
  return issueAccessForUser(user, [initialMethod, "otp"])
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
  return { secret, otpauthUrl: otpauthUrl(secret, user.email ?? user.displayName) }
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
  return issueAccessForUser({ ...user, mfaEnabled: true }, ["pwd", "otp"])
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

  if (!user || !user.email || user.passwordHash === null) {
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

  const resetResult = await db.transaction(async (tx) => {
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
      .returning({ id: users.id, sessionVersion: users.sessionVersion })

    if (!updatedUser) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        INVALID_RESET_LINK_MESSAGE
      )
    }
    return updatedUser
  })

  invalidateUserAuthCache(resetResult.id)
  publishSessionRevoked(resetResult.id, resetResult.sessionVersion)

  return { ok: true as const }
}

async function issueAccessForUser(
  user: {
    id: string
    email: string | null
    displayName: string
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    mfaEnabled: boolean
    sessionVersion: number
  },
  amr: AuthMethod[] = ["pwd"]
) {
  const onboardingComplete = await hasCompletedOnboarding(user.id)
  return issueAccess(user, amr, onboardingComplete)
}

function issueAccess(
  user: {
    id: string
    email: string | null
    displayName: string
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    mfaEnabled: boolean
    sessionVersion: number
  },
  amr: AuthMethod[] = ["pwd"],
  onboardingComplete = false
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
      onboardingComplete,
    },
  }
}
