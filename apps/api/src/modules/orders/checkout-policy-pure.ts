export type FulfillmentType = "physical" | "digital_key" | "service"

export type CheckoutChannel = "telegram_bot" | "telegram_mini_app" | "dashboard"

export const DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE =
  "KHQR checkout for digital goods is disabled inside Telegram during pilot until Telegram Stars (PAY-17) is enabled."

export function isTelegramChannel(channel?: CheckoutChannel): boolean {
  return channel !== "dashboard"
}

export function isDigitalKeyKhqrBlocked(input: {
  paymentMethod: "khqr_direct" | "aba_payway" | "cod" | "wallet"
  fulfillmentTypes: ReadonlyArray<FulfillmentType>
  channel?: CheckoutChannel
  allowTelegramDigitalKhqr: boolean
}): boolean {
  if (input.allowTelegramDigitalKhqr) return false
  if (input.paymentMethod !== "khqr_direct") return false
  if (!isTelegramChannel(input.channel)) return false
  return input.fulfillmentTypes.includes("digital_key")
}
