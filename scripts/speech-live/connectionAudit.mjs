/**
 * Connection audit: which Smart Speech modules does production code actually reach?
 * A module counts as CONNECTED only if a chain of imports leads to it from a production entry point (src/main.*, router, the
 * Smart Speech window or the Personalization Modal), ignoring tests. Anything else is dead weight, however well tested.
 *   node scripts/speech-live/connectionAudit.mjs            # report
 *   node scripts/speech-live/connectionAudit.mjs --fail     # exit 1 when a watched module is unreachable (use in the final gate)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const WATCH = [
  'src/lib/editor/agent',
  'src/lib/editor/ml',
  'src/features/personalization/shared/personalization/localAI',
  'src/cinegen/lib/occ/smart-speech.ts',
];
const ENTRY_HINTS = ['src/main.', 'src/index.', 'src/lib/router.js', 'src/lib/studioRoutes.js', 'src/features/personalization/shared/personalization/PersonalizationModal', 'src/cinegen/components/edit/timeline-host-actions.ts'];
const isTest = (f) => /(__tests__|\.test\.|\.spec\.|\.real\.test\.|\/tests?\/)/.test(f);
const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js'];

const walk = (d, out = []) => {
  for (const n of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git', '.claude'].includes(n.name)) continue;
    const p = path.join(d, n.name);
    if (n.isDirectory()) walk(p, out); else if (/\.(m?js|jsx|tsx?)$/.test(n.name)) out.push(p);
  }
  return out;
};
const files = walk(path.join(ROOT, 'src')).filter((f) => !isTest(f));
const rel = (f) => path.relative(ROOT, f);
const alias = [['@ohb/', 'src/'], ['@cinegen/', 'src/cinegen/'], ['@/', 'src/']];
// inside the editor (src/cinegen) '@/' means src/cinegen/
const aliasFor = (from) => (rel(from).startsWith('src/cinegen/') ? [['@/', 'src/cinegen/'], ...alias] : alias);
const resolve = (from, spec) => {
  let base = null;
  if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else { const a = aliasFor(from).find(([p]) => spec.startsWith(p)); if (a) base = path.join(ROOT, a[1], spec.slice(a[0].length)); }
  if (!base) return null;
  for (const e of EXT) { const c = base + e; if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; }
  return null;
};
const IMPORT = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]|new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g;
const edges = new Map();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8'); const set = new Set();
  for (const m of src.matchAll(IMPORT)) { const t = resolve(f, m[1] || m[2] || m[3] || m[4]); if (t && !isTest(t)) set.add(t); }
  edges.set(f, set);
}
// roots: entry hints + every file outside the watched areas (the rest of the app is production code that may import them)
const watched = (f) => WATCH.some((w) => rel(f).startsWith(w));
const roots = files.filter((f) => ENTRY_HINTS.some((h) => rel(f).startsWith(h)) || !watched(f));
const seen = new Set(roots); const stack = [...roots];
while (stack.length) for (const t of edges.get(stack.pop()) ?? []) if (!seen.has(t)) { seen.add(t); stack.push(t); }
// a watched file only counts as reached when something OUTSIDE its own area chain points at it: roots outside the area do, so BFS above is right
const dead = files.filter((f) => watched(f) && !seen.has(f)).map(rel).sort();
const total = files.filter(watched).length;
console.log(`watched production modules: ${total}; reachable from the app: ${total - dead.length}; unreachable: ${dead.length}`);
for (const d of dead) console.log('  UNREACHABLE', d);
if (process.argv.includes('--fail') && dead.length) process.exit(1);
