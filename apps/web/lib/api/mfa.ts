"use server"

import { mfaConfirmBodySchema, mfaSetupBodySchema } from "@hangbong/contracts"

import { apiData } from "@/lib/api/http"
import { invalidInput, settle } from "@/lib/api/result"
import { issuedAccessSchema, mfaSetupSchema } from "@/lib/api/schemas"
import { writeSession } from "@/lib/auth/dal"

export async function setupMfa(input: { password?: string }) {
  return settle(async () => {
    const parsed = mfaSetupBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData("/api/v1/auth/mfa/setup", mfaSetupSchema, {
      method: "POST",
      body: parsed.data,
    })
  })
}

export async function confirmMfaSetup(input: { code: string }) {
  return settle(async () => {
    const parsed = mfaConfirmBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const data = await apiData("/api/v1/auth/mfa/confirm", issuedAccessSchema, {
      method: "POST",
      body: parsed.data,
    })
    await writeSession(data.accessToken, data.user.displayName)
    return { mfaEnabled: true as const }
  })
}
