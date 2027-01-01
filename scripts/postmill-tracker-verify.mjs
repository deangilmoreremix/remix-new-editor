#!/usr/bin/env node
// Verifies the Postmill implementation tracker against the real files. A status is only accepted when its evidence exists.
//   node scripts/postmill-tracker-verify.mjs [--host remix|ohb] [--parity <other repo path>] [--json] [--strict]
// Inputs: docs/postmill/feature-inventory.json (generated from vendor/postmill), docs/postmill/tracker.overrides.json (hand kept).
// Also checks: every evidence/test/target file a requirement lists exists (at any status); render reports (evidence JSON with
// summary.counts) are internally consistent and match a scope's `claim` ({ report, projects, videosRendered, failed }); the 27 required
// Postmill documents exist. Exit code: 0 only when there are no problems; 1 on any problem; any crash of the verifier itself is also non-zero (uncaught exception).
// The script has no pipeline of its own: callers must check `$?` of the node process (do not pipe it through tee/head without `set -o pipefail`).
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const root = process.cwd()
const host = opt('--host') ?? (existsSync(join(root, 'src/features/personalization/shared/personalization/webExport.ts')) ? 'remix' : 'ohb')

export const LADDER = ['not-started', 'source-identified', 'source-imported', 'dependencies-adapted', 'integrated', 'unit-tested', 'integration-tested', 'browser-verified', 'live-provider-verified']
const OFF_LADDER = ['blocked', 'excluded']
const rank = (s) => LADDER.indexOf(s)
const isImage = (f) => /\.(png|jpe?g|webp|gif|mp4|webm|html|json|txt|log|md)$/i.test(f)

const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'))
const sha = (p) => createHash('sha256').update(readFileSync(join(root, p))).digest('hex').slice(0, 16)
// The two apps may host the same Netlify function under .js or .mjs (OpenHiggsBolt renamed postmill-session to .mjs); accept either.
const altExt = (p) => (p.endsWith('.mjs') ? `${p.slice(0, -4)}.js` : p.endsWith('.js') ? `${p.slice(0, -3)}.mjs` : null)
const present = (p) => existsSync(join(root, p)) && statSync(join(root, p)).size > 0
const resolveFile = (p) => (present(p) ? p : altExt(p) && present(altExt(p)) ? altExt(p) : null)
const fileOk = (p) => resolveFile(p) !== null
const symbolIn = (p, symbol) => !symbol || (fileOk(p) && readFileSync(join(root, resolveFile(p)), 'utf8').includes(symbol))
const globToRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')

export const REQUIRED_DOCS = ['UPSTREAM_MANIFEST', 'COMPLETE_FEATURE_INVENTORY', 'SOURCE_MAPPING', 'SOURCE_COMPARISON', 'IMPLEMENTATION_TRACKER', 'SHARED_SERVICE_ARCHITECTURE', 'DEPLOYMENT_CONFIGURATION', 'DATABASE_MIGRATIONS', 'AUTHENTICATION_AND_SSO', 'MUAPI_PUBLISHING_CAPABILITY_MATRIX', 'MUAPI_MEDIA_CAPABILITY_MATRIX', 'AI_AGENT_PORT', 'CREATIVE_SUITE_PORT', 'DESIGNER_PORT', 'VIDEO_EDITOR_PORT', 'CALENDAR_PORT', 'OPENVERSE_INTEGRATION', 'BULK_CREATE_SOURCE_PORT', 'BULK_VIDEO_FACTORY', 'SMARTVIDEO_INTEGRATIONS', 'COST_AND_INFRASTRUCTURE_REPORT', 'SECURITY_TEST_REPORT', 'TEST_REPORT', 'CROSS_REPOSITORY_PARITY', 'BLOCKERS', 'DEPLOYMENT_AND_ROLLBACK', 'UPSTREAM_UPDATE_GUIDE']
// Exact names only (a similarly named document for another feature does not count).
const docCandidates = (n) => [`docs/postmill/${n}.md`, `docs/integrations/${n}.md`, `docs/integrations/POSTMILL_${n}.md`]
const findDoc = (base, n) => docCandidates(n).find((c) => existsSync(join(base, c)) && statSync(join(base, c)).size > 0) ?? null

