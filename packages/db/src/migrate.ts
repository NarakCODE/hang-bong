import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"

import { applyAuditTrigger } from "./audit-trigger.js"
import { buildPoolConfig } from "./client.js"
import { loadRootEnv } from "./load-env.js"
import { applyRuntimeTableGrants } from "./provision-roles.js"
import * as schema from "./schema.js"

const { Pool } = pg

loadRootEnv()

const migrateUrl =
  process.env.MIGRATE_DATABASE_URL?.trim() ||
  process.env.ADMIN_DATABASE_URL?.trim() ||
  process.env.DATABASE_URL?.trim()

if (!migrateUrl) {
  throw new Error("MIGRATE_DATABASE_URL or DATABASE_URL is required to migrate")
}

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../drizzle")
const pool = new Pool(buildPoolConfig(migrateUrl))
const client = await pool.connect()

try {
  await client.query("SET lock_timeout = '10s'")
  await client.query("SET statement_timeout = '120s'")
  await client.query("SELECT pg_advisory_lock(hashtext('hangbong_drizzle_migrate'))")

  const { rows: ownerCheck } = await client.query<{ is_member: boolean }>(
    `SELECT pg_has_role(current_user, 'hangbong_owner', 'MEMBER') AS is_member`
  ).catch(() => ({ rows: [{ is_member: false }] }))

  if (ownerCheck[0]?.is_member) {
    await client.query("SET ROLE hangbong_owner")
  }

  await migrate(drizzle(client, { schema }), { migrationsFolder: folder })
  await applyAuditTrigger(client)
  await applyRuntimeTableGrants(client)
} finally {
  await client.query("RESET ROLE").catch(() => {})
  await client
    .query("SELECT pg_advisory_unlock(hashtext('hangbong_drizzle_migrate'))")
    .catch(() => {})
  client.release()
  await pool.end()
}

console.log("Migrations applied")
