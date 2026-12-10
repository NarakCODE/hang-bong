import { z } from "zod"

import {
  customerListQuerySchema,
  updateCustomerBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  getStoreCustomerDetail,
  listStoreCustomers,
  updateStoreCustomer,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const customerParams = z.object({ storeId: z.uuid(), customerId: z.uuid() })

export async function registerCustomerRoutes(app: ZodApp): Promise<void> {
  const view = [
    requireUser,
    requireStoreAccess("customers:view", { isWrite: false }),
  ]
  const edit = [
    requireUser,
    requireStoreAccess("customers:edit", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/customers",
    {
      preHandler: view,
      schema: { params: storeParams, querystring: customerListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listStoreCustomers(request.params.storeId, request.query)
    }
  )

  app.get(
    "/api/v1/stores/:storeId/customers/:customerId",
    {
      preHandler: view,
      schema: { params: customerParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreCustomerDetail(
          request.params.storeId,
          request.params.customerId
        ),
      }
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/customers/:customerId",
    {
      preHandler: edit,
      schema: { params: customerParams, body: updateCustomerBodySchema },
    },
    async (request) => ({
      data: await updateStoreCustomer(
        request.params.storeId,
        request.params.customerId,
        request.body
      ),
    })
  )
}
