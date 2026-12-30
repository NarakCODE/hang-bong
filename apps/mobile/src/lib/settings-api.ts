import type {
  ChannelConnectionDto,
  ChannelEntitlementSummary,
  ChannelProvider,
  CreateDeliveryProviderBody,
  CreateDeliveryRateBody,
  CreateDeliveryZoneBody,
  CreateStoreQrAccountBody,
  Currency,
  DeliveryProviderDto,
  DeliveryRateDto,
  DeliveryZoneDto,
  PatchDeliveryProviderBody,
  PatchDeliveryRateBody,
  PatchDeliverySettingsBody,
  PatchDeliveryZoneBody,
  PatchStoreQrAccountBody,
  PaymentConfig,
  StoreBillingOverviewDto,
  StoreDeliverySettingsBundle,
  StoreDeliverySettingsDto,
  StorePaywayConfigDto,
  StoreQrAccountDto,
  StoreRole,
  UpsertStorePaywayConfigBody,
} from '@hangbong/contracts'

import { api, API_URL } from './api'

export type StoreDetail = {
  id: string
  name: string
  slug: string
  location: string | null
  currency: Currency
  status: 'draft' | 'active' | 'suspended'
  businessType: string
  logoUrl: string | null
  supportHandle: string | null
  telegramChannelId: string | null
  botId: string | null
  botUsername: string | null
  botConnected: boolean
  webhookConfigured: boolean
  paymentConfig: PaymentConfig
  entitlement: {
    plan: 'free' | 'starter' | 'growth' | 'pro'
    maxProducts: number
    khqrTier: 'tier1' | 'tier2'
    walletEnabled: boolean
  }
  createdAt: string
  updatedAt: string
}

export type PatchStoreBasicsBody = {
  name?: string
  slug?: string
  location?: string | null
  currency?: Currency
  supportHandle?: string | null
  telegramChannelId?: string | null
}

export type StoreChannelsResponse = {
  connections: ChannelConnectionDto[]
  supportedProviders: ChannelProvider[]
  entitlements: ChannelEntitlementSummary
  flags: {
    telegramAdapterEnabled: boolean
    durableInboundEnabled: boolean
    messengerEnabled: boolean
    instagramEnabled: boolean
  }
}

export type StoreMemberDto = {
  id: string
  userId: string
  email: string
  displayName: string
  avatarUrl: string | null
  role: StoreRole
  telegramLinked: boolean
  telegramUsername: string | null
  receiveOrderAlerts: boolean
  createdAt: string
}

export type StoreInvitationDto = {
  id: string
  email: string
  role: StoreRole
  expiresAt: string
  acceptedAt: string | null
  createdAt: string
}

export type CreateInvitationResult = {
  id: string
  email: string
  role: StoreRole
  expiresAt: string
  token: string
  inviteUrl: string
  emailSent: boolean
}

export type BotReconnectResult = {
  botId: string
  botUsername: string | null
  webhookUrl: string
  status: string
}

export type OwnerLinkResult = {
  url: string
  expiresInSeconds: number
}

export function buildStorefrontUrl(slug: string): string {
  const configured = process.env.EXPO_PUBLIC_STOREFRONT_URL?.trim() || process.env.EXPO_PUBLIC_WEB_URL?.trim()
  if (configured) {
    return `${configured.replace(/\/$/, '')}/s/${encodeURIComponent(slug)}`
  }
  if (__DEV__ && /:4000$/.test(API_URL)) {
    return `${API_URL.replace(/:4000$/, ':3000')}/s/${encodeURIComponent(slug)}`
  }
  return `https://hangbong.com/s/${encodeURIComponent(slug)}`
}

export function minorToInputString(amountMinor: number, currency: Currency): string {
  if (currency === 'KHR') return String(Math.max(0, Math.round(amountMinor)))
  const value = amountMinor / 100
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

export function inputStringToMinor(raw: string, currency: Currency): number | null {
  const trimmed = raw.trim().replaceAll(',', '')
  if (trimmed.length === 0) return 0
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed) || parsed < 0) return null
  const minor = currency === 'KHR' ? Math.round(parsed) : Math.round(parsed * 100)
  return Number.isSafeInteger(minor) ? minor : null
}

const enc = encodeURIComponent

