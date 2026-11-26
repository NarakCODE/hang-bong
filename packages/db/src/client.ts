import { drizzle } from "drizzle-orm/node-postgres"
import pg from "pg"

import * as schema from "./schema.js"

const { Pool } = pg

let pool: pg.Pool | undefined
let database: ReturnType<typeof drizzle<typeof schema>> | undefined

export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error("DATABASE_URL is required")
    }
    pool = new Pool({ connectionString, max: 10 })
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
