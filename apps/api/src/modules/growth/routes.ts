import { z } from "zod"

import {
  applyBotFlowTemplateBodySchema,
  channelPostListQuerySchema,
  createStoreWebhookBodySchema,
  updateStoreGrowthConfigBodySchema,
  updateStoreWebhookBodySchema,
} from "@hangbong/contracts"
import { listChannelPostStats } from "@hangbong/db"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  applyBotFlowTemplate,
  createStoreWebhook,
  deleteStoreWebhook,
  getCustomerAcquisitionStats,
  getPublicOrderTracking,
  getStoreGrowthSettings,
  listStoreWebhookDeliveries,
  listStoreWebhooks,
  sendTestStoreWebhook,
  updateStoreGrowthSettings,
  updateStoreWebhook,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const webhookParams = z.object({ storeId: z.uuid(), webhookId: z.uuid() })
const trackParams = z.object({ trackingToken: z.string().min(16).max(128) })

export async function registerGrowthRoutes(app: ZodApp): Promise<void> {
  // Everyone who can save these settings can also read them.
  const readGrowthSettings = [
    requireUser,
    requireStoreAccess("orders:view", {
      isWrite: false,
      orPermission: "builder:edit",
    }),
  ]
  const editBuilder = [
    requireUser,
    requireStoreAccess("builder:edit", { isWrite: true }),
  ]
  const viewCustomers = [
    requireUser,
    requireStoreAccess("customers:view", { isWrite: false }),
  ]
  const readWebhooks = [
    requireUser,
    requireStoreAccess("webhooks:manage", { isWrite: false }),
  ]
  const manageWebhooks = [
    requireUser,
    requireStoreAccess("webhooks:manage", { isWrite: true }),
  ]

  app.get(
    "/api/v1/public/track/:trackingToken",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: { params: trackParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getPublicOrderTracking(request.params.trackingToken),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/growth-settings",
    { preHandler: readGrowthSettings, schema: { params: storeParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreGrowthSettings(request.params.storeId),
      }
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/growth-settings",
    {
      preHandler: editBuilder,
      schema: {
        params: storeParams,
        body: updateStoreGrowthConfigBodySchema,
      },
    },
    async (request) => ({
      data: await updateStoreGrowthSettings(
        request.params.storeId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/growth-settings/apply-template",
    {
      preHandler: editBuilder,
      schema: {
        params: storeParams,
        body: applyBotFlowTemplateBodySchema,
      },
    },
    async (request) => ({
      data: await applyBotFlowTemplate(request.params.storeId, request.body),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/customers/acquisition",
    { preHandler: viewCustomers, schema: { params: storeParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getCustomerAcquisitionStats(request.params.storeId),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/channel-posts",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("analytics:view", { isWrite: false }),
      ],
      schema: { params: storeParams, querystring: channelPostListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listChannelPostStats(request.params.storeId, request.query),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/webhooks",
    { preHandler: readWebhooks, schema: { params: storeParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listStoreWebhooks(request.params.storeId),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/webhooks",
    {
      preHandler: manageWebhooks,
      schema: { params: storeParams, body: createStoreWebhookBodySchema },
    },
    async (request, reply) => {
      reply.code(201)
      return {
        data: await createStoreWebhook(request.params.storeId, request.body),
      }
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/webhooks/:webhookId",
    {
      preHandler: manageWebhooks,
      schema: { params: webhookParams, body: updateStoreWebhookBodySchema },
    },
    async (request) => ({
      data: await updateStoreWebhook(
        request.params.storeId,
        request.params.webhookId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/webhooks/:webhookId",
    { preHandler: manageWebhooks, schema: { params: webhookParams } },
    async (request) => ({
      data: await deleteStoreWebhook(
        request.params.storeId,
        request.params.webhookId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/webhooks/:webhookId/deliveries",
    { preHandler: readWebhooks, schema: { params: webhookParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listStoreWebhookDeliveries(
          request.params.storeId,
          request.params.webhookId
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/webhooks/:webhookId/test",
    { preHandler: manageWebhooks, schema: { params: webhookParams } },
    async (request) => ({
      data: await sendTestStoreWebhook(
        request.params.storeId,
        request.params.webhookId
      ),
    })
  )
}
