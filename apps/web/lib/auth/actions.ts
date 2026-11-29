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

export type SignupFormState = {
  error?: string
  fieldErrors?: {
    displayName?: string
    email?: string
    password?: string
  }
}

export async function signUpAction(
  _state: SignupFormState,
  formData: FormData
): Promise<SignupFormState> {
  const next = safeNextPath(formData.get("next"))
  const rawDisplayName = formData.get("displayName")
  const rawEmail = formData.get("email")
  const rawPassword = formData.get("password")

  const parsed = registerBodySchema.safeParse({
    displayName: typeof rawDisplayName === "string" ? rawDisplayName : "",
    email: typeof rawEmail === "string" ? rawEmail.trim() : "",
    password: typeof rawPassword === "string" ? rawPassword : "",
  })

  if (!parsed.success) {
    const fieldErrors: NonNullable<SignupFormState["fieldErrors"]> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0]
      if (field === "displayName" && !fieldErrors.displayName) {
        fieldErrors.displayName = "Enter your full name."
      } else if (field === "email" && !fieldErrors.email) {
        fieldErrors.email = "Enter a valid work email address."
      } else if (field === "password" && !fieldErrors.password) {
        fieldErrors.password = "Password must be at least 10 characters."
      }
    }
    return { fieldErrors }
  }

  const result = await registerWithPassword(parsed.data)
  if (!result.ok) {
    return { error: result.message }
  }

  await writeSession(
    result.result.accessToken,
    result.result.user.displayName
  )
  redirect(next ?? "/onboarding")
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