const inventory = read('docs/postmill/feature-inventory.json')
const overrides = read('docs/postmill/tracker.overrides.json')
const problems = []
const bad = (id, msg) => problems.push(`${id}: ${msg}`)

// Provenance: the vendored snapshot is the pinned commit.
const prov = join(root, 'vendor/postmill/SMARTVIDEO_PROVENANCE.md')
if (!existsSync(prov) || !readFileSync(prov, 'utf8').includes(inventory.upstream.commit)) bad('PROVENANCE', 'vendor/postmill/SMARTVIDEO_PROVENANCE.md does not name the pinned upstream commit')

// Resolve each item to its status for the three scopes. First matching override wins; later "match" patterns are fallbacks.
const items = [...inventory.entries, ...(overrides.requirements ?? [])]
const rules = overrides.rules ?? []
const resolved = items.map((item) => {
  const rule = rules.find((r) => globToRe(r.match).test(item.id))
  const base = item.upstreamPath ? 'source-imported' : 'not-started'
  const pick = (scope) => ({ status: base, ...(rule?.[scope] ?? {}), ...(item[scope] ?? {}) })
  return { item, rule, scopes: { shared: pick('shared'), remix: pick('remix'), ohb: pick('ohb') } }
})

// Real-media evidence: a render report JSON (summary.counts + files[]) must be internally consistent, and a scope's `claim`
// ({ report, projects, videosRendered, failed }) must match its COMPLETED counts. A claim of rendered videos with no report fails.
const renderReports = []
function checkRenderEvidence(where, s) {
  const reports = (s.evidence ?? []).filter((e) => /\.json$/i.test(e) && fileOk(e))
  for (const e of reports) {
    let rep
    try { rep = read(e) } catch (err) { bad(where, `evidence JSON does not parse: ${e} (${err.message})`); continue }
    const c = rep?.summary?.counts
    if (!c) continue // not a render report
    renderReports.push(e)
    const files = Array.isArray(rep.files) ? rep.files : []
    if (c.videosRendered !== files.length) bad(where, `${e}: summary says ${c.videosRendered} videos rendered but the report lists ${files.length} files`)
    if (files.some((f) => !(f.bytes > 0) || !f.sha256)) bad(where, `${e}: a listed file has no bytes or no sha256`)
    if (new Set(files.map((f) => f.sha256)).size !== files.length) bad(where, `${e}: duplicate sha256 values (identical files counted as separate videos)`)
    if ((c.queued ?? 0) !== 0 || (c.rendering ?? 0) !== 0) bad(where, `${e}: report is not final (queued=${c.queued}, rendering=${c.rendering})`)
    if ((c.failed ?? 0) + (c.cancelled ?? 0) > 0 && !s.claim) bad(where, `${e}: report has failed/cancelled items (failed=${c.failed}, cancelled=${c.cancelled})`)
  }
  if (s.claim) {
    const cl = s.claim
    if (!cl.report || !(s.evidence ?? []).includes(cl.report)) { bad(where, 'claim.report must be one of the scope\'s evidence files'); return }
    let rep
    try { rep = read(cl.report) } catch (err) { bad(where, `claim report unreadable: ${cl.report} (${err.message})`); return }
    const c = rep?.summary?.counts
    if (!c) { bad(where, `claim report has no summary.counts: ${cl.report}`); return }
    for (const k of ['projects', 'videosRendered', 'failed', 'cancelled', 'queued', 'rendering']) {
      if (k in cl && cl[k] !== c[k]) bad(where, `claim ${k}=${cl[k]} but ${cl.report} says ${c[k]}`)
    }
    if ('videosRendered' in cl && cl.videosRendered > 0 && (rep.files ?? []).length !== cl.videosRendered) bad(where, `claim ${cl.videosRendered} videos but ${cl.report} lists ${(rep.files ?? []).length} files`)
    if ('paidGenerationRequests' in cl && cl.paidGenerationRequests !== rep.paidGenerationRequests) bad(where, `claim paidGenerationRequests=${cl.paidGenerationRequests} but ${cl.report} says ${rep.paidGenerationRequests}`)
  }
}

