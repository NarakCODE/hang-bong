"use server"

import {
  createPlannedPostBodySchema,
  plannedPostSchema,
  recordPostedBodySchema,
  updatePlannedPostBodySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

function postsPath(storeId: string, postId?: string): string {
  const base = `/api/v1/stores/${requireUuid(storeId, "Store id")}/planned-posts`
  return postId ? `${base}/${requireUuid(postId, "Post id")}` : base
}

export async function createPlannedPost(
  storeId: string,
  input: z.input<typeof createPlannedPostBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = createPlannedPostBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(postsPath(storeId), plannedPostSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

/** Records a post that the seller put up by hand on another network. */
export async function recordPostedPost(
  storeId: string,
  input: z.input<typeof recordPostedBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = recordPostedBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/posted-posts`,
      plannedPostSchema,
      { method: "POST", body: parsed.data, ...call }
    )
  })
}

export async function updatePlannedPost(
  storeId: string,
  postId: string,
  input: z.input<typeof updatePlannedPostBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = updatePlannedPostBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(postsPath(storeId, postId), plannedPostSchema, {
      method: "PUT",
      body: parsed.data,
      ...call,
    })
  })
}

export async function markPlannedPostPosted(
  storeId: string,
  postId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(`${postsPath(storeId, postId)}/posted`, plannedPostSchema, {
      method: "POST",
      ...call,
    })
  )
}

export async function deletePlannedPost(
  storeId: string,
  postId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(postsPath(storeId, postId), z.object({ deleted: z.boolean() }), {
      method: "DELETE",
      ...call,
    })
  )
}
