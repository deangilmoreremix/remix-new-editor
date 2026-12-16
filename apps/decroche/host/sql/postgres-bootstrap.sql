-- SmartSales AI on PostgreSQL: one-off bootstrap, run by an administrator (on Supabase: the `postgres` role, SQL editor or psql).
-- Creates the dedicated schema and the two roles the application needs. Safe to re-run (it also re-applies the grants).
--
--   psql "$ADMIN_DATABASE_URL" -v schema=smartsales -v owner=smartsales_owner -v app=smartsales_app \
--        -v owner_password="'...'" -v app_password="'...'" -f host/sql/postgres-bootstrap.sql
--
-- owner  runs the migrations (DATABASE_URL for `doctrine:migrations:migrate`); it owns the tables. Not used at runtime.
-- app    the runtime role (DATABASE_URL of the running app). It must NOT be a superuser, must NOT have BYPASSRLS and must NOT own
--        the tables: Row-Level Security does not apply to roles that do (or bypass it).
-- Passwords are psql variables so they never land in the repository. Existing roles are left as they are.

SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'owner') AS make_owner \gset
\if :make_owner
  CREATE ROLE :"owner" LOGIN PASSWORD :owner_password NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
\endif
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app') AS make_app \gset
\if :make_app
  CREATE ROLE :"app" LOGIN PASSWORD :app_password NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
\endif

-- Supabase: the admin role must be a member of the owner role to create a schema owned by it.
GRANT :"owner" TO CURRENT_USER;
CREATE SCHEMA IF NOT EXISTS :"schema" AUTHORIZATION :"owner";
REVOKE ALL ON SCHEMA :"schema" FROM PUBLIC;
GRANT USAGE ON SCHEMA :"schema" TO :"app";

-- Supabase API roles (PostgREST) must not reach this schema, even if it were ever exposed. Ignored on plain PostgreSQL.
SELECT format('REVOKE ALL ON SCHEMA %I FROM %I', :'schema', rolname) FROM pg_roles WHERE rolname IN ('anon', 'authenticated') \gexec

-- Pin the runtime role's schema so a bare connection (psql, a pooler) lands in the right place too.
ALTER ROLE :"app" IN DATABASE :"DBNAME" SET search_path = :"schema";
ALTER ROLE :"owner" IN DATABASE :"DBNAME" SET search_path = :"schema";

-- Check: the runtime role must be subject to Row-Level Security.
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN (:'owner', :'app');