const counts = { shared: {}, remix: {}, ohb: {} }
for (const { item, scopes } of resolved) {
  if (item.upstreamPath && !existsSync(join(root, 'vendor/postmill', item.upstreamPath))) bad(item.id, `upstream path missing in vendor: ${item.upstreamPath}`)
  for (const [scope, s] of Object.entries(scopes)) {
    counts[scope][s.status] = (counts[scope][s.status] ?? 0) + 1
    // Only verify the scopes this repo can see: shared + this host.
    if (scope !== 'shared' && scope !== host) continue
    const where = `${item.id} [${scope}]`
    if (![...LADDER, ...OFF_LADDER].includes(s.status)) { bad(where, `unknown status "${s.status}"`); continue }
    if (s.status === 'blocked' && !s.reason) bad(where, 'blocked needs a reason')
    if (s.status === 'excluded' && !s.reason) bad(where, 'excluded needs a reason')
    const r = rank(s.status)
    if (r >= rank('integrated')) {
      if (!s.targets?.length) bad(where, `${s.status} needs targets (file + symbol)`)
      for (const t of s.targets ?? []) if (!symbolIn(t.file, t.symbol)) bad(where, `target not found: ${t.file}${t.symbol ? ` ∋ ${t.symbol}` : ''}`)
    }
    if (r >= rank('unit-tested')) {
      if (!s.tests?.length) bad(where, `${s.status} needs test files`)
      for (const t of s.tests ?? []) if (!fileOk(t)) bad(where, `test file missing: ${t}`)
    }
    if (r >= rank('integration-tested') || r >= rank('browser-verified')) {
      if (!s.evidence?.length) bad(where, `${s.status} needs committed evidence`)
      for (const e of s.evidence ?? []) if (!fileOk(e) || !isImage(e)) bad(where, `evidence missing or empty: ${e}`)
    }
    // Whatever a scope lists must exist, whatever its status (a listed but absent file is never silently ignored).
    if (r < rank('integration-tested')) for (const e of s.evidence ?? []) if (!fileOk(e)) bad(where, `listed evidence missing or empty: ${e}`)
    if (r < rank('unit-tested')) for (const t of s.tests ?? []) if (!fileOk(t)) bad(where, `listed test file missing: ${t}`)
    if (r < rank('integrated')) for (const t of s.targets ?? []) if (!symbolIn(t.file, t.symbol)) bad(where, `listed target not found: ${t.file}${t.symbol ? ` ∋ ${t.symbol}` : ''}`)
    for (const e of s.providerEvidence ?? []) if (!fileOk(e)) bad(where, `provider evidence missing: ${e}`)
    checkRenderEvidence(where, s)
    if (r >= rank('live-provider-verified') && !s.providerEvidence?.length) bad(where, 'live-provider-verified needs providerEvidence (a recorded real provider response)')
    if (s.status === 'live-provider-verified') for (const e of s.providerEvidence ?? []) if (!fileOk(e)) bad(where, `provider evidence missing: ${e}`)
    if (/stub|mock/i.test(s.verifiedWith ?? '') && r >= rank('live-provider-verified')) bad(where, 'a stub or mock cannot be live-provider verification')
    if (r >= rank('browser-verified') && !/real|actual|browser/i.test(s.verifiedWith ?? '')) bad(where, 'browser-verified needs verifiedWith describing the real browser run')
  }
}

