#!/usr/bin/env node
// Verifies the Postmill implementation tracker against the real files. A status is only accepted when its evidence exists.
//   node scripts/postmill-tracker-verify.mjs [--host remix|ohb] [--parity <other repo path>] [--json] [--strict]
// Inputs: docs/postmill/feature-inventory.json (generated from vendor/postmill), docs/postmill/tracker.overrides.json (hand kept).
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const root = process.cwd()
const host = opt('--host') ?? (existsSync(join(root, 'src/features/personalization')) ? 'remix' : 'ohb')

export const LADDER = ['not-started', 'source-identified', 'source-imported', 'dependencies-adapted', 'integrated', 'unit-tested', 'integration-tested', 'browser-verified', 'live-provider-verified']
const OFF_LADDER = ['blocked', 'excluded']
const rank = (s) => LADDER.indexOf(s)
const isImage = (f) => /\.(png|jpe?g|webp|gif|mp4|webm|html|json|txt|log|md)$/i.test(f)

const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'))
const sha = (p) => createHash('sha256').update(readFileSync(join(root, p))).digest('hex').slice(0, 16)
const fileOk = (p) => existsSync(join(root, p)) && statSync(join(root, p)).size > 0
const symbolIn = (p, symbol) => !symbol || (fileOk(p) && readFileSync(join(root, p), 'utf8').includes(symbol))
const globToRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')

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
    if (r >= rank('live-provider-verified') && !s.providerEvidence?.length) bad(where, 'live-provider-verified needs providerEvidence (a recorded real provider response)')
    if (s.status === 'live-provider-verified') for (const e of s.providerEvidence ?? []) if (!fileOk(e)) bad(where, `provider evidence missing: ${e}`)
    if (/stub|mock/i.test(s.verifiedWith ?? '') && r >= rank('live-provider-verified')) bad(where, 'a stub or mock cannot be live-provider verification')
    if (r >= rank('browser-verified') && !/real|actual|browser/i.test(s.verifiedWith ?? '')) bad(where, 'browser-verified needs verifiedWith describing the real browser run')
  }
}

// Parity: both repos must carry the same pinned upstream, inventory and rules.
let parity = null
if (opt('--parity')) {
  const other = opt('--parity')
  const h = (base, p) => (existsSync(join(base, p)) ? createHash('sha256').update(readFileSync(join(base, p))).digest('hex').slice(0, 16) : 'MISSING')
  parity = {}
  for (const p of ['docs/postmill/feature-inventory.json', 'docs/postmill/tracker.overrides.json', 'services/postmill/db/migrations/0001_postmill_baseline.sql', 'services/postmill/db/guard.mjs', 'services/postmill/broker/src/tokens.mjs', 'vendor/postmill/SMARTVIDEO_PROVENANCE.md', 'docs/postmill/DATABASE_MIGRATIONS.md']) {
    parity[p] = { here: h(root, p), other: h(other, p), same: h(root, p) === h(other, p) && h(root, p) !== 'MISSING' }
    if (!parity[p].same) bad('PARITY', `${p} differs between repositories`)
  }
}

const summary = Object.fromEntries(Object.entries(counts).map(([scope, c]) => [scope, Object.fromEntries(Object.entries(c).sort((a, b) => (rank(a[0]) - rank(b[0])) || a[0].localeCompare(b[0])))]))
const total = items.length
const out = { host, upstream: inventory.upstream, total, inventoryEntries: inventory.entries.length, requirements: (overrides.requirements ?? []).length, summary, parity, problems }
if (flag('--json')) console.log(JSON.stringify(out, null, 2))
else {
  console.log(`Postmill tracker — host ${host} — upstream ${inventory.upstream.commit.slice(0, 12)} — ${total} items (${inventory.entries.length} upstream + ${out.requirements} SmartVideo/test requirements)`)
  for (const [scope, c] of Object.entries(summary)) console.log(`  ${scope.padEnd(6)} ${Object.entries(c).map(([k, v]) => `${k}=${v}`).join('  ')}`)
  if (parity) console.log(`  parity ${Object.values(parity).every((p) => p.same) ? 'identical across repositories' : 'DIFFERS'}`)
  console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.slice(0, 40).map((p) => `  ✗ ${p}`).join('\n')}${problems.length > 40 ? `\n  … ${problems.length - 40} more` : ''}` : '\n✓ every claimed status is backed by files that exist')
}
process.exit(problems.length ? 1 : 0)
