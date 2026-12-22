// Tests for the narrow allow-list additions made for migration 0003 (upstream v2.0.0 delta), and proof that everything the guard
// rejected before is still rejected.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkMigrationSql, splitStatements } from '../guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const wrap = (...body) => `BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${body.join(';\n')};\nCOMMIT;`
const ok = (...b) => assert.deepEqual(checkMigrationSql(wrap(...b)).violations, [], b.join('; '))
const no = (b, re) => {
  const r = checkMigrationSql(wrap(...[].concat(b)))
  assert.equal(r.ok, false, `should be rejected: ${[].concat(b).join('; ')}`)
  if (re) assert.match(r.violations.map((v) => v.why).join(' | '), re, [].concat(b).join('; '))
}
const UNIQ = 'CREATE UNIQUE INDEX "UsedCodes_code_key" ON "UsedCodes"("code")'

test('ALTER TYPE ... ADD VALUE: allowed only for postmill."Enum" with a plain label', () => {
  ok('ALTER TYPE postmill."CreationMethod" ADD VALUE \'IMPORT\'')
  ok('alter type postmill."CreationMethod" add value \'IMPORT\'')
  ok('ALTER TYPE "postmill"."CreationMethod" ADD VALUE \'IMPORT\'')
  no('ALTER TYPE "CreationMethod" ADD VALUE \'IMPORT\'', /postmill\."Enum"/)
  no('ALTER TYPE public."E" ADD VALUE \'X\'', /outside the postmill schema/)
  no('ALTER TYPE extensions.vector ADD VALUE \'X\'', /outside the postmill schema/)
  no('ALTER TYPE pg_catalog.text ADD VALUE \'X\'', /outside the postmill schema/)
  ok('ALTER TYPE postmill."CreationMethod" ADD VALUE IF NOT EXISTS \'IMPORT\'')
  no('ALTER TYPE "CreationMethod" ADD VALUE IF NOT EXISTS \'IMPORT\'', /postmill\."Enum"/)
  no('ALTER TYPE postmill."E" ADD VALUE IF EXISTS \'X\'', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE IF NOT \'X\'', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE \'X\' BEFORE \'Y\'', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE \'X\' AFTER \'Y\'', /allow-list/)
  no('ALTER TYPE postmill."E" RENAME VALUE \'X\' TO \'Y\'', /allow-list/)
  no('ALTER TYPE postmill."E" RENAME TO "F"', /allow-list/)
  no('ALTER TYPE postmill."E" OWNER TO postgres', /allow-list/)
  no('ALTER TYPE postmill."E" SET SCHEMA public', /allow-list/)
  no('ALTER TYPE postmill."E" ADD ATTRIBUTE a int', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE E\'X\'', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE $$X$$', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE $q$X$q$', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE \'\'', /1 to 63/)
  no(`ALTER TYPE postmill."E" ADD VALUE '${'x'.repeat(64)}'`, /1 to 63/)
  no('ALTER TYPE postmill."E" ADD VALUE \'A\', ADD VALUE \'B\'', /allow-list/)
  no('ALTER TYPE postmill."E" ADD VALUE :\'v\'', /allow-list|psql variable/)
  no('ALTER TYPE postmill."E" ADD VALUE $1', /allow-list|Bind/)
  no('ALTER TYPE postmill."E" ADD VALUE \'X\' DROP TABLE postmill."User"', /allow-list/)
})

