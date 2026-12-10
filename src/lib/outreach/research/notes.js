// apps/video-outreach/src/lib/outreach/research/notes.js
//
// A short list of facts about ONE prospect's business to glance at while recording. Only what the user approved or typed, plus the business name and the page-sourced facts the
// card already shows. Offers appear only while usable. Nothing here is spoken or recorded.
import { researchValues } from './personalize.js';

const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);

/** @returns {string[]} at most 8 lines, empty when nothing was approved. */
export function recordingNotes(rec, { now = Date.now() } = {}) {
  if (!rec) return [];
  const v = researchValues(rec, { now }).values;
  const lines = [];
  for (const [label, key] of [['Business', 'businessname'], ['Industry', 'industry'], ['Service', 'service'], ['Product', 'product'], ['City', 'city'], ['Location', 'location'], ['Their current offer', 'offer']]) {
    if (text(v[key])) lines.push(`${label}: ${text(v[key])}`);
  }
  const o = rec.overrides || {};
  if (text(o.slogan)) lines.push(`Their slogan: ${text(o.slogan)}`);
  if (text(o.tone)) lines.push(`Tone: ${text(o.tone)}`);
  return lines.slice(0, 8);
}
