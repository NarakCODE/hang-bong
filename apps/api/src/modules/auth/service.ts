import { randomBytes, randomUUID } from "node:crypto"

import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm"
import argon2 from "argon2"
import sharp from "sharp"

import { ERROR_CODES, type UserApprovalStatus } from "@hangbong/contracts"
import {
  decryptSecret,
  encryptSecret,
  getDb,
  oauthAccounts,
  passwordResetTokens,
  sha256Hex,
  storeMembers,
  stores,
  users,
} from "@hangbong/db"

import { env } from "../../env.js"
import type { AuthContext } from "../../types.js"
import { defaultEmailTransport, type EmailTransport } from "../../lib/email.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import {
  evaluateOtpAttempt,
  evaluateOtpResend,
  resolveRemainingTtlSeconds as resolveOtpRemainingTtlSeconds,
  verifyOtpHash,
} from "../../lib/otp-pure.js"
import {
  PASSWORD_CHANGED_EMAIL_SUBJECT,
  PASSWORD_RESET_OTP_EMAIL_SUBJECT,
  PASSWORD_RESET_OTP_MAX_ATTEMPTS,
  PASSWORD_RESET_OTP_MAX_RESENDS,
  PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_OTP_TTL_SECONDS,
  PASSWORD_RESET_TOKEN_TTL_SECONDS,
  buildPasswordChangedEmailHtml,
  buildPasswordChangedEmailText,
  buildPasswordResetOtpEmailHtml,
  buildPasswordResetOtpEmailText,
  buildPasswordResetOtpRedisKey,
  parsePendingPasswordResetRecord,
  type PendingPasswordResetRecord,
} from "../../lib/password-reset-otp-pure.js"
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
import {
  buildFacebookAuthUrl,
  exchangeFacebookCode,
  fetchFacebookProfile,
  isFacebookOAuthConfigured,
  resolveFacebookRedirectUri,
} from "../../lib/facebook-oauth.js"
import { signJwt, verifyJwt, type AuthMethod } from "../../lib/jwt.js"
import { redis } from "../../lib/redis.js"
import {
  enforceRegistrationGeoPolicy,
  hasPendingStaffInvitation,
  type GeoPolicyLogger,
  type GeoRequestContext,
} from "../../lib/geo-policy.js"
import { emitPlatformNotifications } from "../notifications/service.js"
import { notifyStaffLoginSecurityAlerts } from "../growth/service.js"
import {
  generateTotpSecret,
  otpauthUrl,
  verifyTotpWithStep,
} from "../../lib/totp.js"
import {
  resolveMediaUrl,
  resolveMediaUrlSync,
  uploadMedia,
} from "../../lib/media.js"
import {
  normalizeProfileAvatarPatch,
  resolveUserProfileMedia,
} from "../../lib/profile-pure.js"
import {
  buildWelcomeDashboardUrl,
  buildWelcomeEmail,
} from "../../lib/welcome-email-pure.js"
import { invalidateUserAuthCache } from "../../middleware/auth-merchant.js"
import type {
  AuthActivityEventType,
  AuthActivityMethod,
} from "../../lib/security-alerts-pure.js"

export interface AuthActivityRecord {
  event: AuthActivityEventType
  userId: string
  displayName: string
  email: string | null
  username?: string | null
  method: AuthActivityMethod
  platformRole: string
  approvalStatus: string
  countryCode?: string | null
}

export type AuthActivityCallback = (event: AuthActivityRecord) => void

function emitAuthActivity(
  callback: AuthActivityCallback | undefined,
  record: AuthActivityRecord
): void {
  if (!callback) return
  try {
    callback(record)
  } catch {
    // Monitoring alerts must never interrupt auth flows.
  }
}

const db = getDb()

async function resolveInitialApprovalStatus(
  email: string | null
): Promise<"pending" | "approved"> {
  if (email && (await hasPendingStaffInvitation(email))) {
    return "approved"
  }
  return "pending"
}

async function notifyPendingRegistration(user: {
  id: string
  email: string | null
  displayName: string
  approvalStatus: UserApprovalStatus
}): Promise<void> {
  if (user.approvalStatus !== "pending") return
  const label = user.email
    ? `${user.displayName} (${user.email})`
    : user.displayName
  await emitPlatformNotifications({
    permission: "users:manage",
    type: "user.registration_pending",
    severity: "info",
    title: "New merchant registration pending",
    body: `${label} registered and is awaiting super admin authorization.`,
    href: "/admin/approvals",
    entityType: "user",
    entityId: user.id,
    metadata: {
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
    },
    dedupeKey: `user:pending:${user.id}`,
  })
}

async function hasCompletedOnboarding(userId: string): Promise<boolean> {
  const [membership] = await db
    .select({ id: storeMembers.id })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .where(and(eq(storeMembers.userId, userId), isNull(stores.deletedAt)))
    .limit(1)
  return Boolean(membership)
}

async function loadOAuthRows(userId: string) {
  return db
    .select({
      provider: oauthAccounts.provider,
      avatarUrl: oauthAccounts.avatarUrl,
      email: oauthAccounts.email,
      username: oauthAccounts.username,
    })
    .from(oauthAccounts)
    .where(eq(oauthAccounts.userId, userId))
}

