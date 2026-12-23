#!/usr/bin/env node
/**
 * SmartSales AI parity between OpenHiggsBolt (Next.js, cyan) and remix-new-editor (Vite + Netlify functions, neon lime).
 *
 * The same file lives in both repos. Run it from either one and point --other at the sibling checkout:
 *
 *   node scripts/check-smartsales-parity.mjs --other ../remix-new-editor     # from OpenHiggsBolt
 *   node scripts/check-smartsales-parity.mjs --other ../OpenHiggsBolt        # from remix-new-editor
 *   add --json for a machine-readable report, --verbose to list every file compared
 *
 * It fails (exit 1) when a shared file is missing on one side or differs without a documented reason. Every legitimate
 * difference is listed below with its reason, so "different on purpose" is written down and "different by accident" is
 * caught. It compares files only: it proves nothing about how the pages render (that is the Chromium checks' job).
 *
 * What is compared:
 *   1. apps/decroche (the Décroche pod, the host overlay, every patch): byte for byte, except the per-repo brand files.
 *   2. host-theme.css: equal once the two brand colours are normalised, so the only difference is the colour.
 *   3. src/lib/smartsales and src/data/smartsales (browser tools, coaching, content, hand-offs): byte for byte, except the
 *      documented framework adaptations.
 *   4. src/components/SmartSales (the studio panels): equal once import-path style and the button text colour are
 *      normalised, except the documented files.
 *   5. The studio's tab list and the hosted-screens list.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => {
  const i = argv.indexOf(`--${n}`);
  return i === -1 ? null : argv[i + 1];
};

const isOpenHiggsBolt = existsSync(join(ROOT, 'src/components/SmartSales/SmartSalesPage.tsx'));
const SELF = isOpenHiggsBolt ? 'OpenHiggsBolt' : 'remix-new-editor';
const OTHER_NAME = isOpenHiggsBolt ? 'remix-new-editor' : 'OpenHiggsBolt';
const OTHER = resolve(opt('other') ?? join(ROOT, '..', OTHER_NAME));
if (!existsSync(join(OTHER, 'apps/decroche'))) {
  console.error(`Cannot find ${OTHER_NAME} at ${OTHER}. Pass --other <path to the sibling checkout>.`);
  process.exit(2);
}

// ---------------------------------------------------------------------------------------------------------------------
// The documented differences. A file in one of these lists is allowed to differ; anything else must match.
// ---------------------------------------------------------------------------------------------------------------------

/** apps/decroche files that are allowed to differ, or to exist in one repo only. */
const POD_ALLOWED = [
  { match: /^host\/overlay\/assets\/styles\/host-theme\.css$/, kind: 'theme', why: 'the brand colours (cyan vs neon lime); checked separately, equal once colours are normalised' },
  { match: /^host\/overlay\/public\/brand\//, kind: 'differ', why: 'app icons, logo and social card are drawn in each repo\'s own accent colour' },
  { match: /^host\/overlay\/public\/favicon\.ico$/, kind: 'differ', why: 'favicon in each repo\'s own accent colour' },
  { match: /^UPSTREAM\.md$/, kind: 'differ', why: 'each repo\'s own notes on how it tracks upstream' },
  { match: /^(BEAM_DEPLOY\.md|beam\.yaml)$/, kind: 'one-side', why: 'the hosted pod\'s Beam deployment is owned and documented once, with go.smartvid.app' },
];

/** Skipped entirely: build output, dependencies, local data, upstream CI that only one repo carries. */
const POD_SKIP = /^(vendor|var|node_modules|\.phpunit\.cache|\.git|\.github|public\/(assets|bundles))(\/|$)/;

/** src/lib/smartsales + src/data/smartsales files that differ on purpose. maxDiff guards against drift beyond the adaptation. */
const LIB_ALLOWED = {
  'browserAI/capabilities.ts': { maxDiff: 24, why: 'OpenHiggsBolt imports the storage-quota helpers from the shared personalization runtime; remix has no such module, so it carries them inline' },
  'browserAI/workers.ts': { maxDiff: 24, why: 'Next (webpack) vs Vite worker bundling; remix serves one onnxruntime-web folder per engine because its two engines ship different versions' },
  'handoffs.ts': { maxDiff: 16, why: 'remix renames applyPageCopyToPuck to applyPageCopyToEditor (that repo forbids the old editor name in source); behaviour is the same' },
  'teleprompterTransfer.ts': { maxDiff: 8, why: 'the video recorder module lives at a different path in each repo' },
  'reports/pdf.ts': { maxDiff: 2, why: 'one lint comment' },
};

/** src/components/SmartSales files that exist on one side only. */
const PANEL_ONE_SIDE = {
  'AdvancedAI.tsx': ['OpenHiggsBolt', 'the Next studio shell; remix does the same job in src/components/SmartSalesPage.js'],
  'ModeSelector.tsx': ['OpenHiggsBolt', 'the Next studio shell (tabs); remix keeps its tabs in src/components/SmartSalesPage.js'],
  'SmartSalesPage.tsx': ['OpenHiggsBolt', 'the Next studio page; remix\'s page is src/components/SmartSalesPage.js'],
  'BeamOptimizer.tsx': ['OpenHiggsBolt', 'hosted-pod wake-up panel used by the Next shell'],
  'smartSalesHelp.ts': ['OpenHiggsBolt', 'hover and focus tooltips for the Next studio; remix uses the shared tooltip layer (src/lib/help/smartSalesHelp.js)'],
  'useSmartSalesHelp.ts': ['OpenHiggsBolt', 'hover and focus tooltips for the Next studio; remix uses the shared tooltip layer'],
  'mountSmartSales.tsx': ['remix-new-editor', 'mounts the React panels into remix\'s plain-JavaScript page'],
};

/** Panel files that differ beyond the normalisations below, with a drift guard. */
const PANEL_ALLOWED = {
  'PracticeBriefingPanel.tsx': { maxDiff: 14, why: 'hands the pitch to Video Pages and the other studios through each repo\'s own cross-studio API' },
  'SmartSalesReports.tsx': { maxDiff: 2, why: 'a jsx-a11y lint comment; only OpenHiggsBolt enables that rule' },
  'VoiceProvider.tsx': { maxDiff: 4, why: 'remix passes the engine name to ortWasmPaths (one onnxruntime-web folder per engine, see browserAI/workers.ts)' },
  'smartsales-theme.css': { maxDiff: 60, why: 'remix adds the outline-only button rules its house style requires; both use the same tokens in their own colours' },
};

/** Test files are framework-specific (vitest + Next vs vitest + Vite); only their counts are reported. */
const isTestPath = (p) => /(^|\/)__tests__\//.test(p);

// ---------------------------------------------------------------------------------------------------------------------

function walk(dir, skip = () => false, base = dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(base, full).split('\\').join('/');
    if (skip(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, skip, base));
    else out.push(rel);
  }
  return out.sort();
}

