/**
 * The bounds of a section's `showWhen` (a leaf module: it imports only the rule names, so the page save path in templates.js can use it
 * without a circular import through variants.js).
 *   visibilityOf(showWhen)        plain `showWhen` -> { devices, when } for isVisible
 *   sanitizeShowWhen / ...Tree    what a saved page may carry
 */
import { RULE_KEYS, RULE_OPS, DEVICES } from '../enhance/ruleConstants.js';

export const TOKEN_KEYS = RULE_KEYS.filter((k) => !['device', 'personalLink', 'now'].includes(k));
export const TOKEN_OPS = RULE_OPS.filter((o) => !['before', 'after'].includes(o));

const isoDate = (v) => { const t = Date.parse(String(v || '').trim()); return Number.isFinite(t) ? new Date(t).toISOString() : ''; };

/**
 * Plain `showWhen` -> { devices, when } for isVisible, or null when nothing restricts the section.
 * `devices` holds the devices it IS shown on (omitted when all three).
 */
export function visibilityOf(sw) {
  if (!sw || typeof sw !== 'object') return null;
  const devices = DEVICES.filter((d) => sw[d] !== false);
  const conds = [];
  if (sw.personal === 'yes') conds.push({ key: 'personalLink', op: 'equals', value: 'true' });
  if (sw.personal === 'no') conds.push({ key: 'personalLink', op: 'equals', value: 'false' });
  if (TOKEN_KEYS.includes(sw.key) && TOKEN_OPS.includes(sw.op || 'equals')) {
    const op = sw.op || 'equals';
    const raw = String(sw.value ?? '');
    conds.push({ key: sw.key, op, value: op === 'in' ? raw.split(',').map((x) => x.trim()).filter(Boolean) : raw });
  }
  const after = isoDate(sw.after); const before = isoDate(sw.before);
  if (after) conds.push({ key: 'now', op: 'after', value: after });
  if (before) conds.push({ key: 'now', op: 'before', value: before });
  const restricted = devices.length < DEVICES.length;
  if (!restricted && !conds.length) return null;
  return { ...(restricted ? { devices } : {}), ...(conds.length === 1 ? { when: conds[0] } : conds.length ? { when: { all: conds } } : {}) };
}

export const isComponent = (x) => x && typeof x === 'object' && typeof x.type === 'string' && x.props && typeof x.props === 'object';
export const isSlot = (v) => Array.isArray(v) && v.length > 0 && v.every(isComponent);

const TEXT = (v, n) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, n);

/**
 * Bound a saved `showWhen` to the fields the field editor writes: three device switches, the personal-link choice, one allow-listed
 * value test and a date window. Anything else is dropped; returns null when nothing restricts the section.
 */
export function sanitizeShowWhen(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  DEVICES.forEach((d) => { if (raw[d] === false) out[d] = false; });
  if (raw.personal === 'yes' || raw.personal === 'no') out.personal = raw.personal;
  if (TOKEN_KEYS.includes(raw.key)) {
    out.key = raw.key;
    out.op = TOKEN_OPS.includes(raw.op) ? raw.op : 'equals';
    out.value = TEXT(raw.value, 120);
  }
  const after = TEXT(raw.after, 40); const before = TEXT(raw.before, 40);
  if (isoDate(after)) out.after = after;
  if (isoDate(before)) out.before = before;
  return Object.keys(out).length && visibilityOf(out) ? out : null;
}

/** Bound every section's `showWhen` in a list of components (slots inside a section too), returning a new list. */
export function sanitizeShowWhenTree(list, depth = 0) {
  if (!Array.isArray(list) || depth > 6) return list;
  return list.map((c) => {
    if (!isComponent(c)) return c;
    const props = {};
    for (const [k, v] of Object.entries(c.props)) {
      if (k === 'showWhen') { const sw = sanitizeShowWhen(v); if (sw) props.showWhen = sw; } else props[k] = isSlot(v) ? sanitizeShowWhenTree(v, depth + 1) : v;
    }
    return { ...c, props };
  });
}
