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
  setupPasswordBodySchema,
} from "@hangbong/contracts"

import { resolvePostAuthDestination, safeNextPath } from "@/lib/models/access"
import {
  apiBaseUrl,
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

  const parsed = loginBodySchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })
  if (!parsed.success) {
    return { error: "Enter the email and password for this store." }
  }
  const result = await loginWithPassword(
    parsed.data.email,
    parsed.data.password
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

    const parsed = registerCompleteBodySchema.safeParse({
      completionToken: pending.token,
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
      const passwordMessage =
        password.length < 10
          ? "Password must be at least 10 characters."
          : "Password must be 200 characters or fewer."
      const fieldErrors: NonNullable<SignupFormState["fieldErrors"]> = {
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
      notice: "Email verified. Create a password to finish setting up your account.",
    }
  }

  const rawDisplayName = formData.get("displayName")
  const rawEmail = formData.get("email")

  const parsed = registerStartBodySchema.safeParse({
    displayName: typeof rawDisplayName === "string" ? rawDisplayName : "",
    email: typeof rawEmail === "string" ? rawEmail.trim() : "",
  })

  if (!parsed.success) {
    const fieldErrors: NonNullable<SignupFormState["fieldErrors"]> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0]
      if (field === "displayName" && !fieldErrors.displayName) {
        fieldErrors.displayName = "Enter your full name."
      } else if (field === "email" && !fieldErrors.email) {
        fieldErrors.email = "Enter a valid work email address."
      }
    }
    return { step: "details", fieldErrors }
  }

  const result = await startEmailSignup(parsed.data)
  if (!result.ok) {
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

export async function resendSignupOtpAction(): Promise<ResendSignupOtpResult> {
  const pending = await readSignupOtpCookie()
  if (!pending || pending.stage !== "verify") {
    return {
      ok: false,
      message: "Verification session expired. Create your account again.",
      expired: true,
    }
  }

  const result = await resendEmailSignupOtp({
    verificationToken: pending.token,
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

    const parsed = resetPasswordBodySchema.safeParse({
      token: pending.token,
      password,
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

    const result = await confirmPasswordReset({
      token: parsed.data.token,
      password: parsed.data.password,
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
  const parsed = forgotPasswordBodySchema.safeParse({ email })
  if (!parsed.success) {
    const message = "Enter a valid work email address."
    return {
      step: "request",
      error: message,
      fieldErrors: { email: message },
    }
  }
  const result = await requestPasswordReset(parsed.data.email)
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

export async function resendPasswordResetOtpAction(): Promise<ResendPasswordResetOtpResult> {
  const pending = await readResetPasswordOtpCookie()
  if (!pending || pending.stage !== "verify") {
    return {
      ok: false,
      message: RESET_SESSION_EXPIRED_MESSAGE,
      expired: true,
    }
  }

  const result = await resendPasswordResetOtp({
    verificationToken: pending.token,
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

  const parsed = resetPasswordBodySchema.safeParse({ token, password })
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

  const result = await confirmPasswordReset({
    token: parsed.data.token,
    password: parsed.data.password,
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
  | { ok: true; hasPassword: boolean }
  | { ok: false; message: string }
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

export async function startBindEmailAction(input: {
  email: string
}): Promise<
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
  | { ok: true; resendCooldownSeconds: number }
  | { ok: false; message: string }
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
}): Promise<{ ok: true; email: string | null } | { ok: false; message: string }> {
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