test('ALTER COLUMN ... DROP NOT NULL: allowed only on a postmill-qualified table, alone or next to ADD COLUMN', () => {
  ok('ALTER TABLE postmill."UsedCodes" ALTER COLUMN "orgId" DROP NOT NULL')
  ok('ALTER TABLE postmill."Post" ADD COLUMN "a" JSONB, ADD COLUMN "n" INTEGER NOT NULL DEFAULT 0, ALTER COLUMN "publishDate" DROP NOT NULL, ALTER COLUMN "integrationId" DROP NOT NULL')
  ok('ALTER TABLE "postmill"."A" ALTER COLUMN "b" DROP NOT NULL')
  no('ALTER TABLE "UsedCodes" ALTER COLUMN "orgId" DROP NOT NULL', /postmill\."Table"/)
  no('ALTER TABLE public."UsedCodes" ALTER COLUMN "orgId" DROP NOT NULL', /outside the postmill schema/)
  no('ALTER TABLE auth.users ALTER COLUMN id DROP NOT NULL', /outside the postmill schema/)
  no('ALTER TABLE extensions."T" ALTER COLUMN id DROP NOT NULL', /outside the postmill schema/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" SET NOT NULL', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP DEFAULT', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" SET DEFAULT 1', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" TYPE text', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP IDENTITY', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP EXPRESSION', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL, DROP COLUMN "c"', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" DROP COLUMN "c", ALTER COLUMN "b" DROP NOT NULL', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL, DROP CONSTRAINT "k"', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL, RENAME TO "B"', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL, OWNER TO postgres', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL CASCADE', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL, ALTER COLUMN "c" DROP NOT NULL x', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN public.b DROP NOT NULL', /ADD COLUMN or ADD CONSTRAINT/)
  no('ALTER TABLE postmill."A" ALTER COLUMN "b" DROP NOT NULL; DROP TABLE postmill."A"', /DROP/)
  no('ALTER TABLE postmill."A" ENABLE ROW LEVEL SECURITY', /ADD COLUMN or ADD CONSTRAINT/)
  // DROP is only forgiven inside the exact `ALTER COLUMN <name> DROP NOT NULL` shape: it is still caught elsewhere in the statement.
  no('ALTER TABLE postmill."A" ADD COLUMN x int DEFAULT (SELECT 1), ALTER COLUMN "b" DROP NOT NULL', /SELECT/)
  no('ALTER TABLE postmill."A" ADD COLUMN x int DEFAULT pg_sleep(1), ALTER COLUMN "b" DROP NOT NULL', /pg_sleep/)
  no('ALTER TABLE postmill."A" ADD COLUMN x int REFERENCES public."T"(id), ALTER COLUMN "b" DROP NOT NULL', /public/)
})

test('DROP INDEX: only postmill."<table>_..._idx" that the same file replaces with a UNIQUE "<table>_..._key"', () => {
  ok('DROP INDEX postmill."UsedCodes_code_idx"', UNIQ)
  ok(UNIQ, 'DROP INDEX postmill."UsedCodes_code_idx"') // order inside the transaction does not matter
  ok('DROP INDEX postmill."EmailLog_provider_providerMessageId_idx"', 'CREATE UNIQUE INDEX "EmailLog_provider_providerMessageId_toAddress_key" ON "EmailLog"("provider","providerMessageId","toAddress")')
  ok('DROP INDEX "postmill"."UsedCodes_code_idx"', UNIQ)
  ok('DROP INDEX postmill."UsedCodes_code_idx"', 'CREATE UNIQUE INDEX "UsedCodes_code_key" ON postmill."UsedCodes"("code")')
  // not replaced in the file, or replaced by something that is not a stricter unique index on the same table
  no('DROP INDEX postmill."UsedCodes_code_idx"', /stricter UNIQUE index/)
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'CREATE INDEX "UsedCodes_code_key" ON "UsedCodes"("code")'], /stricter UNIQUE index/)
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'CREATE UNIQUE INDEX "UsedCodes_code_key" ON "Other"("code")'], /stricter UNIQUE index/)
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'CREATE UNIQUE INDEX "Zzz_code_key" ON "UsedCodes"("code")'], /stricter UNIQUE index/)
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'CREATE UNIQUE INDEX "UsedCodes_code_unique" ON "UsedCodes"("code")'], /stricter UNIQUE index/)
  no(['DROP INDEX postmill."User_email_idx"', UNIQ], /stricter UNIQUE index/)
  // wrong shape
  no(['DROP INDEX "UsedCodes_code_idx"', UNIQ], /postmill-qualified/)
  no(['DROP INDEX UsedCodes_code_idx', UNIQ], /postmill-qualified/)
  no(['DROP INDEX public."UsedCodes_code_idx"', UNIQ], /postmill-qualified/)
  no(['DROP INDEX extensions."UsedCodes_code_idx"', UNIQ], /postmill-qualified/)
  no(['DROP INDEX postmill."AIContentEmbedding_x"', UNIQ], /_idx/)
  no(['DROP INDEX postmill."UsedCodes_code_key"', UNIQ], /_idx/)
  no(['DROP INDEX IF EXISTS postmill."UsedCodes_code_idx"', UNIQ], /DROP/)
  no(['DROP INDEX CONCURRENTLY postmill."UsedCodes_code_idx"', UNIQ], /DROP/)
  no(['DROP INDEX postmill."UsedCodes_code_idx" CASCADE', UNIQ], /DROP/)
  no(['DROP INDEX postmill."UsedCodes_code_idx" RESTRICT', UNIQ], /DROP/)
  no(['DROP INDEX postmill."UsedCodes_code_idx", postmill."User_email_idx"', UNIQ], /DROP/)
  no(['DROP INDEX postmill."UsedCodes_code_idx", public.x', UNIQ], /DROP/)
  no(['DROP INDEX "postmill.UsedCodes_code_idx"', UNIQ], /postmill-qualified/) // one quoted identifier containing a dot is not a schema qualification
  no(['DROP INDEX "Postmill"."UsedCodes_code_idx"', UNIQ], /postmill-qualified/) // case differs: another schema
  no(['DROP INDEX postmill . "UsedCodes_code_idx" . x', UNIQ], /DROP|postmill-qualified/)
  no(['DROP INDEX postmill."UsedCodes_code_idx"; DROP TABLE postmill."User"', UNIQ], /DROP is not allowed/)
  no(['DROP INDEX $$postmill.UsedCodes_code_idx$$', UNIQ], /DROP/)
  no(['DROP INDEX postmill."UsedCodes_code_idx" ON x', UNIQ], /DROP/)
})

