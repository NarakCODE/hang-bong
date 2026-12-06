import { ERROR_CODES, type ErrorCode } from "@hangbong/contracts"
import { CommerceError } from "@hangbong/db"

export class AppError extends Error {
  readonly code: ErrorCode
  readonly statusCode: number
  readonly details: unknown

  constructor(
    code: ErrorCode,
    statusCode: number,
    message: string,
    details?: unknown
  ) {
    super(message)
    this.name = "AppError"
    this.code = code
    this.statusCode = statusCode
    this.details = details ?? null
  }
}

const COMMERCE_STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION_ERROR: 400,
  DELIVERY_QUOTE_STALE: 409,
  DELIVERY_RATE_UNAVAILABLE: 409,
  DUPLICATE_TX_REF: 409,
  SUBSCRIPTION_INVOICE_NOT_PAYABLE: 409,
  QR_ACCOUNT_UNAVAILABLE: 409,
  INSUFFICIENT_STOCK: 409,
  INSUFFICIENT_WALLET: 409,
  ORDER_NOT_PAYABLE: 409,
  INTERNAL: 500,
}

const ERROR_CODE_SET = new Set<string>(Object.values(ERROR_CODES))

export function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error
  if (error instanceof CommerceError) {
    const code = ERROR_CODE_SET.has(error.code)
      ? (error.code as ErrorCode)
      : ERROR_CODES.CONFLICT
    return new AppError(
      code,
      COMMERCE_STATUS[error.code] ?? 409,
      error.message,
      error.details
    )
  }
  return null
}

export function pgErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined
  if ("code" in error && typeof error.code === "string") return error.code
  if ("cause" in error) return pgErrorCode(error.cause)
  return undefined
}
