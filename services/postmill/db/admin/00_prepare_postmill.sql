-- ONE-TIME ADMIN STEP — needs the owner's approval before it is run against the shared Supabase database.
-- Creates ONLY: the `postmill` schema, two restricted login roles, and their grants. No existing SmartVideo object is touched.
-- Run as an admin, passing passwords as psql variables so they never enter a file:
--   psql "$ADMIN_URL" -v migrator_password="$(openssl rand -hex 24)" -v runtime_password="$(openssl rand -hex 24)" -f admin/00_prepare_postmill.sql
-- Review with: node services/postmill/db/cli.mjs admin services/postmill/db/admin/00_prepare_postmill.sql
-- Rollback (reviewed by hand, only while the schema is empty or after a verified backup): see docs/postmill/DATABASE_MIGRATIONS.md.
BEGIN;
CREATE ROLE postmill_migrator LOGIN PASSWORD :'migrator_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE postmill_runtime LOGIN PASSWORD :'runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE SCHEMA IF NOT EXISTS postmill AUTHORIZATION postmill_migrator;
REVOKE ALL ON SCHEMA postmill FROM PUBLIC;
GRANT USAGE ON SCHEMA postmill TO postmill_runtime;
-- pgvector already lives in `extensions`; the roles only need to resolve its type and operators.
GRANT USAGE ON SCHEMA extensions TO postmill_migrator, postmill_runtime;
ALTER ROLE postmill_migrator SET search_path = postmill, extensions;
ALTER ROLE postmill_runtime SET search_path = postmill, extensions;
ALTER DEFAULT PRIVILEGES FOR ROLE postmill_migrator IN SCHEMA postmill GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO postmill_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE postmill_migrator IN SCHEMA postmill GRANT USAGE, SELECT ON SEQUENCES TO postmill_runtime;
COMMIT;
