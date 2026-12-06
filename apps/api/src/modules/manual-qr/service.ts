import { createHash, randomUUID } from "node:crypto"
import { and, eq } from "drizzle-orm"

import {
  ERROR_CODES,
  formatMinor,
  type CreateStoreQrAccountBody,
  type Currency,
  type OrderPaymentProofDto,
  type PatchStoreQrAccountBody,
  type StoreQrAccountDto,
  type SubmitOrderPaymentProofBody,
} from "@hangbong/contracts"
import {
  archiveStoreQrAccount,
  createOrderPaymentProof,
  createStoreQrAccount,
  deriveUnifiedOrderStatus,
  getDb,
  getStoreAttachment,
  getStoreOrderPaymentProof,
  listOrderPaymentProofs,
  listStoreQrAccounts,
  orders,
  toOrderPaymentProofDto,
  toStoreQrAccountDto,
  updateStoreQrAccount,
} from "@hangbong/db"

import { AppError, toAppError } from "../../lib/errors.js"
import { normalizeUploadedImage } from "../../lib/image-upload.js"
import {
  readMedia,
  resolveMediaUrlSync,
  uploadMedia,
  uploadPrivateMedia,
} from "../../lib/media.js"
import {
  publishStoreOrderEvent,
  publishStoreQrUpdatedEvent,
} from "../../lib/order-events.js"
import { emitStoreNotifications } from "../notifications/service.js"
import { loadStore, publishStoreCacheInvalidation } from "../stores/service.js"

const db = getDb()

export function buildOrderProofImagePath(
  storeId: string,
  proofId: string
): string {
  return `/api/v1/stores/${encodeURIComponent(storeId)}/payment-proofs/${encodeURIComponent(proofId)}/image`
}

function presentStoreQr(
  row: Parameters<typeof toStoreQrAccountDto>[0]
): StoreQrAccountDto {
  const dto = toStoreQrAccountDto(row)
  return {
    ...dto,
    qrImageUrl: resolveMediaUrlSync(dto.qrImageUrl) ?? dto.qrImageUrl,
  }
}

export { normalizeUploadedImage }

export async function listQrAccountsForStore(
  storeId: string,
  options?: { activeOnly?: boolean; currency?: Currency }
): Promise<StoreQrAccountDto[]> {
  await loadStore(storeId)
  const rows = await listStoreQrAccounts(storeId, options)
  return rows.map(presentStoreQr)
}