export async function getSessionUser(auth: AuthContext) {
  const [[user], oauthRows, onboardingComplete] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        passwordHash: users.passwordHash,
        platformRole: users.platformRole,
        approvalStatus: users.approvalStatus,
        reviewNote: users.reviewNote,
        reviewedAt: users.reviewedAt,
        mfaEnabled: users.mfaEnabled,
      })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1),
    loadOAuthRows(auth.userId),
    hasCompletedOnboarding(auth.userId),
  ])

  const resolved = resolveUserProfileMedia(
    user?.avatarUrl ?? auth.avatarUrl,
    oauthRows,
    resolveMediaUrlSync
  )

  return {
    userId: auth.userId,
    email: user?.email ?? auth.email,
    displayName: user?.displayName ?? auth.displayName,
    avatarUrl: resolved.avatarUrl,
    googleAvatarUrl: resolved.googleAvatarUrl,
    avatarSource: resolved.avatarSource,
    linkedProviders: resolved.linkedProviders,
    hasPassword: Boolean(user?.passwordHash),
    platformRole: user?.platformRole ?? auth.platformRole,
    approvalStatus: user?.approvalStatus ?? auth.approvalStatus,
    reviewNote: user?.reviewNote ?? auth.reviewNote ?? null,
    reviewedAt: user?.reviewedAt ? user.reviewedAt.toISOString() : null,
    mfaEnabled: user?.mfaEnabled ?? auth.mfaEnabled,
    amr: auth.amr,
    sessionVersion: auth.sessionVersion,
    onboardingComplete,
  }
}

export async function updateUserProfile(
  auth: AuthContext,
  input: { displayName?: string; avatarUrl?: string | null }
) {
  const oauthRows = await loadOAuthRows(auth.userId)
  const avatarPatch = normalizeProfileAvatarPatch(
    input.avatarUrl,
    auth.userId,
    oauthRows,
    {
      apiPublicUrl: env.API_PUBLIC_URL,
      s3PublicBaseUrl: env.S3_PUBLIC_BASE_URL,
    }
  )
  if (!avatarPatch.ok) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Invalid avatar URL"
    )
  }

  const updateValues: {
    displayName?: string
    avatarUrl?: string | null
    updatedAt?: Date
  } = {}

  if (input.displayName !== undefined) {
    updateValues.displayName = input.displayName.trim()
  }
  if (avatarPatch.value !== undefined) {
    updateValues.avatarUrl = avatarPatch.value
  }

  if (Object.keys(updateValues).length > 0) {
    updateValues.updatedAt = new Date()
    await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, auth.userId))
    invalidateUserAuthCache(auth.userId)
  }

  return getSessionUser({
    ...auth,
    displayName: updateValues.displayName ?? auth.displayName,
    avatarUrl:
      updateValues.avatarUrl !== undefined
        ? updateValues.avatarUrl
        : auth.avatarUrl,
  })
}

export async function uploadUserAvatar(
  auth: AuthContext,
  input: {
    imageBase64: string
    contentType:
      | "image/jpeg"
      | "image/png"
      | "image/webp"
      | "image/gif"
      | "image/avif"
      | "image/heic"
      | "image/heif"
  }
) {
  const buffer = Buffer.from(input.imageBase64, "base64")
  if (buffer.length < 32) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image file is empty"
    )
  }
  if (buffer.length > 5_000_000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image must be 5 MB or smaller"
    )
  }

  let keepPng = input.contentType === "image/png"
  try {
    const metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata()
    if (!metadata.width || !metadata.height) {
      throw new Error("Missing dimensions")
    }
    if (metadata.hasAlpha) {
      keepPng = true
    }
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Unsupported or corrupted image file"
    )
  }

  const pipeline = sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(512, 512, {
      fit: "cover",
      position: "attention",
      withoutEnlargement: true,
    })
  const normalized = keepPng
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
    : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
  const ext = keepPng ? "png" : "jpg"
  const outContentType = keepPng ? "image/png" : "image/jpeg"
  const key = `users/${auth.userId}/${randomUUID()}.${ext}`
  const stored = await uploadMedia(key, normalized, outContentType)
  const url = (await resolveMediaUrl(stored)) ?? stored

  await db
    .update(users)
    .set({ avatarUrl: stored, updatedAt: new Date() })
    .where(eq(users.id, auth.userId))
  invalidateUserAuthCache(auth.userId)

  const profile = await getSessionUser({ ...auth, avatarUrl: stored })
  return {
    url: profile.avatarUrl ?? url,
    profile,
  }
}

const OAUTH_STATE_TTL_SECONDS = 10 * 60
const OAUTH_STATE_PREFIX = "hb:oauth:google:"
const TELEGRAM_OAUTH_STATE_PREFIX = "hb:oauth:telegram:"
const FACEBOOK_OAUTH_STATE_PREFIX = "hb:oauth:facebook:"

type StoredOAuthState = {
  codeVerifier: string
  nonce: string
  redirectUri: string
  nextPath: string | null
}

type WelcomeEmailLogger = {
  info?: (obj: Record<string, unknown>, msg: string) => void
  warn?: (obj: Record<string, unknown>, msg: string) => void
  error?: (obj: Record<string, unknown>, msg: string) => void
}

function dispatchWelcomeEmail(
  user: {
    id: string
    email: string | null
    displayName: string
    approvalStatus: UserApprovalStatus
  },
  deps?: { emailTransport?: EmailTransport; logger?: WelcomeEmailLogger }
): void {
  if (!user.email) return
  // New accounts start approved only when they hold a staff invitation, and the
  // welcome email is about launching a store of your own.
  if (user.approvalStatus === "approved") return
  if (env.NODE_ENV === "test" && !deps?.emailTransport) return
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  if (!emailTransport.isEmailConfigured()) return

  const payload = buildWelcomeEmail({
    displayName: user.displayName,
    dashboardUrl: buildWelcomeDashboardUrl(env.MINI_APP_BASE_URL),
  })
  void emailTransport
    .sendEmail({
      to: user.email,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    })
    .catch((error) => {
      const detail = error instanceof Error ? error.message : "Unknown error"
      deps?.logger?.warn?.(
        { userId: user.id, error: detail },
        "Failed to send welcome email"
      )
    })
}

