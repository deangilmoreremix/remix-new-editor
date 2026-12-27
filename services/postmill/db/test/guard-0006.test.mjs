// Migration 0006 (open agent reservation index) needs no guard change. These tests pin that the FILE passes the unchanged guard, creates exactly one
// partial index on the 0005 ledger table and nothing else, touches nothing outside postmill, and that the pre-flight is read only.
// The migration is NEVER applied by these tests (no database is involved).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkMigrationSql, splitStatements } from '../guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const file = readFileSync(join(here, '../migrations/0006_postmill_agent_reservation_sweep.sql'), 'utf8')
const preflight = readFileSync(join(here, '../verify/0006_preflight.sql'), 'utf8')
const body = file.replace(/^--.*$/gm, '')

test('0006 passes the unchanged guard', () => {
  assert.deepEqual(checkMigrationSql(file).violations, [])
})

test('0006 contents: one partial index on postmill.spend_ledger_entry, no table, column, constraint, data or privilege change', () => {
  const stmts = splitStatements(file).map((s) => s.replace(/\s+/g, ' '))
  assert.equal(stmts.length, 3 + 1) // BEGIN, SET LOCAL, COMMIT + the index
  const idx = stmts.filter((s) => /^CREATE INDEX/.test(s))
  assert.equal(idx.length, 1)
  assert.match(idx[0], /^CREATE INDEX spend_ledger_entry_agent_open_idx ON postmill\.spend_ledger_entry \(user_id, created_at\) WHERE released_at IS NULL AND source = 'agent'$/)
  assert.equal(/\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE|FUNCTION|TRIGGER|EXTENSION|SCHEMA|REPLICA|DO|REFERENCES|ALTER|CREATE TABLE)\b/i.test(body), false)
  assert.ok(!/\bpublic\b/i.test(body), 'no reference to the public schema outside comments')
})

test('0006 matches what the code reads (columns of the 0005 ledger table and the agent source)', () => {
  const m0005 = readFileSync(join(here, '../migrations/0005_postmill_spend_ledger.sql'), 'utf8')
  assert.match(m0005, /CREATE TABLE postmill\.spend_ledger_entry/)
  assert.match(m0005, /source IN \('approval', 'bridge', 'agent'\)/) // the sweep's tag is allowed by the 0005 constraint: no constraint change needed
  for (const col of ['user_id', 'created_at', 'released_at', 'source']) assert.match(m0005.slice(m0005.indexOf('CREATE TABLE postmill.spend_ledger_entry')), new RegExp(`\\b${col}\\b`))
})

test('the pre-flight is read only and ends in a rollback', () => {
  const sql = preflight.replace(/^--.*$/gm, '').replace(/'[^']*'/g, "''")
  assert.match(sql, /BEGIN READ ONLY;/)
  assert.match(sql, /ROLLBACK;\s*$/)
  assert.equal(/\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|GRANT|REVOKE|TRUNCATE)\b/i.test(sql), false)
})

test('things 0006 must NOT contain stay rejected by the guard', () => {
  const wrap = (b) => `BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${b};\nCOMMIT;`
  for (const b of ['GRANT INSERT ON postmill.spend_ledger_entry TO postmill_runtime', 'DELETE FROM postmill.spend_ledger_entry', 'UPDATE postmill.spend_ledger_entry SET released_at = now()', 'CREATE INDEX x ON public.spend_ledger_entry (user_id)']) assert.equal(checkMigrationSql(wrap(b)).ok, false, b)
})
