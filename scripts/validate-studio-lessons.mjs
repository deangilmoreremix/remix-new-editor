#!/usr/bin/env node
// Checks the hand-written studio lessons in scripts/studio-lessons/<track>.mjs against the generated catalog.
// Usage: node scripts/validate-studio-lessons.mjs [trackSlug ...]   (no args = every track file; missing lessons are reported)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STUDIO_LESSON_REFS } from '../src/data/academy/studioRefs.generated.js';
import { featureTable } from './studio-lessons-features.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'scripts/studio-lessons');
const wanted = process.argv.slice(2);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).filter((t) => !wanted.length || wanted.includes(t));
const errors = [];
const err = (t, k, m) => errors.push(`${t} / ${k}: ${m}`);

// keys expected per track: studio routes, or journey ids for track 23. smart-video-studio is an alias of muapi-studio.
const expected = {};
for (const [route, ref] of Object.entries(STUDIO_LESSON_REFS)) {
  if (route === 'smart-video-studio') continue;
  (expected[ref.track] ||= []).push(route.replace(/^journey:/, ''));
}

for (const track of wanted.length ? wanted : Object.keys(expected)) {
  if (!files.includes(track)) { err(track, '*', 'no file scripts/studio-lessons/' + track + '.mjs'); continue; }
  const data = (await import(`./studio-lessons/${track}.mjs`)).default || {};
  for (const k of expected[track] || []) if (!data[k]) err(track, k, 'missing lesson');
  for (const k of Object.keys(data)) if (!(expected[track] || []).includes(k)) err(track, k, 'unknown key (not a studio route or journey id of this track)');
  for (const [k, l] of Object.entries(data)) {
    const str = (f, min, max) => { if (typeof l[f] !== 'string' || l[f].trim().length < min || l[f].length > max) err(track, k, `${f} must be a string of ${min}-${max} characters`); };
    // Old lessons use short one-line bullets (about 90-130 characters), so cap the length too.
    const list = (f, min, max, minLen = 25, maxLen = 150) => {
      if (!Array.isArray(l[f]) || l[f].length < min || l[f].length > max) return err(track, k, `${f} needs ${min}-${max} items`);
      l[f].forEach((x, i) => {
        if (typeof x !== 'string' || x.trim().length < minLen) err(track, k, `${f}[${i}] is too short or not a string`);
        else if (x.length > maxLen) err(track, k, `${f}[${i}] is ${x.length} characters; keep it to ${maxLen} or fewer (one short sentence)`);
      });
    };
    str('title', 12, 90); str('summary', 40, 220); str('problem', 150, 380);
    if (!/^~\d{2} minutes$/.test(l.time || '')) err(track, k, 'time must look like "~30 minutes"');
    if (/^[^:]+: /.test(l.title || '') && /Studio: /.test(l.title || '')) err(track, k, 'title should be benefit-style, not "Studio: tagline"');
    list('concept', 4, 6, 40, 150); list('launchIt', 3, 4, 25, 150); list('exercises', 3, 3, 40, 190);
    // Guided steps (the Learn tab stepper and the "Do It" section of the full lesson). Each can show a slice of the studio tour.
    if (!Array.isArray(l.steps) || l.steps.length < 4 || l.steps.length > 7) err(track, k, 'steps needs 4-7 items');
    else l.steps.forEach((st, i) => {
      const at = `steps[${i}]`;
      const field = (f, min, max, optional) => { const v = st[f]; if (v == null && optional) return; if (typeof v !== 'string' || v.trim().length < min || v.length > max) err(track, k, `${at}.${f} must be a string of ${min}-${max} characters`); };
      field('title', 8, 70); field('body', 60, 300); field('example', 8, 160, true); field('expect', 25, 160);
      const route = track === '23-start-to-finish-workflows' ? st.studio : k;
      if (track === '23-start-to-finish-workflows' && !featureTable[st.studio]) err(track, k, `${at}.studio "${st.studio}" is not a studio route`);
      if (st.studio && track !== '23-start-to-finish-workflows') err(track, k, `${at}.studio is only for track 23`);
      if (st.feature && !(featureTable[route] || []).some((f) => f.id === st.feature)) err(track, k, `${at}.feature "${st.feature}" is not a feature of ${route} (run: node scripts/studio-lessons-features.mjs ${route})`);
    });
    (l.exercises || []).forEach((x, i) => { if (!x.startsWith(['Easy: ', 'Medium: ', 'Hard: '][i])) err(track, k, `exercises[${i}] must start with "${['Easy: ', 'Medium: ', 'Hard: '][i]}"`); });
  }
}
if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s)`); process.exit(1); }
console.log('studio lessons OK:', files.join(', ') || '(none)');
