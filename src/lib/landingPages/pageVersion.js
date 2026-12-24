/**
 * A version token for the part of a page the editor saves (title and config), used to refuse a save made from a stale copy
 * (another tab or device saved in between).
 *
 * Why not `updated_at`: the database trigger sets `updated_at = now()` on EVERY update of the row, and every counted view of a live page
 * (`record_page_event` -> `view_count + 1`) is such an update. A live page with traffic would refuse nearly every save. This token is a
 * hash of what the owner actually edits, so a view or a like never makes it change.
 *
 * Left out on purpose: `businessProfile` and `imports` (they move to the owner-only table once the private-profile migration is applied,
 * so the browser's copy and the server's row may differ in them), and anything outside title and config.
 * Pure: the same input gives the same token in the browser and in the Netlify function.
 */
const SKIP = new Set(['businessProfile', 'imports']);

function canon(v, depth = 0, top = false) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (depth > 40) return 'null';
  if (Array.isArray(v)) return `[${v.map((x) => canon(x, depth + 1)).join(',')}]`;
  return `{${Object.keys(v).filter((k) => !(top && SKIP.has(k)) && v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k], depth + 1)}`).join(',')}}`;
}

function fnv(text, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** @param {{ title?: string, config?: any }} row  @returns {string} e.g. "pv1-1a2b3c4d5e6f7a8b" */
export function pageVersion(row) {
  const text = `${JSON.stringify(String(row?.title ?? ''))}|${canon(row?.config ?? null, 0, true)}`;
  return `pv1-${fnv(text, 0x811c9dc5)}${fnv(text, 0x01000193 ^ 0x9e3779b9)}`;
}

export const STALE_PAGE_MESSAGE = 'This page was changed somewhere else (another tab or device) after you opened it, so your save was not applied. Nothing was overwritten.';
