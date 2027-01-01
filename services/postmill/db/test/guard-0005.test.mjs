// Migration 0005 (per-account spend ledger + agent paid-generation queue) needs no guard change. These tests pin that the FILE passes the unchanged
// guard, creates exactly the four tables with their safety constraints, touches nothing outside postmill, and that the pre-flight is read only.
// The migration is NEVER applied by these tests (no database is involved).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkMigrationSql, splitStatements } from '../guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const file = readFileSync(join(here, '../migrations/0005_postmill_spend_ledger.sql'), 'utf8')
const preflight = readFileSync(join(here, '../verify/0005_preflight.sql'), 'utf8')

test('0005 passes the unchanged guard', () => {
  assert.deepEqual(checkMigrationSql(file).violations, [])
})

test('0005 contents: four postmill tables, the caps and uniqueness live in the database, nothing else', () => {
  const stmts = splitStatements(file).map((s) => s.replace(/\s+/g, ' '))
  const tables = stmts.filter((s) => /^CREATE TABLE postmill\./.test(s)).map((s) => s.match(/^CREATE TABLE (postmill\.\w+)/)[1])
  assert.deepEqual(tables, ['postmill.spend_ledger_period', 'postmill.spend_ledger_entry', 'postmill.agent_spend_request', 'postmill.agent_generation_job'])
  assert.equal(stmts.length, 4 + 3 + 3) // tables + indexes + BEGIN, SET LOCAL, COMMIT
  assert.equal(stmts.filter((s) => /\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE|FUNCTION|TRIGGER|EXTENSION|SCHEMA|REPLICA|DO|REFERENCES)\b/i.test(s.replace(/^--.*$/gm, ''))).length, 0)
  assert.ok(!/\bpublic\b/i.test(file.replace(/^--.*$/gm, '')), 'no reference to the public schema outside comments')
  const body = file.replace(/^--.*$/gm, '')
  assert.match(body, /CHECK \(cap_usd >= 0 AND reserved_usd <= cap_usd\)/) // the database backstop under the application cap
  assert.match(body, /PRIMARY KEY \(user_id, ref\)/) // a reservation reference is counted once
  assert.match(body, /agent_generation_job_auth_hash_key UNIQUE \(auth_hash\)/) // one authorization starts one job
  assert.match(body, /PRIMARY KEY \(user_id, plan_hash\)/)
  for (const s of stmts.filter((x) => /^CREATE INDEX/.test(x))) assert.match(s, / ON postmill\./)
})

test('0005 is the file the code was written against (column names the stores use)', () => {
  const body = file.replace(/^--.*$/gm, '')
  for (const col of ['reserved_usd', 'cap_usd', 'period_kind', 'period_key', 'version', 'released_at', 'amount_usd', 'plan_hash', 'quoted_usd', 'authorization', 'auth_hash', 'output_urls', 'estimated_usd', 'expires_at']) assert.match(body, new RegExp(`\\b${col}\\b`))
})

test('the pre-flight is read only and ends in a rollback', () => {
  const sql = preflight.replace(/^--.*$/gm, '').replace(/'[^']*'/g, "''")
  assert.match(sql, /BEGIN READ ONLY;/)
  assert.match(sql, /ROLLBACK;\s*$/)
  assert.equal(/\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|GRANT|REVOKE|TRUNCATE)\b/i.test(sql), false)
})

test('things 0005 must NOT contain stay rejected by the guard', () => {
  const wrap = (b) => `BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${b};\nCOMMIT;`
  for (const b of ['GRANT INSERT ON postmill.spend_ledger_period TO postmill_runtime', 'REVOKE INSERT ON postmill.spend_ledger_period FROM postmill_runtime', 'INSERT INTO postmill.spend_ledger_period VALUES (1)']) assert.equal(checkMigrationSql(wrap(b)).ok, false, b)
})
