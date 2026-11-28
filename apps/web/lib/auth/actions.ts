"use server"

import { redirect } from "next/navigation"

import {
  forgotPasswordBodySchema,
  loginBodySchema,
  mfaVerifyBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
} from "@hangbong/contracts"

import { landingPath, safeNextPath } from "@/lib/models/access"
import {
  apiBaseUrl,
  clearMfaChallengeToken,
  clearSession,
  confirmPasswordReset,
  loginWithPassword,
  readSessionToken,
  registerWithPassword,
  requestPasswordReset,
  verifyMfaCode,
  writeSession,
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
      next ?? landingPath(result.result.user.platformRole, ["pwd", "otp"])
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
  redirect(next ?? landingPath(result.result.user.platformRole, ["pwd"]))
}

export async function registerAccountAction(input: {
  email: string
  password: string
  displayName: string
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = registerBodySchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Enter a valid name, email, and password (at least 10 characters).",
    }
  }
  const result = await registerWithPassword(parsed.data)
  if (!result.ok) return { ok: false, message: result.message }
  await writeSession(
    result.result.accessToken,
    result.result.user.displayName
  )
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
  submitted?: boolean
  email?: string
  message?: string
  error?: string
  fieldErrors?: {
    email?: string
  }
}

export async function forgotPasswordAction(
  _state: ForgotPasswordFormState,
  formData: FormData
): Promise<ForgotPasswordFormState> {
  const rawEmail = formData.get("email")
  const email = typeof rawEmail === "string" ? rawEmail.trim() : ""
  const parsed = forgotPasswordBodySchema.safeParse({ email })
  if (!parsed.success) {
    const message = "Enter a valid work email address."
    return {
      error: message,
      fieldErrors: { email: message },
    }
  }
  const result = await requestPasswordReset(parsed.data.email)
  if (!result.ok) {
    return { error: result.message }
  }
  return {
    submitted: true,
    email: parsed.data.email,
    message: result.message,
  }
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
