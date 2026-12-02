// brandDiscovery.js
//
// Client for the FREE website-research endpoint the anonymous personalization
// modal already uses (POST /api/demo/discover: server-side SSRF-gated, capped,
// no paid model). The live-preview modal calls it so a visitor can paste a URL
// and see the demos in their own brand name, logo and colour.
//
// Pure helpers + one fetch; no DOM. Every value that comes back is untrusted
// and is validated here before it reaches the UI.

import { sanitizeField } from './personalizeLiveRecipes.js';

const HEX = /^#[0-9a-f]{6}$/i;
const GENERIC_TITLES = /^(home|homepage|welcome|index|untitled|official site)$/i;

/** "acme.com", "www.acme.com/x" or "https://acme.com" -> "https://acme.com/..." or null. */
export function normalizeWebsiteUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    // Needs a real host (a dot) so "localhost" and bare words are rejected.
    if (!url.hostname.includes('.')) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** "www.acme-tools.co.uk" -> "Acme Tools". */
export function companyFromHostname(hostname) {
  const parts = String(hostname || '').toLowerCase().replace(/^www\./, '').split('.');
  const label = parts.length > 1 ? parts[0] : parts.join('');
  return label
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** "Acme | Best tools in town" -> "Acme". Falls back to the hostname. */
export function companyFromTitle(title, hostname) {
  const first = sanitizeField(String(title || '').split(/\s[|–—\-:·]\s|[|·]/)[0]);
  if (first && !GENERIC_TITLES.test(first)) return first;
  return sanitizeField(companyFromHostname(hostname));
}

/** Pull one #rrggbb out of the several shapes brand colours can arrive in. */
export function pickAccentColor(value) {
  const candidates = [];
  const visit = (v) => {
    if (typeof v === 'string') candidates.push(v);
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') {
      ['accent', 'primary', 'hex', 'color', 'secondary'].forEach((k) => visit(v[k]));
    }
  };
  visit(value);
  return candidates.map((c) => c.trim()).find((c) => HEX.test(c))?.toLowerCase() || '';
}

function httpsUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}

/** Validate a /api/demo/discover payload into `{ company, logo, accent }`. */
export function parseBrandPayload(payload, requestedUrl) {
  if (!payload || payload.ok !== true) throw new Error('unexpected');
  const hostname = (() => {
    try { return new URL(payload.url || requestedUrl).hostname; } catch { return ''; }
  })();
  const logoAsset = Array.isArray(payload.assets)
    ? payload.assets.find((a) => a && a.kind === 'logo' && httpsUrl(a.url))
    : null;
  return {
    company: companyFromTitle(payload.title, hostname),
    logo: httpsUrl(payload.logo) || (logoAsset ? httpsUrl(logoAsset.url) : ''),
    accent: pickAccentColor(payload.brandColors),
  };
}

/**
 * Research a website. Rejects with an Error whose `message` is safe to show.
 * @param {string} websiteUrl
 * @param {{ fetchImpl?: typeof fetch, signal?: AbortSignal }} [opts]
 */
export async function fetchBrandFromUrl(websiteUrl, { fetchImpl, signal } = {}) {
  const url = normalizeWebsiteUrl(websiteUrl);
  if (!url) throw new Error('Enter a website like acme.com');
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) throw new Error('Website lookup is not available here.');

  let res;
  try {
    res = await doFetch('/api/demo/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ websiteUrl: url }),
      credentials: 'same-origin',
      signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new Error('Could not reach that website. Try again.');
  }
  if (res.status === 429) throw new Error('Lots of people are trying this right now. Try again in a minute.');
  if (!res.ok) throw new Error('We could not read that website. You can type your details instead.');

  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  try {
    return parseBrandPayload(data, url);
  } catch {
    throw new Error('We could not read that website. You can type your details instead.');
  }
}
