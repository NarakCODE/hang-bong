"use server"

import { redirect } from "next/navigation"

import {
  bindEmailResendBodySchema,
  bindEmailStartBodySchema,
  bindEmailVerifyBodySchema,
  forgotPasswordBodySchema,
  forgotPasswordVerifyBodySchema,
  loginBodySchema,
  mfaVerifyBodySchema,
  registerCompleteBodySchema,
  registerStartBodySchema,
  registerVerifyBodySchema,
  resetPasswordBodySchema,
  changePasswordBodySchema,
  setupPasswordBodySchema,
} from "@hangbong/contracts"

import {
  TURNSTILE_MISSING_MESSAGE,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import { resolvePostAuthDestination, safeNextPath } from "@/lib/models/access"
import {
  apiBaseUrl,
  changePassword,
  clearMfaChallengeToken,
  clearResetPasswordOtpCookie,
  clearSession,
  clearSignupOtpCookie,
  completeEmailSignup,
  confirmPasswordReset,
  loginWithPassword,
  readResetPasswordOtpCookie,
  readSessionToken,
  readSignupOtpCookie,
  requestPasswordReset,
  resendBindEmailOtp,
  resendEmailSignupOtp,
  resendPasswordResetOtp,
  setupInitialPassword,
  startBindEmail,
  startEmailSignup,
  verifyBindEmailOtp,
  verifyEmailSignupOtp,
  verifyMfaCode,
  verifyPasswordResetOtp,
  writeResetPasswordOtpCookie,
  writeSession,
  writeSignupOtpCookie,
} from "@/lib/auth/dal"

export type LoginFormState = {
  error?: string
  mfaRequired?: boolean
  challengeToken?: string
}

function readTurnstileToken(formData: FormData): string | undefined {
  const raw = formData.get("turnstileToken")
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export async function signInAction(
  _state: LoginFormState,
  formData: FormData
): Promise<LoginFormState> {
  const next = safeNextPath(formData.get("next"))
  const challengeToken = formData.get("challengeToken")
  if (typeof challengeToken === "string" && challengeToken.length > 0) {
    const parsed = mfaVerifyBodySchema.safeParse({
      challengeToken,
      code: formData.get("code"),
    })
    if (!parsed.success) {
      return {
        error: "Enter the 6-digit verification code.",
        mfaRequired: true,
        challengeToken,
      }
    }
    const result = await verifyMfaCode(
      parsed.data.challengeToken,
      parsed.data.code
    )
    if (!result.ok) {
      return {
        error: result.message,
        mfaRequired: true,
        challengeToken,
      }
    }
    await writeSession(
      result.result.accessToken,
      result.result.user.displayName
    )
    await clearMfaChallengeToken()
    redirect(
      resolvePostAuthDestination({
        platformRole: result.result.user.platformRole,
        mfaEnabled: result.result.user.mfaEnabled,
        amr: ["pwd", "otp"],
        onboardingComplete: result.result.user.onboardingComplete,
        nextPath: next,
      })
    )
  }

  const turnstileToken = readTurnstileToken(formData)
  const parsed = loginBodySchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    ...(turnstileToken ? { turnstileToken } : {}),
  })
  if (!parsed.success) {
    return { error: "Enter the email and password for this store." }
  }
  if (resolveTurnstileSiteKey() && !parsed.data.turnstileToken) {
    return { error: TURNSTILE_MISSING_MESSAGE }
  }
  const result = await loginWithPassword(
    parsed.data.email,
    parsed.data.password,
    parsed.data.turnstileToken
  )
  if (!result.ok) return { error: result.message }
  if (result.result.mfaRequired) {
    return {
      mfaRequired: true,
      challengeToken: result.result.challengeToken,
    }
  }
  await writeSession(result.result.accessToken, result.result.user.displayName)
  redirect(
    resolvePostAuthDestination({
      platformRole: result.result.user.platformRole,
      mfaEnabled: result.result.user.mfaEnabled,
      amr: ["pwd"],
      onboardingComplete: result.result.user.onboardingComplete,
      nextPath: next,
    })
  )
}

export type SignupFormState = {
  step?: "details" | "verify" | "password"
  error?: string
  notice?: string
  pendingEmail?: string
  resendCooldownSeconds?: number
  /** The email already has an account, so the form offers to sign in. */
  emailTaken?: boolean
  fieldErrors?: {
    displayName?: string
    email?: string
    code?: string
    password?: string
    confirmPassword?: string
  }
}

