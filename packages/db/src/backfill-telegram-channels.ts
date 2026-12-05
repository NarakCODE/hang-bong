import { sql } from "drizzle-orm"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

import {
  backfillTelegramChannelsBatch,
  verifyTelegramChannelBackfillParity,
  type BackfillParityReport,
} from "./channels.js"
import { closeDb, getDb } from "./client.js"
import { loadRootEnv } from "./load-env.js"

export interface BackfillCliOptions {
  dryRun: boolean
  verifyOnly: boolean
  batchSize: number
}

export function parseBackfillCliArgs(argv: string[]): BackfillCliOptions {
  let dryRun = false
  let verifyOnly = false
  let batchSize = 500

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!
    if (arg === "--dry-run") {
      dryRun = true
      continue
    }
    if (arg === "--verify-only") {
      verifyOnly = true
      continue
    }
    if (arg.startsWith("--batch-size=")) {
      const raw = arg.slice("--batch-size=".length).trim()
      const parsed = Number(raw)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2000) {
        throw new Error("--batch-size must be an integer between 1 and 2000")
      }
      batchSize = parsed
      continue
    }
    if (arg === "--batch-size") {
      const raw = argv[i + 1]?.trim() ?? ""
      const parsed = Number(raw)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2000) {
        throw new Error("--batch-size must be an integer between 1 and 2000")
      }
      batchSize = parsed
      i += 1
      continue
    }
    throw new Error(`Unknown argument: ${arg}`)
  }

  return { dryRun, verifyOnly, batchSize }
}

async function estimateTelegramChannelBackfill(): Promise<{
  ambiguousStoresWithoutBotId: number
  duplicateActiveBotIds: number
  pendingConnections: number
  pendingCredentials: number
  pendingConversations: number
  pendingMessages: number
}> {
  const db = getDb()
  const [row] = await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM "stores" WHERE "bot_token_encrypted" IS NOT NULL AND "bot_id" IS NULL) AS ambiguous_stores_without_bot_id,
      (SELECT COUNT(*)::int FROM (
        SELECT "bot_id" FROM "stores"
        WHERE "bot_id" IS NOT NULL AND "deleted_at" IS NULL
        GROUP BY "bot_id" HAVING COUNT(*) > 1
      ) dup) AS duplicate_active_bot_ids,
      (SELECT COUNT(*)::int FROM "stores" s
        LEFT JOIN "channel_connections" cc
          ON cc."store_id" = s."id" AND cc."provider" = 'telegram' AND cc."external_account_id" = s."bot_id"
        WHERE s."bot_id" IS NOT NULL AND cc."id" IS NULL
      ) AS pending_connections,
      (SELECT COUNT(*)::int FROM "stores" s
        INNER JOIN "channel_connections" cc
          ON cc."store_id" = s."id" AND cc."provider" = 'telegram' AND cc."external_account_id" = s."bot_id"
        LEFT JOIN "channel_credentials" cred ON cred."connection_id" = cc."id"
        WHERE s."bot_token_encrypted" IS NOT NULL AND cred."id" IS NULL
      ) AS pending_credentials,
      (SELECT COUNT(*)::int FROM "conversations" conv
        INNER JOIN "stores" s ON s."id" = conv."store_id"
        WHERE s."bot_id" IS NOT NULL AND conv."channel" = 'telegram'
          AND (conv."connection_id" IS NULL OR conv."external_thread_id" IS NULL OR conv."contact_id" IS NULL)
      ) AS pending_conversations,
      (SELECT COUNT(*)::int FROM "messages" m
        INNER JOIN "conversations" conv ON conv."id" = m."conversation_id"
        INNER JOIN "stores" s ON s."id" = conv."store_id"
        WHERE s."bot_id" IS NOT NULL AND conv."channel" = 'telegram' AND m."connection_id" IS NULL
      ) AS pending_messages
  `).then((res) => res.rows as Array<Record<string, unknown>>)

  const n = (key: string) => Number(row?.[key] ?? 0)
  return {
    ambiguousStoresWithoutBotId: n("ambiguous_stores_without_bot_id"),
    duplicateActiveBotIds: n("duplicate_active_bot_ids"),
    pendingConnections: n("pending_connections"),
    pendingCredentials: n("pending_credentials"),
    pendingConversations: n("pending_conversations"),
    pendingMessages: n("pending_messages"),
  }
}

export async function runBackfillCli(argv: string[]): Promise<void> {
  loadRootEnv()
  const options = parseBackfillCliArgs(argv)

  if (options.verifyOnly) {
    const parity = await verifyTelegramChannelBackfillParity()
    console.log(
      JSON.stringify({ mode: "verify-only", parity }, null, 2)
    )
    if (!parity.ok) {
      process.exitCode = 1
    }
    return
  }

  if (options.dryRun) {
    const [estimate, parity] = await Promise.all([
      estimateTelegramChannelBackfill(),
      verifyTelegramChannelBackfillParity(),
    ])
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          batchSize: options.batchSize,
          estimate,
          parity,
        },
        null,
        2
      )
    )
    if (
      estimate.ambiguousStoresWithoutBotId > 0 ||
      estimate.duplicateActiveBotIds > 0
    ) {
      process.exitCode = 1
    }
    return
  }

  const estimateBefore = await estimateTelegramChannelBackfill()
  if (
    estimateBefore.ambiguousStoresWithoutBotId > 0 ||
    estimateBefore.duplicateActiveBotIds > 0
  ) {
    console.error(
      JSON.stringify(
        {
          mode: "backfill",
          error: "Aborted due to ambiguous legacy Telegram store mappings",
          estimateBefore,
        },
        null,
        2
      )
    )
    process.exitCode = 1
    return
  }

  let afterStoreId: string | null = null
  let batches = 0
  const totals = {
    processedStores: 0,
    connectionsUpserted: 0,
    credentialsUpserted: 0,
    contactsUpserted: 0,
    conversationsUpdated: 0,
    messagesUpdated: 0,
  }

  for (;;) {
    const batch = await backfillTelegramChannelsBatch({
      afterStoreId,
      batchSize: options.batchSize,
    })
    batches += 1
    totals.processedStores += batch.processedStores
    totals.connectionsUpserted += batch.connectionsUpserted
    totals.credentialsUpserted += batch.credentialsUpserted
    totals.contactsUpserted += batch.contactsUpserted
    totals.conversationsUpdated += batch.conversationsUpdated
    totals.messagesUpdated += batch.messagesUpdated
    afterStoreId = batch.nextAfterStoreId
    if (batch.done) break
  }

  const parity: BackfillParityReport =
    await verifyTelegramChannelBackfillParity()

  console.log(
    JSON.stringify(
      {
        mode: "backfill",
        batchSize: options.batchSize,
        batches,
        totals,
        parity,
      },
      null,
      2
    )
  )

  if (!parity.ok) {
    process.exitCode = 1
  }
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href

if (isEntrypoint) {
  runBackfillCli(process.argv.slice(2))
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({
          mode: "backfill",
          error: error instanceof Error ? error.message : String(error),
        })
      )
      process.exitCode = 1
    })
    .finally(async () => {
      await closeDb().catch(() => {})
    })
}
