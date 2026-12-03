export const INBOX_PRUNE_BATCH_SIZE = 500
export const INBOX_PRUNE_MAX_BATCHES = 20

export type InboxPruneBatchResult = {
  deletedMessages: number
  deletedAttachmentKeys: string[]
}

export type InboxPruneRunResult = {
  deletedMessages: number
  deletedAttachmentKeys: string[]
  batches: number
  capped: boolean
}

/**
 * Runs tier-based inbox message pruning in bounded batches up to maxBatches,
 * stopping early once a batch returns fewer rows than batchSize.
 */
export async function pruneInboxMessagesInBatches(
  pruneBatch: (options: { batchSize: number }) => Promise<InboxPruneBatchResult>,
  options?: { batchSize?: number; maxBatches?: number }
): Promise<InboxPruneRunResult> {
  const batchSize = Math.max(
    1,
    Math.trunc(options?.batchSize ?? INBOX_PRUNE_BATCH_SIZE)
  )
  const maxBatches = Math.max(
    1,
    Math.trunc(options?.maxBatches ?? INBOX_PRUNE_MAX_BATCHES)
  )

  let deletedMessages = 0
  let batches = 0
  let lastBatchDeleted = 0
  const attachmentKeys = new Set<string>()

  while (batches < maxBatches) {
    const batch = await pruneBatch({ batchSize })
    batches += 1
    lastBatchDeleted = batch.deletedMessages
    deletedMessages += batch.deletedMessages
    for (const key of batch.deletedAttachmentKeys) {
      attachmentKeys.add(key)
    }
    if (batch.deletedMessages < batchSize) {
      break
    }
  }

  return {
    deletedMessages,
    deletedAttachmentKeys: Array.from(attachmentKeys),
    batches,
    capped: batches === maxBatches && lastBatchDeleted >= batchSize,
  }
}
