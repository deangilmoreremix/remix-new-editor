#!/usr/bin/env node
// Writes src/data/guideFeatureTimes.json: where each feature sits inside its studio's tour video.
//   { "<slug>": { "<featureId>": [startSeconds, endSeconds] } }
// A tour is one clip per feature, and captions.vtt has one cue per segment in order: intro, then the features in the
// order of scripts/guide-videos/narration/<slug>.json, then the outro. So cue i+1 is feature i. Academy steps use
// these ranges to play just their slice of the tour (tour.mp4#t=start,end). Studios whose cue count does not match
// the narration are skipped and reported.
//   node scripts/guide-videos/feature-times.mjs            (fetches captions.vtt for every studio in guideVideos.json)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const videos = JSON.parse(fs.readFileSync(path.join(root, 'src/data/guideVideos.json'), 'utf8'));
// With slugs as arguments only those studios are refreshed and the rest of the file is kept.
const only = process.argv.slice(2);
const file = path.join(root, 'src/data/guideFeatureTimes.json');
const out = only.length && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const skipped = [];

const seconds = (t) => {
  const m = /^(\d+):(\d+):(\d+\.\d+)$/.exec(t.trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
};

for (const slug of Object.keys(videos.studios).sort()) {
  if (only.length && !only.includes(slug)) continue;
  const narrationFile = path.join(root, 'scripts/guide-videos/narration', `${slug}.json`);
  if (!fs.existsSync(narrationFile)) { skipped.push(`${slug}: no narration file`); continue; }
  const ids = Object.keys(JSON.parse(fs.readFileSync(narrationFile, 'utf8')).features || {});
  let vtt = '';
  const base = videos.studios[slug].base || videos.base;
  try {
    // A tour that ships in the repo has a path as its base (for example "/guides"): read it from public/.
    vtt = base.startsWith('/')
      ? fs.readFileSync(path.join(root, 'public', base, slug, 'captions.vtt'), 'utf8')
      : execFileSync('curl', ['-s', '--fail', '--max-time', '30', `${base}/${slug}/captions.vtt`], { encoding: 'utf8' });
  } catch { skipped.push(`${slug}: captions.vtt not reachable`); continue; }
  const cues = [...vtt.matchAll(/^(\d+:\d+:\d+\.\d+) --> (\d+:\d+:\d+\.\d+)/gm)].map((m) => [seconds(m[1]), seconds(m[2])]);
  if (cues.length !== ids.length + 2) { skipped.push(`${slug}: ${cues.length} cues for ${ids.length} features (expected ${ids.length + 2})`); continue; }
  out[slug] = Object.fromEntries(ids.map((id, i) => [id, [Math.round(cues[i + 1][0] * 10) / 10, Math.round(cues[i + 1][1] * 10) / 10]]));
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
fs.writeFileSync(file, `${JSON.stringify(sorted, null, 1)}\n`);
console.log(`${Object.keys(sorted).length} studios -> src/data/guideFeatureTimes.json`);
if (skipped.length) console.log(`skipped ${skipped.length}:\n  ${skipped.join('\n  ')}`);
