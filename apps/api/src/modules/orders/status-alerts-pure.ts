import type { OrderFulfillmentMode } from "@hangbong/contracts"

import { escapeHtml } from "../../lib/html.js"

export type OrderStatusAlertKey =
  | "preparing"
  | "shipped"
  | "ready_for_pickup"
  | "completed"
  | "rejected"
  | "cancelled"

export function resolveOrderAlertLocale(
  storeLang: string | undefined,
  customerLang: string | null | undefined
): "en" | "km" {
  if (storeLang === "km") return "km"
  if (storeLang === "en") return "en"
  const norm = customerLang?.toLowerCase().trim() ?? ""
  return norm === "km" || norm.startsWith("km-") ? "km" : "en"
}

export function buildOrderStatusAlertMessage(input: {
  orderNumber: string
  status: OrderStatusAlertKey
  fulfillmentMode: OrderFulfillmentMode
  isDigitalOnly?: boolean
  storeName: string
  totalLabel?: string
  trackingNumber?: string | null
  reason?: string | null
  supportHandle?: string | null
  locale: "en" | "km"
}): string {
  const num = escapeHtml(input.orderNumber)
  const store = escapeHtml(input.storeName)
  const km = input.locale === "km"
  const support = input.supportHandle?.trim()
  const supportTag = support
    ? support.startsWith("@")
      ? support
      : `@${support}`
    : null

  if (input.status === "preparing") {
    if (input.fulfillmentMode === "pickup") {
      return km
        ? `<b>👨‍🍳 កំពុងរៀបចំការកម្មង់ #${num}</b>\n${store} កំពុងរៀបចំទំនិញសម្រាប់អ្នកមកយកផ្ទាល់។ យើងនឹងជូនដំណឹងភ្លាមៗពេលរួចរាល់!`
        : `<b>👨‍🍳 Preparing order #${num}</b>\n${store} is preparing your pickup order. We will notify you as soon as it is ready!`
    }
    if (input.isDigitalOnly) {
      return km
        ? `<b>⚙️ កំពុងរៀបចំការកម្មង់ #${num}</b>\n${store} កំពុងដំណើរការការកម្មង់ឌីជីថល/សេវាកម្មរបស់អ្នក។`
        : `<b>⚙️ Preparing order #${num}</b>\n${store} is processing your digital/service order.`
    }
    return km
      ? `<b>👨‍🍳 កំពុងរៀបចំការកម្មង់ #${num}</b>\n${store} កំពុងរៀបចំទំនិញសម្រាប់ការដឹកជញ្ជូនរបស់អ្នក។`
      : `<b>👨‍🍳 Preparing order #${num}</b>\n${store} is preparing your order for delivery.`
  }

  if (input.status === "shipped") {
    const trackingLine = input.trackingNumber?.trim()
      ? km
        ? `\nលេខតាមដាន៖ <code>${escapeHtml(input.trackingNumber.trim())}</code>`
        : `\nTracking: <code>${escapeHtml(input.trackingNumber.trim())}</code>`
      : ""
    return km
      ? `<b>🛵 ទំនិញកំពុងធ្វើដំណើរ! (#${num})</b>\nការកម្មង់របស់អ្នកពី ${store} ត្រូវបានបញ្ជូនទៅដឹកជញ្ជូនហើយ។${trackingLine}`
      : `<b>🛵 On the way! (#${num})</b>\nYour order from ${store} has been handed off for delivery.${trackingLine}`
  }

  if (input.status === "ready_for_pickup") {
    return km
      ? `<b>🏪 រួចរាល់សម្រាប់មកយក! (#${num})</b>\nការកម្មង់របស់អ្នករួចរាល់ហើយ អាចមកទទួលនៅ ${store} បានឥឡូវនេះ។`
      : `<b>🏪 Ready for pickup! (#${num})</b>\nYour order is packed and ready to pick up at ${store}.`
  }

  if (input.status === "completed") {
    if (input.fulfillmentMode === "pickup") {
      return km
        ? `<b>✅ បានទទួលទំនិញរួចរាល់ (#${num})</b>\nអរគុណសម្រាប់ការអញ្ជើញមកកាន់ ${store}!`
        : `<b>✅ Order picked up (#${num})</b>\nThank you for visiting ${store}!`
    }
    if (input.isDigitalOnly) {
      return km
        ? `<b>✅ ការកម្មង់បានបញ្ចប់ (#${num})</b>\nអរគុណសម្រាប់ការប្រើប្រាស់សេវាកម្ម ${store}!`
        : `<b>✅ Order completed (#${num})</b>\nThank you for choosing ${store}!`
    }
    return km
      ? `<b>✅ បានប្រគល់ទំនិញរួចរាល់ (#${num})</b>\nការកម្មង់របស់អ្នកពី ${store} ត្រូវបានដឹកជញ្ជូនជោគជ័យ។ សូមអរគុណ!`
      : `<b>✅ Order delivered (#${num})</b>\nYour order from ${store} has been completed. Thank you!`
  }

  if (input.status === "rejected") {
    const reasonLine = input.reason?.trim()
      ? km
        ? `\nមូលហេតុ៖ ${escapeHtml(input.reason.trim())}`
        : `\nReason: ${escapeHtml(input.reason.trim())}`
      : ""
    const helpLine = supportTag
      ? km
        ? `\nត្រូវការជំនួយ? ទាក់ទង ${escapeHtml(supportTag)}`
        : `\nNeed help? Message ${escapeHtml(supportTag)}.`
      : ""
    const totalSuffix = input.totalLabel
      ? ` (${escapeHtml(input.totalLabel)})`
      : ""
    return km
      ? `<b>⚠️ ការបង់ប្រាក់ត្រូវបានបដិសេធ (#${num}${totalSuffix})</b>\nមិនអាចបញ្ជាក់ការបង់ប្រាក់សម្រាប់ការកម្មង់នេះបានទេ។${reasonLine}${helpLine}`
      : `<b>⚠️ Payment rejected (#${num}${totalSuffix})</b>\nYour payment slip could not be confirmed.${reasonLine}${helpLine}`
  }

  const helpLine = supportTag
    ? km
      ? `\nត្រូវការជំនួយ? ទាក់ទង ${escapeHtml(supportTag)}`
      : `\nNeed help? Message ${escapeHtml(supportTag)}.`
    : ""
  return km
    ? `<b>✖ ការកម្មង់ត្រូវបានបោះបង់ (#${num})</b>\nការកម្មង់របស់អ្នកនៅ ${store} ត្រូវបានលុបចោល ហើយស្តុកត្រូវបានបង្វិលវិញ។${helpLine}`
    : `<b>✖ Order cancelled (#${num})</b>\nYour order at ${store} was cancelled and any reserved stock has been released.${helpLine}`
}
