// Per-API Remotion audit. Enumerates the public exports of every installed remotion / @remotion/* package from its
// type declarations (TypeScript checker, so `export *` chains resolve), then classifies each export against the repo.
// Usage (repo root): node docs/remotion-upgrade/audit-apis.mjs   -> writes docs/remotion-upgrade/api-audit.json and REMOTION_API_AUDIT.md
// Classification (first match wins): see classify(). Overrides (hand-written judgement) live in audit-apis-overrides.json.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const root = process.cwd()
const require = createRequire(path.join(root, 'package.json'))
const ts = require('typescript')
const pkgJson = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const declared = Object.keys({ ...pkgJson.dependencies, ...pkgJson.devDependencies }).filter((k) => k === 'remotion' || k.startsWith('@remotion/')).sort()
const overrides = JSON.parse(fs.readFileSync('docs/remotion-upgrade/audit-apis-overrides.json', 'utf8'))

// ---- 1. enumerate exports --------------------------------------------------
const stub = path.join(root, '__api_audit_stub__.ts')
const present = declared.filter((n) => fs.existsSync(path.join(root, 'node_modules', n, 'package.json')))
const missing = declared.filter((n) => !present.includes(n))
const host = ts.createCompilerHost({})
const origRead = host.readFile.bind(host)
host.readFile = (f) => (f === stub ? present.map((n, i) => `import * as m${i} from '${n}'; export { m${i} }`).join('\n') : origRead(f))
host.fileExists = ((orig) => (f) => f === stub || orig(f))(host.fileExists.bind(host))
const program = ts.createProgram([stub], { moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, skipLibCheck: true, jsx: ts.JsxEmit.ReactJSX, noEmit: true, types: [] }, host)
const checker = program.getTypeChecker()
const sf = program.getSourceFile(stub)
const stubSym = checker.getSymbolAtLocation(sf)
const apis = {}
for (const e of checker.getExportsOfModule(stubSym)) {
  const idx = Number(e.name.slice(1)); const n = present[idx]
  const ns = checker.getAliasedSymbol ? e : e
  const t = checker.getTypeOfSymbolAtLocation(ns, sf)
  const list = checker.getExportsOfModule(t.symbol || ns)
  apis[n] = list.map((s) => {
    let sym = s; if (sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym)
    const f = sym.flags
    const value = !!(f & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable | ts.SymbolFlags.Class | ts.SymbolFlags.Enum | ts.SymbolFlags.ValueModule))
    const kind = f & ts.SymbolFlags.Class ? 'class' : f & ts.SymbolFlags.Function ? 'function' : f & ts.SymbolFlags.Variable ? 'const' : f & ts.SymbolFlags.Enum ? 'enum' : f & ts.SymbolFlags.Interface ? 'interface' : f & ts.SymbolFlags.TypeAlias ? 'type' : 'other'
    return { name: s.name, kind, runtime: value }
  }).filter((x) => x.name !== 'default').sort((a, b) => a.name.localeCompare(b.name))
}

// ---- 2. import analysis ----------------------------------------------------
const files = []
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', 'dist', '.git', 'build', 'worktrees'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|jsx?|mjs)$/.test(e.name) && !/__tests__|\.test\./.test(p)) files.push(p) } }
walk('src'); walk('apps')
const areaOf = (f) => f.includes('/personalization/') ? (f.includes('/_upstream/') ? 'upstream-templates' : 'personalization') : f.startsWith('apps/') ? 'apps' : f.startsWith('src/features/recorder') ? 'recorder-studio' : f.startsWith('src/lib/editor') || f.includes('TimelineEditor') ? 'timeline-editor' : 'other-src'
const used = {} // pkg -> name -> {area -> count}
const star = {} // pkg -> areas that namespace-import it
const re = /import\s+(type\s+)?([^'";]*?)\s+from\s+['"](remotion|@remotion\/[a-z0-9-]+)(?:\/[^'"]*)?['"]/g
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8'); const a = areaOf(f); let m
  while ((m = re.exec(src))) {
    const n = m[3]; used[n] ??= {}
    const clause = m[2]
    if (/\*\s+as\s+/.test(clause)) { star[n] ??= new Set(); star[n].add(a); continue }
    const inner = (clause.match(/\{([\s\S]*)\}/) || [, ''])[1]
    for (const part of inner.split(',')) {
      const nm = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim()
      if (!nm) continue
      used[n][nm] ??= {}; used[n][nm][a] = (used[n][nm][a] || 0) + 1
    }
  }
}

