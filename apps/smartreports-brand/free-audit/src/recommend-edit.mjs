// What a person may change about the recommendations, and nothing else. Two small records, both cleaned here and both kept only for their owner:
//   edits    (per audit)  { <recommendation id>: { title?, action?, priority?, hidden? } }  reword, re-rank or hide one recommendation
//   services (per person) { <service the audit proposed>: { name?, pitch? } }                the name and pitch this person sells it under, on every audit
// The evidence under a recommendation (what was seen, where, when) is never part of either record: it cannot be edited, only the advice around it.
const clean = (v, n) => { const s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };
export const PRIORITIES = ['high', 'medium', 'low'];
export const MAX_EDITS = 80;
export const MAX_SERVICE_PREFS = 40;
const REC_ID = /^[A-Za-z0-9_-]{1,60}$/;

/** Per-audit edits as they will be stored. Unknown ids and fields are dropped; an entry that changes nothing is left out. */
export function cleanEdits(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [id, e] of Object.entries(input).slice(0, MAX_EDITS * 2)) {
    if (!REC_ID.test(id) || !e || typeof e !== 'object') continue;
    const x = {};
    const title = clean(e.title, 120); if (title) x.title = title;
    const action = clean(e.action, 400); if (action) x.action = action;
    if (PRIORITIES.includes(e.priority)) x.priority = e.priority;
    if (e.hidden === true) x.hidden = true;
    if (Object.keys(x).length) out[id] = x;
    if (Object.keys(out).length >= MAX_EDITS) break;
  }
  return out;
}

/** The per-person service names and pitches as they will be stored. */
export function cleanServicePrefs(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [orig, e] of Object.entries(input).slice(0, MAX_SERVICE_PREFS * 2)) {
    const key = clean(orig, 80);
    if (!key || !e || typeof e !== 'object') continue;
    const name = clean(e.name, 80); const pitch = clean(e.pitch, 400);
    const x = {};
    if (name && name !== key) x.name = name;
    if (pitch) x.pitch = pitch;
    if (Object.keys(x).length) out[key] = x;
    if (Object.keys(out).length >= MAX_SERVICE_PREFS) break;
  }
  return out;
}
