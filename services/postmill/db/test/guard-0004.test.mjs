// Migration 0004 (Mastra agent-memory tables) needed NO change to the guard: every statement is a CREATE TABLE / ADD COLUMN / ADD CONSTRAINT /
// CREATE [UNIQUE] INDEX the guard already allowed. These tests pin that, and pin the things 0004 deliberately leaves out: Mastra's own init() also
// emits a function, a trigger, REPLICA IDENTITY, DO blocks and CREATE SCHEMA, and the guard must keep rejecting every one of them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkMigrationSql, splitStatements } from '../guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const file = readFileSync(join(here, '../migrations/0004_postmill_mastra_tables.sql'), 'utf8')
const wrap = (...body) => `BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${body.join(';\n')};\nCOMMIT;`
const no = (b, re) => {
  const r = checkMigrationSql(wrap(...[].concat(b)))
  assert.equal(r.ok, false, `should be rejected: ${[].concat(b).join('; ')}`)
  if (re) assert.match(r.violations.map((v) => v.why).join(' | '), re)
}

test('0004 passes the unchanged guard', () => {
  assert.deepEqual(checkMigrationSql(file).violations, [])
})

test('0004 contents: counts, schema-qualified, nothing destructive, nothing outside postmill', () => {
  const stmts = splitStatements(file).map((s) => s.replace(/\s+/g, ' '))
  const count = (re) => stmts.filter((s) => re.test(s)).length
  assert.equal(count(/^CREATE TABLE postmill\.mastra_\w+ \(/), 38)
  assert.equal(count(/^ALTER TABLE postmill\.mastra_scorers ADD COLUMN /), 6)
  assert.equal(count(/^ALTER TABLE ONLY postmill\.mastra_\w+ ADD CONSTRAINT \w+ PRIMARY KEY/), 37)
  assert.equal(count(/^ALTER TABLE ONLY postmill\.mastra_workflow_snapshot ADD CONSTRAINT \w+ UNIQUE \(workflow_name, run_id\)/), 1)
  assert.equal(count(/^CREATE INDEX /), 47)
  assert.equal(count(/^CREATE UNIQUE INDEX /), 11)
  assert.equal(stmts.length, 38 + 6 + 38 + 58 + 3) // + BEGIN, SET LOCAL, COMMIT
  assert.equal(count(/\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE|FUNCTION|TRIGGER|EXTENSION|SCHEMA|REPLICA|DO)\b/i), 0)
  assert.ok(!/\bpublic\b/i.test(file.replace(/^--.*$/gm, '')), 'no reference to the public schema outside comments')
  for (const s of stmts.filter((x) => /^CREATE (UNIQUE )?INDEX/.test(x))) assert.match(s, / ON postmill\.mastra_/)
})

test('what Mastra init() also emits stays rejected', () => {
  no('CREATE SCHEMA IF NOT EXISTS postmill', /CREATE SCHEMA/)
  no('CREATE OR REPLACE FUNCTION postmill.trigger_set_timestamps() RETURNS TRIGGER AS $$ BEGIN RETURN NEW; END; $$ LANGUAGE plpgsql', /./)
  no('CREATE TRIGGER mastra_ai_spans_timestamps BEFORE INSERT OR UPDATE ON postmill.mastra_ai_spans FOR EACH ROW EXECUTE FUNCTION postmill.trigger_set_timestamps()', /./)
  no('ALTER TABLE ONLY postmill.mastra_workflow_snapshot REPLICA IDENTITY USING INDEX postmill_mastra_workflow_snapshot_workflow_name_run_id_key', /allow-list/)
  no('DO $$ BEGIN IF NOT EXISTS (SELECT 1) THEN ALTER TABLE postmill.mastra_x ADD CONSTRAINT c PRIMARY KEY (id); END IF; END $$', /Dynamic SQL|DO/)
  no('CREATE TABLE public.mastra_threads (id text NOT NULL)', /outside the postmill schema/)
  no('CREATE TABLE IF NOT EXISTS "public"."mastra_threads" (id text NOT NULL)', /outside the postmill schema/)
  no('CREATE INDEX x ON public.mastra_threads (id)', /outside the postmill schema/)
  no('GRANT ALL ON ALL TABLES IN SCHEMA postmill TO postmill_runtime', /GRANT/)
  no('GRANT CREATE ON SCHEMA postmill TO postmill_runtime', /GRANT/)
})
