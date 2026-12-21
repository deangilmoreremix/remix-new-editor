import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { checkMigrationSql } from '/home/user/remix-new-editor/services/postmill/db/guard.mjs'
const dir = process.argv[2]; const out = []
for (const f of readdirSync(dir).sort()) {
  const sql = readFileSync(`${dir}/${f}`, 'utf8')
  const raw = checkMigrationSql(sql)
  const wrapped = checkMigrationSql(`BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${sql}\nCOMMIT;\n`)
  out.push({ file: f, rawOk: raw.ok, wrappedOk: wrapped.ok, wrappedViolations: (wrapped.violations||[]).map(v => ({ why: v.why, statement: String(v.statement).slice(0, 140) })) })
}
writeFileSync(process.argv[3], JSON.stringify(out, null, 1))
const bad = out.filter(o => !o.wrappedOk)
console.log('files', out.length, 'rawOk', out.filter(o=>o.rawOk).length, 'wrappedOk', out.filter(o=>o.wrappedOk).length, 'wrappedFlagged', bad.length)
const why = {}; for (const o of bad) for (const v of o.wrappedViolations) why[v.why] = (why[v.why]||0)+1
console.log(why)
