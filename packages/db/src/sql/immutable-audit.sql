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
