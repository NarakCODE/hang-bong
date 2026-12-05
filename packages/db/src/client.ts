import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import pg from "pg"

const { Pool } = pg

const DEFAULT_POOL_MAX = 5
const DEFAULT_IDLE_TIMEOUT_MS = 15_000
const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000
const DEFAULT_STATEMENT_TIMEOUT_MS = 30_000
const DEFAULT_IDLE_IN_TX_TIMEOUT_MS = 30_000

let pool: pg.Pool | undefined
let database: ReturnType<typeof drizzle> | undefined

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  allowZero = false
): number {
  const trimmed = raw?.trim()
  if (!trimmed) return fallback
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed)) return fallback
  if (allowZero ? parsed < 0 : parsed <= 0) return fallback
  return parsed
}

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
  const statementTimeout = parsePositiveInt(
    process.env.DATABASE_STATEMENT_TIMEOUT_MS,
    DEFAULT_STATEMENT_TIMEOUT_MS,
    true
  )
  const idleInTransactionTimeout = parsePositiveInt(
    process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS,
    DEFAULT_IDLE_IN_TX_TIMEOUT_MS,
    true
  )
  const base: pg.PoolConfig = {
    max: parsePositiveInt(process.env.DATABASE_POOL_MAX, DEFAULT_POOL_MAX),
    idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
    keepAlive: true,
    ...(statementTimeout > 0 ? { statement_timeout: statementTimeout } : {}),
    ...(idleInTransactionTimeout > 0
      ? { idle_in_transaction_session_timeout: idleInTransactionTimeout }
      : {}),
  }
  if (!ca && !disableVerify) {
    return { ...base, connectionString }
  }
  const parsed = new URL(connectionString)
  parsed.searchParams.delete("sslmode")
  return {
    ...base,
    connectionString: parsed.toString(),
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
    pool.on("error", (error) => {
      console.error(
        JSON.stringify({
          scope: "pg-pool",
          name: error.name,
          message: error.message,
        })
      )
    })
  }
  return pool
}

export function getDb() {
  if (!database) {
    database = drizzle(getPool())
  }
  return database
}

export async function pingDb(): Promise<void> {
  await getPool().query("SELECT 1")
}

export async function closeDb(): Promise<void> {
  await pool?.end()
  pool = undefined
  database = undefined
}

export async function withTenantTx<T>(
  storeId: string,
  fn: (tx: Transaction) => Promise<T>
): Promise<T> {
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!UUID_RE.test(storeId)) {
    throw new Error("Valid storeId UUID is required for withTenantTx")
  }
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.store_id', ${storeId}, true)`)
    return fn(tx)
  })
}

export async function getCurrentTenantStoreId(
  tx: Transaction
): Promise<string | null> {
  const res = await tx.execute<{ store_id: string | null }>(
    sql`SELECT NULLIF(current_setting('app.store_id', true), '') AS store_id`
  )
  return res.rows[0]?.store_id ?? null
}

export type Database = ReturnType<typeof getDb>
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
