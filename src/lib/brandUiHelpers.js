// src/lib/brandUiHelpers.js
// Small pure helpers shared by the Brand Studio pages (DNA editor, campaign page, photo studio, animate).
// Kept free of DOM and network so they are unit-testable.

/** "#rrggbb", "rrggbb" or "#rgb" -> lowercase "#rrggbb"; anything else -> null. */
export function normalizeHex(input) {
  const v = String(input ?? '').trim().toLowerCase();
  const m = v.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return `#${h}`;
}

/** Chip lists: trimmed, empty and duplicate values are ignored. Returns a new array. */
export function addChip(list, value) {
  const v = String(value ?? '').trim();
  return !v || list.includes(v) ? list : [...list, v];
}

/** Key messages: trimmed and empty values are ignored, duplicates ARE allowed. */
export function addMessage(list, value) {
  const v = String(value ?? '').trim();
  return v ? [...list, v] : list;
}

/** Palette swatches: normalised hex, invalid and duplicate values are ignored. */
export function addSwatch(list, value) {
  const hex = normalizeHex(value);
  return !hex || list.includes(hex) ? list : [...list, hex];
}

/**
 * Runs `worker(item, index)` over `items` with at most `limit` in flight (a worker pool, not batches: a free slot
 * takes the next item immediately). A failing worker never stops the others; its error is returned in the
 * result array as `{ status: 'rejected', reason }`.
 */
export async function runPool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: 'fulfilled', value: await worker(items[i], i) };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane));
  return results;
}

/**
 * A plain-language reason for the failures people actually hit: a MuAPI key that was rejected (401/403) and an empty
 * balance (402). Anything else is returned as the error's own text, without the "Error: " prefix.
 */
export function friendlyApiError(err) {
  const text = String(err?.message ?? err ?? '').replace(/^Error:\s*/, '');
  if (/\b(401|403)\b|not authorized|missing or invalid|invalid api key|unauthori[sz]ed/i.test(text)) {
    return 'Your MuAPI key was rejected. Check it under Settings → API keys.';
  }
  if (/\b402\b|insufficient credit|INSUFFICIENT_CREDITS/i.test(text)) {
    return 'Your MuAPI balance is empty. Top up at muapi.ai/topup, then try again.';
  }
  return text;
}

/** The first `max` characters of an error (friendly wording for key and credit problems), without the "Error: " prefix. */
export function shortError(err, max = 100) {
  return friendlyApiError(err).slice(0, max);
}

/** Assets grouped by the concept that made them (variants.conceptIndex; missing or invalid means concept 0). */
export function groupAssetsByConcept(assets) {
  const groups = new Map();
  for (const asset of assets || []) {
    const raw = Number(asset?.variants?.conceptIndex);
    const idx = Number.isInteger(raw) && raw >= 0 ? raw : 0;
    if (!groups.has(idx)) groups.set(idx, []);
    groups.get(idx).push(asset);
  }
  return groups;
}

/** The `/animate` deep link for a frame (the format Animate reads: image, sourceType, sourceId, brandId). */
export function animateParams({ image, sourceType, sourceId, brandId }) {
  const p = { image, sourceType };
  if (sourceId) p.sourceId = sourceId;
  if (brandId) p.brandId = brandId;
  return p;
}

/** Only http(s) frames travel in a URL; anything else (a local data: copy) is handed over through sessionStorage. */
export const isLinkableImage = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);
