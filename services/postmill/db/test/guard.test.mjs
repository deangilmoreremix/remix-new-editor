import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkMigrationSql, checkAdminSql, checkDatabaseUrl, checkCommand, splitStatements } from '../guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const wrap = (body) => `BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${body};\nCOMMIT;`

test('every committed migration and admin file passes', () => {
  for (const f of readdirSync(join(here, '../migrations'))) assert.deepEqual(checkMigrationSql(readFileSync(join(here, '../migrations', f), 'utf8')).violations, [], f)
  for (const f of readdirSync(join(here, '../admin'))) assert.deepEqual(checkAdminSql(readFileSync(join(here, '../admin', f), 'utf8')).violations, [], f)
})

test('baseline is the full upstream datamodel and nothing else', () => {
  const sql = readFileSync(join(here, '../migrations/0001_postmill_baseline.sql'), 'utf8')
  const kinds = {}
  for (const s of splitStatements(sql)) { const k = s.split(/\s+/).slice(0, 2).join(' ').toUpperCase(); kinds[k] = (kinds[k] ?? 0) + 1 }
  assert.equal(kinds['CREATE TABLE'], 99)
  assert.equal(kinds['CREATE TYPE'], 8)
  for (const k of Object.keys(kinds)) assert.match(k, /^(BEGIN|COMMIT|SET LOCAL|CREATE TABLE|CREATE TYPE|CREATE INDEX|CREATE UNIQUE|ALTER TABLE)/, k)
})

test('rejects destructive, foreign-schema, extension, schema-creating and unscoped SQL', () => {
  const bad = [
    'DROP TABLE "User"', 'TRUNCATE "User"', 'DELETE FROM "User"', 'UPDATE "User" SET "email"=\'x\'', 'INSERT INTO "User" VALUES (1)',
    'ALTER TABLE "User" DROP COLUMN "email"', 'ALTER TABLE "User" RENAME TO "U2"', 'ALTER TABLE "User" ALTER COLUMN "email" TYPE int',
    'CREATE TABLE public."X" (id int)', 'ALTER TABLE auth.users ADD COLUMN x int', 'CREATE TABLE "X" (a int REFERENCES storage.objects(id))',
    'CREATE EXTENSION vector', 'CREATE SCHEMA other', 'CREATE SCHEMA IF NOT EXISTS postmill', 'GRANT ALL ON "User" TO anon',
    'CREATE FUNCTION f() RETURNS int AS $$ select 1 $$ LANGUAGE sql', 'CREATE TRIGGER t BEFORE INSERT ON "User" EXECUTE FUNCTION f()',
    'DO $$ BEGIN DROP TABLE public.customer_canary; END $$', 'DROP SCHEMA public CASCADE',
  ]
  for (const stmt of bad) assert.equal(checkMigrationSql(wrap(stmt)).ok, false, stmt)
})

test('requires the postmill search_path and ignores keywords inside quoted names', () => {
  assert.equal(checkMigrationSql('BEGIN;\nCREATE TABLE "X" (a int);\nCOMMIT;').ok, false)
  assert.equal(checkMigrationSql(wrap('CREATE TABLE "Role" ("role" TEXT NOT NULL, "user" TEXT, "database" TEXT)')).ok, true)
  assert.equal(checkMigrationSql(wrap(`CREATE TABLE "X" ("a" TEXT DEFAULT 'DROP TABLE public.x; --')`)).ok, true)
  assert.equal(checkMigrationSql(wrap('CREATE TABLE "A" (id int); -- DROP TABLE public.x')).ok, true)
})

