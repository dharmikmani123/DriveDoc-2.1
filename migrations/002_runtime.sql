-- Run once as the schema owner on the new Supabase project.
-- Stop on a pre-existing role. Never reuse an unrelated principal.
BEGIN;
CREATE ROLE drivedoc_runtime NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE;
REVOKE ALL ON SCHEMA drivedoc FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA drivedoc FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA drivedoc TO drivedoc_runtime;
GRANT SELECT ON drivedoc.schema_version,drivedoc.users,drivedoc.vehicles,drivedoc.messages,drivedoc.incidents,drivedoc.files,drivedoc.sessions,drivedoc.cleanup TO drivedoc_runtime;
GRANT INSERT ON drivedoc.users,drivedoc.vehicles,drivedoc.messages,drivedoc.incidents,drivedoc.files TO drivedoc_runtime;
GRANT UPDATE (state,share,share_until) ON drivedoc.incidents TO drivedoc_runtime;
GRANT UPDATE (done) ON drivedoc.files TO drivedoc_runtime;
GRANT DELETE ON drivedoc.files TO drivedoc_runtime;
GRANT INSERT,UPDATE,DELETE ON drivedoc.sessions,drivedoc.cleanup TO drivedoc_runtime;
COMMIT;