export type ResendSignupOtpResult =
  | { ok: true; resendCooldownSeconds: number; message: string }
  | { ok: false; message: string; expired?: boolean }

export async function signUpAction(
  _state: SignupFormState,
  formData: FormData
): Promise<SignupFormState> {
  const next = safeNextPath(formData.get("next"))
  const rawStep = formData.get("step")

  if (rawStep === "password") {
    const pending = await readSignupOtpCookie()
    if (!pending || pending.stage !== "password") {
      await clearSignupOtpCookie()
      return {
        step: "details",
        error: "Verification session expired. Create your account again.",
      }
    }

    const rawPassword = formData.get("password")
    const password = typeof rawPassword === "string" ? rawPassword : ""
    const rawConfirm = formData.get("confirmPassword")
    const confirmPassword = typeof rawConfirm === "string" ? rawConfirm : ""

    const rawDisplayName = formData.get("displayName")
    const displayName =
      typeof rawDisplayName === "string" ? rawDisplayName.trim() : ""

    const parsed = registerCompleteBodySchema.safeParse({
      completionToken: pending.token,
      displayName,
      password,
    })

    if (!parsed.success) {
      const tokenIssue = parsed.error.issues.some(
        (issue) => issue.path[0] === "completionToken"
      )
      if (tokenIssue) {
        await clearSignupOtpCookie()
        return {
          step: "details",
          error: "Verification session expired. Create your account again.",
        }
      }
      const fieldErrors: NonNullable<SignupFormState["fieldErrors"]> = {}
      if (
        parsed.error.issues.some((issue) => issue.path[0] === "displayName")
      ) {
        fieldErrors.displayName = displayName
          ? "Full name must be 80 characters or fewer."
          : "Enter your full name."
      }
      if (parsed.error.issues.some((issue) => issue.path[0] === "password")) {
        fieldErrors.password =
          password.length < 10
            ? "Password must be at least 10 characters."
            : "Password must be 200 characters or fewer."
      }
      if (password !== confirmPassword) {
        fieldErrors.confirmPassword = "Passwords do not match."
      }
      return {
        step: "password",
        pendingEmail: pending.email,
        fieldErrors,
      }
    }

    if (password !== confirmPassword) {
      return {
        step: "password",
        pendingEmail: pending.email,
        fieldErrors: {
          confirmPassword: "Passwords do not match.",
        },
      }
    }

    const result = await completeEmailSignup(parsed.data)
    if (!result.ok) {
      const shouldRestart =
        result.status === 409 ||
        /expired|start signup again/i.test(result.message)
      if (shouldRestart) {
        await clearSignupOtpCookie()
        return {
          step: "details",
          error: result.message,
        }
      }
      return {
        step: "password",
        pendingEmail: pending.email,
        error: result.message,
      }
    }

    await clearSignupOtpCookie()
    await writeSession(
      result.result.accessToken,
      result.result.user.displayName
    )
    redirect(
      resolvePostAuthDestination({
        platformRole: result.result.user.platformRole,
        mfaEnabled: result.result.user.mfaEnabled,
        amr: ["pwd"],
        onboardingComplete: result.result.user.onboardingComplete,
        nextPath: next,
      })
    )
  }

  if (rawStep === "verify") {
    const pending = await readSignupOtpCookie()
    if (!pending || pending.stage !== "verify") {
      await clearSignupOtpCookie()
      return {
        step: "details",
        error: "Verification session expired. Create your account again.",
      }
    }

    const rawCode = formData.get("code")
    const code = typeof rawCode === "string" ? rawCode.trim() : ""
    const parsed = registerVerifyBodySchema.safeParse({
      verificationToken: pending.token,
      code,
    })

    if (!parsed.success) {
      const tokenIssue = parsed.error.issues.some(
        (issue) => issue.path[0] === "verificationToken"
      )
      if (tokenIssue) {
        await clearSignupOtpCookie()
        return {
          step: "details",
          error: "Verification session expired. Create your account again.",
        }
      }
      return {
        step: "verify",
        pendingEmail: pending.email,
        fieldErrors: {
          code: "Enter the 6-digit verification code.",
        },
      }
    }

    const result = await verifyEmailSignupOtp(parsed.data)
    if (!result.ok) {
      const shouldRestart =
        result.status === 409 ||
        /expired|too many|start signup again/i.test(result.message)
      if (shouldRestart) {
        await clearSignupOtpCookie()
        return {
          step: "details",
          error: result.message,
        }
      }
      return {
        step: "verify",
        pendingEmail: pending.email,
        error: result.message,
      }
    }

    await writeSignupOtpCookie(
      result.result.completionToken,
      result.result.email,
      {
        stage: "password",
        maxAge: result.result.expiresInSeconds,
      }
    )

    return {
      step: "password",
      pendingEmail: result.result.email,
      notice: "Email verified. Add your name and a password to finish.",
    }
  }

  const rawEmail = formData.get("email")
  const turnstileToken = readTurnstileToken(formData)

  const parsed = registerStartBodySchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail.trim() : "",
    ...(turnstileToken ? { turnstileToken } : {}),
  })

  if (!parsed.success) {
    return {
      step: "details",
      fieldErrors: { email: "Enter a valid work email address." },
    }
  }

  if (resolveTurnstileSiteKey() && !parsed.data.turnstileToken) {
    return { step: "details", error: TURNSTILE_MISSING_MESSAGE }
  }

  const result = await startEmailSignup(parsed.data)
  if (!result.ok) {
    if (result.status === 409) {
      return {
        step: "details",
        emailTaken: true,
        fieldErrors: { email: "This email already has an account." },
      }
    }
    return { step: "details", error: result.message }
  }

  await writeSignupOtpCookie(
    result.result.verificationToken,
    result.result.email,
    { stage: "verify", maxAge: result.result.expiresInSeconds }
  )

  return {
    step: "verify",
    pendingEmail: result.result.email,
    resendCooldownSeconds: result.result.resendCooldownSeconds,
  }
}