test('DATABASE_URL must be the approved host, database and schema, with a restricted role', () => {
  const ok = 'postgresql://postmill_runtime.bzxo:pw@db.bzxohkrxcwodllketcpz.supabase.co:5432/postgres?schema=postmill'
  const opts = { allowedHost: 'bzxohkrxcwodllketcpz' }
  assert.equal(checkDatabaseUrl(ok, opts).ok, true)
  assert.equal(checkDatabaseUrl(ok.replace('?schema=postmill', ''), opts).ok, false)
  assert.equal(checkDatabaseUrl(ok.replace('schema=postmill', 'schema=public'), opts).ok, false)
  assert.equal(checkDatabaseUrl(ok.replace('bzxohkrxcwodllketcpz', 'someotherproject1234'), opts).ok, false)
  assert.equal(checkDatabaseUrl(ok.replace('/postgres', '/other'), opts).ok, false)
  assert.equal(checkDatabaseUrl(ok.replace('postmill_runtime.bzxo', 'postgres'), opts).ok, false)
  assert.equal(checkDatabaseUrl(ok, {}).ok, false)
  // pooler: the project ref is the username suffix; any other ref, a missing ref, or a look-alike host is refused
  const pool = (user, host) => `postgresql://${user}:pw@${host}:5432/postgres?schema=postmill`
  const ref = 'bzxohkrxcwodllketcpz'
  assert.equal(checkDatabaseUrl(pool(`postmill_runtime.${ref}`, 'aws-0-us-east-1.pooler.supabase.com'), opts).ok, true)
  assert.equal(checkDatabaseUrl(pool('postmill_runtime.otherprojectref1', 'aws-0-us-east-1.pooler.supabase.com'), opts).ok, false)
  assert.equal(checkDatabaseUrl(pool('postmill_runtime', 'aws-0-us-east-1.pooler.supabase.com'), opts).ok, false)
  assert.equal(checkDatabaseUrl(pool(`postgres.${ref}`, 'aws-0-us-east-1.pooler.supabase.com'), opts).ok, false)
  assert.equal(checkDatabaseUrl(pool(`postmill_runtime.${ref}`, 'pooler.supabase.com.evil.example'), opts).ok, false)
  assert.equal(checkDatabaseUrl(pool(`postmill_runtime.${ref}`, 'db.evil.example'), opts).ok, false)
  assert.equal(checkDatabaseUrl(pool('postmill_runtime', `evil-${ref}.example.com`), opts).ok, false)
  assert.equal(checkDatabaseUrl(pool('postmill_runtime', `db.${ref}.supabase.co`), opts).ok, true)
  assert.equal(checkDatabaseUrl('not a url', opts).ok, false)
  assert.equal(checkDatabaseUrl(ok.replace('postgresql:', 'mysql:'), opts).ok, false)
})

test('upstream commands that reset or push are refused', () => {
  for (const c of ['prisma db push', 'pnpm run prisma-db-push', 'prisma db push --accept-data-loss', 'prisma migrate reset', 'prisma migrate dev', 'pnpm run prisma-reset', 'pnpm run pm2-run', 'pnpm run pm2', 'pnpm pm2', 'sh docker/dev-entrypoint.sh', 'psql -c "DROP SCHEMA public"', 'prisma db push --force-reset'])
    assert.equal(checkCommand(c).ok, false, c)
  for (const c of ['prisma migrate deploy', 'prisma migrate status', 'node apps/backend/dist/main.js']) assert.equal(checkCommand(c).ok, true, c)
})

test('admin step may only create the postmill schema, two restricted roles and grants', () => {
  assert.equal(checkAdminSql("CREATE ROLE postmill_runtime LOGIN PASSWORD :'runtime_password' SUPERUSER").ok, false)
  assert.equal(checkAdminSql("CREATE ROLE evil LOGIN PASSWORD :'p' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS").ok, false)
  assert.equal(checkAdminSql('GRANT ALL ON SCHEMA public TO postmill_runtime').ok, false)
  assert.equal(checkAdminSql('DROP SCHEMA postmill').ok, false)
  assert.equal(checkAdminSql('GRANT CREATE ON SCHEMA public TO postmill_runtime').ok, false)
})
