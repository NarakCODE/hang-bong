import { z } from "zod"

import {
  instagramSelectAccountBodySchema,
  messengerSelectPageBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  completeInstagramCallback,
  completeMessengerCallback,
  disconnectMessengerConnection,
  listInstagramSelectableAccounts,
  listMessengerSelectablePages,
  selectInstagramAccount,
  selectMessengerPage,
  startInstagramConnect,
  startMessengerConnect,
} from "./messenger-oauth.js"
import { registerMessengerWebhookRoutes } from "./messenger-webhook.js"
import { listStoreChannels } from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const connectionParams = z.object({
  storeId: z.uuid(),
  connectionId: z.uuid(),
})
const pagesQuery = z.object({
  selectionToken: z.string().min(16).max(4000),
})
const callbackQuery = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(512).optional(),
  error: z.string().max(256).optional(),
  error_reason: z.string().max(256).optional(),
  error_description: z.string().max(1024).optional(),
})

export async function registerChannelRoutes(app: ZodApp): Promise<void> {
  const view = [
    requireUser,
    requireStoreAccess("inbox:view", { isWrite: false }),
  ]
  const manage = [
    requireUser,
    requireStoreAccess("settings:channels", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/channels",
    { preHandler: view, schema: { params: storeParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return { data: await listStoreChannels(request.params.storeId) }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/channels/messenger/connect",
    {
      preHandler: manage,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await startMessengerConnect({
          storeId: request.params.storeId,
          userId: request.auth!.userId,
        }),
      }
    }
  )

  app.get(
    "/api/v1/integrations/messenger/callback",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { querystring: callbackQuery },
    },
    async (request, reply) => {
      const { redirectUrl } = await completeMessengerCallback({
        code: request.query.code,
        state: request.query.state,
        error: request.query.error,
      })
      reply.header("cache-control", "no-store")
      return reply.redirect(redirectUrl, 302)
    }
  )

  app.get(
    "/api/v1/stores/:storeId/channels/messenger/pages",
    {
      preHandler: manage,
      schema: { params: storeParams, querystring: pagesQuery },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listMessengerSelectablePages({
          storeId: request.params.storeId,
          userId: request.auth!.userId,
          selectionToken: request.query.selectionToken,
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/channels/messenger/select-page",
    {
      preHandler: manage,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { params: storeParams, body: messengerSelectPageBodySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await selectMessengerPage({
          storeId: request.params.storeId,
          userId: request.auth!.userId,
          selectionToken: request.body.selectionToken,
          pageId: request.body.pageId,
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/channels/instagram/connect",
    {
      preHandler: manage,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await startInstagramConnect({
          storeId: request.params.storeId,
          userId: request.auth!.userId,
        }),
      }
    }
  )

  app.get(
    "/api/v1/integrations/instagram/callback",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { querystring: callbackQuery },
    },
    async (request, reply) => {
      const { redirectUrl } = await completeInstagramCallback({
        code: request.query.code,
        state: request.query.state,
        error: request.query.error,
      })
      reply.header("cache-control", "no-store")
      return reply.redirect(redirectUrl, 302)
    }
  )

  app.get(
    "/api/v1/stores/:storeId/channels/instagram/accounts",
    {
      preHandler: manage,
      schema: { params: storeParams, querystring: pagesQuery },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listInstagramSelectableAccounts({
          storeId: request.params.storeId,
          userId: request.auth!.userId,
          selectionToken: request.query.selectionToken,
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/channels/instagram/select-account",
    {
      preHandler: manage,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { params: storeParams, body: instagramSelectAccountBodySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await selectInstagramAccount({
          storeId: request.params.storeId,
          userId: request.auth!.userId,
          selectionToken: request.body.selectionToken,
          instagramAccountId: request.body.instagramAccountId,
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/channels/:connectionId/disconnect",
    {
      preHandler: manage,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { params: connectionParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await disconnectMessengerConnection({
          storeId: request.params.storeId,
          connectionId: request.params.connectionId,
        }),
      }
    }
  )

  await registerMessengerWebhookRoutes(app)
}
