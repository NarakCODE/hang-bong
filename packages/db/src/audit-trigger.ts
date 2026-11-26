import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { getPool } from "./client.js"

const FALLBACK_SQL = `
CREATE OR REPLACE FUNCTION hangbong_forbid_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'platform_audit_logs is immutable';
END;
$$;

DROP TRIGGER IF EXISTS platform_audit_logs_no_mutation ON platform_audit_logs;

CREATE TRIGGER platform_audit_logs_no_mutation
BEFORE UPDATE OR DELETE ON platform_audit_logs
FOR EACH ROW
EXECUTE FUNCTION hangbong_forbid_audit_mutation();
`

export async function applyAuditTrigger(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    resolve(here, "sql/immutable-audit.sql"),
    resolve(here, "../src/sql/immutable-audit.sql"),
  ]
  const path = candidates.find((candidate) => existsSync(candidate))
  await getPool().query(path ? readFileSync(path, "utf8") : FALLBACK_SQL)
}
