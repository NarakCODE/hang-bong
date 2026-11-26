"use server"

import { redirect } from "next/navigation"

import {
  loginBodySchema,
  mfaVerifyBodySchema,
  registerBodySchema,
} from "@hangbong/contracts"

import { landingPath, safeNextPath } from "@/lib/models/access"
import {
  apiBaseUrl,
  clearMfaChallengeToken,
  clearSession,
  loginWithPassword,
  readSessionToken,
  registerWithPassword,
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
