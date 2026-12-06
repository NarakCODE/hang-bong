import { z } from "zod"

import {
  createDeliveryProviderBodySchema,
  createDeliveryRateBodySchema,
  createDeliveryZoneBodySchema,
  patchDeliveryProviderBodySchema,
  patchDeliveryRateBodySchema,
  patchDeliverySettingsBodySchema,
  patchDeliveryZoneBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createStoreDeliveryProvider,
  createStoreDeliveryRate,
  createStoreDeliveryZone,
  deleteStoreDeliveryZone,
  getDeliveryProviderPresets,
  getStoreDeliverySettingsForStore,
  listStoreDeliveryZones,
  patchStoreDeliveryProvider,
  patchStoreDeliveryRate,
  patchStoreDeliverySettingsForStore,
  removeStoreDeliveryProvider,
  removeStoreDeliveryRate,
  updateStoreDeliveryZone,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const providerParams = z.object({ storeId: z.uuid(), providerId: z.uuid() })
const rateParams = z.object({ storeId: z.uuid(), rateId: z.uuid() })
const zoneParams = z.object({ storeId: z.uuid(), zoneId: z.uuid() })
const settingsQuery = z.object({
  activeOnly: z.coerce.boolean().default(false),
})
const createProviderRateBody = createDeliveryRateBodySchema.omit({
  providerId: true,
})

export async function registerDeliveryRoutes(app: ZodApp): Promise<void> {
  const readDelivery = [
    requireUser,
    requireStoreAccess(null, { isWrite: false }),
  ]
  const writeDelivery = [
    requireUser,
    requireStoreAccess("settings:delivery", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/delivery-providers/presets",
    { preHandler: readDelivery, schema: { params: storeParams } },
    async (_request, reply) => {
      reply.header("cache-control", "no-store")
      return { data: getDeliveryProviderPresets() }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/delivery-settings",
    {
      preHandler: readDelivery,
      schema: { params: storeParams, querystring: settingsQuery },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreDeliverySettingsForStore(request.params.storeId, {
          activeOnly: request.query.activeOnly,
        }),
      }
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/delivery-settings",
    {
      preHandler: writeDelivery,
      schema: { params: storeParams, body: patchDeliverySettingsBodySchema },
    },
    async (request) => ({
      data: await patchStoreDeliverySettingsForStore(
        request.params.storeId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/delivery-providers",
    {
      preHandler: writeDelivery,
      schema: { params: storeParams, body: createDeliveryProviderBodySchema },
    },
    async (request, reply) => {
      const created = await createStoreDeliveryProvider(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/delivery-providers/:providerId",
    {
      preHandler: writeDelivery,
      schema: {
        params: providerParams,
        body: patchDeliveryProviderBodySchema,
      },
    },
    async (request) => ({
      data: await patchStoreDeliveryProvider(
        request.params.storeId,
        request.params.providerId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/delivery-providers/:providerId",
    { preHandler: writeDelivery, schema: { params: providerParams } },
    async (request) => ({
      data: await removeStoreDeliveryProvider(
        request.params.storeId,
        request.params.providerId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/delivery-providers/:providerId/rates",
    {
      preHandler: writeDelivery,
      schema: { params: providerParams, body: createProviderRateBody },
    },
    async (request, reply) => {
      const created = await createStoreDeliveryRate(
        request.params.storeId,
        request.params.providerId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/delivery-rates/:rateId",
    {
      preHandler: writeDelivery,
      schema: { params: rateParams, body: patchDeliveryRateBodySchema },
    },
    async (request) => ({
      data: await patchStoreDeliveryRate(
        request.params.storeId,
        request.params.rateId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/delivery-rates/:rateId",
    { preHandler: writeDelivery, schema: { params: rateParams } },
    async (request) => ({
      data: await removeStoreDeliveryRate(
        request.params.storeId,
        request.params.rateId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/delivery-zones",
    { preHandler: readDelivery, schema: { params: storeParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return { data: await listStoreDeliveryZones(request.params.storeId) }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/delivery-zones",
    {
      preHandler: writeDelivery,
      schema: { params: storeParams, body: createDeliveryZoneBodySchema },
    },
    async (request, reply) => {
      const created = await createStoreDeliveryZone(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/delivery-zones/:zoneId",
    {
      preHandler: writeDelivery,
      schema: { params: zoneParams, body: patchDeliveryZoneBodySchema },
    },
    async (request) => ({
      data: await updateStoreDeliveryZone(
        request.params.storeId,
        request.params.zoneId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/delivery-zones/:zoneId",
    { preHandler: writeDelivery, schema: { params: zoneParams } },
    async (request) => ({
      data: await deleteStoreDeliveryZone(
        request.params.storeId,
        request.params.zoneId
      ),
    })
  )
}
