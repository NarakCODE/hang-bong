"use server"

import { slipBodySchema, updateProfileBodySchema } from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import { invalidInput, settle, type ApiCall } from "@/lib/api/result"
import { updateProfileCookie } from "@/lib/auth/dal"
import { meSchema, meToSessionUser } from "@/lib/models/session"

const uploadedAvatarSchema = z.object({
  url: z.string().min(1),
  profile: meSchema,
})

export async function updateMyProfile(
  input: z.input<typeof updateProfileBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = updateProfileBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const data = await apiData("/api/v1/auth/me", meSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
    const user = meToSessionUser(data)
    if (parsed.data.displayName !== undefined) {
      await updateProfileCookie(user.displayName)
    }
    return user
  })
}

export async function uploadMyAvatar(
  input: z.input<typeof slipBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = slipBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const data = await apiData("/api/v1/auth/me/avatar", uploadedAvatarSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
    return {
      url: data.url,
      user: meToSessionUser(data.profile),
    }
  })
}
