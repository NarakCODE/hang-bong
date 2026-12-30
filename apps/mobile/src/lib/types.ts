/** The parts of the API's auth, order and store responses that the app reads. */
import type { Currency, PlatformRole, StoreRole, UserApprovalStatus } from '@hangbong/contracts'

export type AuthProviderName = 'google' | 'telegram' | 'facebook'

export type AuthProviders = Record<AuthProviderName, boolean>

export type SessionUser = {
  userId: string
  email: string | null
  displayName: string
  avatarUrl: string | null
  linkedProviders: AuthProviderName[]
  hasPassword: boolean
  platformRole: PlatformRole
  approvalStatus: UserApprovalStatus
  reviewNote: string | null
  reviewedAt: string | null
  mfaEnabled: boolean
  onboardingComplete: boolean
}

export type LoginResult =
  | { mfaRequired: false; accessToken: string }
  | { mfaRequired: true; challengeToken: string }

export type OtpStartResult = {
  verificationToken: string
  email: string
  expiresInSeconds: number
  resendCooldownSeconds: number
  message?: string
}

export type OtpResendResult = {
  expiresInSeconds: number
  resendCooldownSeconds: number
}

export type RegisterVerifyResult = {
  completionToken: string
  email: string
  expiresInSeconds: number
}

export type ForgotPasswordVerifyResult = {
  resetToken: string
  email: string
  expiresInSeconds: number
}

export type MfaSetupResult = {
  secret: string
  otpauthUrl: string
}

export type Store = {
  id: string
  name: string
  slug: string
  role: StoreRole
}

export type OrderStatus =
  | 'pending_payment'
  | 'awaiting_verification'
  | 'partially_paid'
  | 'paid'
  | 'preparing'
  | 'shipped'
  | 'ready_for_pickup'
  | 'completed'
  | 'rejected'
  | 'expired'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'

export type Order = {
  id: string
  orderNumber: string
  status: OrderStatus
  paymentMethod: string
  fulfillmentMode: string
  currency: Currency
  subtotalMinor: number
  discountMinor: number
  deliveryFeeMinor: number
  totalMinor: number
  checkoutPhone: string | null
  checkoutAddress: string | null
  checkoutNote: string | null
  rejectionReason: string | null
  paymentReference: string | null
  slipImageUrl: string | null
  latestProof: {
    id: string
    senderBankName: string | null
    claimedAmountMinor: number | null
    currency: Currency
    duplicateSlipCount: number
  } | null
  createdAt: string
  customer: {
    firstName: string | null
    lastName: string | null
    phone: string | null
    telegramUsername: string | null
  } | null
  items: {
    id: string
    name: string
    variantTitle: string
    quantity: number
    unitPriceMinor: number
    lineTotalMinor: number
    itemNote: string | null
  }[]
}

export type OrderPage = {
  data: Order[]
  meta: { hasMore: boolean; nextCursor: string | null }
}
