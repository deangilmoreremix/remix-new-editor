/**
 * Page extraction for the site audit: turns one page of HTML into a plain signals object (no network, no DOM globals,
 * cheerio only), so every rule module works on data and is easy to test against HTML fixtures.
 */
import * as cheerio from 'cheerio';
import { BOOKING_HOSTS } from './selfAuditRules.js';

export { BOOKING_HOSTS };
export const CTA_TEXT = /\b(book|schedule|reserve|appointment|get (a |your )?(free )?(quote|estimate|started|offer|consultation)|free (quote|estimate|consultation|trial|demo|audit)|request (a |an )?(quote|call|callback|demo|estimate|appointment|service)|contact( us)?|call( us| now| today)?|order( now| online)?|buy( now)?|sign ?up|subscribe|start (now|free|your)|try (it )?free|enquire|inquire|talk to|speak (to|with)|learn more|view (menu|pricing|plans)|shop now|donate|apply( now)?)\b/i;
const PHONE_TEXT = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/;

const clip = (s, n = 160) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const bareHost = (h) => String(h || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '');

/** A normalised page address: http(s) only, no fragment, default port dropped, host lower-cased, no trailing "?" ; null otherwise. */
export function normalizeUrl(raw, base) {
  try {
    const u = new URL(String(raw || '').trim(), base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    if ((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80')) u.port = '';
    return u.toString();
  } catch { return null; }
}

export const sameSite = (a, b) => { try { return bareHost(new URL(a).hostname) === bareHost(new URL(b).hostname); } catch { return false; } };

/**
 * @param {string} html
 * @param {string} pageUrl the address the HTML was fetched from (after redirects)
 */
export function extractPage(html, pageUrl) {
  const source = String(html || '');
  const $ = cheerio.load(source);
  const baseHref = $('base[href]').first().attr('href');
  const base = (baseHref && normalizeUrl(baseHref, pageUrl)) || pageUrl;
  const meta = (attr, key) => $(`meta[${attr}="${key}"]`).first().attr('content');
  const title = clip($('head > title').first().text() || $('title').first().text(), 400);
  const description = clip(meta('name', 'description') ?? meta('name', 'Description') ?? '', 600);

  const headings = [];
  $('h1,h2,h3,h4,h5,h6').each((_, el) => { headings.push({ level: Number(el.tagName[1]), text: clip($(el).text(), 140) }); });

  const og = {}; $('meta[property^="og:"]').each((_, el) => { og[$(el).attr('property').slice(3)] = $(el).attr('content') || ''; });
  const twitter = {}; $('meta[name^="twitter:"]').each((_, el) => { twitter[$(el).attr('name').slice(8)] = $(el).attr('content') || ''; });

  const images = [];
  $('img').each((_, el) => {
    const a = el.attribs || {};
    images.push({ src: a.src || a['data-src'] || '', alt: a.alt, hasAlt: Object.prototype.hasOwnProperty.call(a, 'alt'), width: a.width || '', height: a.height || '', lazy: a.loading === 'lazy' || Boolean(a['data-src']) || /lazy/i.test(a.class || ''), srcset: Boolean(a.srcset), html: clip($.html(el), 200) });
  });

  const schemaTypes = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).contents().text() || 'null');
      const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { const t = n['@type']; (Array.isArray(t) ? t : t ? [t] : []).forEach((x) => schemaTypes.push(String(x))); if (n['@graph']) walk(n['@graph']); } };
      walk(data);
    } catch { schemaTypes.push('(invalid JSON-LD)'); }
  });
  if ($('[itemscope][itemtype]').length) $('[itemscope][itemtype]').each((_, el) => { schemaTypes.push(String($(el).attr('itemtype')).split('/').pop()); });

  // ---- links, call-to-actions, phone and booking
  const links = []; const ctas = []; const phones = new Set(); const bookingLinks = [];
  $('a[href]').each((_, el) => {
    const raw = ($(el).attr('href') || '').trim();
    const text = clip($(el).text() || $(el).attr('aria-label') || $(el).attr('title') || $(el).find('img[alt]').attr('alt') || '', 90);
    const rel = ($(el).attr('rel') || '').toLowerCase();
    if (/^tel:/i.test(raw)) { phones.add(raw.slice(4).replace(/[^\d+]/g, '')); ctas.push({ kind: 'phone', text: text || raw, href: raw }); return; }
    if (/^mailto:/i.test(raw)) { ctas.push({ kind: 'email', text: text || raw, href: raw }); return; }
    const abs = normalizeUrl(raw, base);
    if (!abs) return;
    const internal = sameSite(abs, pageUrl);
    let host = ''; try { host = new URL(abs).hostname; } catch { /* ignore */ }
    const booking = BOOKING_HOSTS.test(host) || /\/(book(ing)?|appointments?|schedule|reserv(e|ations?))(\/|$|\?)/i.test(new URL(abs).pathname);
    links.push({ href: abs, text, internal, nofollow: /nofollow/.test(rel), hasText: Boolean(text) });
    if (booking) { bookingLinks.push({ href: abs, text }); ctas.push({ kind: 'booking', text, href: abs }); }
    else if (CTA_TEXT.test(text) && text.length <= 60) ctas.push({ kind: 'link', text, href: abs });
  });
  $('button, input[type="submit"], input[type="button"], [role="button"]').each((_, el) => {
    const text = clip($(el).text() || $(el).attr('value') || $(el).attr('aria-label') || '', 90);
    if (text && CTA_TEXT.test(text) && text.length <= 60) ctas.push({ kind: 'button', text, href: '' });
  });
  const bodyText = clip($('body').clone().find('script,style,noscript,template,svg').remove().end().text(), 200000).replace(/\s+/g, ' ');
  const textPhone = PHONE_TEXT.exec(bodyText);
  if (textPhone) phones.add(textPhone[0].replace(/[^\d+]/g, ''));

  // ---- forms
  const forms = [];
  $('form').each((_, el) => {
    const fields = [];
    $(el).find('input, textarea, select').each((__, f) => { const t = ($(f).attr('type') || (f.tagName === 'textarea' ? 'textarea' : f.tagName === 'select' ? 'select' : 'text')).toLowerCase(); if (!['hidden', 'submit', 'button', 'image', 'reset'].includes(t)) fields.push({ type: t, name: $(f).attr('name') || $(f).attr('id') || '', labelled: Boolean($(f).attr('aria-label') || $(f).attr('placeholder') || ($(f).attr('id') && $(`label[for="${$(f).attr('id')}"]`).length) || $(f).closest('label').length) }); });
    const search = $(el).attr('role') === 'search' || /search/i.test($(el).attr('action') || '') || (fields.length === 1 && /search|^q$|^s$/i.test(fields[0].name || fields[0].type));
    const lead = !search && fields.some((f) => ['email', 'tel', 'textarea'].includes(f.type) || /mail|phone|tel|message|name/i.test(f.name));
    forms.push({ fields: fields.length, search, lead, hasEmail: fields.some((f) => f.type === 'email' || /mail/i.test(f.name)), hasPhone: fields.some((f) => f.type === 'tel' || /phone|tel/i.test(f.name)), unlabelled: fields.filter((f) => !f.labelled).length, action: $(el).attr('action') || '' });
  });
  // Embedded booking or form widgets (iframes) count as a way to act too.
  const iframes = []; $('iframe[src]').each((_, el) => { const s = $(el).attr('src') || ''; iframes.push(s); let h = ''; try { h = new URL(s, base).hostname; } catch { /* */ } if (BOOKING_HOSTS.test(h) || /typeform|jotform|hubspot|forms\.gle|google\.com\/forms|wufoo|tally\.so|formstack/i.test(s)) bookingLinks.push({ href: s, text: '(embedded)' }); });

  // ---- render-blocking and weight hints
  const scripts = []; $('script[src]').each((_, el) => { const a = el.attribs || {}; const inHead = $(el).closest('head').length > 0; scripts.push({ src: a.src, async: 'async' in a, defer: 'defer' in a, module: a.type === 'module', inHead, blocking: inHead && !('async' in a) && !('defer' in a) && a.type !== 'module' }); });
  const stylesheets = []; $('link[rel~="stylesheet"]').each((_, el) => { stylesheets.push({ href: $(el).attr('href') || '', blocking: !$(el).attr('media') || $(el).attr('media') === 'all' }); });
  const thirdPartyHosts = new Set();
  [...scripts.map((s) => s.src), ...stylesheets.map((s) => s.href)].forEach((s) => { try { const h = new URL(s, base).hostname; if (!sameSite(`https://${h}/`, pageUrl)) thirdPartyHosts.add(bareHost(h)); } catch { /* */ } });

  const viewportContent = ($('meta[name="viewport"]').attr('content') || '');
  const canonicalRaw = $('link[rel="canonical"]').first().attr('href');
  const robotsMeta = ($('meta[name="robots"]').attr('content') || '').toLowerCase();
  const wordCount = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  return {
    url: pageUrl, bytes: new TextEncoder().encode(source).length,
    title, titleLength: title.length, description, descriptionLength: description.length,
    lang: $('html').attr('lang') || '', charset: Boolean($('meta[charset]').length || /charset/i.test($('meta[http-equiv="Content-Type"]').attr('content') || '')),
    headings, h1: headings.filter((h) => h.level === 1).map((h) => h.text),
    canonical: canonicalRaw ? normalizeUrl(canonicalRaw, base) || canonicalRaw : '', robotsMeta, noindex: /noindex/.test(robotsMeta),
    viewport: viewportContent, hasViewport: /width\s*=\s*device-width/i.test(viewportContent), viewportBlocksZoom: /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(viewportContent),
    og, twitter, images, schemaTypes: [...new Set(schemaTypes)],
    links, internalLinks: [...new Set(links.filter((l) => l.internal).map((l) => l.href))], externalLinks: [...new Set(links.filter((l) => !l.internal).map((l) => l.href))],
    ctas, phones: [...phones], bookingLinks, forms, iframes,
    scripts, stylesheets, inlineStyleBytes: $('style').toArray().reduce((n, s) => n + $(s).text().length, 0), thirdPartyHosts: [...thirdPartyHosts], hasMetaRefresh: Boolean($('meta[http-equiv="refresh"]').length),
    text: bodyText.slice(0, 60000), wordCount, firstCtaOffset: firstOffset(source, ctas),
    navLabels: $('nav a, header a').map((_, el) => clip($(el).text(), 50)).get().filter(Boolean).slice(0, 60),
  };
}

/** Position of the first call to action in the source as a share of its length (a rough "how far down" signal). */
function firstOffset(source, ctas) {
  if (!ctas.length || !source.length) return null;
  let best = Infinity;
  for (const c of ctas.slice(0, 40)) { const needle = c.href ? `href="${c.href.replace(/^https?:\/\/[^/]+/, '').slice(0, 30)}` : c.text.slice(0, 20); const i = needle ? source.indexOf(needle) : -1; if (i >= 0 && i < best) best = i; }
  return Number.isFinite(best) ? Math.round((best / source.length) * 100) / 100 : null;
}
