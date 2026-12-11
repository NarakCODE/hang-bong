"use server"

import {
  createCustomerLabelBodySchema,
  customerDetailDtoSchema,
  customerLabelDtoSchema,
  updateCustomerBodySchema,
  updateCustomerLabelBodySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import { deletedRecordSchema } from "@/lib/api/schemas"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function updateStoreCustomer(
  storeId: string,
  customerId: string,
  input: z.input<typeof updateCustomerBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = updateCustomerBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/customers/${requireUuid(customerId, "Customer id")}`,
      customerDetailDtoSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function createCustomerLabel(
  storeId: string,
  input: z.input<typeof createCustomerLabelBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createCustomerLabelBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/customer-labels"), customerLabelDtoSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function updateCustomerLabel(
  storeId: string,
  labelId: string,
  input: z.input<typeof updateCustomerLabelBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = updateCustomerLabelBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/customer-labels/${requireUuid(labelId, "Label id")}`,
      customerLabelDtoSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function deleteCustomerLabel(
  storeId: string,
  labelId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/customer-labels/${requireUuid(labelId, "Label id")}`,
      deletedRecordSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  )
}