export async function registerUser(
  input: {
    email: string
    password: string
    displayName: string
    geoVerificationToken?: string
  },
  deps?: {
    geoContext?: GeoRequestContext
    logger?: GeoPolicyLogger
    emailTransport?: EmailTransport
    onAuthActivity?: AuthActivityCallback
  }
) {
  const email = input.email.toLowerCase()
  let signupCountryCode: string | null = null
  if (deps?.geoContext) {
    const enforced = await enforceRegistrationGeoPolicy({
      flow: "register",
      geoContext: deps.geoContext,
      email,
      geoVerificationToken: input.geoVerificationToken,
      logger: deps.logger,
    })
    signupCountryCode = enforced.signupCountryCode
  }
  const approvalStatus = await resolveInitialApprovalStatus(email)
  const passwordHash = await argon2.hash(input.password)
  try {
    const [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash,
        displayName: input.displayName,
        platformRole: "user",
        approvalStatus,
        mfaEnabled: false,
        signupCountryCode,
      })
      .returning()
    if (!user) throw new Error("insert failed")
    await notifyPendingRegistration(user)
    dispatchWelcomeEmail(user, deps)
    emitAuthActivity(deps?.onAuthActivity, {
      event: "register",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      method: "email",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
      countryCode: signupCountryCode,
    })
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
    displayName?: string
    geoVerificationToken?: string
  },
  deps?: {
    emailTransport?: EmailTransport
    logger?: AuthLogger
    geoContext?: GeoRequestContext
  }
) {
  const email = input.email.trim().toLowerCase()
  const displayName = input.displayName?.trim() ?? ""
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger

  if (deps?.geoContext) {
    await enforceRegistrationGeoPolicy({
      flow: "register_start",
      geoContext: deps.geoContext,
      email,
      geoVerificationToken: input.geoVerificationToken,
      logger,
    })
  }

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

const EMAIL_BIND_OTP_PREFIX = "hb:email-bind:otp:"

type PendingEmailBindRecord = PendingSignupRecord & { userId: string }

function emailBindRedisKey(verificationToken: string): string {
  return `${EMAIL_BIND_OTP_PREFIX}${sha256Hex(verificationToken.trim())}`
}

function parsePendingEmailBindRecord(
  raw: string | null
): PendingEmailBindRecord | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PendingEmailBindRecord>
    if (
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.displayName !== "string" ||
      typeof parsed.otpHash !== "string" ||
      typeof parsed.attempts !== "number" ||
      typeof parsed.resendCount !== "number" ||
      typeof parsed.lastSentAt !== "number"
    ) {
      return null
    }
    return parsed as PendingEmailBindRecord
  } catch {
    return null
  }
}

export async function setupInitialPassword(
  userId: string,
  input: { password: string }
) {
  const [existing] = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!existing) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Session is invalid")
  }
  if (existing.passwordHash !== null) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Password is already configured for this account"
    )
  }
  if (!existing.email) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verify an email address before creating a password"
    )
  }

  const passwordHash = await argon2.hash(input.password)
  const [updated] = await db
    .update(users)
    .set({
      passwordHash,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, userId), isNull(users.passwordHash)))
    .returning()

  if (!updated) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Password is already configured for this account"
    )
  }

  await invalidateUserAuthCache(userId)
  return issueAccessForUser(updated, ["oauth", "pwd"])
}

export async function startBindEmail(
  userId: string,
  input: { email: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const email = input.email.trim().toLowerCase()
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger

  const [[user], [emailOwner]] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1),
  ])

  if (!user) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Session is invalid")
  }
  if (user.email !== null) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Email is already linked to this account"
    )
  }
  if (emailOwner) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Email is already registered"
    )
  }

  const code = generateSixDigitOtp()
  const verificationToken = randomBytes(32).toString("base64url")
  const redisKey = emailBindRedisKey(verificationToken)
  const record: PendingEmailBindRecord = {
    userId,
    email,
    displayName: user.displayName,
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
      { userId, email, code },
      "Email not configured; skipping email bind verification email in non-production"
    )
  } else {
    try {
      await emailTransport.sendEmail({
        to: email,
        subject: SIGNUP_OTP_EMAIL_SUBJECT,
        html: buildSignupOtpEmailHtml(user.displayName, code),
        text: buildSignupOtpEmailText(user.displayName, code),
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown error"
      logger?.error(
        { userId, email, error: detail },
        "Failed to send email bind verification email"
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

export async function resendBindEmailOtp(
  userId: string,
  input: { verificationToken: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger
  const redisKey = emailBindRedisKey(input.verificationToken)
  const record = parsePendingEmailBindRecord(await redis.get(redisKey))
  if (!record || record.userId !== userId) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start again."
    )
  }

  const decision = evaluateSignupOtpResend(record, Date.now())
  if (!decision.allowed) {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      decision.reason === "max_resends"
        ? "Too many code requests. Start again."
        : "Please wait before requesting another code."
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
      { userId, email: record.email, code },
      "Email not configured; skipping email bind resend email in non-production"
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
        { userId, email: record.email, error: detail },
        "Failed to resend email bind verification email"
      )
      throw new AppError(
        ERROR_CODES.INTERNAL,
        502,
        "Could not send verification email. Try again."
      )
    }
  }

  await redis.set(
    redisKey,
    JSON.stringify({
      ...record,
      otpHash: sha256Hex(code),
      attempts: 0,
      resendCount: record.resendCount + 1,
      lastSentAt: Date.now(),
    } satisfies PendingEmailBindRecord),
    "EX",
    SIGNUP_OTP_TTL_SECONDS
  )

  return {
    expiresInSeconds: SIGNUP_OTP_TTL_SECONDS,
    resendCooldownSeconds: SIGNUP_OTP_RESEND_COOLDOWN_SECONDS,
  }
}

export async function verifyBindEmailOtp(
  userId: string,
  input: { verificationToken: string; code: string }
) {
  const redisKey = emailBindRedisKey(input.verificationToken)
  const record = parsePendingEmailBindRecord(await redis.get(redisKey))
  if (!record || record.userId !== userId) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification code expired. Start again."
    )
  }

  if (!verifySignupOtpHash(input.code, record.otpHash)) {
    const attempt = evaluateSignupOtpAttempt(record.attempts)
    if (attempt.exhausted) {
      await redis.del(redisKey)
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Too many incorrect attempts. Start again."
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
      "Verification code expired. Start again."
    )
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        email: record.email,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, userId), isNull(users.email)))
      .returning()

    if (!updated) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Email is already linked to this account"
      )
    }

    await invalidateUserAuthCache(userId)
    return issueAccessForUser(updated, ["oauth"])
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