test('partial indexes: WHERE predicate is allowed but scanned (no sub-select, no calls, no foreign schema, no LIKE)', () => {
  ok('CREATE UNIQUE INDEX "A_org_active_key" ON "A" ("organizationId") WHERE "isActive" = true')
  ok('CREATE UNIQUE INDEX "B_k" ON "B" ("k") WHERE "organizationId" IS NULL AND "isSystem" = true')
  ok('CREATE UNIQUE INDEX "C_k" ON "C" ("a", "b") WHERE "b" IS NOT NULL AND "b" <> \'missing\'')
  ok('CREATE INDEX "F_idx" ON "F" ("createdAt") WHERE "deletedAt" IS NULL AND ("metadata" -> \'x\' = \'true\'::jsonb OR "metadata" ->> \'x\' ~~ \'claimed:%\')')
  ok('CREATE INDEX "F_v5" ON "F" ("id") WHERE NOT ("keys" @> ARRAY[\'v5\']::text[])')
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE "id" IN (SELECT id FROM public.customer_canary)', /SELECT|FROM|public/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE pg_sleep(1) IS NULL', /pg_sleep/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE public.f("id")', /public|Call to/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE "id" = \'public.t\'::regclass', /REGCLASS/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE "id" LIKE \'a%\'', /LIKE/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE EXISTS (SELECT 1)', /SELECT/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE "id" = $1', /Bind parameter/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE "id" = :\'v\'', /psql variable/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE', /allow-list/)
  no('CREATE INDEX "F_i" ON "F" ("id") WHERE "a" = 1; DROP TABLE postmill."F"', /DROP/)
  no('CREATE INDEX CONCURRENTLY "F_i" ON "F" ("id") WHERE "a" = 1', /allow-list/)
  no('CREATE INDEX "F_i" ON public."F" ("id") WHERE "a" = 1', /outside the postmill schema/)
})

test('everything rejected before the v2 additions is still rejected', () => {
  for (const s of ['DROP TABLE postmill."User"', 'DROP TABLE public."User"', 'DROP SCHEMA postmill CASCADE', 'DROP SCHEMA public', 'DROP TYPE postmill."E"', 'DROP EXTENSION vector',
    'DROP VIEW v', 'DROP FUNCTION f()', 'DROP ROLE postmill_runtime', 'DROP DATABASE postgres', 'TRUNCATE postmill."User"', 'TRUNCATE TABLE ONLY postmill."User" CASCADE',
    'GRANT ALL ON postmill."User" TO anon', 'GRANT SELECT ON public.customer_canary TO postmill_runtime', 'GRANT USAGE ON SCHEMA public TO postmill_runtime', 'REVOKE ALL ON SCHEMA postmill FROM postmill_runtime',
    'ALTER TABLE public."User" ADD COLUMN x int', 'ALTER TABLE auth.users ADD COLUMN x int', 'ALTER TABLE extensions."T" ADD COLUMN x int', 'ALTER TYPE public."E" ADD VALUE \'x\'', 'ALTER SCHEMA postmill RENAME TO x',
    'ALTER ROLE postmill_runtime SUPERUSER', 'ALTER DATABASE postgres SET search_path = public', 'ALTER EXTENSION vector UPDATE', 'CREATE EXTENSION vector', 'CREATE SCHEMA other',
    'DO $$ BEGIN EXECUTE \'DROP TABLE postmill."User"\'; END $$', 'DO $x$ BEGIN PERFORM 1; END $x$', 'EXECUTE format(\'DROP INDEX %I\', \'x\')', 'CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$',
    'CREATE TRIGGER t BEFORE INSERT ON postmill."User" EXECUTE FUNCTION f()', 'DELETE FROM postmill."User"', 'UPDATE postmill."User" SET "email" = \'x\'', 'INSERT INTO postmill."User" DEFAULT VALUES',
    'ALTER TABLE postmill."User" DROP COLUMN "email"', 'ALTER TABLE postmill."User" RENAME TO "U2"', 'ALTER TABLE postmill."User" ALTER COLUMN "email" TYPE int', 'ALTER TABLE postmill."User" ALTER COLUMN "email" SET NOT NULL',
    'ALTER TABLE postmill."User" DROP CONSTRAINT "k"', 'ALTER TABLE postmill."User" DISABLE TRIGGER ALL', 'CREATE INDEX CONCURRENTLY i ON "A"(a)', 'CREATE VIEW v AS SELECT 1', 'CREATE SEQUENCE s', 'SET ROLE postgres', 'SELECT 1'])
    no(s)
  // quoted-identifier tricks around the new forms
  no('DROP "INDEX" postmill."X_idx"')
  no('"DROP" INDEX postmill."X_idx"')
  no('ALTER "TYPE" postmill."E" ADD VALUE \'X\'')
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'DROP/**/TABLE postmill."User"', UNIQ])
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'DROP -- x\nTABLE postmill."User"', UNIQ])
  no(['DROP INDEX postmill."UsedCodes_code_idx"', 'DO $$ BEGIN DROP TABLE postmill."User"; END $$', UNIQ])
  // a dollar-quoted or comment-wrapped DROP never hides a statement
  assert.equal(checkMigrationSql('BEGIN; SET LOCAL search_path = postmill, extensions; DROP INDEX postmill."UsedCodes_code_idx"; CREATE UNIQUE INDEX "UsedCodes_code_key" ON "UsedCodes"("code"); COMMIT; DROP TABLE postmill."User";').ok, false)
  assert.equal(checkMigrationSql(`BEGIN; SET LOCAL search_path = postmill, extensions; ALTER TYPE postmill."E" ADD VALUE 'x' /* ; */; COMMIT;`).ok, true)
  assert.equal(checkMigrationSql('BEGIN; SET LOCAL search_path = postmill, extensions; ALTER TYPE postmill."E" ADD VALUE \'x\\\'; DROP TABLE postmill."User"; --\'; COMMIT;').ok, false)
  // the wrapper is still mandatory
  assert.equal(checkMigrationSql('ALTER TYPE postmill."E" ADD VALUE \'X\';').ok, false)
  assert.equal(checkMigrationSql('BEGIN; ALTER TYPE postmill."E" ADD VALUE \'X\'; COMMIT;').ok, false)
})