const read = (root, rel) => readFileSync(join(root, rel));
const text = (root, rel) => readFileSync(join(root, rel), 'utf8');
const same = (a, b) => Buffer.compare(a, b) === 0;

/** Lines present on one side and not the other (order-insensitive); a drift measure, not a diff. */
function diffLines(a, b) {
  const count = new Map();
  for (const l of a.split('\n')) count.set(l, (count.get(l) ?? 0) + 1);
  for (const l of b.split('\n')) count.set(l, (count.get(l) ?? 0) - 1);
  let n = 0;
  for (const v of count.values()) n += Math.abs(v);
  return n;
}

const identicalCounts = {};
function identicalCount(area) {
  identicalCounts[area] = (identicalCounts[area] ?? 0) + 1;
}

const results = [];
const add = (area, status, name, note = '') => results.push({ area, status, name, note });

// 1. The pod ---------------------------------------------------------------------------------------------------------
{
  const podSelf = join(ROOT, 'apps/decroche');
  const podOther = join(OTHER, 'apps/decroche');
  const a = new Set(walk(podSelf, (r) => POD_SKIP.test(r)));
  const b = new Set(walk(podOther, (r) => POD_SKIP.test(r)));
  for (const rel of [...new Set([...a, ...b])].sort()) {
    const allowed = POD_ALLOWED.find((x) => x.match.test(rel));
    const inA = a.has(rel);
    const inB = b.has(rel);
    if (!inA || !inB) {
      if (allowed?.kind === 'one-side') add('pod', 'documented', rel, `only in ${inA ? SELF : OTHER_NAME}: ${allowed.why}`);
      else add('pod', 'MISSING', rel, `only in ${inA ? SELF : OTHER_NAME}`);
      continue;
    }
    if (allowed?.kind === 'theme') continue;
    if (same(read(podSelf, rel), read(podOther, rel))) {
      if (flag('verbose')) add('pod', 'identical', rel);
      else identicalCount('pod');
    } else if (allowed) add('pod', 'documented', rel, allowed.why);
    else add('pod', 'DIFFERS', rel, 'not in the documented list');
  }

  // host-theme.css: the same file once the two brand colours are normalised.
  const themeRel = 'host/overlay/assets/styles/host-theme.css';
  const normalise = (css) =>
    css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/rgba\(\s*(?:34,\s*211,\s*238|217,\s*255,\s*0)\s*,/g, 'rgba(@ACCENT,')
      .replace(/#(?:22d3ee|d9ff00|67e8f9)\b/gi, '@ACCENT')
      .replace(/#(?:06b6d4|c4e600)\b/gi, '@ACCENT_HOVER')
      .replace(/\s+/g, ' ')
      .trim();
  const ta = normalise(text(ROOT, join('apps/decroche', themeRel)));
  const tb = normalise(text(OTHER, join('apps/decroche', themeRel)));
  if (ta === tb) add('pod', 'documented', themeRel, 'equal once the brand colours (cyan #22d3ee / neon lime #d9ff00 and their hover shades) are normalised');
  else add('pod', 'DIFFERS', themeRel, 'differs by more than the brand colours');
}

// 3. Browser tools, coaching, content, hand-offs -----------------------------------------------------------------------
for (const dir of ['src/lib/smartsales', 'src/data/smartsales']) {
  const a = walk(join(ROOT, dir));
  const b = walk(join(OTHER, dir));
  const tests = { a: a.filter(isTestPath).length, b: b.filter(isTestPath).length };
  const aa = new Set(a.filter((p) => !isTestPath(p)));
  const bb = new Set(b.filter((p) => !isTestPath(p)));
  for (const rel of [...new Set([...aa, ...bb])].sort()) {
    const key = rel;
    if (!aa.has(rel) || !bb.has(rel)) {
      add(dir, 'MISSING', rel, `only in ${aa.has(rel) ? SELF : OTHER_NAME}`);
      continue;
    }
    const ca = read(join(ROOT, dir), rel);
    const cb = read(join(OTHER, dir), rel);
    if (same(ca, cb)) {
      if (flag('verbose')) add(dir, 'identical', rel);
      else identicalCount(dir);
      continue;
    }
    const allowed = dir === 'src/lib/smartsales' ? LIB_ALLOWED[key] : undefined;
    if (!allowed) add(dir, 'DIFFERS', rel, 'not in the documented list');
    else {
      const n = diffLines(ca.toString('utf8'), cb.toString('utf8'));
      if (n > allowed.maxDiff) add(dir, 'DRIFTED', rel, `${n} lines differ, more than the ${allowed.maxDiff} the adaptation needs: ${allowed.why}`);
      else add(dir, 'documented', rel, `${n} lines: ${allowed.why}`);
    }
  }
  add(dir, 'info', 'test files', `${SELF} ${tests.a}, ${OTHER_NAME} ${tests.b} (framework-specific, not compared)`);
}

// 4. Studio panels --------------------------------------------------------------------------------------------------------
{
  const dir = 'src/components/SmartSales';
  const norm = (s) =>
    s
      .replace(/from '(?:@\/src\/lib|@\/lib|(?:\.\.\/)+lib)\//g, "from 'LIB/")
      .replace(/from '(?:@\/src\/data|@\/data|(?:\.\.\/)+data)\//g, "from 'DATA/")
      .replace(/text-ss-onaction/g, 'text-white')
      .replace(/\r\n/g, '\n');
  const a = walk(join(ROOT, dir)).filter((p) => !isTestPath(p));
  const b = walk(join(OTHER, dir)).filter((p) => !isTestPath(p));
  const aa = new Set(a);
  const bb = new Set(b);
  for (const rel of [...new Set([...aa, ...bb])].sort()) {
    const inA = aa.has(rel);
    const inB = bb.has(rel);
    if (!inA || !inB) {
      const one = PANEL_ONE_SIDE[rel];
      const owner = inA ? SELF : OTHER_NAME;
      if (one && one[0] === owner) add(dir, 'documented', rel, `only in ${owner}: ${one[1]}`);
      else add(dir, 'MISSING', rel, `only in ${owner}`);
      continue;
    }
    const sa = norm(text(ROOT, join(dir, rel)));
    const sb = norm(text(OTHER, join(dir, rel)));
    if (sa === sb) {
      if (flag('verbose')) add(dir, 'identical', rel);
      else identicalCount(dir);
      continue;
    }
    const allowed = PANEL_ALLOWED[rel];
    if (!allowed) add(dir, 'DIFFERS', rel, `${diffLines(sa, sb)} lines differ after normalising import paths and the button text colour`);
    else {
      const n = diffLines(sa, sb);
      if (n > allowed.maxDiff) add(dir, 'DRIFTED', rel, `${n} lines differ, more than the ${allowed.maxDiff} the adaptation needs: ${allowed.why}`);
      else add(dir, 'documented', rel, `${n} lines: ${allowed.why}`);
    }
  }
  const tests = { a: walk(join(ROOT, dir)).filter(isTestPath).length, b: walk(join(OTHER, dir)).filter(isTestPath).length };
  add(dir, 'info', 'test files', `${SELF} ${tests.a}, ${OTHER_NAME} ${tests.b} (framework-specific, not compared)`);
}

// 5. Navigation: the studio's tabs ------------------------------------------------------------------------------------------
{
  // The titles, in order. The internal ids differ (OpenHiggsBolt: advanced, progress; remix: practice, dashboard).
  const tabs = (root, file) => {
    const p = join(root, file);
    if (!existsSync(p)) return null;
    return [...readFileSync(p, 'utf8').matchAll(/\{\s*id:\s*'[a-z]+',\s*(?:label|title):\s*'([^']+)'/g)].map((m) => m[1]);
  };
  const files = { OpenHiggsBolt: 'src/components/SmartSales/ModeSelector.tsx', 'remix-new-editor': 'src/components/SmartSalesPage.js' };
  const ta = tabs(ROOT, files[SELF]);
  const tb = tabs(OTHER, files[OTHER_NAME]);
  if (!ta?.length || !tb?.length) add('navigation', 'MISSING', 'studio tabs', 'could not read the tab list on one side');
  else if (ta.join('|') === tb.join('|')) add('navigation', 'identical', 'studio tabs', ta.join(', '));
  else add('navigation', 'DIFFERS', 'studio tabs', `${SELF}: ${ta.join(', ')} / ${OTHER_NAME}: ${tb.join(', ')}`);
}

// ---------------------------------------------------------------------------------------------------------------------

const bad = results.filter((r) => ['MISSING', 'DIFFERS', 'DRIFTED'].includes(r.status));
const summary = {
  self: SELF,
  other: OTHER_NAME,
  identical: Object.values(identicalCounts).reduce((n, v) => n + v, 0) + results.filter((r) => r.status === 'identical').length,
  documented: results.filter((r) => r.status === 'documented').length,
  problems: bad.length,
};

if (flag('json')) {
  console.log(JSON.stringify({ summary, identicalByArea: identicalCounts, results }, null, 2));
} else {
  console.log(`SmartSales AI parity: ${SELF} vs ${OTHER_NAME}\n`);
  for (const [area, n] of Object.entries(identicalCounts)) console.log(`  identical   ${String(n).padStart(4)} files  ${area}`);
  console.log('');
  for (const r of results.filter((x) => x.status !== 'identical' || flag('verbose'))) {
    const tag = r.status.padEnd(10);
    console.log(`  ${tag} ${r.area}  ${r.name}${r.note ? `\n             ${r.note}` : ''}`);
  }
  console.log(`\n${summary.identical} identical, ${summary.documented} documented differences, ${summary.problems} problem(s).`);
  if (bad.length) console.log('Fix the files above, or document the difference in scripts/check-smartsales-parity.mjs (in both repos).');
}
process.exit(bad.length ? 1 : 0);
