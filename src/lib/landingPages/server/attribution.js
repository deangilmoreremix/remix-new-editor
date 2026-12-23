/**
 * Marketing attribution stored with a lead (VP-079). The browser sends it, so nothing is trusted: only allow-listed keys,
 * short plain strings, no URLs (no scheme, no query string, no fragment), nothing that looks like an e-mail address or a
 * long number. The referring SITE is kept as a host name only; the landing page as a path only.
 */
const TAG_KEYS = ['source', 'medium', 'campaign', 'term', 'content'];
const SAFE_TAG = /^[A-Za-z0-9 _.+%-]{1,80}$/;
const HOST = /^(?=.{3,100}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const PATH = /^\/[A-Za-z0-9/_.-]{0,119}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

const safeTag = (v) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && SAFE_TAG.test(s) && !/@/.test(s) && !/\d{7,}/.test(s) ? s.slice(0, 80) : '';
};

/** @returns {Record<string,string>|null} the clean attribution, or null when nothing usable was sent. */
export function sanitizeLeadAttribution(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const k of TAG_KEYS) {
    const v = safeTag(raw[k] ?? raw[`utm_${k}`]);
    if (v) out[k] = v;
  }
  const host = typeof raw.referrerHost === 'string' ? raw.referrerHost.trim().toLowerCase().replace(/^www\./, '') : '';
  if (host && HOST.test(host)) out.referrerHost = host;
  const path = typeof raw.landingPath === 'string' ? raw.landingPath.trim() : '';
  if (path && PATH.test(path)) out.landingPath = path;
  const variant = typeof raw.variant === 'string' ? raw.variant.trim() : '';
  if (variant && ID.test(variant)) out.variant = variant;
  return Object.keys(out).length ? out : null;
}