export async function createQrAccountForStore(
  storeId: string,
  body: CreateStoreQrAccountBody
): Promise<StoreQrAccountDto> {
  const { store } = await loadStore(storeId)
  try {
    const created = await createStoreQrAccount(storeId, body)
    publishStoreCacheInvalidation(storeId, store.slug)
    publishStoreQrUpdatedEvent(storeId)
    return presentStoreQr(created)
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function patchQrAccountForStore(
  storeId: string,
  qrAccountId: string,
  body: PatchStoreQrAccountBody
): Promise<StoreQrAccountDto> {
  const { store } = await loadStore(storeId)
  try {
    const updated = await updateStoreQrAccount(storeId, qrAccountId, body)
    publishStoreCacheInvalidation(storeId, store.slug)
    publishStoreQrUpdatedEvent(storeId)
    return presentStoreQr(updated)
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function deleteQrAccountForStore(
  storeId: string,
  qrAccountId: string
): Promise<{ id: string; archived: true }> {
  const { store } = await loadStore(storeId)
  try {
    const result = await archiveStoreQrAccount(storeId, qrAccountId)
    publishStoreCacheInvalidation(storeId, store.slug)
    publishStoreQrUpdatedEvent(storeId)
    return result
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function uploadStoreQrImage(
  storeId: string,
  input: { imageBase64: string; contentType: string }
): Promise<{ url: string }> {
  await loadStore(storeId)
  const normalized = await normalizeUploadedImage({
    ...input,
    maxDimension: 1200,
  })
  const key = `stores/${storeId}/qr-accounts/${randomUUID()}.${normalized.ext}`
  const stored = await uploadMedia(key, normalized.buffer, normalized.contentType)
  return { url: resolveMediaUrlSync(stored) ?? stored }
}

export async function listOrderProofsForStore(
  storeId: string,
  filter: { orderId?: string; paymentRequestId?: string }
): Promise<OrderPaymentProofDto[]> {
  await loadStore(storeId)
  const rows = await listOrderPaymentProofs(storeId, filter)
  return rows.map(({ proof, duplicateSlipCount }) =>
    toOrderPaymentProofDto(proof, {
      slipImageUrl: proof.slipObjectKey
        ? buildOrderProofImagePath(storeId, proof.id)
        : null,
      duplicateSlipCount,
    })
  )
}

export async function submitOrderPaymentProofByStaff(input: {
  storeId: string
  orderId: string
  actorUserId: string
  body: SubmitOrderPaymentProofBody
}): Promise<OrderPaymentProofDto> {
  await loadStore(input.storeId)
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, input.orderId), eq(orders.storeId, input.storeId)))
    .limit(1)
  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  }
  if (
    order.paymentStatus !== "unpaid" &&
    order.paymentStatus !== "awaiting_verification" &&
    order.paymentStatus !== "rejected"
  ) {
    throw new AppError(
      ERROR_CODES.ORDER_NOT_PAYABLE,
      409,
      "This order is no longer accepting payment proofs"
    )
  }

  let slipObjectKey: string | null = null
  let slipHashSha256: string | null = null

  if (input.body.imageBase64 && input.body.contentType) {
    const normalized = await normalizeUploadedImage({
      imageBase64: input.body.imageBase64,
      contentType: input.body.contentType,
    })
    slipObjectKey = await uploadPrivateMedia(
      `private/orders/${input.storeId}/slips/${randomUUID()}.${normalized.ext}`,
      normalized.buffer,
      normalized.contentType
    )
    slipHashSha256 = normalized.sha256
  } else if (input.body.attachmentId) {
    const att = await getStoreAttachment(input.storeId, input.body.attachmentId)
    if (!att) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Inbox attachment not found")
    }
    const media = await readMedia(att.objectKey)
    if (!media) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Attachment file not found")
    }
    slipObjectKey = att.objectKey
    slipHashSha256 = createHash("sha256").update(media.body).digest("hex")
  }

  try {
    const { proof, duplicateSlipCount } = await createOrderPaymentProof({
      storeId: input.storeId,
      orderId: order.id,
      qrAccountId: input.body.qrAccountId ?? order.qrAccountId ?? null,
      submittedByType: "staff",
      submittedByUserId: input.actorUserId,
      senderBankName: input.body.senderBankName ?? null,
      transactionRef: input.body.transactionRef ?? null,
      claimedAmountMinor: input.body.claimedAmountMinor ?? order.totalMinor,
      currency: order.currency as Currency,
      transferredAt: input.body.transferredAt
        ? new Date(input.body.transferredAt)
        : null,
      slipObjectKey,
      slipHashSha256,
    })

    publishStoreOrderEvent(input.storeId, {
      type: "updated",
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: deriveUnifiedOrderStatus(
        "awaiting_verification",
        order.fulfillmentStatus
      ),
    })

    await emitStoreNotifications({
      storeId: input.storeId,
      permission: "orders:verify_payment",
      excludeUserId: input.actorUserId,
      type: "payment_proof.submitted",
      severity: "warning",
      title: `Payment proof attached · ${order.orderNumber}`,
      body: `${formatMinor(order.totalMinor, order.currency as Currency)} awaiting verification.`,
      href: "/dashboard/orders",
      entityType: "order",
      entityId: order.id,
      metadata: {
        orderId: order.id,
        proofId: proof.id,
        transactionRef: proof.transactionRef,
      },
      dedupeKey: `order:proof:${proof.id}`,
    }).catch(() => undefined)

    return toOrderPaymentProofDto(proof, {
      slipImageUrl: proof.slipObjectKey
        ? buildOrderProofImagePath(input.storeId, proof.id)
        : null,
      duplicateSlipCount,
    })
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function readOrderPaymentProofImage(
  storeId: string,
  proofId: string
): Promise<{ body: Buffer; contentType: string }> {
  const proof = await getStoreOrderPaymentProof(storeId, proofId)
  if (!proof || !proof.slipObjectKey) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment proof image not found")
  }
  const allowedPrefix =
    proof.slipObjectKey.startsWith(`private/orders/${storeId}/`) ||
    proof.slipObjectKey.startsWith(`private/inbox/${storeId}/`)
  if (!allowedPrefix) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment proof image not found")
  }
  const media = await readMedia(proof.slipObjectKey)
  if (!media) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment proof file not found")
  }
  return media
}
