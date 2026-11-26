import { migrate } from "drizzle-orm/node-postgres/migrator"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { applyAuditTrigger } from "./audit-trigger.js"
import { closeDb, getDb } from "./client.js"
import { loadRootEnv } from "./load-env.js"

loadRootEnv()

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../drizzle")

await migrate(getDb(), { migrationsFolder: folder })
await applyAuditTrigger()
await closeDb()
console.log("Migrations applied")