export async function resendSignupOtpAction(input?: {
  turnstileToken?: string
}): Promise<ResendSignupOtpResult> {
  const pending = await readSignupOtpCookie()
  if (!pending || pending.stage !== "verify") {
    return {
      ok: false,
      message: "Verification session expired. Create your account again.",
      expired: true,
    }
  }

  const turnstileToken = input?.turnstileToken?.trim()
  if (resolveTurnstileSiteKey() && !turnstileToken) {
    return { ok: false, message: TURNSTILE_MISSING_MESSAGE }
  }
  const result = await resendEmailSignupOtp({
    verificationToken: pending.token,
    ...(turnstileToken ? { turnstileToken } : {}),
  })
  if (!result.ok) {
    const expired =
      result.status === 400 ||
      /expired|start signup again/i.test(result.message)
    if (expired) {
      await clearSignupOtpCookie()
    }
    return {
      ok: false,
      message: result.message,
      ...(expired ? { expired: true } : {}),
    }
  }

  await writeSignupOtpCookie(pending.token, pending.email, {
    stage: "verify",
    maxAge: result.result.expiresInSeconds,
  })
  return {
    ok: true,
    resendCooldownSeconds: result.result.resendCooldownSeconds,
    message: `A new 6-digit code was sent to ${pending.email}.`,
  }
}

export async function cancelSignupOtpAction(): Promise<{ ok: true }> {
  await clearSignupOtpCookie()
  return { ok: true }
}

export async function logoutAction() {
  const token = await readSessionToken()
  if (token) {
    await fetch(`${apiBaseUrl()}/api/v1/auth/logout`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
    }).catch(() => undefined)
  }
  await clearSession()
  redirect("/login")
}

export type ForgotPasswordFormState = {
  step?: "request" | "verify" | "password" | "success"
  error?: string
  notice?: string
  pendingEmail?: string
  resendCooldownSeconds?: number
  fieldErrors?: {
    email?: string
    code?: string
    password?: string
    confirmPassword?: string
  }
}

export type ResendPasswordResetOtpResult =
  | { ok: true; resendCooldownSeconds: number; message: string }
  | { ok: false; message: string; expired?: boolean }

const RESET_SESSION_EXPIRED_MESSAGE =
  "Password reset session expired. Request a new reset code."

