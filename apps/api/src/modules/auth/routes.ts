import type { FastifyRequest } from "fastify"

import type { ZodApp } from "../../types.js"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  bindEmailResendBodySchema,
  bindEmailStartBodySchema,
  bindEmailVerifyBodySchema,
  facebookOAuthCallbackBodySchema,
  facebookOAuthStartBodySchema,
  forgotPasswordBodySchema,
  forgotPasswordResendBodySchema,
  forgotPasswordVerifyBodySchema,
  googleOAuthCallbackBodySchema,
  googleOAuthStartBodySchema,
  loginBodySchema,
  mfaConfirmBodySchema,
  mfaSetupBodySchema,
  mfaVerifyBodySchema,
  registerBodySchema,
  registerCompleteBodySchema,
  registerResendBodySchema,
  registerStartBodySchema,
  registerVerifyBodySchema,
  resetPasswordBodySchema,
  changePasswordBodySchema,
  setupPasswordBodySchema,
  slipBodySchema,
  telegramOAuthCallbackBodySchema,
  telegramOAuthStartBodySchema,
  updateProfileBodySchema,
} from "@hangbong/contracts"

import { env } from "../../env.js"
import type { EmailTransport } from "../../lib/email.js"
import { AppError } from "../../lib/errors.js"
import { resolveRequestGeoContext } from "../../lib/geo-policy.js"
import { normalizeCountryCode } from "../../lib/geo-policy-pure.js"
import { verifyJwt } from "../../lib/jwt.js"
import { redis } from "../../lib/redis.js"
import type { AuthActivityAlertInput } from "../../lib/security-alerts-pure.js"
import {
  assertTurnstileVerified,
  type TurnstileVerifier,
} from "../../lib/turnstile.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { emailSuperAdminMerchantReview } from "../admin/service.js"

import {
  type AuthActivityCallback,
  beginMfaSetup,
  completeEmailRegistration,
  completeFacebookOAuth,
  completeGoogleOAuth,
  completeTelegramOAuth,
  confirmMfa,
  getAuthProviders,
  getSessionUser,
  loginUser,
  registerUser,
  requestPasswordReset,
  resendBindEmailOtp,
  resendEmailRegistrationOtp,
  resendPasswordResetOtp,
  resetPassword,
  changePassword,
  setupInitialPassword,
  startBindEmail,
  startEmailRegistration,
  startFacebookOAuth,
  startGoogleOAuth,
  startTelegramOAuth,
  updateUserProfile,
  uploadUserAvatar,
  verifyBindEmailOtp,
  verifyEmailRegistrationOtp,
  verifyMfa,
  verifyPasswordResetOtp,
} from "./service.js"

const cookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.NODE_ENV === "production",
  path: "/",
  maxAge: 12 * 60 * 60,
}

function resolveHeaderCountryCode(
  headers: FastifyRequest["headers"]
): string | null {
  if (!env.TRUSTED_GEO_HEADER) return null
  const raw = headers[env.TRUSTED_GEO_HEADER]
  return normalizeCountryCode(Array.isArray(raw) ? raw[0] : raw)
}

function buildAuthActivityHandler(
  request: FastifyRequest,
  onAuthActivity: ((event: AuthActivityAlertInput) => void) | undefined,
  geoCountryCode?: string | null
): AuthActivityCallback | undefined {
  if (!onAuthActivity) return undefined
  const rawUa = request.headers["user-agent"]
  const userAgent = Array.isArray(rawUa) ? rawUa[0] : rawUa
  const fallbackCountry =
    geoCountryCode ?? resolveHeaderCountryCode(request.headers)
  return (record) => {
    onAuthActivity({
      ...record,
      countryCode: record.countryCode ?? fallbackCountry,
      ip: request.ip,
      userAgent: userAgent ?? null,
      requestId: request.id,
    })
  }
}

