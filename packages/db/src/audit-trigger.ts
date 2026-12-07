import { getPool } from "./client.js"

const IMMUTABLE_AUDIT_SQL = `
CREATE OR REPLACE FUNCTION hangbong_forbid_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'platform_audit_logs is immutable';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'platform_audit_logs_no_mutation'
      AND tgrelid = 'platform_audit_logs'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER platform_audit_logs_no_mutation
    BEFORE UPDATE OR DELETE ON platform_audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION hangbong_forbid_audit_mutation();
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION hangbong_forbid_order_location_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.delivery_location_json IS NOT NULL
    AND NEW.delivery_location_json IS DISTINCT FROM OLD.delivery_location_json THEN
    RAISE EXCEPTION 'orders.delivery_location_json is immutable';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'orders_delivery_location_immutable'
      AND tgrelid = 'orders'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER orders_delivery_location_immutable
    BEFORE UPDATE ON orders
    FOR EACH ROW
    EXECUTE FUNCTION hangbong_forbid_order_location_mutation();
  END IF;
END
$$;
`

export interface AuditTriggerQueryable {
  query: (sql: string) => Promise<unknown>
}

export async function applyAuditTrigger(
  queryable: AuditTriggerQueryable = getPool()
): Promise<void> {
  await queryable.query(IMMUTABLE_AUDIT_SQL)
}