// The 27 required documents must exist (non-empty) under docs/postmill or docs/integrations.
const docs = {}
for (const n of REQUIRED_DOCS) { docs[n] = findDoc(root, n); if (!docs[n]) bad('DOCS', `required document missing: ${n}.md (looked in ${docCandidates(n).join(', ')})`) }

// Parity: both repos must carry the same pinned upstream, inventory and rules.
let parity = null
if (opt('--parity')) {
  const other = opt('--parity')
  const h = (base, p) => (existsSync(join(base, p)) ? createHash('sha256').update(readFileSync(join(base, p), 'utf8').replace(/postmill-session\.mjs/g, 'postmill-session.js')).digest('hex').slice(0, 16) : 'MISSING')
  parity = {}
  for (const p of ['docs/postmill/feature-inventory.json', 'docs/postmill/tracker.overrides.json', 'services/postmill/db/migrations/0001_postmill_baseline.sql', 'services/postmill/db/guard.mjs', 'services/postmill/broker/src/tokens.mjs', 'vendor/postmill/SMARTVIDEO_PROVENANCE.md', 'docs/postmill/DATABASE_MIGRATIONS.md']) {
    parity[p] = { here: h(root, p), other: h(other, p), same: h(root, p) === h(other, p) && h(root, p) !== 'MISSING' }
    if (!parity[p].same) bad('PARITY', `${p} differs between repositories`)
  }
  if (!existsSync(other) || !existsSync(join(other, 'docs/postmill'))) bad('PARITY', `--parity path is not a Postmill repository: ${other}`)
  // Required documents: present in both and byte-identical (host-specific content lives inside a document as labelled rows, not as a separate file).
  for (const n of REQUIRED_DOCS) {
    const here = docs[n], there = findDoc(other, n)
    if (!here || !there) { if (here || there) bad('PARITY', `document ${n} exists in only one repository`); continue }
    const same = h(root, here) === h(other, there)
    parity[here] = { here: h(root, here), other: h(other, there), same }
    if (!same) bad('PARITY', `${here} differs between repositories`)
  }
}

const summary = Object.fromEntries(Object.entries(counts).map(([scope, c]) => [scope, Object.fromEntries(Object.entries(c).sort((a, b) => (rank(a[0]) - rank(b[0])) || a[0].localeCompare(b[0])))]))
const total = items.length
const out = { host, upstream: inventory.upstream, total, docsPresent: Object.values(docs).filter(Boolean).length, docsRequired: REQUIRED_DOCS.length, renderReports, inventoryEntries: inventory.entries.length, requirements: (overrides.requirements ?? []).length, summary, parity, problems }
if (flag('--json')) console.log(JSON.stringify(out, null, 2))
else {
  console.log(`Postmill tracker — host ${host} — upstream ${inventory.upstream.commit.slice(0, 12)} — ${total} items (${inventory.entries.length} upstream + ${out.requirements} SmartVideo/test requirements)`)
  for (const [scope, c] of Object.entries(summary)) console.log(`  ${scope.padEnd(6)} ${Object.entries(c).map(([k, v]) => `${k}=${v}`).join('  ')}`)
  console.log(`  docs   ${out.docsPresent}/${out.docsRequired} required documents present`)
  if (renderReports.length) console.log(`  media  ${[...new Set(renderReports)].length} render report(s) checked`)
  if (parity) console.log(`  parity ${Object.values(parity).every((p) => p.same) ? 'identical across repositories' : 'DIFFERS'}`)
  console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.slice(0, 40).map((p) => `  ✗ ${p}`).join('\n')}${problems.length > 40 ? `\n  … ${problems.length - 40} more` : ''}` : '\n✓ every claimed status is backed by files that exist')
}
// Exit status is the only truthful signal: 0 = no problems, 1 = problems. Set it (rather than exit()) so piped stdout is fully flushed.
process.exitCode = problems.length ? 1 : 0
