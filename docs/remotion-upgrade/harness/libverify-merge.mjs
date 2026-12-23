// Usage: node libverify-merge.mjs <report.json> [<report.json> ...]
// Merges the libverify.mjs shard reports (later files win for the same id) with libverify-overrides.json (human-triaged status + reason, with
// the probe that justifies it) and writes docs/remotion-upgrade/LIBRARY_ANIMATION_VERIFICATION.{json,md} and src/data/libraryAnimationVerification.json
// (the list the Library panel reads, see preview/libraryCompat.ts).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../../..')
const byId = new Map()
for (const f of process.argv.slice(2)) for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).rows) byId.set(r.id, r)
const ovPath = path.join(here, 'libverify-overrides.json')
const overrides = fs.existsSync(ovPath) ? JSON.parse(fs.readFileSync(ovPath, 'utf8')) : {}
const names = new Map()
try { const ids = JSON.parse(fs.readFileSync(process.env.IDS_META ?? '/tmp/la/ids.json', 'utf8')); for (const m of ids.mg) names.set(m.id, m.name) } catch { /* names are optional */ }
let rows = [...byId.values()].map((r) => {
  const o = overrides[r.id]
  const plain = (r) => {
    if (r.status === 'PASS') return ''
    if (/Another render|harness/.test(r.reason ?? '')) return 'it was not checked (the test could not start the video export).'
    if (/timed out/.test(r.reason ?? '')) return 'the video export did not finish within the test time limit.'
    if (/^export:/.test(r.reason ?? '')) return `the video export failed (${String(r.reason).replace(/^export:\s*(The animations could not be added:\s*)?/, '').slice(0, 140)}).`
    if (/drew nothing/.test(r.reason ?? '')) return 'it is missing from the downloaded video.'
    const worst = Math.max(0, ...(r.times ?? []).map((t) => t.mismatchFrac ?? 0))
    if (/disagree/.test(r.reason ?? '')) return 'the downloaded video shows a different amount of the animation than the preview.'
    return `part of it looks different in the downloaded video (up to about ${Math.round(Math.min(worst, 1) * 100)}% of the animation area differs from the preview).`
  }
  const final = o ? { status: o.status, reason: o.reason, probe: o.probe } : { status: r.status, reason: plain(r), probe: r.reason }
  return { ...r, measured: r.status, ...final, name: names.get(r.id) }
})
// Slice final5: BASE=<old LIBRARY_ANIMATION_VERIFICATION.json> keeps the rows of ids that none of the given reports covers (they were NOT re-swept;
// each carries `carried: true` so the markdown shows which rows are measured now and which are inherited).
if (process.env.BASE) for (const r of JSON.parse(fs.readFileSync(process.env.BASE, 'utf8')).rows) if (!byId.has(r.id)) rows.push({ ...r, carried: true })
rows.sort((a, b) => a.id.localeCompare(b.id))
const count = (k, s) => rows.filter((r) => (k ? r.kind === k : true) && r.status === s).length
const kinds = ['mg', 'rui', 'tpl', 'hf']
const out = { generated: new Date().toISOString().slice(0, 10), method: 'libverify.mjs: export (exportPersonalizedVideo -> addLibraryAnimationsToVideo, 1080p, 3 s) decoded with ffmpeg vs the production LibraryAnimationsLayer preview frame, at 0.8 / 1.6 / 2.4 s, compared at 960x540 against the background alone', totals: Object.fromEntries(kinds.map((k) => [k, { total: rows.filter((r) => r.kind === k).length, pass: count(k, 'PASS'), weak: count(k, 'WEAK'), fail: count(k, 'FAIL') }])), rows }
fs.writeFileSync(path.join(repo, 'docs/remotion-upgrade/LIBRARY_ANIMATION_VERIFICATION.json'), JSON.stringify(out))
const src = { version: 1, generated: out.generated, verified: rows.filter((r) => r.status === 'PASS').map((r) => r.id), weak: Object.fromEntries(rows.filter((r) => r.status === 'WEAK').map((r) => [r.id, r.reason])), fail: Object.fromEntries(rows.filter((r) => r.status === 'FAIL' && !/was not checked/.test(r.reason)).map((r) => [r.id, r.reason])) }
fs.writeFileSync(path.join(repo, 'src/data/libraryAnimationVerification.json'), JSON.stringify(src))
const f2 = (n) => (n === null || n === undefined ? '' : String(n))
const md = [`# Library animation verification (mg:, rui:, tpl: and HyperFrames)`, '',
  `Generated ${out.generated} by \`docs/remotion-upgrade/harness/libverify.mjs\` + \`libverify-merge.mjs\`. ${out.method}.`, '',
  '| kind | items | PASS | WEAK | FAIL |', '|---|---|---|---|---|',
  ...kinds.map((k) => `| ${k} | ${out.totals[k].total} | ${out.totals[k].pass} | ${out.totals[k].weak} | ${out.totals[k].fail} |`), '',
  'Per item (id, status, export changed px / preview changed px at 0.8 s and 1.6 s and 2.4 s (960x540, threshold 40), parity = worst coverage, max union MAD = mean abs difference over the drawn area):', '',
  '| id | status | export px (3 times) | preview px (3 times) | parity | max union MAD | note |', '|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.id}${r.carried ? ' (carried, not re-swept)' : ''} | ${r.status}${r.measured !== r.status ? ` (measured ${r.measured})` : ''} | ${(r.times ?? []).map((t) => t.exportPx).join(' / ')} | ${(r.times ?? []).map((t) => t.previewPx).join(' / ')} | ${f2(r.parity)} | ${f2(r.maxUnionMad)} | ${String(r.reason ?? '').replace(/\|/g, '/').slice(0, 220)} |`), ''].join('\n')
fs.writeFileSync(path.join(repo, 'docs/remotion-upgrade/LIBRARY_ANIMATION_VERIFICATION.md'), md)
console.log(JSON.stringify(out.totals))