export async function registerAuthRoutes(
  app: ZodApp,
  options?: {
    emailTransport?: EmailTransport
    turnstileVerifier?: TurnstileVerifier
    onAuthActivity?: (event: AuthActivityAlertInput) => void
  }
): Promise<void> {
  app.post(
    "/api/v1/auth/register",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: registerBodySchema },
    },
    async (request, reply) => {
      if (env.NODE_ENV === "production") {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          403,
          "Email verification is required to register"
        )
      }
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const geoContext = await resolveRequestGeoContext(request)
      const session = await registerUser(request.body, {
        geoContext,
        logger: request.log,
        emailTransport: options?.emailTransport,
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity,
          geoContext.countryCode
        ),
      })
      reply.setCookie("hb_session", session.accessToken, cookie)
      return reply.code(201).send({ data: session })
    }
  )

  app.post(
    "/api/v1/auth/register/start",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: registerStartBodySchema },
    },
    async (request, reply) => {
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const geoContext = await resolveRequestGeoContext(request)
      const data = await startEmailRegistration(request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
        geoContext,
      })
      return reply.code(200).send({ data })
    }
  )

  app.post(
    "/api/v1/auth/register/resend",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: registerResendBodySchema },
    },
    async (request, reply) => {
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const data = await resendEmailRegistrationOtp(request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      })
      return reply.code(200).send({ data })
    }
  )

  app.post(
    "/api/v1/auth/register/verify",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: registerVerifyBodySchema },
    },
    async (request, reply) => {
      const data = await verifyEmailRegistrationOtp(request.body)
      return reply.code(200).send({ data })
    }
  )

  app.post(
    "/api/v1/auth/register/complete",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: registerCompleteBodySchema },
    },
    async (request, reply) => {
      const geoContext = await resolveRequestGeoContext(request)
      const session = await completeEmailRegistration(request.body, {
        geoContext,
        logger: request.log,
        emailTransport: options?.emailTransport,
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity,
          geoContext.countryCode
        ),
      })
      reply.setCookie("hb_session", session.accessToken, cookie)
      return reply.code(201).send({ data: session })
    }
  )

  app.get("/api/v1/auth/providers", async () => ({
    data: getAuthProviders(),
  }))

  app.post(
    "/api/v1/auth/google/start",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: googleOAuthStartBodySchema },
    },
    async (request) => {
      const data = await startGoogleOAuth(request.body)
      return { data }
    }
  )

  app.post(
    "/api/v1/auth/google/callback",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: googleOAuthCallbackBodySchema },
    },
    async (request, reply) => {
      const geoContext = await resolveRequestGeoContext(request)
      const result = await completeGoogleOAuth(request.body, {
        geoContext,
        logger: request.log,
        emailTransport: options?.emailTransport,
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity,
          geoContext.countryCode
        ),
      })
      if (!result.mfaRequired) {
        reply.setCookie("hb_session", result.accessToken, cookie)
      }
      return { data: result }
    }
  )

  app.post(
    "/api/v1/auth/telegram/start",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: telegramOAuthStartBodySchema },
    },
    async (request) => {
      const data = await startTelegramOAuth(request.body)
      return { data }
    }
  )

  app.post(
    "/api/v1/auth/telegram/callback",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: telegramOAuthCallbackBodySchema },
    },
    async (request, reply) => {
      const geoContext = await resolveRequestGeoContext(request)
      const result = await completeTelegramOAuth(request.body, {
        geoContext,
        logger: request.log,
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity,
          geoContext.countryCode
        ),
      })
      if (!result.mfaRequired) {
        reply.setCookie("hb_session", result.accessToken, cookie)
      }
      return { data: result }
    }
  )

  app.post(
    "/api/v1/auth/facebook/start",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: facebookOAuthStartBodySchema },
    },
    async (request) => {
      const data = await startFacebookOAuth(request.body)
      return { data }
    }
  )

  app.post(
    "/api/v1/auth/facebook/callback",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: facebookOAuthCallbackBodySchema },
    },
    async (request, reply) => {
      const geoContext = await resolveRequestGeoContext(request)
      const result = await completeFacebookOAuth(request.body, {
        geoContext,
        logger: request.log,
        emailTransport: options?.emailTransport,
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity,
          geoContext.countryCode
        ),
      })
      if (!result.mfaRequired) {
        reply.setCookie("hb_session", result.accessToken, cookie)
      }
      return { data: result }
    }
  )

  app.post(
    "/api/v1/auth/login",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: loginBodySchema },
    },
    async (request, reply) => {
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const result = await loginUser(request.body, {
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity
        ),
      })
      if (!result.mfaRequired) {
        reply.setCookie("hb_session", result.accessToken, cookie)
      }
      return { data: result }
    }
  )

  app.post(
    "/api/v1/auth/mfa/verify",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: mfaVerifyBodySchema },
    },
    async (request, reply) => {
      const session = await verifyMfa(request.body, {
        onAuthActivity: buildAuthActivityHandler(
          request,
          options?.onAuthActivity
        ),
      })
      reply.setCookie("hb_session", session.accessToken, cookie)
      return { data: session }
    }
  )

  app.post(
    "/api/v1/auth/mfa/setup",
    { preHandler: [requireUser], schema: { body: mfaSetupBodySchema } },
    async (request) => {
      const data = await beginMfaSetup(
        request.auth!.userId,
        request.body.password,
        request.body.currentCode
      )
      return { data }
    }
  )

  app.post(
    "/api/v1/auth/mfa/confirm",
    { preHandler: [requireUser], schema: { body: mfaConfirmBodySchema } },
    async (request, reply) => {
      const session = await confirmMfa(request.auth!.userId, request.body.code)
      reply.setCookie("hb_session", session.accessToken, cookie)
      return { data: session }
    }
  )

  app.post(
    "/api/v1/auth/forgot-password",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: forgotPasswordBodySchema },
    },
    async (request) => {
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const data = await requestPasswordReset(request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      })
      return { data }
    }
  )

  app.post(
    "/api/v1/auth/forgot-password/resend",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: forgotPasswordResendBodySchema },
    },
    async (request, reply) => {
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const data = await resendPasswordResetOtp(request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      })
      return reply.code(200).send({ data })
    }
  )

  app.post(
    "/api/v1/auth/forgot-password/verify",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: forgotPasswordVerifyBodySchema },
    },
    async (request, reply) => {
      const data = await verifyPasswordResetOtp(request.body)
      return reply.code(200).send({ data })
    }
  )

  app.post(
    "/api/v1/auth/reset-password",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: resetPasswordBodySchema },
    },
    async (request, reply) => {
      await assertTurnstileVerified(
        { token: request.body.turnstileToken },
        { verifier: options?.turnstileVerifier }
      )
      const data = await resetPassword(request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      })
      reply.clearCookie("hb_session", { path: "/" })
      return { data }
    }
  )

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const authHeader = request.headers.authorization
    const bearer =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length).trim()
        : null
    const token = bearer || request.cookies.hb_session || null
    if (token) {
      try {
        const claims = verifyJwt(token)
        if (claims.jti) {
          const remainingSeconds = Math.max(
            1,
            claims.exp - Math.floor(Date.now() / 1000)
          )
          await redis
            .set(`jwt:revoked:${claims.jti}`, "1", "EX", remainingSeconds)
            .catch(() => {})
        }
      } catch {
        // Invalid or already-expired token; still clear cookie below.
      }
    }
    reply.clearCookie("hb_session", { path: "/" })
    return { data: { ok: true } }
  })

  app.post(
    "/api/v1/auth/password/setup",
    {
      preHandler: [requireUser],
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: setupPasswordBodySchema },
    },
    async (request, reply) => {
      const session = await setupInitialPassword(
        request.auth!.userId,
        request.body
      )
      reply.setCookie("hb_session", session.accessToken, cookie)
      return { data: session }
    }
  )

  app.post(
    "/api/v1/auth/password/change",
    {
      preHandler: [requireUser],
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: { body: changePasswordBodySchema },
    },
    async (request, reply) => {
      const session = await changePassword(request.auth!, request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      })
      reply.setCookie("hb_session", session.accessToken, cookie)
      return { data: session }
    }
  )

  app.post(
    "/api/v1/auth/email/bind/start",
    {
      preHandler: [requireUser],
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: bindEmailStartBodySchema },
    },
    async (request) => ({
      data: await startBindEmail(request.auth!.userId, request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      }),
    })
  )

  app.post(
    "/api/v1/auth/email/bind/resend",
    {
      preHandler: [requireUser],
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: bindEmailResendBodySchema },
    },
    async (request) => ({
      data: await resendBindEmailOtp(request.auth!.userId, request.body, {
        emailTransport: options?.emailTransport,
        logger: request.log,
      }),
    })
  )

  app.post(
    "/api/v1/auth/email/bind/verify",
    {
      preHandler: [requireUser],
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: bindEmailVerifyBodySchema },
    },
    async (request, reply) => {
      const session = await verifyBindEmailOtp(
        request.auth!.userId,
        request.body
      )
      reply.setCookie("hb_session", session.accessToken, cookie)
      return { data: session }
    }
  )

  app.get(
    "/api/v1/auth/me",
    { preHandler: [requireUser] },
    async (request) => ({ data: await getSessionUser(request.auth!) })
  )

  app.patch(
    "/api/v1/auth/me",
    {
      preHandler: [requireUser],
      schema: { body: updateProfileBodySchema },
    },
    async (request) => ({
      data: await updateUserProfile(request.auth!, request.body),
    })
  )

  app.post(
    "/api/v1/auth/me/avatar",
    {
      preHandler: [requireUser],
      schema: { body: slipBodySchema },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const data = await uploadUserAvatar(request.auth!, request.body)
      return reply.code(201).send({ data })
    }
  )

  app.post(
    "/api/v1/auth/me/email-super-admin",
    { preHandler: [requireUser] },
    async (request) => {
      const actor = request.auth!
      return {
        data: await emailSuperAdminMerchantReview(
          {
            userId: actor.userId,
            actorUserId: actor.userId,
            requestId: request.id,
            cooldownSeconds: 300,
            requireNonApproved: true,
            requestedByLabel: "Merchant self-request (Pending Approval page)",
          },
          {
            emailTransport: options?.emailTransport,
            logger: request.log,
          }
        ),
      }
    }
  )
}
