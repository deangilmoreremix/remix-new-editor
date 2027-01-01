#!/usr/bin/env node
// Reproducible derivation of migrations/0004_postmill_mastra_tables.sql (NOT part of the apply path; needs a LOCAL scratch Postgres 16 and root).
// Authoritative source: @mastra/pg's own PostgresStore.init() (the installed version, from the patched tree). Steps:
//   1. scratch DB "A" = 0001..0003 applied (db/test/rehearse-0004.sh builds it); DB "B" = a copy of A, then upstream init() run as postmill_migrator with schemaName 'postmill'.
//   2. pg_dump --schema-only of postmill.mastra_* from B (and from A for the six tables 0001 already created).
//   3. This script turns the difference into guard-clean statements: CREATE TABLE for tables A lacks, ADD COLUMN for new columns on the six old
//      tables, ADD CONSTRAINT and CREATE [UNIQUE] INDEX that A lacks. Omitted on purpose (guard allows none of them; see DATABASE_MIGRATIONS.md 0004):
//      the trigger_set_timestamps() function and the mastra_ai_spans trigger (observability storage, unused: no Mastra observability is configured),
//      and ALTER TABLE ... REPLICA IDENTITY on mastra_workflow_snapshot (only matters for logical replication).
// usage: node derive-0004.mjs <dump-A.sql> <dump-B.sql> <cols-diff.tsv>  > 0004 body (statements only)
import { readFileSync } from 'node:fs'
import { splitStatements } from '../guard.mjs'

const [a, b, colsFile] = process.argv.slice(2)
const strip = (s) => s.split('\n').filter((l) => !l.startsWith('--')).join('\n').trim()
const clean = (t) => t.split('\n').filter((l) => !l.startsWith('\\') && !l.startsWith('--')).join('\n')   // pg_dump 17+ emits \restrict meta-commands
const stmts = (f) => splitStatements(clean(readFileSync(f, 'utf8'))).map(strip).filter(Boolean)
const norm = (s) => s.replace(/\s+/g, ' ')
const A = new Set(stmts(a).map(norm))
const tablesA = new Set(stmts(a).filter((s) => /^CREATE TABLE /.test(s)).map((s) => /^CREATE TABLE (\S+)/.exec(s)[1]))
const out = { tables: [], columns: [], constraints: [], indexes: [] }
for (const s of stmts(b)) {
  if (/^(SET|SELECT) /.test(s)) continue
  if (/^CREATE TABLE /.test(s)) { if (!tablesA.has(/^CREATE TABLE (\S+)/.exec(s)[1])) out.tables.push(s); continue }
  if (/REPLICA IDENTITY/.test(s) || /^CREATE TRIGGER/.test(s) || /^CREATE (OR REPLACE )?FUNCTION/.test(s)) continue
  if (A.has(norm(s))) continue
  if (/^ALTER TABLE ONLY \S+\s+ADD CONSTRAINT /.test(s)) out.constraints.push(s)
  else if (/^CREATE (UNIQUE )?INDEX /.test(s)) out.indexes.push(s.replace(/ WHERE \(([^()]*)\)$/, ' WHERE $1'))   // pg_dump parenthesises the predicate; the stored definition is identical, and the guard rejects a call-shaped `WHERE (`
  else throw new Error(`unexpected statement kind: ${s.slice(0, 100)}`)
}
for (const line of readFileSync(colsFile, 'utf8').split('\n').filter(Boolean)) {
  const [t, c, ty] = line.split('\t'); out.columns.push(`ALTER TABLE postmill.${t} ADD COLUMN ${c} ${ty}`)
}
const emit = (title, list) => { if (list.length) { console.log(`-- ${title} (${list.length})`); for (const s of list) console.log(`${s};\n`) } }
emit('New tables created by @mastra/pg init()', out.tables)
emit('New columns on the tables 0001 already created', out.columns)
emit('Primary keys and unique constraints', out.constraints)
emit('Indexes', out.indexes)
