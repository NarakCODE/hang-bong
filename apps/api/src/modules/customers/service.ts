import { and, eq, sql } from "drizzle-orm"

import { ERROR_CODES } from "@hangbong/contracts"
import { customers, getDb, type Customer } from "@hangbong/db"

import { AppError } from "../../lib/errors.js"
import { TtlCache } from "../../lib/ttl-cache.js"

const db = getDb()

const customerCache = new TtlCache<Customer>({
  maxEntries: 10_000,
  ttlMs: 60_000,
})

function customerKey(storeId: string, telegramUserId: number): string {
  return `${storeId}:${telegramUserId}`
}

export async function upsertTelegramCustomer(input: {
  storeId: string
  telegramUserId: number
  username: string | null
  firstName: string | null
  lastName: string | null
  languageCode: string | null
}): Promise<Customer> {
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

  const [customer] = await db
    .insert(customers)
    .values({
      storeId: input.storeId,
      telegramUserId: input.telegramUserId,
      telegramUsername: input.username,
      firstName: input.firstName,
      lastName: input.lastName,
      languageCode: input.languageCode,
    })
    .onConflictDoUpdate({
      target: [customers.storeId, customers.telegramUserId],
      targetWhere: sql`${customers.telegramUserId} IS NOT NULL`,
      set: {
        telegramUsername: input.username,
        firstName: input.firstName,
        lastName: input.lastName,
        languageCode: input.languageCode,
        updatedAt: new Date(),
      },
    })
    .returning()
  if (!customer) {
    const [existing] = await db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.storeId, input.storeId),
          eq(customers.telegramUserId, input.telegramUserId)
        )
      )
      .limit(1)
    if (!existing) throw new Error("Customer upsert failed")
    customerCache.set(key, existing)
    return existing
  }
  customerCache.set(key, customer)
  return customer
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
  if (updated && updated.telegramUserId !== null) {
    customerCache.set(
      customerKey(updated.storeId, updated.telegramUserId),
      updated
    )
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