export async function forgotPasswordAction(
  _state: ForgotPasswordFormState,
  formData: FormData
): Promise<ForgotPasswordFormState> {
  const rawStep = formData.get("step")

  if (rawStep === "password") {
    const pending = await readResetPasswordOtpCookie()
    if (!pending || pending.stage !== "password") {
      await clearResetPasswordOtpCookie()
      return {
        step: "request",
        error: RESET_SESSION_EXPIRED_MESSAGE,
      }
    }

    const rawPassword = formData.get("password")
    const password = typeof rawPassword === "string" ? rawPassword : ""
    const rawConfirm = formData.get("confirmPassword")
    const confirmPassword = typeof rawConfirm === "string" ? rawConfirm : ""
    const turnstileToken = readTurnstileToken(formData)

    const parsed = resetPasswordBodySchema.safeParse({
      token: pending.token,
      password,
      ...(turnstileToken ? { turnstileToken } : {}),
    })

    if (!parsed.success) {
      const tokenIssue = parsed.error.issues.some(
        (issue) => issue.path[0] === "token"
      )
      if (tokenIssue) {
        await clearResetPasswordOtpCookie()
        return {
          step: "request",
          error: RESET_SESSION_EXPIRED_MESSAGE,
        }
      }
      const passwordMessage =
        password.length < 10
          ? "Password must be at least 10 characters."
          : "Password must be 200 characters or fewer."
      const fieldErrors: NonNullable<ForgotPasswordFormState["fieldErrors"]> = {
        password: passwordMessage,
      }
      if (password !== confirmPassword) {
        fieldErrors.confirmPassword = "Passwords do not match."
      }
      return {
        step: "password",
        pendingEmail: pending.email,
        fieldErrors,
      }
    }

    if (password !== confirmPassword) {
      return {
        step: "password",
        pendingEmail: pending.email,
        fieldErrors: {
          confirmPassword: "Passwords do not match.",
        },
      }
    }

    if (resolveTurnstileSiteKey() && !parsed.data.turnstileToken) {
      return {
        step: "password",
        pendingEmail: pending.email,
        error: TURNSTILE_MISSING_MESSAGE,
      }
    }

    const result = await confirmPasswordReset({
      token: parsed.data.token,
      password: parsed.data.password,
      ...(parsed.data.turnstileToken
        ? { turnstileToken: parsed.data.turnstileToken }
        : {}),
    })
    if (!result.ok) {
      const shouldRestart =
        result.status === 400 ||
        /expired|invalid|start password reset again/i.test(result.message)
      if (shouldRestart) {
        await clearResetPasswordOtpCookie()
        return {
          step: "request",
          error: result.message,
        }
      }
      return {
        step: "password",
        pendingEmail: pending.email,
        error: result.message,
      }
    }

    await clearResetPasswordOtpCookie()
    await clearSession()
    await clearMfaChallengeToken()
    return {
      step: "success",
      pendingEmail: pending.email,
    }
  }

  if (rawStep === "verify") {
    const pending = await readResetPasswordOtpCookie()
    if (!pending || pending.stage !== "verify") {
      await clearResetPasswordOtpCookie()
      return {
        step: "request",
        error: RESET_SESSION_EXPIRED_MESSAGE,
      }
    }

    const rawCode = formData.get("code")
    const code = typeof rawCode === "string" ? rawCode.trim() : ""
    const parsed = forgotPasswordVerifyBodySchema.safeParse({
      verificationToken: pending.token,
      code,
    })

    if (!parsed.success) {
      const tokenIssue = parsed.error.issues.some(
        (issue) => issue.path[0] === "verificationToken"
      )
      if (tokenIssue) {
        await clearResetPasswordOtpCookie()
        return {
          step: "request",
          error: RESET_SESSION_EXPIRED_MESSAGE,
        }
      }
      return {
        step: "verify",
        pendingEmail: pending.email,
        fieldErrors: {
          code: "Enter the 6-digit verification code.",
        },
      }
    }

    const result = await verifyPasswordResetOtp(parsed.data)
    if (!result.ok) {
      const shouldRestart =
        result.status === 409 ||
        /expired|too many|start password reset again/i.test(result.message)
      if (shouldRestart) {
        await clearResetPasswordOtpCookie()
        return {
          step: "request",
          error: result.message,
        }
      }
      return {
        step: "verify",
        pendingEmail: pending.email,
        error: result.message,
      }
    }

    await writeResetPasswordOtpCookie(
      result.result.resetToken,
      result.result.email,
      {
        stage: "password",
        maxAge: result.result.expiresInSeconds,
      }
    )

    return {
      step: "password",
      pendingEmail: result.result.email,
      notice: "Code verified. Create a new password for your account.",
    }
  }

  const rawEmail = formData.get("email")
  const email = typeof rawEmail === "string" ? rawEmail.trim() : ""
  const turnstileToken = readTurnstileToken(formData)
  const parsed = forgotPasswordBodySchema.safeParse({
    email,
    ...(turnstileToken ? { turnstileToken } : {}),
  })
  if (!parsed.success) {
    const message = "Enter a valid work email address."
    return {
      step: "request",
      error: message,
      fieldErrors: { email: message },
    }
  }
  if (resolveTurnstileSiteKey() && !parsed.data.turnstileToken) {
    return {
      step: "request",
      error: TURNSTILE_MISSING_MESSAGE,
    }
  }
  const result = await requestPasswordReset(
    parsed.data.email,
    parsed.data.turnstileToken
  )
  if (!result.ok) {
    return {
      step: "request",
      error: result.message,
    }
  }

  await writeResetPasswordOtpCookie(
    result.result.verificationToken,
    result.result.email,
    {
      stage: "verify",
      maxAge: result.result.expiresInSeconds,
    }
  )

  return {
    step: "verify",
    pendingEmail: result.result.email,
    resendCooldownSeconds: result.result.resendCooldownSeconds,
    notice: result.result.message,
  }
}

