#!/usr/bin/env node
// Lists a studio's guide features for the step `feature` field of a hand-written lesson.
//   node scripts/studio-lessons-features.mjs <studio route> [more routes]
// Shows each feature id, its name, and whether it has its own slice of the tour video (timed) and a screenshot.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGuides } from '../src/data/studioGuides.core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const kb = {};
for (const f of fs.readdirSync(path.join(root, 'src/data/askKb'))) if (f.endsWith('.json') && !f.startsWith('_')) kb[f.slice(0, -5)] = readJson(`src/data/askKb/${f}`);
const guides = buildGuides(kb, readJson('src/data/guideScreenshots.json'), { includeUnlisted: true }, readJson('src/data/guideVideos.json'), readJson('src/data/muapiStudioAppsMap.json'), readJson('src/data/featureVideos.json'));
const times = readJson('src/data/guideFeatureTimes.json');
const narration = (slug) => { try { return readJson(`scripts/guide-videos/narration/${slug}.json`).features || {}; } catch { return {}; } };
export const featureTable = Object.fromEntries(guides.map((g) => [g.route, g.features.map((f) => ({ id: f.id, name: f.name, timed: Boolean(times[g.slug]?.[f.id]), shot: f.hasOwnScreenshot, says: narration(g.slug)[f.id] || '' }))]));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const r of process.argv.slice(2)) {
    console.log(`\n${r}:`);
    for (const f of featureTable[r] || []) {
      console.log(`  ${f.id}  |  ${f.name}  |  ${f.timed ? 'clip' : '-'}  ${f.shot ? 'screenshot' : '-'}`);
      if (f.says) console.log(`      the tour clip says: ${f.says}`);
    }
    if (!featureTable[r]) console.log('  (unknown studio route)');
  }
}
