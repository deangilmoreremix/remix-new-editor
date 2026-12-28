#!/usr/bin/env node
// Usage:
//   node cli.mjs sql <file...>          check migration SQL
//   node cli.mjs url                    check $DATABASE_URL against $POSTMILL_ALLOWED_DB_HOST (never prints the URL)
//   node cli.mjs cmd "<command line>"   check a command
import { readFileSync } from 'node:fs'
import { checkMigrationSql, checkAdminSql, checkDatabaseUrl, checkCommand } from './guard.mjs'

const [mode, ...args] = process.argv.slice(2)
let ok = true
const fail = (m) => { ok = false; console.error(`✗ ${m}`) }
if (mode === 'admin') {
  for (const f of args) { const r = checkAdminSql(readFileSync(f, 'utf8')); if (r.ok) console.log(`✓ ${f}`); else r.violations.forEach((v) => fail(`${f}: ${v.why} ${v.statement}`)) }
} else if (mode === 'sql') {
  for (const f of args) { const r = checkMigrationSql(readFileSync(f, 'utf8')); if (r.ok) console.log(`✓ ${f}`); else r.violations.forEach((v) => fail(`${f}: ${v.why} ${v.statement}`)) }
} else if (mode === 'url') {
  const r = checkDatabaseUrl(process.env.DATABASE_URL ?? '', { allowedHost: process.env.POSTMILL_ALLOWED_DB_HOST, allowedDatabase: process.env.POSTMILL_ALLOWED_DB_NAME || 'postgres', allowOwnerRole: process.env.POSTMILL_ALLOW_OWNER_ROLE === '1' })
  if (r.ok) console.log('✓ DATABASE_URL targets the approved database and the postmill schema'); else r.problems.forEach(fail)
} else if (mode === 'cmd') {
  const r = checkCommand(args.join(' ')); if (r.ok) console.log('✓ command allowed'); else r.problems.forEach(fail)
} else { console.error('usage: cli.mjs sql|admin|url|cmd'); process.exit(2) }
process.exit(ok ? 0 : 1)