export async function resendPasswordResetOtpAction(input?: {
  turnstileToken?: string
}): Promise<ResendPasswordResetOtpResult> {
  const pending = await readResetPasswordOtpCookie()
  if (!pending || pending.stage !== "verify") {
    return {
      ok: false,
      message: RESET_SESSION_EXPIRED_MESSAGE,
      expired: true,
    }
  }

  const turnstileToken = input?.turnstileToken?.trim()
  if (resolveTurnstileSiteKey() && !turnstileToken) {
    return { ok: false, message: TURNSTILE_MISSING_MESSAGE }
  }
  const result = await resendPasswordResetOtp({
    verificationToken: pending.token,
    ...(turnstileToken ? { turnstileToken } : {}),
  })
  if (!result.ok) {
    const expired =
      result.status === 400 ||
      result.status === 409 ||
      /expired|start password reset again/i.test(result.message)
    if (expired) {
      await clearResetPasswordOtpCookie()
    }
    return {
      ok: false,
      message: result.message,
      ...(expired ? { expired: true } : {}),
    }
  }

  await writeResetPasswordOtpCookie(pending.token, pending.email, {
    stage: "verify",
    maxAge: result.result.expiresInSeconds,
  })
  return {
    ok: true,
    resendCooldownSeconds: result.result.resendCooldownSeconds,
    message: `A new 6-digit code was sent to ${pending.email}.`,
  }
}

export async function cancelPasswordResetOtpAction(): Promise<{ ok: true }> {
  await clearResetPasswordOtpCookie()
  return { ok: true }
}

export type ResetPasswordFormState = {
  succeeded?: boolean
  error?: string
  tokenInvalid?: boolean
  fieldErrors?: {
    password?: string
    confirmPassword?: string
  }
}

export async function resetPasswordAction(
  _state: ResetPasswordFormState,
  formData: FormData
): Promise<ResetPasswordFormState> {
  const rawToken = formData.get("token")
  const token = typeof rawToken === "string" ? rawToken.trim() : ""
  const rawPassword = formData.get("password")
  const password = typeof rawPassword === "string" ? rawPassword : ""
  const rawConfirm = formData.get("confirmPassword")
  const confirmPassword = typeof rawConfirm === "string" ? rawConfirm : ""
  const turnstileToken = readTurnstileToken(formData)

  const parsed = resetPasswordBodySchema.safeParse({
    token,
    password,
    ...(turnstileToken ? { turnstileToken } : {}),
  })
  if (!parsed.success) {
    const tokenIssue = parsed.error.issues.some(
      (issue) => issue.path[0] === "token"
    )
    if (tokenIssue) {
      return {
        error: "Password reset link is invalid or has expired.",
        tokenInvalid: true,
      }
    }
    const passwordMessage =
      password.length < 10
        ? "Password must be at least 10 characters."
        : "Password must be 200 characters or fewer."
    const fieldErrors: NonNullable<ResetPasswordFormState["fieldErrors"]> = {
      password: passwordMessage,
    }
    if (password !== confirmPassword) {
      fieldErrors.confirmPassword = "Passwords do not match."
    }
    return {
      error: passwordMessage,
      fieldErrors,
    }
  }

  if (password !== confirmPassword) {
    const mismatchMessage = "Passwords do not match."
    return {
      error: mismatchMessage,
      fieldErrors: { confirmPassword: mismatchMessage },
    }
  }

  if (resolveTurnstileSiteKey() && !parsed.data.turnstileToken) {
    return { error: TURNSTILE_MISSING_MESSAGE }
  }

  const result = await confirmPasswordReset({
    token: parsed.data.token,
    password: parsed.data.password,
    ...(parsed.data.turnstileToken
      ? { turnstileToken: parsed.data.turnstileToken }
      : {}),
  })
  if (!result.ok) {
    return {
      error: result.message,
      tokenInvalid: result.status === 400,
    }
  }

  await clearSession()
  await clearMfaChallengeToken()
  return { succeeded: true }
}

