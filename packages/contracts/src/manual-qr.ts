import { z } from "zod"

import { CURRENCIES } from "./money.js"

export const ORDER_PAYMENT_PROOF_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const
export const orderPaymentProofStatusSchema = z.enum(ORDER_PAYMENT_PROOF_STATUSES)
export type OrderPaymentProofStatus = z.infer<typeof orderPaymentProofStatusSchema>

export const ORDER_PAYMENT_PROOF_SUBMITTERS = ["customer", "staff"] as const
export const orderPaymentProofSubmitterSchema = z.enum(
  ORDER_PAYMENT_PROOF_SUBMITTERS
)
export type OrderPaymentProofSubmitter = z.infer<
  typeof orderPaymentProofSubmitterSchema
>

export const MANUAL_QR_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
] as const

export function normalizeTransactionRef(raw: string | null | undefined): string | null {
  if (!raw) return null
  const normalized = raw.trim().replace(/\s+/g, "").toUpperCase()
  return normalized.length > 0 ? normalized : null
}

const qrImageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (value) =>
      value.startsWith("https://") ||
      value.startsWith("http://") ||
      value.startsWith("/media/") ||
      value.startsWith("r2:"),
    { message: "Invalid QR image URL" }
  )

export const storeQrAccountSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  bankName: z.string(),
  accountName: z.string(),
  accountNumberMasked: z.string().nullable(),
  currency: z.enum(CURRENCIES),
  qrImageUrl: z.string(),
  instructions: z.string(),
  isDefault: z.boolean(),
  active: z.boolean(),
  sortOrder: z.number().int(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type StoreQrAccountDto = z.infer<typeof storeQrAccountSchema>

export const publicStoreQrAccountSchema = storeQrAccountSchema.pick({
  id: true,
  bankName: true,
  accountName: true,
  accountNumberMasked: true,
  currency: true,
  qrImageUrl: true,
  instructions: true,
  isDefault: true,
  sortOrder: true,
})
export type PublicStoreQrAccountDto = z.infer<typeof publicStoreQrAccountSchema>

export const createStoreQrAccountBodySchema = z.object({
  bankName: z.string().trim().min(1).max(80),
  accountName: z.string().trim().min(1).max(120),
  accountNumberMasked: z.string().trim().max(64).nullable().optional(),
  currency: z.enum(CURRENCIES),
  qrImageUrl: qrImageUrlSchema,
  instructions: z.string().trim().max(500).default(""),
  isDefault: z.boolean().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type CreateStoreQrAccountBody = z.infer<
  typeof createStoreQrAccountBodySchema
>

export const patchStoreQrAccountBodySchema = createStoreQrAccountBodySchema
  .partial()
  .refine(
    (data) =>
      data.bankName !== undefined ||
      data.accountName !== undefined ||
      data.accountNumberMasked !== undefined ||
      data.currency !== undefined ||
      data.qrImageUrl !== undefined ||
      data.instructions !== undefined ||
      data.isDefault !== undefined ||
      data.active !== undefined ||
      data.sortOrder !== undefined,
    { message: "At least one field must be provided" }
  )
export type PatchStoreQrAccountBody = z.infer<
  typeof patchStoreQrAccountBodySchema
>

export const orderPaymentProofSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  orderId: z.uuid().nullable(),
  paymentRequestId: z.uuid().nullable(),
  qrAccountId: z.uuid().nullable(),
  submittedByType: orderPaymentProofSubmitterSchema,
  submittedByUserId: z.uuid().nullable(),
  senderBankName: z.string().nullable(),
  transactionRef: z.string().nullable(),
  claimedAmountMinor: z.number().int().nonnegative().nullable(),
  currency: z.enum(CURRENCIES),
  transferredAt: z.string().nullable(),
  slipImageUrl: z.string().nullable(),
  hasSlipImage: z.boolean(),
  slipHashSha256: z.string().nullable(),
  duplicateSlipCount: z.number().int().nonnegative().default(0),
  status: orderPaymentProofStatusSchema,
  reviewedByUserId: z.uuid().nullable(),
  reviewedAt: z.string().nullable(),
  reviewNote: z.string().nullable(),
  createdAt: z.string(),
})
export type OrderPaymentProofDto = z.infer<typeof orderPaymentProofSchema>

export const submitOrderPaymentProofBodySchema = z
  .object({
    imageBase64: z.string().min(32).max(8_000_000).optional(),
    contentType: z.enum(MANUAL_QR_IMAGE_MIME_TYPES).optional(),
    attachmentId: z.uuid().optional(),
    qrAccountId: z.uuid().optional(),
    transactionRef: z.string().trim().min(2).max(120).optional(),
    senderBankName: z.string().trim().min(1).max(80).optional(),
    claimedAmountMinor: z
      .number()
      .int()
      .nonnegative()
      .max(100_000_000_000)
      .optional(),
    transferredAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.imageBase64 || data.attachmentId || data.transactionRef),
    {
      message:
        "Provide a payment screenshot, inbox attachment, or transaction reference",
    }
  )
  .refine((data) => !data.imageBase64 || Boolean(data.contentType), {
    message: "contentType is required when imageBase64 is provided",
  })
export type SubmitOrderPaymentProofBody = z.infer<
  typeof submitOrderPaymentProofBodySchema
>

export const rejectPaymentRequestStaffBodySchema = z.object({
  reason: z.string().trim().min(3).max(500),
})
export type RejectPaymentRequestStaffBody = z.infer<
  typeof rejectPaymentRequestStaffBodySchema
>
