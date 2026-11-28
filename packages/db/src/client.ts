import { drizzle } from "drizzle-orm/node-postgres"
import pg from "pg"

import * as schema from "./schema.js"

const { Pool } = pg

let pool: pg.Pool | undefined
let database: ReturnType<typeof drizzle<typeof schema>> | undefined

function decodePemCa(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim()
  if (!trimmed) return undefined
  if (trimmed.includes("BEGIN CERTIFICATE")) {
    return trimmed.replace(/\\n/g, "\n")
  }
  const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim()
  return decoded.includes("BEGIN CERTIFICATE") ? decoded : trimmed
}

export function buildPoolConfig(connectionString: string): pg.PoolConfig {
  const ca = decodePemCa(process.env.DATABASE_SSL_CA)
  const disableVerify = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "false"
  if (!ca && !disableVerify) {
    return { connectionString, max: 10 }
  }
  const parsed = new URL(connectionString)
  parsed.searchParams.delete("sslmode")
  return {
    connectionString: parsed.toString(),
    max: 10,
    ssl: {
      ...(ca ? { ca } : {}),
      rejectUnauthorized: !disableVerify,
    },
  }
}

export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error("DATABASE_URL is required")
    }
    pool = new Pool(buildPoolConfig(connectionString))
  }
  return pool
}

export function getDb() {
  if (!database) {
    database = drizzle(getPool(), { schema })
  }
  return database
}

export async function closeDb(): Promise<void> {
  await pool?.end()
  pool = undefined
  database = undefined
}

export type Database = ReturnType<typeof getDb>
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