export const settingsApi = {
  // Store basics
  getStore: async (token: string, storeId: string) =>
    (await api<{ data: StoreDetail }>(`/api/v1/stores/${enc(storeId)}`, { token })).data,

  patchStore: async (token: string, storeId: string, body: PatchStoreBasicsBody) =>
    (
      await api<{ data: StoreDetail }>(`/api/v1/stores/${enc(storeId)}`, {
        method: 'PATCH',
        token,
        body,
      })
    ).data,

  // Payments
  patchPaymentConfig: async (token: string, storeId: string, body: PaymentConfig) =>
    (
      await api<{ data: StoreDetail }>(`/api/v1/stores/${enc(storeId)}/payment-config`, {
        method: 'PATCH',
        token,
        body,
      })
    ).data,

  getPaywayConfig: async (token: string, storeId: string) =>
    (
      await api<{ data: StorePaywayConfigDto }>(
        `/api/v1/stores/${enc(storeId)}/payment-config/payway`,
        { token }
      )
    ).data,

  putPaywayConfig: async (
    token: string,
    storeId: string,
    body: Omit<UpsertStorePaywayConfigBody, 'merchantId' | 'apiKey' | 'rsaPublicKey'>
  ) =>
    (
      await api<{ data: StorePaywayConfigDto }>(
        `/api/v1/stores/${enc(storeId)}/payment-config/payway`,
        {
          method: 'PUT',
          token,
          body,
        }
      )
    ).data,

  // Manual QR accounts
  listQrAccounts: async (token: string, storeId: string) =>
    (
      await api<{ data: StoreQrAccountDto[] }>(`/api/v1/stores/${enc(storeId)}/qr-accounts`, {
        token,
      })
    ).data,

  createQrAccount: async (token: string, storeId: string, body: CreateStoreQrAccountBody) =>
    (
      await api<{ data: StoreQrAccountDto }>(`/api/v1/stores/${enc(storeId)}/qr-accounts`, {
        method: 'POST',
        token,
        body,
      })
    ).data,

  patchQrAccount: async (
    token: string,
    storeId: string,
    qrAccountId: string,
    body: PatchStoreQrAccountBody
  ) =>
    (
      await api<{ data: StoreQrAccountDto }>(
        `/api/v1/stores/${enc(storeId)}/qr-accounts/${enc(qrAccountId)}`,
        {
          method: 'PATCH',
          token,
          body,
        }
      )
    ).data,

  deleteQrAccount: async (token: string, storeId: string, qrAccountId: string) =>
    (
      await api<{ data: { id: string; archived: true } }>(
        `/api/v1/stores/${enc(storeId)}/qr-accounts/${enc(qrAccountId)}`,
        {
          method: 'DELETE',
          token,
        }
      )
    ).data,

  // Delivery settings, providers, rates, zones
  getDeliverySettings: async (token: string, storeId: string) =>
    (
      await api<{ data: StoreDeliverySettingsBundle }>(
        `/api/v1/stores/${enc(storeId)}/delivery-settings`,
        { token }
      )
    ).data,

  patchDeliverySettings: async (
    token: string,
    storeId: string,
    body: PatchDeliverySettingsBody
  ) =>
    (
      await api<{ data: StoreDeliverySettingsDto }>(
        `/api/v1/stores/${enc(storeId)}/delivery-settings`,
        {
          method: 'PATCH',
          token,
          body,
        }
      )
    ).data,

  createDeliveryProvider: async (
    token: string,
    storeId: string,
    body: CreateDeliveryProviderBody
  ) =>
    (
      await api<{ data: DeliveryProviderDto }>(
        `/api/v1/stores/${enc(storeId)}/delivery-providers`,
        {
          method: 'POST',
          token,
          body,
        }
      )
    ).data,

  patchDeliveryProvider: async (
    token: string,
    storeId: string,
    providerId: string,
    body: PatchDeliveryProviderBody
  ) =>
    (
      await api<{ data: DeliveryProviderDto }>(
        `/api/v1/stores/${enc(storeId)}/delivery-providers/${enc(providerId)}`,
        {
          method: 'PATCH',
          token,
          body,
        }
      )
    ).data,

  deleteDeliveryProvider: async (token: string, storeId: string, providerId: string) =>
    (
      await api<{ data: { id: string; archived: true } }>(
        `/api/v1/stores/${enc(storeId)}/delivery-providers/${enc(providerId)}`,
        {
          method: 'DELETE',
          token,
        }
      )
    ).data,

  createDeliveryRate: async (
    token: string,
    storeId: string,
    providerId: string,
    body: Omit<CreateDeliveryRateBody, 'providerId'>
  ) =>
    (
      await api<{ data: DeliveryRateDto }>(
        `/api/v1/stores/${enc(storeId)}/delivery-providers/${enc(providerId)}/rates`,
        {
          method: 'POST',
          token,
          body,
        }
      )
    ).data,

  patchDeliveryRate: async (
    token: string,
    storeId: string,
    rateId: string,
    body: PatchDeliveryRateBody
  ) =>
    (
      await api<{ data: DeliveryRateDto }>(
        `/api/v1/stores/${enc(storeId)}/delivery-rates/${enc(rateId)}`,
        {
          method: 'PATCH',
          token,
          body,
        }
      )
    ).data,

  deleteDeliveryRate: async (token: string, storeId: string, rateId: string) =>
    (
      await api<{ data: { id: string; archived: true } }>(
        `/api/v1/stores/${enc(storeId)}/delivery-rates/${enc(rateId)}`,
        {
          method: 'DELETE',
          token,
        }
      )
    ).data,

  createDeliveryZone: async (token: string, storeId: string, body: CreateDeliveryZoneBody) =>
    (
      await api<{ data: DeliveryZoneDto }>(`/api/v1/stores/${enc(storeId)}/delivery-zones`, {
        method: 'POST',
        token,
        body,
      })
    ).data,

  patchDeliveryZone: async (
    token: string,
    storeId: string,
    zoneId: string,
    body: PatchDeliveryZoneBody
  ) =>
    (
      await api<{ data: DeliveryZoneDto }>(
        `/api/v1/stores/${enc(storeId)}/delivery-zones/${enc(zoneId)}`,
        {
          method: 'PATCH',
          token,
          body,
        }
      )
    ).data,

  deleteDeliveryZone: async (token: string, storeId: string, zoneId: string) =>
    (
      await api<{ data: { id: string; deleted: true } }>(
        `/api/v1/stores/${enc(storeId)}/delivery-zones/${enc(zoneId)}`,
        {
          method: 'DELETE',
          token,
        }
      )
    ).data,

  // Channels & Telegram bot (non-secret triggers only)
  listChannels: async (token: string, storeId: string) =>
    (
      await api<{ data: StoreChannelsResponse }>(`/api/v1/stores/${enc(storeId)}/channels`, {
        token,
      })
    ).data,

  reconnectBot: async (token: string, storeId: string) =>
    (
      await api<{ data: BotReconnectResult }>(`/api/v1/stores/${enc(storeId)}/bot/reconnect`, {
        method: 'POST',
        token,
      })
    ).data,

  disconnectBot: async (token: string, storeId: string) =>
    (
      await api<{ data: StoreDetail }>(`/api/v1/stores/${enc(storeId)}/bot`, {
        method: 'DELETE',
        token,
      })
    ).data,

  createOwnerLink: async (token: string, storeId: string) =>
    (
      await api<{ data: OwnerLinkResult }>(`/api/v1/stores/${enc(storeId)}/bot/owner-link`, {
        method: 'POST',
        token,
      })
    ).data,

  disconnectChannel: async (token: string, storeId: string, connectionId: string) =>
    (
      await api<{ data: ChannelConnectionDto }>(
        `/api/v1/stores/${enc(storeId)}/channels/${enc(connectionId)}/disconnect`,
        {
          method: 'POST',
          token,
        }
      )
    ).data,

  // Team & invitations
  listMembers: async (token: string, storeId: string) =>
    (await api<{ data: StoreMemberDto[] }>(`/api/v1/stores/${enc(storeId)}/members`, { token }))
      .data,

  patchMember: async (
    token: string,
    storeId: string,
    memberId: string,
    body: { role?: StoreRole; receiveOrderAlerts?: boolean }
  ) =>
    (
      await api<{ data: StoreMemberDto }>(
        `/api/v1/stores/${enc(storeId)}/members/${enc(memberId)}`,
        {
          method: 'PATCH',
          token,
          body,
        }
      )
    ).data,

  listInvitations: async (token: string, storeId: string) =>
    (
      await api<{ data: StoreInvitationDto[] }>(`/api/v1/stores/${enc(storeId)}/invitations`, {
        token,
      })
    ).data,

  createInvitation: async (
    token: string,
    storeId: string,
    body: { email: string; role: StoreRole }
  ) =>
    (
      await api<{ data: CreateInvitationResult }>(
        `/api/v1/stores/${enc(storeId)}/invitations`,
        {
          method: 'POST',
          token,
          body,
        }
      )
    ).data,

  resendInvitation: async (token: string, storeId: string, invitationId: string) =>
    (
      await api<{ data: CreateInvitationResult }>(
        `/api/v1/stores/${enc(storeId)}/invitations/${enc(invitationId)}/resend`,
        {
          method: 'POST',
          token,
        }
      )
    ).data,

  cancelInvitation: async (token: string, storeId: string, invitationId: string) =>
    (
      await api<{ data: { id: string } }>(
        `/api/v1/stores/${enc(storeId)}/invitations/${enc(invitationId)}`,
        {
          method: 'DELETE',
          token,
        }
      )
    ).data,

  // Subscription billing (read-only view)
  getBillingOverview: async (token: string, storeId: string) =>
    (
      await api<{ data: StoreBillingOverviewDto }>(`/api/v1/stores/${enc(storeId)}/billing`, {
        token,
      })
    ).data,
}