export async function setupInitialPasswordAction(input: {
  password: string
}): Promise<
  { ok: true; hasPassword: boolean } | { ok: false; message: string }
> {
  const token = await readSessionToken()
  if (!token) {
    return { ok: false, message: "Session expired. Sign in again." }
  }
  const parsed = setupPasswordBodySchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      message:
        input.password.length > 200
          ? "Password must be 200 characters or fewer."
          : "Password must be at least 10 characters.",
    }
  }
  const res = await setupInitialPassword(token, parsed.data.password)
  if (!res.ok) {
    return { ok: false, message: res.message }
  }
  await writeSession(res.result.accessToken, res.result.user.displayName)
  return { ok: true, hasPassword: true }
}

export async function changePasswordAction(input: {
  currentPassword: string
  newPassword: string
}): Promise<
  | { ok: true }
  | { ok: false; field?: "currentPassword" | "newPassword"; message: string }
> {
  const token = await readSessionToken()
  if (!token) {
    return { ok: false, message: "Session expired. Sign in again." }
  }
  const parsed = changePasswordBodySchema.safeParse(input)
  if (!parsed.success) {
    if (parsed.error.issues.some((i) => i.path[0] === "currentPassword")) {
      return {
        ok: false,
        field: "currentPassword",
        message: "Enter your current password.",
      }
    }
    return {
      ok: false,
      field: "newPassword",
      message:
        input.newPassword.length > 200
          ? "Password must be 200 characters or fewer."
          : "Password must be at least 10 characters.",
    }
  }
  const res = await changePassword(token, parsed.data)
  if (!res.ok) {
    const field = /current password is incorrect/i.test(res.message)
      ? "currentPassword"
      : /different from the current/i.test(res.message)
        ? "newPassword"
        : undefined
    return { ok: false, field, message: res.message }
  }
  await writeSession(res.result.accessToken, res.result.user.displayName)
  return { ok: true }
}

export async function startBindEmailAction(input: { email: string }): Promise<
  | {
      ok: true
      verificationToken: string
      email: string
      resendCooldownSeconds: number
    }
  | { ok: false; message: string }
> {
  const token = await readSessionToken()
  if (!token) {
    return { ok: false, message: "Session expired. Sign in again." }
  }
  const parsed = bindEmailStartBodySchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: "Enter a valid email address." }
  }
  const res = await startBindEmail(token, parsed.data.email)
  if (!res.ok) {
    return { ok: false, message: res.message }
  }
  return {
    ok: true,
    verificationToken: res.result.verificationToken,
    email: res.result.email,
    resendCooldownSeconds: res.result.resendCooldownSeconds,
  }
}

export async function resendBindEmailAction(input: {
  verificationToken: string
}): Promise<
  { ok: true; resendCooldownSeconds: number } | { ok: false; message: string }
> {
  const token = await readSessionToken()
  if (!token) {
    return { ok: false, message: "Session expired. Sign in again." }
  }
  const parsed = bindEmailResendBodySchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: "Verification session expired." }
  }
  const res = await resendBindEmailOtp(token, parsed.data.verificationToken)
  if (!res.ok) {
    return { ok: false, message: res.message }
  }
  return { ok: true, resendCooldownSeconds: res.result.resendCooldownSeconds }
}

export async function verifyBindEmailAction(input: {
  verificationToken: string
  code: string
}): Promise<
  { ok: true; email: string | null } | { ok: false; message: string }
> {
  const token = await readSessionToken()
  if (!token) {
    return { ok: false, message: "Session expired. Sign in again." }
  }
  const parsed = bindEmailVerifyBodySchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: "Enter the 6-digit verification code." }
  }
  const res = await verifyBindEmailOtp(
    token,
    parsed.data.verificationToken,
    parsed.data.code
  )
  if (!res.ok) {
    return { ok: false, message: res.message }
  }
  await writeSession(res.result.accessToken, res.result.user.displayName)
  return { ok: true, email: res.result.user.email }
}
