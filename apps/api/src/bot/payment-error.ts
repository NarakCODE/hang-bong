import { ERROR_CODES } from "@hangbong/contracts"
import { CommerceError } from "@hangbong/db"

import { AppError } from "../lib/errors.js"

import type { BotCopy } from "./i18n.js"

/** Buttons that place an order or start a top-up. `w:pay:` is the chat checkout. */
export function isPaymentCallback(data: string): boolean {
  return (
    data === "co:khqr" ||
    data === "co:wallet" ||
    data.startsWith("w:pay:") ||
    data.startsWith("k:") ||
    data.startsWith("t:")
  )
}

/** What to tell a customer whose payment failed, in their language. */
export function paymentErrorText(
  copy: Pick<BotCopy, "khqrUnavailable" | "paymentFailed">,
  error: unknown
): string {
  if (!(error instanceof AppError || error instanceof CommerceError)) {
    return copy.paymentFailed
  }
  if (
    error.code === ERROR_CODES.PAYMENT_NOT_CONFIGURED ||
    error.code === "QR_ACCOUNT_UNAVAILABLE"
  ) {
    return copy.khqrUnavailable
  }
  return `${copy.paymentFailed}\n${error.message}`
}
