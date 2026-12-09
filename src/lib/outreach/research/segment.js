// apps/video-outreach/src/lib/outreach/research/segment.js
//
// Grouping prospects by what the user has APPROVED or typed (industry, city, service) and by research status. Nothing guessed is used to group:
// a prospect with no approved value for a facet is simply not in any group for it ("Not set").
import { researchValues } from './personalize.js';

export const FACETS = Object.freeze([
  { key: 'industry', label: 'Industry' },
  { key: 'city', label: 'City' },
  { key: 'service', label: 'Service' },
]);
export const NOT_SET = '(not set)';
const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

const valueOf = (rec, facet, now) => norm(researchValues(rec, { now }).values[facet]) || NOT_SET;

/** The choices for each facet, with how many prospects each would show. */
export function facetOptions(contacts, research, { now = Date.now() } = {}) {
  const out = {};
  for (const { key } of FACETS) {
    const counts = new Map();
    for (const c of contacts || []) { const v = valueOf(research?.[String(c.id)], key, now); const k = v.toLowerCase(); counts.set(k, { value: v, n: (counts.get(k)?.n || 0) + 1 }); }
    out[key] = [...counts.values()].sort((a, b) => (a.value === NOT_SET) - (b.value === NOT_SET) || b.n - a.n || a.value.localeCompare(b.value));
  }
  return out;
}

/** Contacts matching every chosen facet value (case-insensitive). An empty filter returns everyone. */
export function filterContacts(contacts, research, filter = {}, { now = Date.now() } = {}) {
  const active = FACETS.filter(({ key }) => norm(filter[key]));
  if (!active.length) return contacts || [];
  return (contacts || []).filter((c) => active.every(({ key }) => valueOf(research?.[String(c.id)], key, now).toLowerCase() === norm(filter[key]).toLowerCase()));
}