export async function completeEmailRegistration(
  input: {
    completionToken: string
    displayName?: string
    password: string
    geoVerificationToken?: string
  },
  deps?: {
    geoContext?: GeoRequestContext
    logger?: GeoPolicyLogger
    emailTransport?: EmailTransport
    onAuthActivity?: AuthActivityCallback
  }
) {
  const completeKey = buildSignupCompleteRedisKey(input.completionToken.trim())
  const record = parseVerifiedSignupRecord(await redis.get(completeKey))
  if (!record) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start signup again."
    )
  }

  const displayName = input.displayName?.trim() || record.displayName
  if (!displayName) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Enter your full name"
    )
  }

  let signupCountryCode: string | null = null
  if (deps?.geoContext) {
    const enforced = await enforceRegistrationGeoPolicy({
      flow: "register_complete",
      geoContext: deps.geoContext,
      email: record.email,
      geoVerificationToken: input.geoVerificationToken,
      logger: deps.logger,
    })
    signupCountryCode = enforced.signupCountryCode
  }

  const deleted = await redis.del(completeKey)
  if (deleted === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start signup again."
    )
  }

  const approvalStatus = await resolveInitialApprovalStatus(record.email)
  const passwordHash = await argon2.hash(input.password)
  try {
    const [user] = await db
      .insert(users)
      .values({
        email: record.email,
        passwordHash,
        displayName,
        platformRole: "user",
        approvalStatus,
        mfaEnabled: false,
        signupCountryCode,
      })
      .returning()
    if (!user) throw new Error("insert failed")
    await notifyPendingRegistration(user)
    dispatchWelcomeEmail(user, deps)
    emitAuthActivity(deps?.onAuthActivity, {
      event: "register",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      method: "email_otp",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
      countryCode: signupCountryCode,
    })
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

export async function loginUser(
  input: { email: string; password: string },
  deps?: { onAuthActivity?: AuthActivityCallback }
) {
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
  const session = await issueAccessForUser(user, ["pwd"])
  emitAuthActivity(deps?.onAuthActivity, {
    event: "login",
    userId: user.id,
    displayName: user.displayName,
    email: user.email,
    method: "password",
    platformRole: user.platformRole,
    approvalStatus: user.approvalStatus,
  })
  return {
    mfaRequired: false as const,
    ...session,
  }
}

export function getAuthProviders() {
  return {
    google: isGoogleOAuthConfigured(),
    telegram: isTelegramOAuthConfigured(),
    facebook: isFacebookOAuthConfigured(),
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
    avatarUrl?: string | null
    passwordHash?: string | null
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    approvalStatus: UserApprovalStatus
    reviewNote?: string | null
    reviewedAt?: Date | null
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

export async function completeGoogleOAuth(
  input: {
    code: string
    state: string
    redirectUri?: string
    geoVerificationToken?: string
  },
  deps?: {
    geoContext?: GeoRequestContext
    logger?: GeoPolicyLogger
    emailTransport?: EmailTransport
    onAuthActivity?: AuthActivityCallback
  }
) {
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
  let createdPendingGoogleUser: {
    id: string
    email: string | null
    displayName: string
    approvalStatus: UserApprovalStatus
  } | null = null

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

    let signupCountryCode: string | null = null
    if (deps?.geoContext) {
      const enforced = await enforceRegistrationGeoPolicy({
        flow: "oauth_google",
        geoContext: deps.geoContext,
        email: profile.email,
        subjectIdentifier: profile.sub,
        geoVerificationToken: input.geoVerificationToken,
        logger: deps.logger,
      })
      signupCountryCode = enforced.signupCountryCode
    }

    const approvalStatus = await resolveInitialApprovalStatus(profile.email)
    const [createdUser] = await tx
      .insert(users)
      .values({
        email: profile.email,
        passwordHash: null,
        displayName: profile.name,
        platformRole: "user",
        approvalStatus,
        mfaEnabled: false,
        signupCountryCode,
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

    createdPendingGoogleUser = createdUser
    return createdUser
  })

  if (createdPendingGoogleUser) {
    await notifyPendingRegistration(createdPendingGoogleUser)
    dispatchWelcomeEmail(user, deps)
  }

  const result = await finishOAuthSignIn(user, stored.nextPath)
  if (createdPendingGoogleUser) {
    emitAuthActivity(deps?.onAuthActivity, {
      event: "register",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      method: "google",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
      countryCode: user.signupCountryCode,
    })
  } else if (!result.mfaRequired) {
    emitAuthActivity(deps?.onAuthActivity, {
      event: "login",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      method: "google",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
    })
  }
  return result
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

export async function completeTelegramOAuth(
  input: {
    code: string
    state: string
    redirectUri?: string
    geoVerificationToken?: string
  },
  deps?: {
    geoContext?: GeoRequestContext
    logger?: GeoPolicyLogger
    onAuthActivity?: AuthActivityCallback
  }
) {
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
  let createdPendingTelegramUser: {
    id: string
    email: string | null
    displayName: string
    approvalStatus: UserApprovalStatus
  } | null = null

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

    let signupCountryCode: string | null = null
    if (deps?.geoContext) {
      const enforced = await enforceRegistrationGeoPolicy({
        flow: "oauth_telegram",
        geoContext: deps.geoContext,
        email: null,
        subjectIdentifier: profile.sub,
        geoVerificationToken: input.geoVerificationToken,
        logger: deps.logger,
      })
      signupCountryCode = enforced.signupCountryCode
    }

    const [createdUser] = await tx
      .insert(users)
      .values({
        email: null,
        passwordHash: null,
        displayName: profile.name,
        platformRole: "user",
        approvalStatus: "pending",
        mfaEnabled: false,
        signupCountryCode,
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

    createdPendingTelegramUser = createdUser
    return createdUser
  })

  if (createdPendingTelegramUser) {
    await notifyPendingRegistration(createdPendingTelegramUser)
  }

  const result = await finishOAuthSignIn(user, stored.nextPath)
  if (createdPendingTelegramUser) {
    emitAuthActivity(deps?.onAuthActivity, {
      event: "register",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      username: profile.username,
      method: "telegram",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
      countryCode: user.signupCountryCode,
    })
  } else if (!result.mfaRequired) {
    emitAuthActivity(deps?.onAuthActivity, {
      event: "login",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      username: profile.username,
      method: "telegram",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
    })
  }
  return result
}

export async function startFacebookOAuth(input: {
  redirectUri?: string
  nextPath?: string
}) {
  if (!isFacebookOAuthConfigured()) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Facebook sign-in is not configured"
    )
  }

  const redirectUri = resolveFacebookRedirectUri(input.redirectUri)
  const { state } = await createOAuthSessionState(
    FACEBOOK_OAUTH_STATE_PREFIX,
    redirectUri,
    input.nextPath
  )

  const authorizationUrl = buildFacebookAuthUrl({
    state,
    redirectUri,
  })

  return { authorizationUrl, state }
}

export async function completeFacebookOAuth(
  input: {
    code: string
    state: string
    redirectUri?: string
    geoVerificationToken?: string
  },
  deps?: {
    geoContext?: GeoRequestContext
    logger?: GeoPolicyLogger
    emailTransport?: EmailTransport
    onAuthActivity?: AuthActivityCallback
  }
) {
  if (!isFacebookOAuthConfigured()) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Facebook sign-in is not configured"
    )
  }

  const stored = await consumeOAuthSessionState({
    prefix: FACEBOOK_OAUTH_STATE_PREFIX,
    state: input.state,
    providerLabel: "Facebook",
    redirectUri: input.redirectUri,
  })

  const { accessToken } = await exchangeFacebookCode({
    code: input.code,
    redirectUri: stored.redirectUri,
  })

  const profile = await fetchFacebookProfile(accessToken)
  let createdPendingFacebookUser: {
    id: string
    email: string | null
    displayName: string
    approvalStatus: UserApprovalStatus
  } | null = null

  const user = await db.transaction(async (tx) => {
    const [existingAccount] = await tx
      .select()
      .from(oauthAccounts)
      .where(
        and(
          eq(oauthAccounts.provider, "facebook"),
          eq(oauthAccounts.providerAccountId, profile.id)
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
        existingAccount.avatarUrl !== profile.picture ||
        existingAccount.externalUserId !== profile.id
      ) {
        await tx
          .update(oauthAccounts)
          .set({
            email: profile.email,
            avatarUrl: profile.picture,
            externalUserId: profile.id,
            updatedAt: new Date(),
          })
          .where(eq(oauthAccounts.id, existingAccount.id))
      }
      return linkedUser
    }

    if (profile.email) {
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
              eq(oauthAccounts.provider, "facebook")
            )
          )
          .limit(1)
        if (
          existingProviderLink &&
          existingProviderLink.providerAccountId !== profile.id
        ) {
          throw new AppError(
            ERROR_CODES.CONFLICT,
            409,
            "This email is already linked to a different Facebook account"
          )
        }
        if (!existingProviderLink) {
          await tx.insert(oauthAccounts).values({
            userId: existingByEmail.id,
            provider: "facebook",
            providerAccountId: profile.id,
            email: profile.email,
            externalUserId: profile.id,
            avatarUrl: profile.picture,
          })
        }
        return existingByEmail
      }
    }

    let signupCountryCode: string | null = null
    if (deps?.geoContext) {
      const enforced = await enforceRegistrationGeoPolicy({
        flow: "oauth_facebook",
        geoContext: deps.geoContext,
        email: profile.email,
        subjectIdentifier: profile.id,
        geoVerificationToken: input.geoVerificationToken,
        logger: deps.logger,
      })
      signupCountryCode = enforced.signupCountryCode
    }

    const approvalStatus = await resolveInitialApprovalStatus(profile.email)
    const [createdUser] = await tx
      .insert(users)
      .values({
        email: profile.email,
        passwordHash: null,
        displayName: profile.name,
        platformRole: "user",
        approvalStatus,
        mfaEnabled: false,
        signupCountryCode,
      })
      .returning()

    if (!createdUser) {
      throw new Error("Facebook user insert failed")
    }

    await tx.insert(oauthAccounts).values({
      userId: createdUser.id,
      provider: "facebook",
      providerAccountId: profile.id,
      email: profile.email,
      externalUserId: profile.id,
      avatarUrl: profile.picture,
    })

    createdPendingFacebookUser = createdUser
    return createdUser
  })

  if (createdPendingFacebookUser) {
    await notifyPendingRegistration(createdPendingFacebookUser)
    dispatchWelcomeEmail(user, deps)
  }

  const result = await finishOAuthSignIn(user, stored.nextPath)
  if (createdPendingFacebookUser) {
    emitAuthActivity(deps?.onAuthActivity, {
      event: "register",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      method: "facebook",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
      countryCode: user.signupCountryCode,
    })
  } else if (!result.mfaRequired) {
    emitAuthActivity(deps?.onAuthActivity, {
      event: "login",
      userId: user.id,
      displayName: user.displayName,
      email: user.email,
      method: "facebook",
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
    })
  }
  return result
}