test('0003_postmill_v2_delta.sql passes and contains exactly the reviewed statement kinds', () => {
  const sql = readFileSync(join(here, '../migrations/0003_postmill_v2_delta.sql'), 'utf8')
  assert.deepEqual(checkMigrationSql(sql).violations, [])
  const kinds = {}
  for (const s of splitStatements(sql)) {
    const w = s.replace(/\s+/g, ' ').split(' ')
    let k = `${w[0]} ${w[1]}`.toUpperCase()
    if (k === 'ALTER TABLE') { const dnn = (s.match(/DROP NOT NULL/g) ?? []).length; const add = (s.match(/ADD COLUMN/g) ?? []).length; kinds['  (ADD COLUMN clauses)'] = (kinds['  (ADD COLUMN clauses)'] ?? 0) + add; kinds['  (DROP NOT NULL clauses)'] = (kinds['  (DROP NOT NULL clauses)'] ?? 0) + dnn; if (/ADD CONSTRAINT/.test(s)) k = 'ALTER TABLE ADD CONSTRAINT' }
    kinds[k] = (kinds[k] ?? 0) + 1
  }
  assert.equal(kinds['CREATE TABLE'], 15)
  assert.equal(kinds['CREATE TYPE'], 1)
  assert.equal(kinds['ALTER TYPE'], 1)
  assert.equal(kinds['DROP INDEX'], 2)
  assert.equal(kinds['ALTER TABLE ADD CONSTRAINT'], 27)
  assert.equal(kinds['  (ADD COLUMN clauses)'], 68)
  assert.equal(kinds['  (DROP NOT NULL clauses)'], 4)
  assert.equal((kinds['CREATE INDEX'] ?? 0) + (kinds['CREATE UNIQUE'] ?? 0), 67 + 8)
  for (const k of Object.keys(kinds)) assert.match(k, /^(BEGIN|COMMIT|SET LOCAL|CREATE TABLE|CREATE TYPE|CREATE INDEX|CREATE UNIQUE|ALTER TABLE|ALTER TYPE|DROP INDEX| {2}\()/, k)
  // mutating the reviewed file in any destructive way makes the guard reject it
  for (const bad of ['\nDROP TABLE postmill."Post";', '\nTRUNCATE postmill."Post";', '\nDELETE FROM postmill."Post";', '\nDROP SCHEMA postmill CASCADE;', '\nGRANT ALL ON postmill."Post" TO public;'])
    assert.equal(checkMigrationSql(sql.replace(/\nCOMMIT;\s*$/, `${bad}\nCOMMIT;`)).ok, false, bad)
})
