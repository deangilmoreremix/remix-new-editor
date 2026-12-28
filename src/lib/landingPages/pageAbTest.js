/**
 * A/B test of a page's headline and call-to-action text (A = the page as written, B = the overrides).
 * Assignment: a random first-party session id (kept in this browser only, never derived from the device) is hashed with the page id,
 * so the same visitor always gets the same version. Counts of views and CTA clicks per version come from counter-only events.
 * The existing pickVariant() (src/lib/editor/addons/abTest.js) provides the remember-once storage; this adds the stable hash.
 */
import { pickVariant } from '../editor/addons/abTest.js';

export const MIN_VIEWS_WARNING = 100;   // under this per version: "sample too small"
export const MIN_VIEWS_FOR_WINNER = 500; // each version needs this many views, AND the gap must be significant (|z| >= 1.96, about 95%)
export const Z_SIGNIFICANT = 1.96;
const SID_KEY = 'remix-vp-sid';

/** Clean, bounded A/B settings for the page config. */
export function sanitizeAbTest(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const t = (v, n) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, n);
  const headlineB = t(r.headlineB, 200);
  const ctaLabelB = t(r.ctaLabelB, 60);
  return { enabled: r.enabled === true && !!(headlineB || ctaLabelB), headlineB, ctaLabelB };
}

/** Test is on and version B changes something. */
export const abActive = (ab) => !!ab?.enabled && !!(ab.headlineB || ab.ctaLabelB);

/** 32-bit FNV-1a with a final avalanche, returned as a fraction in [0, 1). */
export function hashFraction(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 'A' or 'B', the same for the same session id and page every time. */
export const variantForSession = (sessionId, pageId) => (hashFraction(`${sessionId}|${pageId}`) < 0.5 ? 'A' : 'B');

const newSessionId = () => {
  try { const a = new Uint8Array(12); globalThis.crypto.getRandomValues(a); return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); } catch { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
};

/** The visitor's random session id from storage (created on first use). With blocked storage a fresh id is used for this load only. */
export function getSessionId(storage = globalThis.localStorage) {
  try { const v = storage?.getItem(SID_KEY); if (v && /^[a-f0-9]{8,64}$|^[a-z0-9]{8,64}$/.test(v)) return v; } catch { /* blocked */ }
  const id = newSessionId();
  try { storage?.setItem(SID_KEY, id); } catch { /* blocked */ }
  return id;
}

/** Assign (and remember) this visitor's version for a page. */
export function assignVariant(pageId, { storage = globalThis.localStorage } = {}) {
  const sid = getSessionId(storage);
  return pickVariant(`page:${pageId}`, { storage, rand: () => hashFraction(`${sid}|${pageId}`) });
}

/** The headline / CTA text to show for a version. Never mutates. */
export function applyPageVariant(config, ab, variant) {
  if (variant !== 'B' || !abActive(ab) || !config) return config;
  return {
    ...config,
    ...(ab.headlineB ? { headline: ab.headlineB } : {}),
    ...(ab.ctaLabelB ? { cta: { ...(config.cta || {}), label: ab.ctaLabelB } } : {}),
  };
}

/** Same override for editable (page editor) page data: the Hero headline and any video CTA label. Never mutates. */
export function applyPageVariantToEditor(data, ab, variant) {
  if (variant !== 'B' || !abActive(ab) || !data || !Array.isArray(data.content)) return data;
  let headlineDone = false;
  const content = data.content.map((item) => {
    const props = item?.props || {};
    const next = { ...props };
    if (ab.headlineB && !headlineDone && item.type === 'Hero' && typeof props.headline === 'string') { next.headline = ab.headlineB; headlineDone = true; }
    if (ab.ctaLabelB && typeof props.ctaLabel === 'string' && props.ctaLabel) next.ctaLabel = ab.ctaLabelB;
    return { ...item, props: next };
  });
  return { ...data, content };
}

/**
 * Results table. `counts` = { views_a, views_b, cta_a, cta_b } (from the database).
 * A winner is named ONLY when both versions have >= MIN_VIEWS_FOR_WINNER views and the click-rate gap is significant (|z| >= 1.96).
 */
export function abResults(counts = {}) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const rows = ['A', 'B'].map((v) => {
    const views = n(counts[`views_${v.toLowerCase()}`]);
    const clicks = Math.min(views || n(counts[`cta_${v.toLowerCase()}`]), n(counts[`cta_${v.toLowerCase()}`]));
    return { variant: v, views, ctaClicks: clicks, rate: views ? clicks / views : 0, smallSample: views < MIN_VIEWS_WARNING };
  });
  const [a, b] = rows;
  let z = 0;
  const pooled = (a.ctaClicks + b.ctaClicks) / ((a.views + b.views) || 1);
  const se = Math.sqrt(pooled * (1 - pooled) * ((a.views ? 1 / a.views : 0) + (b.views ? 1 / b.views : 0)));
  if (se > 0 && a.views && b.views) z = (b.rate - a.rate) / se;
  const enough = a.views >= MIN_VIEWS_FOR_WINNER && b.views >= MIN_VIEWS_FOR_WINNER;
  let winner = null;
  let message;
  if (rows.some((r) => r.smallSample)) message = `Sample too small: each version needs at least ${MIN_VIEWS_WARNING} views before the numbers mean much. No winner declared.`;
  else if (!enough) message = `No winner yet: each version needs ${MIN_VIEWS_FOR_WINNER} views before one can be named.`;
  else if (Math.abs(z) >= Z_SIGNIFICANT) { winner = z > 0 ? 'B' : 'A'; message = `Version ${winner} has the higher click rate and the gap is unlikely to be chance (about 95% confidence).`; }
  else message = 'No winner: the difference is within what chance alone could produce.';
  return { rows, winner, z: Math.round(z * 100) / 100, message };
}
