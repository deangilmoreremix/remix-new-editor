#!/usr/bin/env node
/**
 * Writes src/data/libraryDesigns.json: the Timeline Editor library's animations that the landing page's "Made free in your browser"
 * galleries show next to the Personalization modal's own designs. Read straight from the library's catalogs, so the list cannot drift
 * from the app. Posters are the thumbnails the library itself already ships (public/hyperframes/thumbs, public/occ-templates/thumbs),
 * so nothing is rendered here.
 *
 * Today only the lower thirds are listed (GROUPS); add a rule there to list another kind. HyperFrames lower thirds that the modal already
 * draws natively (the `lib-lt-*` designs) are left out so nothing shows twice.
 *
 *   node scripts/generate-library-designs.mjs          # write the file
 *   node scripts/generate-library-designs.mjs --check  # fail if the file is out of date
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

const GROUPS = {
  'lower-third': {
    hf: (i) => ['lower-third', 'broadcast'].includes(i.category),
    remotion: (i) => i.category === 'Lower thirds',
    mg: (t) => t.category === 'lower-thirds' || /lower[\s-]?third/i.test(t.name),
  },
};

const out = [];
const seen = new Set();
const add = (e) => { if (!seen.has(e.id) && posterOk(e.poster)) { seen.add(e.id); out.push(e); } };

for (const [group, rule] of Object.entries(GROUPS)) {
  for (const i of read('src/lib/hyperframes/catalog.enabled.json').items) {
    if (disabled.has(i.id) || !rule.hf(i) || modalCopies.has(i.id)) continue;
    add({ id: i.id, group, source: 'HyperFrames', name: clean(i.title), description: short(i.description), poster: `/hyperframes/thumbs/${i.id.replace(':', '-')}.jpg` });
  }
  for (const f of ['src/lib/templates/catalog.json', 'src/lib/remotionui/catalog.json']) {
    for (const i of read(f).items) {
      if (!i.enabled || disabled.has(i.id) || !rule.remotion(i) && !(i.id === 'rui:lower-third')) continue;
      add({ id: i.id, group, source: 'Remotion', name: clean(i.title), description: short(i.description), poster: `/hyperframes/thumbs/${i.id.replace(/:/g, '-')}.jpg` });
    }
  }
  for (const pack of ['social-shorts', 'koubo-scenes', 'openchatcut']) {
    for (const t of read(`public/occ-templates/${pack}-templates.json`)) {
      if (!rule.mg({ ...t, name: en(t.name), category: String(t.category) })) continue;
      add({ id: `mg:${t.id}`, group, source: 'Motion graphics', name: clean(en(t.name)), description: short(en(t.description)), poster: `/occ-templates/thumbs/${t.id}.jpg` });
    }
  }
}

out.sort((a, b) => a.group.localeCompare(b.group) || a.source.localeCompare(b.source) || a.name.localeCompare(b.name));
const text = `${JSON.stringify(out, null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== text) { console.error('src/data/libraryDesigns.json is out of date: run node scripts/generate-library-designs.mjs'); process.exit(1); }
  console.log(`libraryDesigns.json up to date (${out.length} items)`);
} else {
  writeFileSync(OUT, text);
  const by = {}; for (const e of out) by[`${e.group}/${e.source}`] = (by[`${e.group}/${e.source}`] ?? 0) + 1;
  console.log(`wrote ${out.length} items`, by);
}
