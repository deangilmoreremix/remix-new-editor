#!/usr/bin/env node
/**
 * Writes src/data/libraryDesigns.json: the Timeline Editor library's animations that the landing page's "Made free in your browser"
 * galleries show next to the Personalization modal's own designs. Read straight from the library's catalogs, so the list cannot drift
 * from the app. Posters are the thumbnails the library itself already ships (public/hyperframes/thumbs, public/occ-templates/thumbs),
 * so nothing is rendered here.
 *
 * Every library animation is listed under the gallery group it belongs to (hfGroup / remotionGroup / mgGroup). The ones the modal already
 * draws natively (the `lib-lt-*` designs and its rve-/rvt-/brito- designs) are left out so nothing shows twice.
 *
 *   node scripts/generate-library-designs.mjs          # write the file
 *   node scripts/generate-library-designs.mjs --check  # fail if the file is out of date, or an item has no taxonomy entry
 *   node scripts/generate-library-designs.mjs --write-taxonomy  # add the rules' answer for items the taxonomy does not list yet
 *
 * src/data/libraryTaxonomy.json (id -> { group, name, mode }) is the list of record: edit an entry to rename an item or move it to another
 * group; the rules above only fill in entries that are not there yet.
 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const OUT = join(root, 'src/data/libraryDesigns.json');

// The modal's native copies of HyperFrames blocks: libraryLowerThirds.tsx (id `lib-<block id>`).
const modalCopies = new Set(
  [...readFileSync(join(root, 'src/features/personalization/shared/personalization/templates/designs/libraryLowerThirds.tsx'), 'utf8').matchAll(/id:\s*'lib-([\w-]+)'/g)].map((m) => m[1]),
);

// English for the motion-graphics names (their packs are keyed by the Chinese original).
const tmp = mkdtempSync(join(tmpdir(), 'lib-designs-'));
const en = await (async () => {
  const entry = join(tmp, 'entry.ts');
  writeFileSync(entry, `export { t } from ${JSON.stringify(join(root, 'src/openchatcut/i18n/t.ts'))};\nexport { mgEn } from ${JSON.stringify(join(root, 'src/cinegen/lib/occ/mg-templates-en.ts'))};\n`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'out.mjs'), logLevel: 'silent' });
  const m = await import(pathToFileURL(join(tmp, 'out.mjs')).href);
  return (v) => (typeof v === 'string' ? m.mgEn(m.t(v)) : v);
})();
rmSync(tmp, { recursive: true, force: true });

const disabled = new Set(read('src/lib/hyperframes/catalog.disabled.json').ids ?? []);
const posterOk = (p) => existsSync(join(root, 'public', p));
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const short = (s) => { const t = clean(s); const i = t.search(/[.!?](\s|$)/); const one = i > 0 ? t.slice(0, i + 1) : t; return one.length > 140 ? `${one.slice(0, 137)}…` : one; };

// Which gallery group (the ids of DESIGN_GROUPS in FreeStylesSection.jsx) each library category belongs to.
const LOGO = /logo/i;
const hfGroup = (i) => {
  if (LOGO.test(`${i.id} ${i.title} ${(i.tags ?? []).join(' ')}`) && i.category !== 'transition') return 'logo-reveal';
  if (['lower-third', 'broadcast'].includes(i.category)) return 'lower-third';
  if (['handwritten', 'typography', 'annotation', 'branding'].includes(i.category)) return 'animated-headline';
  if (i.category === 'transition') return 'transition';
  if (['data', 'data-viz', 'diagram', 'instrument'].includes(i.category)) return 'data-visualization';
  if (['background', 'camera', 'effect', 'webgl', 'hero', 'snow', 'starfield', 'vfx', 'camcorder', 'motion-primitive', 'placeholder'].includes(i.category)) return 'visual-effect';
  return 'other'; // social, showcase, mock-ui, video-primitive, code, and anything new
};
const remotionGroup = (i) => {
  if (i.id === 'rui:lower-third' || i.category === 'Lower thirds') return 'lower-third';
  if (i.category === 'Transitions') return 'transition';
  if (LOGO.test(`${i.id} ${i.title} ${(i.tags ?? []).join(' ')}`)) return 'logo-reveal';
  if (i.category === 'Titles & text') return 'animated-headline';
  if (['Scenes', 'Compositions'].includes(i.category)) return 'scene';
  if (['Data & charts', 'Data & media'].includes(i.category)) return 'data-visualization';
  if (['Backgrounds & effects', 'Shaders', '3D'].includes(i.category)) return 'visual-effect';
  return 'other';
};
const mgGroup = (t, pack) => {
  const text = `${t.name} ${t.category}`;
  if (t.category === 'lower-thirds' || /lower[\s-]?third/i.test(t.name)) return 'lower-third';
  if (/transition/i.test(text)) return 'transition';
  if (LOGO.test(text)) return 'logo-reveal';
  if (pack === 'koubo-scenes' || pack === 'social-shorts') return 'scene';
  if (['data-visualization', 'infographics'].includes(t.category) || /chart|graph|stat|counter|ranking|bar race/i.test(text)) return 'data-visualization';
  if (['title-cards', 'text-effects', 'quote-cards'].includes(t.category) || /title|headline|text|quote|typ(e|ing)/i.test(text)) return 'animated-headline';
  return 'other';
};

// Remotion templates the modal already draws natively under another id (its rve-/rvt-/brito- designs): not listed twice.
const modalIds = new Set([...read('src/data/designClips.json'), ...read('src/data/designLooks.json')].map((d) => d.id));
const kebab = (n) => n.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase();
const inModal = (i) => {
  if (!i.id.startsWith('tpl:')) return false;
  if (i.id.startsWith('tpl:video:')) return true; // the modal's brito-* designs
  const n = i.name ?? i.id.split(':').pop();
  return [n, kebab(n), `rve-${n}`, `rve-${kebab(n)}`, `rvt-${n}`, `rvt-${kebab(n)}`].some((k) => modalIds.has(k));
};

const out = [];
const seen = new Set();
const add = (e) => { if (!seen.has(e.id) && posterOk(e.poster)) { seen.add(e.id); out.push(e); } };

for (const i of read('src/lib/hyperframes/catalog.enabled.json').items) {
  if (disabled.has(i.id) || modalCopies.has(i.id)) continue;
  add({ id: i.id, group: hfGroup(i), source: 'HyperFrames', name: clean(i.title), description: short(i.description), poster: `/hyperframes/thumbs/${i.id.replace(':', '-')}.jpg` });
}
for (const f of ['src/lib/templates/catalog.json', 'src/lib/remotionui/catalog.json']) {
  for (const i of read(f).items) {
    if (!i.enabled || disabled.has(i.id) || inModal(i)) continue;
    add({ id: i.id, group: remotionGroup(i), source: 'Remotion', name: clean(i.title), description: short(i.description), poster: `/hyperframes/thumbs/${i.id.replace(/:/g, '-')}.jpg` });
  }
}
// Motion graphics the animation code gate rejects (browser globals in their code): the library cannot add them, so the gallery and the
// Step 4 panel would offer an Add button that does nothing. `src/cinegen/__tests__/library-mg-usable.test.ts` fails if this list is wrong.
const MG_GATE_REJECTED = new Set(['9d2bedfe-7840-4bfa-80d4-7e27074071bc', '935cd0e3-39a1-4b7d-bc0e-90145cc98cd2', 'f11ec59a-6c28-4b03-8dae-e9e98516547d']);
for (const pack of ['social-shorts', 'koubo-scenes', 'openchatcut']) {
  for (const t of read(`public/occ-templates/${pack}-templates.json`)) {
    if (MG_GATE_REJECTED.has(t.id)) continue;
    const named = { ...t, name: en(t.name), category: String(t.category) };
    add({ id: `mg:${t.id}`, group: mgGroup(named, pack), source: 'Motion graphics', name: clean(named.name), description: short(en(t.description)), poster: `/occ-templates/thumbs/${t.id}.jpg` });
  }
}

// ---- Our own categories (the same names the Timeline Editor library and the Personalization modal use) ----------------------------------
// The catalogs' categories are the engines' own ("Primitives", "uncategorized"), so each item's name is read to put it in a group a customer
// understands. `mode` says how the landing page shows it: `overlay` = a hover clip ON the sample footage (made to sit over a video),
// `standalone` = a hover clip of the animation on its own dark backdrop (full-frame things that would cover the footage).
const OVERLAY_GROUPS = new Set(['animated-headline', 'logo-reveal', 'lower-third', 'callout', 'social', 'talking-head', 'visual-effect', 'transition']);
const NAME_RULES = [
  ['lower-third', /youtube lower third/i],
  ['transition', /zoom through transition/i],
  ['code', /^code\b/i],
  ['animated-headline', /text|typewriter|marquee|letters|slot (roll|machine)|blur (in|focus in)|tracking in|scramble|matrix decode|liquid|wave|handwriting|stroke to fill|variable font|glitch|neon flicker|number pop|staggered fade up|per-word|caret swap|text shimmer|notes typing/i],
  ['callout', /annotate|marker highlight|badge stamp|connector lines|path draw|dashed path|cursor path|simulated cursor|callout tag|price badge|feathered spotlight/i],
  ['social', /follow$|post card|notification|thread message|share-sheet|social proof/i],
  ['talking-head', /bullet points|talking head|name card|news info card|numbered list card|numbered pebble|principle card|bullet list reveal/i],
  ['background', /aurora|mesh gradient|topographic|dynamic grid|parallax|halftone field|gradient background|scanline board|starfield|spiral galaxy|\bsnow\b|light tunnel|gallery tunnel/i],
  ['visual-effect', /noise grain|confetti|depth of field|glow pulse|light rays|motion trail|scanline crt|stagger lattice|streak flare|camcorder|dolly zoom|push in|rack focus/i],
  ['data-visualization', /data visualization|nyt graph|decision tree|poll card|spec sheet|progress bar|product promo/i],
  ['motion-preset', /^(fade in|fade out|slide left|slide up|spring in|rotate in|skew in|squash stretch|orbit motion|counter|follow through|ik rig|shape layer|slit scan|beat accent|spring pop|stop motion cadence|icon morph beat|locked nucleus orbit|rounded media grid|sticky mock swap)$/i],
];
// Only items that the engine catalogs put in a catch-all bucket are re-read by name; the rest keep the group their category gave them.
const CATCH_ALL = new Set(['other', 'visual-effect']);
const isScenery = (e) => e.source === 'Motion graphics' || /end card/i.test(e.name);
const refine = (e) => {
  if (!CATCH_ALL.has(e.group)) return e.group;
  const hit = NAME_RULES.find(([, re]) => re.test(e.name));
  if (hit) return hit[0];
  if (e.group === 'visual-effect') return 'visual-effect';
  return isScenery(e) ? 'scene' : 'ui-mockup'; // the rest of the HyperFrames / Remotion UI building blocks
};
const cleanName = (n) => clean(n)
  .replace(/\s*[—–]\s*Style Showcase( HQ)?$/i, ' (style showcase)')
  .replace(/\s+MG\b/g, '')
  .replace(/\s*[—–]\s*/g, ' · ')
  .replace(/\bHQ\b/g, '')
  .replace(/\s{2,}/g, ' ')
  .trim();

