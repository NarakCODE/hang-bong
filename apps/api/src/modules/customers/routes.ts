import { z } from "zod"

import {
  createCustomerLabelBodySchema,
  customerListQuerySchema,
  updateCustomerBodySchema,
  updateCustomerLabelBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createStoreCustomerLabel,
  deleteStoreCustomerLabel,
  getStoreCustomerDetail,
  listStoreCustomerLabels,
  listStoreCustomers,
  updateStoreCustomer,
  updateStoreCustomerLabel,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const customerParams = z.object({ storeId: z.uuid(), customerId: z.uuid() })
const labelParams = z.object({ storeId: z.uuid(), labelId: z.uuid() })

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

  app.get(
    "/api/v1/stores/:storeId/customer-labels",
    {
      preHandler: view,
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listStoreCustomerLabels(request.params.storeId),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/customer-labels",
    {
      preHandler: edit,
      schema: { params: storeParams, body: createCustomerLabelBodySchema },
    },
    async (request, reply) => {
      reply.code(201)
      return {
        data: await createStoreCustomerLabel(
          request.params.storeId,
          request.body
        ),
      }
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/customer-labels/:labelId",
    {
      preHandler: edit,
      schema: { params: labelParams, body: updateCustomerLabelBodySchema },
    },
    async (request) => ({
      data: await updateStoreCustomerLabel(
        request.params.storeId,
        request.params.labelId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/customer-labels/:labelId",
    {
      preHandler: edit,
      schema: { params: labelParams },
    },
    async (request) => ({
      data: await deleteStoreCustomerLabel(
        request.params.storeId,
        request.params.labelId
      ),
    })
  )
}
