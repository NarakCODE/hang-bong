"use server"

import {
  customerDetailDtoSchema,
  updateCustomerBodySchema,
} from "@hangbong/contracts"
import type { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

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
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/customers/${requireUuid(customerId, "Customer id")}`,
      customerDetailDtoSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}