const auto = (e) => { const group = refine(e); return { group, name: cleanName(e.name), mode: OVERLAY_GROUPS.has(group) ? 'overlay' : 'standalone' }; };
const taxFile = join(root, 'src/data/libraryTaxonomy.json');
const tax = existsSync(taxFile) ? JSON.parse(readFileSync(taxFile, 'utf8')) : {};
const missingFromTaxonomy = [];
for (const e of out) {
  const base = auto(e);
  if (!tax[e.id]) missingFromTaxonomy.push({ id: e.id, ...base });
  Object.assign(e, base, tax[e.id] ?? {});
}
if (process.argv.includes('--write-taxonomy')) {
  for (const m of missingFromTaxonomy) { const { id, ...rest } = m; tax[id] = rest; }
  const sorted = Object.fromEntries(Object.entries(tax).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(taxFile, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`taxonomy: added ${missingFromTaxonomy.length} entries (${Object.keys(sorted).length} in total)`);
  missingFromTaxonomy.length = 0;
}

// Clips rendered over the sample footage (scripts/generate-library-design-clips.mjs) replace the library thumbnail for their item.
const clipsFile = join(root, 'src/data/libraryClips.json');
const clips = existsSync(clipsFile) ? JSON.parse(readFileSync(clipsFile, 'utf8')) : {};
for (const e of out) {
  const c = clips[e.id];
  // a clip counts only when it was rendered the way the item's mode says (see scripts/generate-library-design-clips.mjs)
  if (c && (c.mode ?? 'overlay') === e.mode && posterOk(c.poster) && posterOk(c.video)) { e.poster = c.poster; e.video = c.video; }
}

out.sort((a, b) => a.group.localeCompare(b.group) || a.source.localeCompare(b.source) || a.name.localeCompare(b.name));

const text = `${JSON.stringify(out, null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (missingFromTaxonomy.length) { console.error(`${missingFromTaxonomy.length} library items have no entry in src/data/libraryTaxonomy.json (run with --write-taxonomy):\n  ${missingFromTaxonomy.slice(0, 10).map((m) => m.id).join('\n  ')}`); process.exit(1); }
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== text) { console.error('src/data/libraryDesigns.json is out of date: run node scripts/generate-library-designs.mjs'); process.exit(1); }
  console.log(`libraryDesigns.json up to date (${out.length} items)`);
} else {
  writeFileSync(OUT, text);
  const by = {}; for (const e of out) by[e.group] = (by[e.group] ?? 0) + 1;
  console.log(`wrote ${out.length} items`, by);
}
