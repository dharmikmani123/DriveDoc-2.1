-- Read-only. On a dedicated new project, all results should be true.
SELECT
  (SELECT max(version) FROM drivedoc.schema_version) = 1 AS schema_v1,
  (SELECT count(*) FROM information_schema.tables
    WHERE table_schema='drivedoc' AND table_type='BASE TABLE') = 8 AS tables_present,
  EXISTS (SELECT 1 FROM pg_roles WHERE rolname='drivedoc_runtime' AND rolcanlogin
    AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit)) AS restricted_login,
  has_database_privilege('drivedoc_runtime',current_database(),'CONNECT') AND
    has_schema_privilege('drivedoc_runtime','drivedoc','USAGE') AND
    NOT has_schema_privilege('drivedoc_runtime','drivedoc','CREATE') AND
    has_table_privilege('drivedoc_runtime','drivedoc.sessions','INSERT') AND
    NOT has_table_privilege('drivedoc_runtime','drivedoc.schema_version','UPDATE') AND
    NOT has_column_privilege('drivedoc_runtime','drivedoc.files','quarantine','UPDATE') AS scoped_grants,
  NOT has_schema_privilege('anon','drivedoc','USAGE') AND
    NOT has_schema_privilege('authenticated','drivedoc','USAGE') AS isolated,
  NOT EXISTS (SELECT FROM drivedoc.users WHERE demo) AS no_demo_accounts,
  EXISTS (SELECT FROM storage.buckets WHERE id='drivedoc-private' AND public IS FALSE
    AND file_size_limit=5242880 AND cardinality(allowed_mime_types)=3
    AND allowed_mime_types @> ARRAY['application/pdf','image/jpeg','image/png']::text[]) AS private_bucket,
  NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='storage' AND tablename IN ('objects','buckets')
    AND roles && ARRAY['public','anon','authenticated']::name[]) AS no_client_policies;