const MFA_PENDING_PREFIX = "hb:mfa:pending:"
const MFA_PENDING_TTL_SECONDS = 10 * 60
const MFA_USED_STEP_PREFIX = "hb:mfa:used:"
const MFA_USED_STEP_TTL_SECONDS = 120
const MFA_CHALLENGE_ATTEMPTS_PREFIX = "hb:mfa:attempts:"
const MFA_CHALLENGE_MAX_ATTEMPTS = 5
const MFA_CHALLENGE_TTL_SECONDS = 5 * 60
const MFA_USER_FAILS_PREFIX = "hb:mfa:user-fails:"
const MFA_USER_MAX_FAILS = 10
const MFA_USER_FAILS_TTL_SECONDS = 10 * 60

async function claimTotpStep(userId: string, step: number): Promise<boolean> {
  const claimed = await redis.set(
    `${MFA_USED_STEP_PREFIX}${userId}:${step}`,
    "1",
    "EX",
    MFA_USED_STEP_TTL_SECONDS,
    "NX"
  )
  return claimed === "OK"
}

export async function verifyMfa(
  input: {
    challengeToken: string
    code: string
  },
  deps?: { onAuthActivity?: AuthActivityCallback }
) {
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

  const challengeKey = `${MFA_CHALLENGE_ATTEMPTS_PREFIX}${sha256Hex(input.challengeToken)}`
  const userFailsKey = `${MFA_USER_FAILS_PREFIX}${claims.sub}`
  const [challengeAttemptsRaw, userFailsRaw] = await Promise.all([
    redis.get(challengeKey),
    redis.get(userFailsKey),
  ])
  if (
    Number(challengeAttemptsRaw ?? 0) >= MFA_CHALLENGE_MAX_ATTEMPTS ||
    Number(userFailsRaw ?? 0) >= MFA_USER_MAX_FAILS
  ) {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      "Too many failed MFA attempts. Start sign-in again later."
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
  const matchedStep = verifyTotpWithStep(secret, input.code)
  if (matchedStep === null) {
    await redis
      .multi()
      .incr(challengeKey)
      .expire(challengeKey, MFA_CHALLENGE_TTL_SECONDS, "NX")
      .incr(userFailsKey)
      .expire(userFailsKey, MFA_USER_FAILS_TTL_SECONDS, "NX")
      .exec()
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA code is incorrect"
    )
  }
  if (!(await claimTotpStep(user.id, matchedStep))) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA code has already been used. Wait for the next code."
    )
  }
  await redis.del(challengeKey).catch(() => {})
  const initialMethod: AuthMethod = claims.amr.includes("oauth")
    ? "oauth"
    : "pwd"
  const session = await issueAccessForUser(user, [initialMethod, "otp"])
  emitAuthActivity(deps?.onAuthActivity, {
    event: "login",
    userId: user.id,
    displayName: user.displayName,
    email: user.email,
    method: initialMethod === "oauth" ? "oauth+mfa" : "password+mfa",
    platformRole: user.platformRole,
    approvalStatus: user.approvalStatus,
  })
  return session
}

