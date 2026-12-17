#!/usr/bin/env node
// Keeps the written docs in step with the studios the app actually ships.
//
// Source of truth: the side menu (NAV_GROUPS + NAV_ALIASES in src/lib/studioRoutes.js), the studio
// guides (src/data/askKb/*.json -> buildGuides), the route table (src/lib/router.js `pageLoaders`)
// and the folders under apps/.
//
// ONLY what is in the menus is documented. A guide is documented when its route is a menu entry, or
// a page that lives inside one (NAV_ALIASES). Anything else (a half-built page, a route no menu links
// to, an app nothing loads) is left out until it is added to NAV_GROUPS.
//
// Writes (default):
//   README.md                      block between <!-- STUDIO-CATALOG:START/END -->
//   docs/STUDIOS_AND_PAGES.md      block between <!-- STUDIO-CATALOG:START/END -->
//   docs/STUDIO_FEATURE_CATALOG.md whole file (every studio, every feature)
// Checks (always, and the only thing `--check` does; it writes nothing and exits 1 on a problem):
//   - the three files above match what the guides say now
//   - every route in `pageLoaders` is in the menus, documented, or listed in NOT_IN_MENUS below
//   - every folder under apps/ is named in README.md, or listed in NOT_IN_MENUS_APPS below
//
// Usage: node scripts/generate-studio-docs.mjs [--check]     (npm run docs:studios / npm run check:docs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGuides } from '../src/data/studioGuides.core.js';
import { NAV_GROUPS, getNavItemForRoute } from '../src/lib/studioRoutes.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));

// ---- load the guides (same inputs as scripts/build-studio-guides.mjs) ----
const kbDir = path.join(root, 'src/data/askKb');
const kb = {};
for (const f of fs.readdirSync(kbDir)) {
  if (f.endsWith('.json') && !f.startsWith('_')) kb[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(kbDir, f), 'utf8'));
}
const guides = buildGuides(kb, readJson('src/data/guideScreenshots.json'), {}, readJson('src/data/guideVideos.json'), readJson('src/data/muapiStudioAppsMap.json'));

// Started but not finished (or not linked from any menu): kept out of the docs on purpose.
// Remove an entry here only when the page has been finished AND added to NAV_GROUPS.
const UNFINISHED_GUIDES = new Set([
  'smart-video-scheduler', // placeholder: its tabs only show messages
]);
const NOT_IN_MENUS = new Set([
  // routes in pageLoaders that no menu entry leads to and that are not documented as studios
  'smart-video-scheduler', 'video-pages', 'guide', 'timeline-iframe-warning',
  'storyboard-page', 'character-page', 'effects-page', 'cinema-page', 'influencer-page', 'commercial-page', 'upscale-page',
  // the app-wide onboarding (a full page that signed-in people are sent to) and its admin funnel report (hidden, admins only)
  'onboarding', 'admin/onboarding',
  // ChatCut: deployed and gated, but held out of the menu until it has real screenshots and a tour (docs/CHATCUT_DEPLOYMENT.md)
  'chatcut',
]);
const NOT_IN_MENUS_APPS = new Set([
  'video-agent-studio', // OpenChatCut as ChatCut (#/chatcut): deployed and gated, but held out of the menu until real screenshots and a tour exist (docs/CHATCUT_DEPLOYMENT.md)
  'vimax',              // vendored, no menu entry or route
  // Décroche (AGPL): its own Symfony/PHP container on Beam. The #/smartsales studio frames that origin through
  // src/components/SmartSalesPage.js; no menu entry imports this folder, and it is not part of the Vite build.
  'decroche',
]);

// ---- which guides are in the menus ----
const menuIds = new Set(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)));
// Guides for a feature that lives inside a menu studio (its own guide file, no route of its own): guide key -> menu entry.
const INSIDE_GUIDES = { 'video-analytics-retarget': 'timeline' }; // Analytics and Retarget in the Timeline Editor's Publish tab
const navId = (route) => INSIDE_GUIDES[route] || (menuIds.has(route) ? route : getNavItemForRoute(route));
const routeOf = (g) => INSIDE_GUIDES[g.route] || g.route;
const shipped = guides.filter((g) => !UNFINISHED_GUIDES.has(g.route) && navId(g.route));
const left = guides.filter((g) => !shipped.includes(g));
const featureTotal = shipped.reduce((n, g) => n + g.features.length, 0);
const shotTotal = shipped.reduce((n, g) => n + g.features.filter((f) => f.hasOwnScreenshot).length, 0);

