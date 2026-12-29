/* global Netlify, Headers, AbortSignal */
/**
 * Netlify Edge Function for video landing pages (/p/<slug>).
 *
 * 1. Link previews: social crawlers and chat apps don't run the SPA, so the
 *    title / description / poster for a published page are read from Supabase
 *    (anon key, published rows only) and written into the HTML <head>.
 *    Personal links (?c=) deliberately get the page's generic copy: tokens such
 *    as a contact's name are never put in a cacheable, crawlable preview.
 * 2. Embedding: /p/<slug>?embed=1 may be framed anywhere. The site-wide header
 *    rule sends X-Frame-Options: SAMEORIGIN, and Netlify merges header rules
 *    instead of overriding them, so framing headers are rewritten here. Only
 *    the embed variant is relaxed; a normal page stays unframeable.
 */
const ID = /^[A-Za-z0-9_-]{8,32}$/;
// A custom link name (VP-105): lowercase letters, digits and single hyphens, 3-60 characters. Looked up on the `slug` column.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const keyKind = (raw) => {
  const k = String(raw || '');
  if (ID.test(k)) return 'id';
  const lower = k.toLowerCase();
  return lower.length >= 3 && lower.length <= 60 && SLUG.test(lower) ? 'slug' : '';
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const https = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');
// Preview text: no prospect value is ever written here, so every placeholder (any spelling) becomes its own fallback, else a safe word,
// else nothing. Mirrors fillTokens in src/lib/landingPages/templates.js (kept inline: edge functions import nothing from src).
const WORDS = { firstname: 'there', company: 'your business', industry: 'your industry', product: 'what you offer', sender: 'our team' };
const ALIAS = { firstname: 'firstname', first_name: 'firstname', fname: 'firstname', name: 'firstname', first: 'firstname', contact_name: 'firstname', recipient: 'firstname', recipient_name: 'firstname', prospect: 'firstname', prospect_name: 'firstname', lastname: 'lastname', last_name: 'lastname', lname: 'lastname', surname: 'lastname', company: 'company', company_name: 'company', business: 'company', business_name: 'company', organization: 'company', organisation: 'company', org: 'company', prospect_business: 'company', industry: 'industry', niche: 'industry', product: 'product', service: 'product', offer: 'product', role: 'role', title: 'role', job_title: 'role', city: 'city', sender: 'sender', sender_name: 'sender', brand: 'brand' };
const nk = (k) => String(k).toLowerCase().replace(/[\s.-]+/g, '_');
const word = (k) => WORDS[ALIAS[nk(k)] || String(k).toLowerCase()] || '';
const plain = (s) => String(s ?? '')
  .replace(/\*\|\s*([A-Za-z][A-Za-z0-9_]{0,30})\s*\|\*/g, (_, k) => word(k))
  .replace(/<<\s*([A-Za-z][A-Za-z0-9_ .-]{0,30}?)\s*>>/g, (_, k) => word(k))
  .replace(/\$?(?<!\{)\{\s*([A-Za-z][A-Za-z0-9_ .-]{0,30}?)\s*\}(?!\})/g, (_, k) => word(k))
  .replace(/(?<!\[)\[\s*([A-Za-z][A-Za-z0-9_ .-]{0,30}?)\s*\](?!\])/g, (m, k) => (nk(k) in ALIAS ? word(k) : m))
  .replace(/%\s*([A-Za-z][A-Za-z0-9_]{0,30})\s*%/g, (m, k) => (nk(k) in ALIAS ? word(k) : m))
  .replace(/\{\{\s*([a-zA-Z0-9_ .-]{1,40}?)\s*(?:\|([^{}]{0,80}))?\}\}/g, (_, k, fb) => (fb != null && fb.trim() ? fb.trim() : fb != null ? '' : word(k)))
  .replace(/\{\{[^{}]*\}\}|\{\{[^{}]*$|\{\{|\}\}/g, '')
  .replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').replace(/ +([,.!?;:])/g, '$1').trim();

// A personal link's own thumbnail (VO-10 slice C): the same rules as variantThumbnail in src/lib/landingPages/enhance/variants.js (kept inline: edge functions import
// nothing from src). A plain https still, at most 2048 characters (a longer one is refused, never cut), no credentials or secret in the address, never an animated GIF.
const CONTACT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const SECRET_QUERY = /[?&#](token|key|secret|sig|signature|password|apikey|access_token)=/i;
export function thumbnailOf(v) {
  if (typeof v !== 'string' || v.length > 2048 || !/^https:\/\/[^\s"'<>()\\]+$/i.test(v) || SECRET_QUERY.test(v)) return '';
  try {
    const u = new URL(v);
    // Parameter names are checked after percent-decoding (`?%74oken=` is `token`), query and fragment alike (mirrors variantThumbnail in enhance/variants.js).
    const names = [...u.searchParams.keys(), ...new URLSearchParams(String(u.hash || '').replace(/^#/, '')).keys()];
    return u.username || u.password || /\.gif$/i.test(u.pathname) || names.some((k) => /^(token|key|secret|sig|signature|password|apikey|access_token)$/i.test(k.trim())) ? '' : v;
  } catch { return ''; }
}

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Public metadata must not carry an email address or a phone number (mirrors stripPii in src/lib/landingPages/enhance/publishing.js).
const PII = [/[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[^\s@<>"']{2,}/g, /\+?\d[\d\s().-]{7,}\d/g];
const stripPii = (text) => PII.reduce((s, re) => s.replace(re, ''), plain(text)).replace(/\s{2,}/g, ' ').trim();

/**
 * The link-preview facts of a page: the owner's own search / social settings (config.publish, VP-106..108, 111) when set,
 * otherwise the page title and sub-headline. A personal link (?c=) and any page that is not "public" ask search engines to
 * skip it. Pure, so it is unit-tested (src/lib/landingPages/__tests__/pageMetaEdge.test.js).
 */
export function previewFacts(page, { personal = false, personalImage = '' } = {}) {
  const cfg = page?.config && typeof page.config === 'object' ? page.config : {};
  const pub = cfg.publish && typeof cfg.publish === 'object' ? cfg.publish : {};
  const title = clip(stripPii(pub.seoTitle || page?.title), 70) || 'Video';
  const description = clip(stripPii(pub.metaDescription || cfg.subhead || cfg.headline || ''), 160) || 'Watch this video';
  return {
    title,
    description,
    ogTitle: clip(stripPii(pub.ogTitle), 70) || title,
    ogDescription: clip(stripPii(pub.ogDescription), 200) || description,
    // Title and description stay the page's own (no name or company in a preview); a personal link adds only that contact's own validated thumbnail.
    image: (personal && thumbnailOf(personalImage)) || https(pub.ogImage) || https(page?.poster_url),
    noindex: personal || (pub.visibility && pub.visibility !== 'public'),
  };
}

async function fetchRow(base, key, filter) {
  const res = await fetch(`${base}/rest/v1/landing_pages?${filter}&published=eq.true&select=id,title,poster_url,config,slug`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(2500),
  });
  return res;
}

/**
 * ONE contact's own thumbnail for the link preview, read through the page server's public `contact` action (the same call the page makes: it answers only for a LIVE page and a
 * contact that is on that page, and nothing for a revoked, held or unknown link). Best-effort: any failure gives the page's own picture.
 */
async function personalThumbnail(origin, pageId, contactId) {
  try {
    if (!ID.test(String(pageId || '')) || !CONTACT_ID.test(String(contactId || ''))) return '';
    const res = await fetch(`${origin}/.netlify/functions/landing-pages-server`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'contact', pageId, contactId }), signal: AbortSignal.timeout(2500) });
    if (!res.ok) return '';
    const body = await res.json();
    return thumbnailOf(body?.variant?.poster);
  } catch { return ''; }
}

async function loadPage(id) {
  const base = (Netlify.env.get('VITE_SUPABASE_URL') || Netlify.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const key = Netlify.env.get('VITE_SUPABASE_ANON_KEY') || Netlify.env.get('SUPABASE_ANON_KEY') || '';
  if (!base || !key) return null;
  // Same order as the page itself: a page id first, then a custom link name. Before the slug migration the `slug` column does not exist
  // (HTTP 400): ask again without it, and a name lookup then finds nothing.
  const kind = keyKind(id);
  if (kind === 'id') {
    let res = await fetchRow(base, key, `id=eq.${encodeURIComponent(id)}`);
    if (res.status === 400) res = await fetch(`${base}/rest/v1/landing_pages?id=eq.${encodeURIComponent(id)}&published=eq.true&select=id,title,poster_url,config`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(2500) });
    if (res.ok) { const rows = await res.json(); if (Array.isArray(rows) && rows[0]) return rows[0]; }
  }
  if (kind) {
    const res = await fetchRow(base, key, `slug=eq.${encodeURIComponent(id.toLowerCase())}`);
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }
  return null;
}

export default async (request, context) => {
  const url = new URL(request.url);
  const response = await context.next();
  const headers = new Headers(response.headers);

  if (url.searchParams.get('embed') === '1') {
    headers.delete('x-frame-options');
    headers.set('content-security-policy', 'frame-ancestors *');
  }

  const type = headers.get('content-type') || '';
  const id = decodeURIComponent(url.pathname.replace(/^\/p\//, '').split('/')[0] || '');
  if (!type.includes('text/html') || !keyKind(id)) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }

  let page = null;
  try { page = await loadPage(id); } catch { /* previews are best-effort */ }

  let html = await response.text();
  if (page) {
    const personalKeys = ['c', 'firstname', 'lastname', 'company', 'role', 'city', 'industry', 'custom1', 'custom2', 'custom3'];
    const contactId = url.searchParams.get('c') || '';
    const personalImage = CONTACT_ID.test(contactId) ? await personalThumbnail(url.origin, page.id, contactId) : '';
    const f = previewFacts(page, { personal: personalKeys.some((k) => url.searchParams.has(k)), personalImage });
    const title = esc(f.title);
    const description = esc(f.description);
    const ogTitle = esc(f.ogTitle);
    const ogDescription = esc(f.ogDescription);
    const image = f.image;
    const tags = [
      `<meta property="og:type" content="video.other">`,
      `<meta property="og:title" content="${ogTitle}">`,
      `<meta property="og:description" content="${ogDescription}">`,
      `<meta property="og:url" content="${esc(`${url.origin}/p/${page.slug || id}`)}">`,
      `<link rel="canonical" href="${esc(`${url.origin}/p/${page.slug || id}`)}">`,
      `<meta name="description" content="${description}">`,
      `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
      `<meta name="twitter:title" content="${ogTitle}">`,
      `<meta name="twitter:description" content="${ogDescription}">`,
      image ? `<meta property="og:image" content="${esc(image)}">` : '',
      image ? `<meta name="twitter:image" content="${esc(image)}">` : '',
      f.noindex ? `<meta name="robots" content="noindex, nofollow">` : '',
    ].filter(Boolean).join('\n    ');
    if (f.noindex) headers.set('x-robots-tag', 'noindex, nofollow');
    html = /<title>[\s\S]*?<\/title>/i.test(html)
      ? html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
      : html;
    // The site's own head already carries og:/twitter: tags for the home page; crawlers read the first one, so replace those, don't append after them.
    const own = /<meta\s+[^>]*?(?:property|name)\s*=\s*["'](?:og:(?:type|title|description|url|image(?::[a-z_]+)?)|twitter:(?:card|title|description|image(?::alt)?)|description)["'][^>]*>\s*|<link\s+[^>]*?rel\s*=\s*["']canonical["'][^>]*>\s*/gi;
    html = html.replace(/<head[\s\S]*?<\/head>/i, (head) => head.replace(own, ''));
    html = html.replace(/<\/head>/i, `    ${tags}\n  </head>`);
    // A shared cache must never hold one prospect's link as another's: a personal link (?c=) or a link carrying a person's own values
    // (?firstname=...) is private and never stored. The head it gets is the page's generic copy either way (no prospect value is written here).
    const personalised = personalKeys.some((k) => url.searchParams.has(k));
    headers.set('cache-control', personalised ? 'private, no-store' : 'public, max-age=0, s-maxage=60');
  }
  headers.delete('content-length');
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
};

export const config = { path: '/p/*' };
