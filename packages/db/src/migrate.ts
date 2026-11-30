import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { applyAuditTrigger } from "./audit-trigger.js"
import { closeDb, getPool } from "./client.js"
import { loadRootEnv } from "./load-env.js"
import * as schema from "./schema.js"

loadRootEnv()

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../drizzle")
const client = await getPool().connect()

try {
  await client.query("SET lock_timeout = '10s'")
  await client.query("SET statement_timeout = '120s'")
  await client.query("SELECT pg_advisory_lock(hashtext('hangbong_drizzle_migrate'))")

  await migrate(drizzle(client, { schema }), { migrationsFolder: folder })
  await applyAuditTrigger(client)
} finally {
  await client
    .query("SELECT pg_advisory_unlock(hashtext('hangbong_drizzle_migrate'))")
    .catch(() => {})
  client.release()
  await closeDb()
}

console.log("Migrations applied")