export async function beginMfaSetup(
  userId: string,
  password?: string,
  currentCode?: string
) {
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
  if (user.mfaEnabled && user.mfaSecretEncrypted) {
    const existingSecret = decryptSecret(user.mfaSecretEncrypted)
    const matchedStep = currentCode
      ? verifyTotpWithStep(existingSecret, currentCode)
      : null
    if (matchedStep === null || !(await claimTotpStep(user.id, matchedStep))) {
      throw new AppError(
        ERROR_CODES.MFA_REQUIRED,
        403,
        "Current MFA code is required to reconfigure MFA"
      )
    }
  }
  // Keep existing mfaEnabled/mfaSecretEncrypted intact until confirmMfa succeeds.
  const secret = generateTotpSecret()
  await redis.set(
    `${MFA_PENDING_PREFIX}${user.id}`,
    encryptSecret(secret),
    "EX",
    MFA_PENDING_TTL_SECONDS
  )
  return { secret, otpauthUrl: otpauthUrl(secret, user.email ?? user.displayName) }
}

export async function confirmMfa(userId: string, code: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const pendingKey = `${MFA_PENDING_PREFIX}${user.id}`
  const pendingEncrypted = await redis.get(pendingKey)
  const targetEncrypted =
    pendingEncrypted ?? (!user.mfaEnabled ? user.mfaSecretEncrypted : null)
  if (!targetEncrypted) {
    throw new AppError(ERROR_CODES.MFA_REQUIRED, 400, "Start MFA setup first")
  }
  const secret = decryptSecret(targetEncrypted)
  const matchedStep = verifyTotpWithStep(secret, code)
  if (matchedStep === null) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA code is incorrect"
    )
  }
  if (!(await claimTotpStep(user.id, matchedStep))) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "MFA code has already been used. Wait for the next code."
    )
  }
  await db
    .update(users)
    .set({
      mfaSecretEncrypted: targetEncrypted,
      mfaEnabled: true,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
  await redis.del(pendingKey).catch(() => {})
  invalidateUserAuthCache(user.id)
  return issueAccessForUser({ ...user, mfaEnabled: true }, ["pwd", "otp"])
}

const FORGOT_PASSWORD_MESSAGE =
  "If an account with that email exists, we sent a 6-digit verification code."
const INVALID_RESET_LINK_MESSAGE =
  "Password reset link is invalid or has expired"

export type AuthLogger = {
  info: (obj: Record<string, unknown>, msg: string) => void
  error: (obj: Record<string, unknown>, msg: string) => void
}

function createDecoyOtpHash(): string {
  return sha256Hex(randomBytes(32).toString("hex"))
}

async function sendPasswordResetOtpEmail(
  target: { userId: string; email: string; displayName: string },
  code: string,
  emailTransport: EmailTransport,
  logger?: AuthLogger
): Promise<boolean> {
  if (!emailTransport.isEmailConfigured()) {
    if (env.NODE_ENV === "production") {
      logger?.error(
        { userId: target.userId, email: target.email },
        "Email not configured; password reset OTP cannot be delivered in production"
      )
      return false
    }
    logger?.info(
      { userId: target.userId, email: target.email, code },
      "Email not configured; skipping password reset verification email in non-production"
    )
    return true
  }

  try {
    await emailTransport.sendEmail({
      to: target.email,
      subject: PASSWORD_RESET_OTP_EMAIL_SUBJECT,
      html: buildPasswordResetOtpEmailHtml(target.displayName, code),
      text: buildPasswordResetOtpEmailText(target.displayName, code),
    })
    return true
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error"
    logger?.error(
      { userId: target.userId, email: target.email, error: detail },
      "Failed to send password reset verification email"
    )
    return false
  }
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

  const verificationToken = randomBytes(32).toString("base64url")
  const redisKey = buildPasswordResetOtpRedisKey(verificationToken)
  const now = Date.now()

  if (user && user.email && user.passwordHash !== null) {
    const code = generateSixDigitOtp()
    const record: PendingPasswordResetRecord = {
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      otpHash: sha256Hex(code),
      attempts: 0,
      resendCount: 0,
      lastSentAt: now,
    }
    await redis.set(
      redisKey,
      JSON.stringify(record),
      "EX",
      PASSWORD_RESET_OTP_TTL_SECONDS
    )

    const delivered = await sendPasswordResetOtpEmail(
      { userId: user.id, email: user.email, displayName: user.displayName },
      code,
      emailTransport,
      logger
    )
    if (!delivered) {
      await redis
        .set(
          redisKey,
          JSON.stringify({ ...record, otpHash: createDecoyOtpHash() }),
          "EX",
          PASSWORD_RESET_OTP_TTL_SECONDS
        )
        .catch(() => undefined)
    }
  } else {
    const decoyRecord: PendingPasswordResetRecord = {
      userId: null,
      email,
      displayName: null,
      otpHash: createDecoyOtpHash(),
      attempts: 0,
      resendCount: 0,
      lastSentAt: now,
    }
    await redis.set(
      redisKey,
      JSON.stringify(decoyRecord),
      "EX",
      PASSWORD_RESET_OTP_TTL_SECONDS
    )
  }

  return {
    ok: true as const,
    verificationToken,
    email,
    expiresInSeconds: PASSWORD_RESET_OTP_TTL_SECONDS,
    resendCooldownSeconds: PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
    message: FORGOT_PASSWORD_MESSAGE,
  }
}

export async function resendPasswordResetOtp(
  input: { verificationToken: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger
  const redisKey = buildPasswordResetOtpRedisKey(
    input.verificationToken.trim()
  )
  const record = parsePendingPasswordResetRecord(await redis.get(redisKey))
  if (!record) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification session expired. Start password reset again."
    )
  }

  const now = Date.now()
  const decision = evaluateOtpResend(record, now, {
    cooldownSeconds: PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
    maxResends: PASSWORD_RESET_OTP_MAX_RESENDS,
  })
  if (!decision.allowed) {
    if (decision.reason === "max_resends") {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        429,
        "Too many code requests. Start password reset again."
      )
    }
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      "Please wait before requesting another code."
    )
  }

  let nextOtpHash = createDecoyOtpHash()
  if (record.userId !== null && record.displayName !== null) {
    const code = generateSixDigitOtp()
    const delivered = await sendPasswordResetOtpEmail(
      {
        userId: record.userId,
        email: record.email,
        displayName: record.displayName,
      },
      code,
      emailTransport,
      logger
    )
    if (delivered) {
      nextOtpHash = sha256Hex(code)
    }
  }

  const updatedRecord: PendingPasswordResetRecord = {
    ...record,
    otpHash: nextOtpHash,
    attempts: 0,
    resendCount: record.resendCount + 1,
    lastSentAt: now,
  }

  await redis.set(
    redisKey,
    JSON.stringify(updatedRecord),
    "EX",
    PASSWORD_RESET_OTP_TTL_SECONDS
  )

  return {
    expiresInSeconds: PASSWORD_RESET_OTP_TTL_SECONDS,
    resendCooldownSeconds: PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
  }
}

