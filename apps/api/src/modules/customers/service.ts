import { and, eq } from "drizzle-orm"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  channelContacts,
  customers,
  findCustomerChannelContact,
  getActiveTelegramConnection,
  getDb,
  upsertChannelContact,
  type Customer,
} from "@hangbong/db"

import { AppError } from "../../lib/errors.js"
import { TtlCache } from "../../lib/ttl-cache.js"

const db = getDb()

export type CustomerWithTelegram = Customer & {
  telegramUserId: number | null
  telegramUsername: string | null
}

const customerCache = new TtlCache<CustomerWithTelegram>({
  maxEntries: 10_000,
  ttlMs: 60_000,
})

function customerKey(storeId: string, telegramUserId: number): string {
  return `${storeId}:${telegramUserId}`
}

export async function upsertTelegramCustomer(input: {
  storeId: string
  connectionId?: string
  telegramUserId: number
  username: string | null
  firstName: string | null
  lastName: string | null
  languageCode: string | null
}): Promise<CustomerWithTelegram> {
  const key = customerKey(input.storeId, input.telegramUserId)
  const cached = customerCache.get(key)
  if (
    cached &&
    cached.telegramUsername === input.username &&
    cached.firstName === input.firstName &&
    cached.lastName === input.lastName &&
    cached.languageCode === input.languageCode
  ) {
    return cached
  }

  let connectionId = input.connectionId
  if (!connectionId) {
    const active = await getActiveTelegramConnection(input.storeId)
    if (!active) {
      throw new AppError(
        ERROR_CODES.BOT_TOKEN_INVALID,
        409,
        "Telegram bot is not connected for this store"
      )
    }
    connectionId = active.connection.id
  }

  const { customer, contact } = await upsertChannelContact({
    storeId: input.storeId,
    connectionId,
    provider: "telegram",
    externalUserId: String(input.telegramUserId),
    username: input.username,
    firstName: input.firstName,
    lastName: input.lastName,
    locale: input.languageCode,
  })

  const numericId = Number(contact.externalUserId)
  const hydrated: CustomerWithTelegram = {
    ...customer,
    telegramUserId: Number.isSafeInteger(numericId)
      ? numericId
      : input.telegramUserId,
    telegramUsername: contact.username ?? input.username,
  }
  customerCache.set(key, hydrated)
  return hydrated
}

export async function updateCustomerAvatar(
  customerId: string,
  avatarUrl: string | null
): Promise<void> {
  const [updated] = await db
    .update(customers)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(eq(customers.id, customerId))
    .returning()
  if (!updated) return
  await db
    .update(channelContacts)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(
      and(
        eq(channelContacts.storeId, updated.storeId),
        eq(channelContacts.customerId, customerId)
      )
    )
  const tgContact = await findCustomerChannelContact(
    updated.storeId,
    updated.id,
    "telegram"
  )
  const tgId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (Number.isSafeInteger(tgId)) {
    customerCache.set(customerKey(updated.storeId, tgId), {
      ...updated,
      telegramUserId: tgId,
      telegramUsername: tgContact?.username ?? null,
    })
  }
}

export async function requireCustomer(
  storeId: string,
  customerId: string
): Promise<Customer> {
  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)))
    .limit(1)
  if (!customer) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Customer not found")
  }
  return customer
}
