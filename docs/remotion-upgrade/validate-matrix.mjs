// Prevents unsupported completion claims in REMOTION_FEATURE_MATRIX.json.
// Usage (from the repo root): node docs/remotion-upgrade/validate-matrix.mjs
//  - status must be in the allowed list; ids unique; phase is a number
//  - >= IMPLEMENTED: source file exists
//  - >= UNIT_VERIFIED: test file exists and a result is recorded
//  - BROWSER_VERIFIED / EXPORT_VERIFIED: ALSO at least one evidence file, every listed evidence file exists
// BLOCKED and NOT_APPLICABLE are exempt from the file checks (they record why nothing was verified).
import fs from 'node:fs'
import path from 'node:path'
const root = process.cwd()
const matrix = JSON.parse(fs.readFileSync(path.join(root, 'docs/remotion-upgrade/REMOTION_FEATURE_MATRIX.json'), 'utf8'))
const errors = []
const exists = (p) => fs.existsSync(path.join(root, p))
const RANK = Object.fromEntries(matrix.statuses.map((s, i) => [s, i]))
const EXEMPT = new Set(['BLOCKED', 'NOT_APPLICABLE'])
const seen = new Set()
const split = (v) => String(v || '').split(';').map((s) => s.trim()).filter(Boolean)
for (const r of matrix.rows) {
  const where = `${r.featureId} (${r.currentStatus})`
  if (seen.has(r.featureId)) errors.push(`${where}: duplicate featureId`)
  seen.add(r.featureId)
  if (!(r.currentStatus in RANK)) { errors.push(`${where}: unknown status`); continue }
  if (typeof r.phase !== 'number') errors.push(`${where}: phase must be a number`)
  if (EXEMPT.has(r.currentStatus)) { if (!r.remainingLimitations) errors.push(`${where}: BLOCKED/NOT_APPLICABLE needs the reason in remainingLimitations`); continue }
  if (RANK[r.currentStatus] >= RANK.IMPLEMENTED) {
    if (!r.sourceFile || !exists(r.sourceFile)) errors.push(`${where}: source file missing: ${r.sourceFile}`)
  }
  if (RANK[r.currentStatus] >= RANK.UNIT_VERIFIED) {
    const tests = split(r.testFile)
    if (!tests.length) errors.push(`${where}: no test file`)
    for (const t of tests) if (!exists(t)) errors.push(`${where}: test file missing: ${t}`)
    if (!r.testResult) errors.push(`${where}: no test result recorded`)
  }
  if (r.currentStatus === 'EXPORT_VERIFIED' || r.currentStatus === 'BROWSER_VERIFIED') {
    const files = split(r.visualEvidence)
    if (!files.length) errors.push(`${where}: ${r.currentStatus} without evidence files`)
    for (const f of files) if (!exists(f)) errors.push(`${where}: evidence file missing: ${f}`)
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
const tally = Object.fromEntries(matrix.statuses.map((s) => [s, matrix.rows.filter((r) => r.currentStatus === s).length]))
console.log(`matrix ok: ${matrix.rows.length} rows`, JSON.stringify(tally))
