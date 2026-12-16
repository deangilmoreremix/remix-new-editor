// Counts, per installed Remotion package, the source files that import it and which exports they use, split by area.
// Usage (repo root): node docs/remotion-upgrade/audit-packages.mjs > docs/remotion-upgrade/package-usage.json
import fs from 'node:fs'
import path from 'node:path'
const root = process.cwd()
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((k) => k === 'remotion' || k.startsWith('@remotion/')).sort()
const areaOf = (f) => f.includes('/personalization/') ? (f.includes('/_upstream/') ? 'personalization-upstream-templates' : 'personalization') : f.startsWith('apps/') ? 'apps' : f.startsWith('src/features/recorder') ? 'recorder-studio' : f.startsWith('src/lib/editor') || f.includes('TimelineEditor') ? 'timeline-editor' : 'other-src'
const files = []
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', 'dist', '.git', 'build'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|jsx?|mjs)$/.test(e.name) && !/__tests__|\.test\./.test(p)) files.push(p) } }
walk('src'); walk('apps')
const out = {}
for (const n of names) out[n] = { personalization: { files: 0, exports: [] }, areas: {} }
const re = /import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"](remotion|@remotion\/[a-z0-9-]+)(?:\/[^'"]*)?['"]/g
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  let m
  while ((m = re.exec(src))) {
    const n = m[2]; if (!out[n]) continue
    const a = areaOf(f); out[n].areas[a] = (out[n].areas[a] || 0) + 1
    if (a === 'personalization') { out[n].personalization.files++; for (const x of (m[1].match(/[A-Za-z_$][\w$]*/g) || [])) if (!['as', 'type', 'default'].includes(x) && !out[n].personalization.exports.includes(x)) out[n].personalization.exports.push(x) }
  }
}
console.log(JSON.stringify(out, null, 1))