export async function verifyPasswordResetOtp(input: {
  verificationToken: string
  code: string
}) {
  const redisKey = buildPasswordResetOtpRedisKey(
    input.verificationToken.trim()
  )
  const record = parsePendingPasswordResetRecord(await redis.get(redisKey))
  if (!record) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Verification code expired. Start password reset again."
    )
  }

  const matched =
    record.userId !== null && verifyOtpHash(input.code, record.otpHash)
  if (!matched || record.userId === null) {
    const attempt = evaluateOtpAttempt(
      record.attempts,
      PASSWORD_RESET_OTP_MAX_ATTEMPTS
    )
    if (attempt.exhausted) {
      await redis.del(redisKey)
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Too many incorrect attempts. Start password reset again."
      )
    }
    const remainingTtl = resolveOtpRemainingTtlSeconds(
      await redis.ttl(redisKey),
      PASSWORD_RESET_OTP_TTL_SECONDS
    )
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
      "Verification code expired. Start password reset again."
    )
  }

  const userId = record.userId
  const resetToken = randomBytes(32).toString("base64url")
  const tokenHash = sha256Hex(resetToken)
  const expiresAt = new Date(
    Date.now() + PASSWORD_RESET_TOKEN_TTL_SECONDS * 1000
  )

  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: sql`NOW()` })
      .where(
        and(
          eq(passwordResetTokens.userId, userId),
          isNull(passwordResetTokens.usedAt)
        )
      )
    await tx.insert(passwordResetTokens).values({
      userId,
      tokenHash,
      expiresAt,
    })
  })

  return {
    resetToken,
    email: record.email,
    expiresInSeconds: PASSWORD_RESET_TOKEN_TTL_SECONDS,
  }
}

