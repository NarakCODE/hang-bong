import { and, eq } from "drizzle-orm"

import { ERROR_CODES } from "@hangbong/contracts"
import { customers, getDb, type Customer } from "@hangbong/db"

import { AppError } from "../../lib/errors.js"

const db = getDb()

export async function upsertTelegramCustomer(input: {
  storeId: string
  telegramUserId: number
  username: string | null
  firstName: string | null
  lastName: string | null
  languageCode: string | null
}): Promise<Customer> {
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
    return existing
  }
  return customer
}

export async function updateCustomerAvatar(
  customerId: string,
  avatarUrl: string | null
): Promise<void> {
  await db
    .update(customers)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(eq(customers.id, customerId))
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
