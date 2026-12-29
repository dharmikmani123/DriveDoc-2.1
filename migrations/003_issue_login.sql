-- OWNER ONLY. The single result is a secret. Run privately, once.
-- No supplied password appears in query text or source control.
CREATE OR REPLACE FUNCTION pg_temp.drivedoc_initialize_login() RETURNS text
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog
SET password_encryption = 'scram-sha-256'
AS $issue$
DECLARE
  generated text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('drivedoc.login'));
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname='drivedoc_runtime'
      AND NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
  ) OR NOT has_schema_privilege('drivedoc_runtime','drivedoc','USAGE')
    OR (SELECT max(version) FROM drivedoc.schema_version) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Expected an uninitialized DriveDoc v1 runtime role';
  END IF;
  generated := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  EXECUTE format('ALTER ROLE drivedoc_runtime LOGIN PASSWORD %L', generated);
  RETURN generated;
END
$issue$;
SELECT pg_temp.drivedoc_initialize_login() AS private_runtime_password;
