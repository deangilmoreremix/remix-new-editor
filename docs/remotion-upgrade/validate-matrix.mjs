// Prevents unsupported completion claims in REMOTION_FEATURE_MATRIX.json.
// Usage (from the repo root): node docs/remotion-upgrade/validate-matrix.mjs
import fs from 'node:fs'
import path from 'node:path'
const root = process.cwd()
const matrix = JSON.parse(fs.readFileSync(path.join(root, 'docs/remotion-upgrade/REMOTION_FEATURE_MATRIX.json'), 'utf8'))
const errors = []
const exists = (p) => fs.existsSync(path.join(root, p))
const RANK = Object.fromEntries(matrix.statuses.map((s, i) => [s, i]))
for (const r of matrix.rows) {
  const where = `${r.featureId} (${r.currentStatus})`
  if (!(r.currentStatus in RANK)) errors.push(`${where}: unknown status`)
  if (RANK[r.currentStatus] >= RANK.IMPLEMENTED && r.currentStatus !== 'NOT_APPLICABLE' && r.currentStatus !== 'BLOCKED') {
    if (!r.sourceFile || !exists(r.sourceFile)) errors.push(`${where}: source file missing: ${r.sourceFile}`)
  }
  if (RANK[r.currentStatus] >= RANK.UNIT_VERIFIED && r.currentStatus !== 'BLOCKED') {
    if (!r.testFile || !exists(r.testFile)) errors.push(`${where}: test file missing: ${r.testFile}`)
    if (!r.testResult) errors.push(`${where}: no test result recorded`)
  }
  if (r.currentStatus === 'EXPORT_VERIFIED' || r.currentStatus === 'BROWSER_VERIFIED') {
    const files = String(r.visualEvidence || '').split(';').map((s) => s.trim()).filter(Boolean)
    if (r.currentStatus === 'EXPORT_VERIFIED' && !files.length) errors.push(`${where}: export-verified without visual evidence`)
    for (const f of files) if (!exists(f)) errors.push(`${where}: evidence file missing: ${f}`)
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
console.log(`matrix ok: ${matrix.rows.length} rows`)
