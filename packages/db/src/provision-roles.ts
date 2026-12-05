import { pathToFileURL } from "node:url"
import pg from "pg"

import { buildPoolConfig } from "./client.js"
import { loadRootEnv } from "./load-env.js"

const { Pool } = pg

export interface RoleSqlQueryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
}

function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function resolveRolePassword(
  envName: string,
  devFallback: string
): string | null {
  const configured = process.env[envName]?.trim()
  if (configured && configured.length > 0) return configured
  if (process.env.NODE_ENV === "production") return null
  return devFallback
}

export async function applyRuntimeTableGrants(
  queryable: RoleSqlQueryable
): Promise<void> {
  const { rows: roleCheck } = await queryable.query(
    `SELECT COUNT(*)::int AS cnt FROM pg_roles WHERE rolname IN ('hangbong_owner', 'hangbong_api', 'hangbong_worker')`
  )
  const count = Number(roleCheck[0]?.cnt ?? 0)
  if (count < 3) return

  await queryable.query(`
    REVOKE ALL ON SCHEMA drizzle FROM PUBLIC, hangbong_api, hangbong_worker;
    GRANT USAGE ON SCHEMA public TO hangbong_api, hangbong_worker;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hangbong_api, hangbong_worker;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hangbong_api, hangbong_worker;
    REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM PUBLIC, hangbong_api, hangbong_worker;
  `)

  const { rows: drizzleTables } = await queryable.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'drizzle'`
  )
  for (const row of drizzleTables) {
    const name = String(row.tablename)
    await queryable.query(
      `REVOKE ALL ON TABLE drizzle."${name.replaceAll('"', '""')}" FROM PUBLIC, hangbong_api, hangbong_worker;`
    )
  }

  const { rows: auditExists } = await queryable.query(
    `SELECT to_regclass('public.platform_audit_logs') AS rel`
  )
  if (auditExists[0]?.rel) {
    await queryable.query(
      `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.platform_audit_logs FROM PUBLIC, hangbong_api, hangbong_worker;`
    )
  }
}

export async function provisionDatabaseRoles(
  queryable: RoleSqlQueryable
): Promise<void> {
  const migratorPass = resolveRolePassword(
    "MIGRATOR_DB_PASSWORD",
    "hangbong_migrator"
  )
  const apiPass = resolveRolePassword("API_DB_PASSWORD", "hangbong_api")
  const workerPass = resolveRolePassword("WORKER_DB_PASSWORD", "hangbong_worker")

  const ensureRole = async (
    roleName: string,
    optionsSql: string,
    password: string | null,
    canLogin: boolean
  ) => {
    const { rows } = await queryable.query(
      `SELECT 1 FROM pg_roles WHERE rolname = $1`,
      [roleName]
    )
    if (rows.length === 0) {
      if (canLogin && !password) {
        throw new Error(
          `Missing password environment variable while creating database role '${roleName}' in production`
        )
      }
      const pwClause = password ? ` PASSWORD ${sqlLiteral(password)}` : ""
      await queryable.query(`CREATE ROLE ${roleName} WITH ${optionsSql}${pwClause};`)
    } else if (password) {
      await queryable.query(
        `ALTER ROLE ${roleName} WITH ${optionsSql} PASSWORD ${sqlLiteral(password)};`
      )
    }
  }

  await ensureRole("hangbong_owner", "NOLOGIN NOINHERIT", null, false)
  await ensureRole("hangbong_migrator", "LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS", migratorPass, true)
  await ensureRole("hangbong_api", "LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS", apiPass, true)
  await ensureRole("hangbong_worker", "LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS", workerPass, true)

  await queryable.query(`GRANT hangbong_owner TO hangbong_migrator;`)
  await queryable.query(`
    DO $$
    DECLARE db_name text := current_database();
    BEGIN
      EXECUTE format('REVOKE CREATE ON DATABASE %I FROM PUBLIC, hangbong_api, hangbong_worker', db_name);
      EXECUTE format('GRANT CREATE ON DATABASE %I TO hangbong_owner', db_name);
      EXECUTE format('GRANT CONNECT ON DATABASE %I TO hangbong_migrator, hangbong_api, hangbong_worker', db_name);
    END
    $$;
  `)

  await queryable.query(`
    REVOKE ALL ON SCHEMA public FROM PUBLIC;
    ALTER SCHEMA public OWNER TO hangbong_owner;
    GRANT ALL ON SCHEMA public TO hangbong_owner;
    GRANT CREATE, USAGE ON SCHEMA public TO hangbong_migrator;
    GRANT USAGE ON SCHEMA public TO hangbong_api, hangbong_worker;

    CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION hangbong_owner;
    ALTER SCHEMA drizzle OWNER TO hangbong_owner;
    REVOKE ALL ON SCHEMA drizzle FROM PUBLIC, hangbong_api, hangbong_worker;
    GRANT ALL ON SCHEMA drizzle TO hangbong_owner, hangbong_migrator;

    ALTER DEFAULT PRIVILEGES FOR ROLE hangbong_owner IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hangbong_api, hangbong_worker;
    ALTER DEFAULT PRIVILEGES FOR ROLE hangbong_owner IN SCHEMA public
      REVOKE TRUNCATE ON TABLES FROM PUBLIC, hangbong_api, hangbong_worker;
    ALTER DEFAULT PRIVILEGES FOR ROLE hangbong_owner IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO hangbong_api, hangbong_worker;
  `)

  await applyRuntimeTableGrants(queryable)
}

async function main() {
  loadRootEnv()
  const adminUrl =
    process.env.ADMIN_DATABASE_URL?.trim() ||
    process.env.MIGRATE_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL?.trim()
  if (!adminUrl) {
    throw new Error("ADMIN_DATABASE_URL or DATABASE_URL is required")
  }
  const pool = new Pool(buildPoolConfig(adminUrl))
  try {
    await provisionDatabaseRoles(pool)
    console.log("Database roles provisioned")
  } finally {
    await pool.end()
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main()
}
