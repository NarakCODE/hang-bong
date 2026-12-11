import { and, eq, sql } from "drizzle-orm"

import { getDb } from "./client.js"
import { customerBroadcastRecipients, customerBroadcasts } from "./schema.js"

export async function markBroadcastSending(
  storeId: string,
  broadcastId: string
): Promise<void> {
  const now = new Date()
  await getDb()
    .update(customerBroadcasts)
    .set({
      status: "sending",
      startedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(customerBroadcasts.id, broadcastId),
        eq(customerBroadcasts.storeId, storeId),
        eq(customerBroadcasts.status, "queued")
      )
    )
}

export async function recordBroadcastRecipientSent(input: {
  storeId: string
  broadcastId: string
  recipientId: string
  providerMessageId: string | null
}): Promise<boolean> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const [updatedRecipient] = await tx
      .update(customerBroadcastRecipients)
      .set({
        status: "sent",
        providerMessageId: input.providerMessageId,
        errorMessage: null,
        sentAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(customerBroadcastRecipients.id, input.recipientId),
          eq(customerBroadcastRecipients.broadcastId, input.broadcastId),
          eq(customerBroadcastRecipients.storeId, input.storeId),
          eq(customerBroadcastRecipients.status, "pending")
        )
      )
      .returning({ id: customerBroadcastRecipients.id })

    if (!updatedRecipient) return false

    await tx
      .update(customerBroadcasts)
      .set({
        sentCount: sql`${customerBroadcasts.sentCount} + 1`,
        startedAt: sql`coalesce(${customerBroadcasts.startedAt}, ${now})`,
        status: sql`CASE WHEN ${customerBroadcasts.sentCount} + 1 + ${customerBroadcasts.failedCount} >= ${customerBroadcasts.totalRecipients} THEN 'completed' ELSE 'sending' END`,
        completedAt: sql`CASE WHEN ${customerBroadcasts.sentCount} + 1 + ${customerBroadcasts.failedCount} >= ${customerBroadcasts.totalRecipients} THEN ${now} ELSE ${customerBroadcasts.completedAt} END`,
        updatedAt: now,
      })
      .where(
        and(
          eq(customerBroadcasts.id, input.broadcastId),
          eq(customerBroadcasts.storeId, input.storeId)
        )
      )
    return true
  })
}

export async function recordBroadcastRecipientFailed(input: {
  storeId: string
  broadcastId: string
  recipientId: string
  errorMessage: string
}): Promise<boolean> {
  const now = new Date()
  return getDb().transaction(async (tx) => {
    const [updatedRecipient] = await tx
      .update(customerBroadcastRecipients)
      .set({
        status: "failed",
        errorMessage: input.errorMessage.slice(0, 300),
        updatedAt: now,
      })
      .where(
        and(
          eq(customerBroadcastRecipients.id, input.recipientId),
          eq(customerBroadcastRecipients.broadcastId, input.broadcastId),
          eq(customerBroadcastRecipients.storeId, input.storeId),
          eq(customerBroadcastRecipients.status, "pending")
        )
      )
      .returning({ id: customerBroadcastRecipients.id })

    if (!updatedRecipient) return false

    await tx
      .update(customerBroadcasts)
      .set({
        failedCount: sql`${customerBroadcasts.failedCount} + 1`,
        startedAt: sql`coalesce(${customerBroadcasts.startedAt}, ${now})`,
        status: sql`CASE WHEN ${customerBroadcasts.sentCount} + ${customerBroadcasts.failedCount} + 1 >= ${customerBroadcasts.totalRecipients} THEN (CASE WHEN ${customerBroadcasts.sentCount} = 0 THEN 'failed' ELSE 'completed' END) ELSE 'sending' END`,
        completedAt: sql`CASE WHEN ${customerBroadcasts.sentCount} + ${customerBroadcasts.failedCount} + 1 >= ${customerBroadcasts.totalRecipients} THEN ${now} ELSE ${customerBroadcasts.completedAt} END`,
        updatedAt: now,
      })
      .where(
        and(
          eq(customerBroadcasts.id, input.broadcastId),
          eq(customerBroadcasts.storeId, input.storeId)
        )
      )
    return true
  })
}
