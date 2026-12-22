"use server"

import { invitationBodySchema, memberPatchSchema } from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  ApiClientError,
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import {
  acceptedInvitationSchema,
  createdInvitationSchema,
  invitationSchema,
  memberSchema,
} from "@/lib/api/schemas"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function listMembers(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/members"), memberSchema.array(), call)
  )
}

export async function updateMember(
  storeId: string,
  memberId: string,
  input: z.input<typeof memberPatchSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = memberPatchSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/members/${requireUuid(memberId, "Member id")}`,
      memberSchema,
      { method: "PATCH", body: parsed.data, ...call }
    )
  })
}

export async function listInvitations(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/invitations"), invitationSchema.array(), call)
  )
}

export async function createInvitation(
  storeId: string,
  input: z.input<typeof invitationBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = invitationBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/invitations"),
      createdInvitationSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function resendInvitation(
  storeId: string,
  invitationId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/invitations/${requireUuid(invitationId, "Invitation id")}/resend`,
      createdInvitationSchema,
      { method: "POST", ...call }
    )
  )
}

export async function cancelInvitation(
  storeId: string,
  invitationId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/invitations/${requireUuid(invitationId, "Invitation id")}`,
      z.object({ id: z.uuid() }),
      { method: "DELETE", ...call }
    )
  )
}

export async function acceptInvitation(token: string, call?: ApiCall) {
  return settle(() => {
    const trimmed = token.trim()
    if (trimmed.length < 16) {
      throw new ApiClientError(
        400,
        "VALIDATION_ERROR",
        "Invitation token is too short."
      )
    }
    return apiData(
      `/api/v1/invitations/${encodeURIComponent(trimmed)}/accept`,
      acceptedInvitationSchema,
      { method: "POST", ...call }
    )
  })
}