// ---- 3. classify -----------------------------------------------------------
// used | partially | custom-equivalent | other-studio-only | missing | unsupported-web-renderer | not-relevant | type-only
const CLASSES = ['used', 'partially', 'custom-equivalent', 'other-studio-only', 'missing', 'unsupported-web-renderer', 'not-relevant', 'type-only']
function classify(pkg, api) {
  const key = `${pkg}:${api.name}`
  const ov = overrides.exports[key]
  const u = used[pkg]?.[api.name] || {}
  const areas = Object.keys(u)
  const inP = areas.includes('personalization')
  if (ov) return { cls: ov.class, note: ov.note || '', basis: 'override', areas }
  if (!api.runtime) return { cls: 'type-only', note: '', basis: 'declaration', areas }
  if (inP) return { cls: 'used', note: '', basis: 'import analysis (personalization, non-test)', areas }
  const pat = overrides.patterns.find((p) => p.package === pkg && new RegExp(p.match).test(api.name))
  if (pat) return { cls: pat.class, note: pat.note, basis: 'pattern override', areas }
  if (areas.includes('upstream-templates') && areas.length === 1) return { cls: 'partially', note: 'only inside imported upstream design templates (templates/_upstream)', basis: 'import analysis', areas }
  if (areas.length) return { cls: 'other-studio-only', note: areas.join(', '), basis: 'import analysis', areas }
  if (star[pkg]) { /* namespace import somewhere: cannot attribute */ }
  const pk = overrides.packageDefault[pkg]
  if (pk) return { cls: pk.class, note: pk.note, basis: 'package default', areas }
  return { cls: 'missing', note: 'not imported anywhere in src/ or apps/', basis: 'import analysis', areas }
}
for (const n of missing) apis[n] = Object.keys(used[n] || {}).map((name) => ({ name, kind: 'unknown (package not installed in sandbox; name from imports)', runtime: true }))
present.push(...missing)
const out = { generated: new Date().toISOString().slice(0, 10), remotionVersion: pkgJson.dependencies?.remotion || pkgJson.devDependencies?.remotion, notInstalledInSandbox: missing, namespaceImports: Object.fromEntries(Object.entries(star).map(([k, v]) => [k, [...v]])), packages: {} }
for (const n of present) {
  const rows = apis[n].map((a) => ({ ...a, ...classify(n, a) }))
  const counts = Object.fromEntries(CLASSES.map((c) => [c, rows.filter((r) => r.cls === c).length]))
  out.packages[n] = { version: missing.includes(n) ? `${pkgJson.dependencies?.[n] || pkgJson.devDependencies?.[n]} (declared; not installed here)` : JSON.parse(fs.readFileSync(path.join('node_modules', n, 'package.json'), 'utf8')).version, exportCount: rows.length, runtimeExports: rows.filter((r) => r.runtime).length, counts, exports: rows }
}
fs.writeFileSync('docs/remotion-upgrade/api-audit.json', JSON.stringify(out, null, 1) + '\n')

// ---- 4. markdown -----------------------------------------------------------
const L = []
L.push('# Remotion per-API audit (Phase 1)', '', `Generated by \`audit-apis.mjs\` on ${out.generated}. Source of truth: the installed \`.d.ts\` files (TypeScript checker over each package's public entry), Remotion ${out.remotionVersion}. Raw rows: \`api-audit.json\`.`, '',
  '**Docs.** The online docs (https://www.remotion.dev/docs, current at v4.0.550; we are on 4.0.540 and do not upgrade) were fetched by the coordinator with curl into text files and read for this audit; they are cited by file name (`docs_*.txt`, listed in `REMOTION_DOCS_REVIEW.md`). The installed `.d.ts` files and the repo code were read as well.', '',
  '**Method.** `used` = named import in personalization (non-test) code. `custom-equivalent`, `partially`, `unsupported-web-renderer`, `not-relevant` and the notes come from hand-written judgement in `audit-apis-overrides.json` (reading the personalization code and the docs). `unsupported-web-renderer` = the official docs list the export as unsupported (or conditionally unsupported) by `@remotion/web-renderer`; the note cites the doc file and, where a probe was run in Chromium, what it showed. `other-studio-only` = imported only by the recorder, timeline editor, apps or other src. `missing` = a runtime export nobody imports and nobody has judged irrelevant. `type-only` = interface/type, follows its runtime API. Techniques (CSS properties, SVG, masks) that the docs list as unsupported are not exports; they are cross-checked in `REMOTION_DOCS_REVIEW.md` and `BROWSER_RENDERER_COMPAT.md`. A namespace import (`import * as`) cannot be attributed to single names; those packages are listed below.', '')
const tot = Object.fromEntries(CLASSES.map((c) => [c, 0])); let totExp = 0
L.push('| Package | Version | Exports | Runtime | ' + CLASSES.join(' | ') + ' |', '|---|---|---|---|' + CLASSES.map(() => '---').join('|') + '|')
for (const [n, p] of Object.entries(out.packages)) { L.push(`| ${n} | ${p.version} | ${p.exportCount} | ${p.runtimeExports} | ${CLASSES.map((c) => p.counts[c]).join(' | ')} |`); CLASSES.forEach((c) => (tot[c] += p.counts[c])); totExp += p.exportCount }
L.push(`| **Total** | | **${totExp}** | **${Object.values(out.packages).reduce((s, p) => s + p.runtimeExports, 0)}** | ${CLASSES.map((c) => tot[c]).join(' | ')} |`, '')
if (missing.length) L.push(`Declared in package.json but absent from this sandbox's node_modules (only names that code imports are listed, no declarations read): ${missing.join(', ')}.`, '')
if (Object.keys(star).length) L.push('Namespace imports (names not attributable): ' + Object.entries(star).map(([k, v]) => `${k} (${[...v].join(', ')})`).join('; '), '')
for (const [n, p] of Object.entries(out.packages)) {
  L.push(`## ${n}`, '')
  const interesting = p.exports.filter((r) => r.runtime)
  L.push('| Export | Kind | Class | Note |', '|---|---|---|---|')
  for (const r of interesting) L.push(`| \`${r.name}\` | ${r.kind} | ${r.cls} | ${(r.note || '').replace(/\|/g, '/')} |`)
  const tcount = p.exports.length - interesting.length
  if (tcount) L.push('', `${tcount} type/interface exports omitted from this table (see \`api-audit.json\`).`)
  L.push('')
}
fs.writeFileSync('docs/remotion-upgrade/REMOTION_API_AUDIT.md', L.join('\n'))
console.log(`${Object.keys(out.packages).length} packages, ${totExp} exports`, JSON.stringify(tot))
