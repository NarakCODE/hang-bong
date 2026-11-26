"use server"

import { mfaConfirmBodySchema, mfaSetupBodySchema } from "@hangbong/contracts"
import type { z } from "zod"

import { apiData } from "@/lib/api/http"
import { invalidInput, settle } from "@/lib/api/result"
import { issuedAccessSchema, mfaSetupSchema } from "@/lib/api/schemas"
import { writeSession } from "@/lib/auth/dal"

export async function setupMfa(input: z.input<typeof mfaSetupBodySchema>) {
  return settle(async () => {
    const parsed = mfaSetupBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData("/api/v1/auth/mfa/setup", mfaSetupSchema, {
      method: "POST",
      body: parsed.data,
    })
  })
}

export async function confirmMfa(input: z.input<typeof mfaConfirmBodySchema>) {
  return settle(async () => {
    const parsed = mfaConfirmBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const session = await apiData(
      "/api/v1/auth/mfa/confirm",
      issuedAccessSchema,
      { method: "POST", body: parsed.data }
    )
    await writeSession(session.accessToken, session.user.displayName)
    return session.user
  })
}
