import { z } from "zod"

import type { ZodApp } from "../../types.js"

import {
  aiAutoReplyConfigSchema,
  connectBotBodySchema,
  createStoreBodySchema,
  invitationBodySchema,
  memberPatchSchema,
  patchBotUiBodySchema,
  patchPaymentBodySchema,
  patchStoreBodySchema,
  patchUiBodySchema,
} from "@hangbong/contracts"

import {
  requireApprovedUser,
  requireUser,
} from "../../middleware/auth-merchant.js"
import type { EmailTransport } from "../../lib/email.js"
import { assertStoreMember, requireStoreAccess } from "../../middleware/rbac.js"

import {
  connectBot,
  createOwnerLink,
  createStore,
  deleteStore,
  disconnectBot,
  getStore,
  listMembers,
  listMyStores,
  reconnectBot,
  updateAiAutoReplyConfig,
  updateBotUi,
  updateMember,
  updatePayment,
  updateStoreBasics,
  updateUi,
} from "./service.js"
import {
  acceptInvitation,
  cancelInvitation,
  createInvitation,
  listInvitations,
  previewInvitation,
  resendInvitation,
} from "./invitations.js"

const invitationParamsSchema = z.object({
  storeId: z.uuid(),
  invitationId: z.uuid(),
})

export async function registerStoreRoutes(
  app: ZodApp,
  options?: { emailTransport?: EmailTransport }
): Promise<void> {
  app.post(
    "/api/v1/stores",
    {
      preHandler: [requireUser, requireApprovedUser],
      schema: { body: createStoreBodySchema },
    },
    async (request, reply) => {
      const store = await createStore(request.auth!.userId, request.body)
      return reply.code(201).send({ data: store })
    }
  )

  app.get("/api/v1/stores", { preHandler: [requireUser] }, async (request) => ({
    data: await listMyStores(request.auth!.userId),
  }))

  app.get(
    "/api/v1/stores/:storeId",
    { preHandler: [requireUser, requireStoreAccess(null, { isWrite: false })] },
    async (request) => ({
      data: await getStore((request.params as { storeId: string }).storeId),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: { body: patchStoreBodySchema },
    },
    async (request) => ({
      data: await updateStoreBasics(
        (request.params as { storeId: string }).storeId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: { params: z.object({ storeId: z.uuid() }) },
    },
    async (request) => ({
      data: await deleteStore(
        (request.params as { storeId: string }).storeId,
        request.auth!.userId
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/bot",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:bot", { isWrite: true }),
      ],
    },
    async (request) => ({
      data: await disconnectBot(
        (request.params as { storeId: string }).storeId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/bot/connect",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:bot", { isWrite: true }),
      ],
      schema: { body: connectBotBodySchema },
    },
    async (request) => ({
      data: await connectBot(
        (request.params as { storeId: string }).storeId,
        request.body.botToken
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/bot/reconnect",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:bot", { isWrite: true }),
      ],
    },
    async (request) => ({
      data: await reconnectBot(
        (request.params as { storeId: string }).storeId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/bot/owner-link",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:bot", { isWrite: true }),
      ],
    },
    async (request) => ({
      data: await createOwnerLink(
        (request.params as { storeId: string }).storeId,
        request.auth!.userId
      ),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/bot-ui-config",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:bot", { isWrite: true }),
      ],
      schema: { body: patchBotUiBodySchema },
    },
    async (request) => ({
      data: await updateBotUi(
        (request.params as { storeId: string }).storeId,
        request.body
      ),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/ai-auto-reply-config",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:bot", { isWrite: true }),
      ],
      schema: {
        params: z.object({ storeId: z.uuid() }),
        body: aiAutoReplyConfigSchema,
      },
    },
    async (request) => ({
      data: await updateAiAutoReplyConfig(
        request.params.storeId,
        request.body
      ),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/ui-config",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("builder:edit", { isWrite: true }),
      ],
      schema: { body: patchUiBodySchema },
    },
    async (request) => ({
      data: await updateUi(
        (request.params as { storeId: string }).storeId,
        request.body
      ),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/payment-config",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: { body: patchPaymentBodySchema },
    },
    async (request) => ({
      data: await updatePayment(
        (request.params as { storeId: string }).storeId,
        request.body
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/members",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("team:view", { isWrite: false }),
      ],
    },
    async (request) => ({
      data: await listMembers((request.params as { storeId: string }).storeId),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/members/:memberId",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("team:invite_below_manager", { isWrite: true }),
      ],
      schema: { body: memberPatchSchema },
    },
    async (request) => {
      const params = request.params as { storeId: string; memberId: string }
      const actor = await assertStoreMember(
        params.storeId,
        request.auth!.userId
      )
      return {
        data: await updateMember(
          params.storeId,
          actor.role,
          params.memberId,
          request.body
        ),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/invitations",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("team:view", { isWrite: false }),
      ],
    },
    async (request) => ({
      data: await listInvitations(
        (request.params as { storeId: string }).storeId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/invitations",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("team:invite_below_manager", { isWrite: true }),
      ],
      schema: { body: invitationBodySchema },
    },
    async (request, reply) => {
      const storeId = (request.params as { storeId: string }).storeId
      const actor = await assertStoreMember(storeId, request.auth!.userId)
      const invitation = await createInvitation(
        {
          storeId,
          actorRole: actor.role,
          actorUserId: request.auth!.userId,
          email: request.body.email,
          role: request.body.role,
        },
        { emailTransport: options?.emailTransport, logger: request.log }
      )
      return reply.code(201).send({ data: invitation })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/invitations/:invitationId/resend",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("team:invite_below_manager", { isWrite: true }),
      ],
      schema: { params: invitationParamsSchema },
    },
    async (request) => {
      const { storeId, invitationId } = request.params
      const actor = await assertStoreMember(storeId, request.auth!.userId)
      return {
        data: await resendInvitation(
          {
            storeId,
            invitationId,
            actorRole: actor.role,
            actorUserId: request.auth!.userId,
          },
          { emailTransport: options?.emailTransport, logger: request.log }
        ),
      }
    }
  )

  app.delete(
    "/api/v1/stores/:storeId/invitations/:invitationId",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("team:invite_below_manager", { isWrite: true }),
      ],
      schema: { params: invitationParamsSchema },
    },
    async (request) => {
      const { storeId, invitationId } = request.params
      const actor = await assertStoreMember(storeId, request.auth!.userId)
      return {
        data: await cancelInvitation({
          storeId,
          invitationId,
          actorRole: actor.role,
        }),
      }
    }
  )

  // Public on purpose: the unguessable token from the email is the credential,
  // and the invited person has no session yet.
  app.get("/api/v1/invitations/:token", async (request) => ({
    data: await previewInvitation((request.params as { token: string }).token),
  }))

  app.post(
    "/api/v1/invitations/:token/accept",
    { preHandler: [requireUser] },
    async (request) => ({
      data: await acceptInvitation(
        (request.params as { token: string }).token,
        request.auth!.userId
      ),
    })
  )
}