// One group per side-menu section; each menu entry has its guide first, then the pages inside it.
const groups = NAV_GROUPS.map((grp) => {
  const entries = [];
  for (const item of grp.items) {
    const mine = shipped.filter((g) => navId(g.route) === item.id);
    if (!mine.length) continue;
    const primary = mine.find((g) => g.route === item.id) || mine[0];
    entries.push({ item, primary, inside: mine.filter((g) => g !== primary) });
  }
  return { title: grp.title || 'Start here', entries };
}).filter((g) => g.entries.length);
const studioCount = groups.reduce((n, g) => n + g.entries.length, 0);
const insideCount = shipped.length - studioCount;

// ---- rendering helpers ----
const cell = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
const clip = (s, n) => { const t = cell(s); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const guideUrl = (g) => `/studios/${g.slug}`;
const shots = (g) => g.features.filter((f) => f.hasOwnScreenshot).length;
const rows = (grp) => grp.entries.flatMap((e) => [{ g: e.primary, inside: false }, ...e.inside.map((g) => ({ g, inside: true }))]);

function readmeBlock() {
  const out = [
    `**${studioCount} studios in the side menu, plus ${insideCount} pages inside them, with ${featureTotal} documented features.** Only what is in the menu is listed. Every studio has a public guide at \`/studios/<slug>\` (hub: \`/studios\`). The full feature-by-feature list is [docs/STUDIO_FEATURE_CATALOG.md](docs/STUDIO_FEATURE_CATALOG.md); the route map is [docs/STUDIOS_AND_PAGES.md](docs/STUDIOS_AND_PAGES.md).`,
    '',
    '_This block is generated by `npm run docs:studios` from the side menu (`NAV_GROUPS` in `src/lib/studioRoutes.js`) and the studio guides. Do not edit it by hand._',
  ];
  for (const grp of groups) {
    out.push('', `#### ${grp.title}`, '', '| Studio | Route | Features | What it does |', '|---|---|---|---|');
    for (const { g, inside } of rows(grp)) out.push(`| ${inside ? '↳ ' : ''}[${cell(g.name)}](${guideUrl(g)}) | \`#/${routeOf(g)}\` | ${g.features.length} | ${clip(g.shortDescription, 200)} |`);
  }
  return out.join('\n');
}

function pagesBlock() {
  const out = [
    `**${studioCount} menu studios, ${insideCount} pages inside them, ${featureTotal} features, ${shotTotal} with their own screenshot.** Guides hub: https://smartvid.app/studios`,
    '',
    '_This block is generated by `npm run docs:studios` from the side menu and the studio guides. Only what is in the menu is listed; edit the guides (src/data/askKb), not this table._',
    '',
    '## Studios with a feature guide',
    '',
    'Grouped as in the side menu. "↳" marks a page that lives inside the menu entry above it.',
  ];
  for (const grp of groups) {
    out.push('', `### ${grp.title}`, '', '| Studio | App route | Guide | Features | Own screenshots |', '|---|---|---|---|---|');
    for (const { g, inside } of rows(grp)) {
      const sc = shots(g);
      out.push(`| ${inside ? '↳ ' : ''}${cell(g.name)} | #/${routeOf(g)} | ${guideUrl(g)} | ${g.features.length} | ${sc === g.features.length ? sc : `${sc} (rest use the studio thumbnail)`} |`);
    }
  }
  return out.join('\n');
}

function catalogFile() {
  const out = [
    '# Studio feature catalog',
    '',
    `Every studio in the SmartVideo side menu, the pages inside them, and every feature their guides document: **${studioCount} studios, ${insideCount} pages inside them, ${featureTotal} features**. Studios and pages that are not in the menu are not listed.`,
    '',
    '> Generated by `npm run docs:studios` from the side menu and the studio guides (`src/data/askKb/*.json`). Do not edit by hand: change the guide, then re-run the script.',
    '> Route map and aliases: [STUDIOS_AND_PAGES.md](STUDIOS_AND_PAGES.md).',
    '',
    '## Contents',
    '',
  ];
  for (const grp of groups) out.push(`- **${grp.title}**: ${rows(grp).map(({ g }) => `[${cell(g.name)}](#${anchor(g.name)})`).join(', ')}`);
  for (const grp of groups) {
    out.push('', `## ${grp.title}`);
    for (const { g, inside } of rows(grp)) {
      out.push('', `### ${cell(g.name)}`, '', `${inside ? 'Page inside a menu entry · ' : ''}Route \`#/${routeOf(g)}\` · public guide \`${guideUrl(g)}\` · ${g.features.length} features`, '', cell(g.shortDescription));
      if (g.bestFor) out.push('', `**Best for:** ${clip(g.bestFor, 400)}`);
      out.push('', '| Feature | What it does |', '|---|---|');
      for (const f of g.features) out.push(`| ${cell(f.name)} | ${clip(f.definition || f.whyToUse, 260)} |`);
    }
  }
  return `${out.join('\n')}\n`;
}
// GitHub heading anchor: lowercase, drop punctuation, spaces to hyphens.
function anchor(name) {
  return cell(name).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
}

// ---- marker blocks ----
const START = '<!-- STUDIO-CATALOG:START -->';
const END = '<!-- STUDIO-CATALOG:END -->';
function withBlock(text, body, file) {
  const a = text.indexOf(START);
  const b = text.indexOf(END);
  if (a === -1 || b === -1 || b < a) throw new Error(`${file}: missing ${START} / ${END} markers`);
  return `${text.slice(0, a + START.length)}\n${body}\n${text.slice(b)}`;
}

const targets = [
  { file: 'README.md', next: (t) => withBlock(t, readmeBlock(), 'README.md') },
  { file: 'docs/STUDIOS_AND_PAGES.md', next: (t) => withBlock(t, pagesBlock(), 'docs/STUDIOS_AND_PAGES.md') },
  { file: 'docs/STUDIO_FEATURE_CATALOG.md', next: () => catalogFile(), optional: true },
];

const problems = [];
let wrote = 0;
for (const t of targets) {
  const abs = path.join(root, t.file);
  const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
  const wanted = t.next(current);
  if (wanted === current) continue;
  if (check) problems.push(`${t.file} is out of date`);
  else { fs.writeFileSync(abs, wanted); wrote += 1; console.log(`[docs:studios] wrote ${t.file}`); }
}

// ---- coverage: routes and apps ----
const router = read('src/lib/router.js');
const loaders = router.match(/const pageLoaders = (\{[\s\S]*?\n\});/);
if (!loaders) problems.push('src/lib/router.js: could not find the pageLoaders table');
else {
  const keys = new Set([...loaders[1].matchAll(/^\s*['"]?([\w\-/]+)['"]?\s*:\s*(?:\(\)|async)/gm)].map((m) => m[1]));
  const pagesDoc = read('docs/STUDIOS_AND_PAGES.md');
  const documented = new Set([...pagesDoc.matchAll(/#\/([\w\-/<>]+)/g)].map((m) => m[1]));
  // In a menu, inside a menu entry, a documented alias, or deliberately left out (NOT_IN_MENUS).
  const covered = (k) => menuIds.has(k) || getNavItemForRoute(k) || documented.has(k) || NOT_IN_MENUS.has(k)
    || (k.includes('/') && covered(k.slice(0, k.lastIndexOf('/'))));
  for (const k of [...keys].sort()) {
    if (!covered(k)) problems.push(`route #/${k} is in src/lib/router.js but no menu leads to it: add it to NAV_GROUPS (and a guide in src/data/askKb/${k}.json) when it is finished, or to NOT_IN_MENUS in scripts/generate-studio-docs.mjs while it is not`);
  }
}
for (const g of left) {
  if (!UNFINISHED_GUIDES.has(g.route) && !NOT_IN_MENUS.has(g.route)) problems.push(`guide "${g.route}" is in no menu: add it to NAV_GROUPS/NAV_ALIASES in src/lib/studioRoutes.js, or add it to NOT_IN_MENUS in scripts/generate-studio-docs.mjs`);
}
const readme = read('README.md');
for (const d of fs.readdirSync(path.join(root, 'apps'), { withFileTypes: true })) {
  if (d.isDirectory() && !readme.includes(`apps/${d.name}`) && !NOT_IN_MENUS_APPS.has(d.name)) problems.push(`apps/${d.name} is not in README.md: add it to the "Bundled apps" table if a menu entry loads it, or to NOT_IN_MENUS_APPS in scripts/generate-studio-docs.mjs if not`);
}

if (problems.length) {
  console.error(`[docs:studios] ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  console.error(check ? '\nFix: run `npm run docs:studios`, then add anything it cannot generate by hand (see CLAUDE.md, "Keep the docs in step").' : '');
  process.exit(1);
}
console.log(check ? `[docs:studios] up to date (${studioCount} studios, ${insideCount} inside pages, ${featureTotal} features)` : `[docs:studios] ${wrote} file(s) updated (${studioCount} studios, ${insideCount} inside pages, ${featureTotal} features)`);
