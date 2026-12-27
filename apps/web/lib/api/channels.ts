"use server"

import {
  channelConnectionDtoSchema,
  channelEntitlementSummarySchema,
  channelProviderSchema,
  instagramAccountOptionSchema,
  instagramConnectResponseSchema,
  instagramSelectAccountBodySchema,
  messengerConnectResponseSchema,
  messengerPageOptionSchema,
  messengerSelectPageBodySchema,
  type ChannelConnectionDto,
  type ChannelEntitlementSummary,
  type ChannelProvider,
  type InstagramSelectAccountBody,
  type MessengerSelectPageBody,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

const channelFlagsSchema = z.object({
  telegramAdapterEnabled: z.boolean(),
  durableInboundEnabled: z.boolean(),
  messengerEnabled: z.boolean(),
  instagramEnabled: z.boolean().default(false),
})

const storeChannelsOverviewSchema = z.object({
  connections: z.array(channelConnectionDtoSchema),
  supportedProviders: z.array(channelProviderSchema),
  entitlements: channelEntitlementSummarySchema,
  flags: channelFlagsSchema,
})

export type StoreChannelsOverview = z.infer<typeof storeChannelsOverviewSchema>
export type ChannelFlags = z.infer<typeof channelFlagsSchema>
export type {
  ChannelConnectionDto,
  ChannelEntitlementSummary,
  ChannelProvider,
}

function channelsPath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}/channels${suffix}`
}

export async function listStoreChannels(
  storeId: string,
  impersonationSessionId?: string
) {
  return settle(async (): Promise<StoreChannelsOverview> => {
    const validStoreId = requireUuid(storeId, "Store id")
    return apiData(channelsPath(validStoreId), storeChannelsOverviewSchema, {
      impersonationSessionId,
    })
  })
}

export async function startMessengerConnect(
  storeId: string,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    return apiData(
      channelsPath(validStoreId, "/messenger/connect"),
      messengerConnectResponseSchema,
      {
        method: "POST",
        impersonationSessionId,
      }
    )
  })
}

export async function listMessengerSelectablePages(
  storeId: string,
  selectionToken: string,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const parsed = z.string().trim().min(16).max(4000).safeParse(selectionToken)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      channelsPath(validStoreId, "/messenger/pages"),
      z.array(messengerPageOptionSchema),
      {
        query: { selectionToken: parsed.data },
        impersonationSessionId,
      }
    )
  })
}

export async function selectMessengerPage(
  storeId: string,
  input: MessengerSelectPageBody,
  call?: ApiCall
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const parsed = messengerSelectPageBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      channelsPath(validStoreId, "/messenger/select-page"),
      channelConnectionDtoSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function startInstagramConnect(
  storeId: string,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    return apiData(
      channelsPath(validStoreId, "/instagram/connect"),
      instagramConnectResponseSchema,
      {
        method: "POST",
        impersonationSessionId,
      }
    )
  })
}

export async function listInstagramSelectableAccounts(
  storeId: string,
  selectionToken: string,
  impersonationSessionId?: string
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const parsed = z.string().trim().min(16).max(4000).safeParse(selectionToken)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      channelsPath(validStoreId, "/instagram/accounts"),
      z.array(instagramAccountOptionSchema),
      {
        query: { selectionToken: parsed.data },
        impersonationSessionId,
      }
    )
  })
}

export async function selectInstagramAccount(
  storeId: string,
  input: InstagramSelectAccountBody,
  call?: ApiCall
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const parsed = instagramSelectAccountBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      channelsPath(validStoreId, "/instagram/select-account"),
      channelConnectionDtoSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function disconnectChannelConnection(
  storeId: string,
  connectionId: string,
  call?: ApiCall
) {
  return settle(async () => {
    const validStoreId = requireUuid(storeId, "Store id")
    const validConnectionId = requireUuid(connectionId, "Connection id")
    return apiData(
      channelsPath(validStoreId, `/${encodeURIComponent(validConnectionId)}/disconnect`),
      channelConnectionDtoSchema,
      {
        method: "POST",
        ...call,
      }
    )
  })
}