async function sendPasswordChangedAlert(
  user: { id: string; email: string | null; displayName: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
): Promise<void> {
  if (!user.email) return
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  const logger = deps?.logger
  if (!emailTransport.isEmailConfigured()) {
    if (env.NODE_ENV !== "production") {
      logger?.info(
        { userId: user.id },
        "Email not configured; skipping password changed alert email in non-production"
      )
    }
    return
  }
  const changedAt = new Date()
  try {
    await emailTransport.sendEmail({
      to: user.email,
      subject: PASSWORD_CHANGED_EMAIL_SUBJECT,
      html: buildPasswordChangedEmailHtml(user.displayName, changedAt),
      text: buildPasswordChangedEmailText(user.displayName, changedAt),
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error"
    logger?.error(
      { userId: user.id, error: detail },
      "Failed to send password changed alert email"
    )
  }
}

/** Changes the password of the signed-in user and signs out their other sessions. */
export async function changePassword(
  auth: { userId: string; amr: AuthMethod[] },
  input: { currentPassword: string; newPassword: string },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
  const [existing] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1)
  if (!existing) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Session is invalid")
  }
  if (!existing.passwordHash) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "This account has no password yet. Create one first."
    )
  }
  // 400, not 401: the session is still good, only the typed password is wrong.
  if (!(await argon2.verify(existing.passwordHash, input.currentPassword))) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Current password is incorrect"
    )
  }
  if (input.newPassword === input.currentPassword) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Choose a password that is different from the current one"
    )
  }

  const passwordHash = await argon2.hash(input.newPassword)
  const [updated] = await db
    .update(users)
    .set({
      passwordHash,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: sql`NOW()`,
    })
    .where(
      and(
        eq(users.id, existing.id),
        eq(users.passwordHash, existing.passwordHash)
      )
    )
    .returning()
  if (!updated) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Your password was just changed somewhere else. Try again."
    )
  }

  invalidateUserAuthCache(updated.id)
  publishSessionRevoked(updated.id, updated.sessionVersion)
  await sendPasswordChangedAlert(updated, deps)
  return issueAccessForUser(updated, auth.amr)
}

export async function resetPassword(
  input: {
    token: string
    password: string
  },
  deps?: { emailTransport?: EmailTransport; logger?: AuthLogger }
) {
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
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        sessionVersion: users.sessionVersion,
      })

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

  await sendPasswordChangedAlert(resetResult, deps)

  return { ok: true as const }
}

async function issueAccessForUser(
  user: {
    id: string
    email: string | null
    displayName: string
    avatarUrl?: string | null
    passwordHash?: string | null
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    approvalStatus: UserApprovalStatus
    reviewNote?: string | null
    reviewedAt?: Date | null
    mfaEnabled: boolean
    sessionVersion: number
  },
  amr: AuthMethod[] = ["pwd"]
) {
  const [onboardingComplete, oauthRows] = await Promise.all([
    hasCompletedOnboarding(user.id),
    loadOAuthRows(user.id),
  ])
  const resolved = resolveUserProfileMedia(
    user.avatarUrl ?? null,
    oauthRows,
    resolveMediaUrlSync
  )
  void notifyStaffLoginSecurityAlerts({
    userId: user.id,
    displayName: user.displayName,
    email: user.email,
    method: amr.join("+"),
  })
  return issueAccess(user, amr, onboardingComplete, resolved)
}

function issueAccess(
  user: {
    id: string
    email: string | null
    displayName: string
    avatarUrl?: string | null
    passwordHash?: string | null
    platformRole: "user" | "platform_support" | "platform_admin" | "super_admin"
    approvalStatus: UserApprovalStatus
    reviewNote?: string | null
    reviewedAt?: Date | null
    mfaEnabled: boolean
    sessionVersion: number
  },
  amr: AuthMethod[] = ["pwd"],
  onboardingComplete = false,
  profileMedia?: ReturnType<typeof resolveUserProfileMedia>
) {
  const resolved =
    profileMedia ??
    resolveUserProfileMedia(user.avatarUrl ?? null, [], resolveMediaUrlSync)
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
      avatarUrl: resolved.avatarUrl,
      googleAvatarUrl: resolved.googleAvatarUrl,
      avatarSource: resolved.avatarSource,
      linkedProviders: resolved.linkedProviders,
      hasPassword: Boolean(user.passwordHash),
      platformRole: user.platformRole,
      approvalStatus: user.approvalStatus,
      reviewNote: user.reviewNote ?? null,
      reviewedAt: user.reviewedAt ? user.reviewedAt.toISOString() : null,
      mfaEnabled: user.mfaEnabled,
      onboardingComplete,
    },
  }
}
