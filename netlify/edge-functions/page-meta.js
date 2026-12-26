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

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const https = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');
// Preview text: drop {{token|fallback}} markers, keeping the fallback.
const plain = (s) => String(s ?? '').replace(/\{\{\s*[a-zA-Z0-9_]{1,40}\s*(?:\|([^}]{0,80}))?\}\}/g, (_, fb) => (fb || '').trim()).replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim();

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Public metadata must not carry an email address or a phone number (mirrors stripPii in src/lib/landingPages/enhance/publishing.js).
const PII = [/[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[^\s@<>"']{2,}/g, /\+?\d[\d\s().-]{7,}\d/g];
const stripPii = (text) => PII.reduce((s, re) => s.replace(re, ''), plain(text)).replace(/\s{2,}/g, ' ').trim();

/**
 * The link-preview facts of a page: the owner's own search / social settings (config.publish, VP-106..108, 111) when set,
 * otherwise the page title and sub-headline. A personal link (?c=) and any page that is not "public" ask search engines to
 * skip it. Pure, so it is unit-tested (src/lib/landingPages/__tests__/pageMetaEdge.test.js).
 */
export function previewFacts(page, { personal = false } = {}) {
  const cfg = page?.config && typeof page.config === 'object' ? page.config : {};
  const pub = cfg.publish && typeof cfg.publish === 'object' ? cfg.publish : {};
  const title = clip(stripPii(pub.seoTitle || page?.title), 70) || 'Video';
  const description = clip(stripPii(pub.metaDescription || cfg.subhead || cfg.headline || ''), 160) || 'Watch this video';
  return {
    title,
    description,
    ogTitle: clip(stripPii(pub.ogTitle), 70) || title,
    ogDescription: clip(stripPii(pub.ogDescription), 200) || description,
    image: https(pub.ogImage) || https(page?.poster_url),
    noindex: personal || (pub.visibility && pub.visibility !== 'public'),
  };
}

async function loadPage(id) {
  const base = (Netlify.env.get('VITE_SUPABASE_URL') || Netlify.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const key = Netlify.env.get('VITE_SUPABASE_ANON_KEY') || Netlify.env.get('SUPABASE_ANON_KEY') || '';
  if (!base || !key) return null;
  const res = await fetch(`${base}/rest/v1/landing_pages?id=eq.${encodeURIComponent(id)}&published=eq.true&select=title,poster_url,config`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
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
  if (!type.includes('text/html') || !ID.test(id)) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }

  let page = null;
  try { page = await loadPage(id); } catch { /* previews are best-effort */ }

  let html = await response.text();
  if (page) {
    const f = previewFacts(page, { personal: url.searchParams.has('c') });
    const title = esc(f.title);
    const description = esc(f.description);
    const ogTitle = esc(f.ogTitle);
    const ogDescription = esc(f.ogDescription);
    const image = f.image;
    const tags = [
      `<meta property="og:type" content="video.other">`,
      `<meta property="og:title" content="${ogTitle}">`,
      `<meta property="og:description" content="${ogDescription}">`,
      `<meta property="og:url" content="${esc(`${url.origin}/p/${id}`)}">`,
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
    html = html.replace(/<\/head>/i, `    ${tags}\n  </head>`);
    headers.set('cache-control', 'public, max-age=0, s-maxage=60');
  }
  headers.delete('content-length');
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
};

export const config = { path: '/p/*' };
