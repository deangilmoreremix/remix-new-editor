// The parts of a business's site no check reads yet: its frequently asked questions, booking and purchase links, photographs and headlines. Read from
// the pages already crawled (no extra requests). Everything is text taken from an untrusted site: it is cut to length and only ever drawn as text.
import * as cheerio from 'cheerio';
import { baseOf, readable } from '../util.mjs';

const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const abs = (href, base) => { try { const u = new URL(String(href || '').trim(), base); if (u.protocol !== 'http:' && u.protocol !== 'https:') return null; u.hash = ''; return u.href.slice(0, 500); } catch { return null; } };
const kinds = (t) => [].concat(t || []).map(String);
const BOOKING = /\b(book|booking|appointment|appointments|schedule|reserve|reservation)\b|calendly\.com|acuityscheduling\.com|squareup\.com\/appointments|simplybook|setmore\.com|opentable\.com|resy\.com|booksy|vagaro|mindbodyonline|fresha\.com|tidycal|cal\.com/i;
const PURCHASE = /\b(add to cart|buy now|shop now|checkout|order online|order now|buy online|purchase)\b|\/(cart|checkout|shop|store|order)(\/|$)|myshopify\.com|buy\.stripe\.com|square\.site/i;
const NOT_PHOTO = /logo|icon|sprite|avatar|favicon|emoji|pixel|tracking|badge|spacer|blank|1x1/i;

function walk(node, out, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return;
  if (Array.isArray(node)) { node.slice(0, 50).forEach((n) => walk(n, out, depth + 1)); return; }
  if (kinds(node['@type']).includes('FAQPage')) out.push(node);
  if (node['@graph']) walk(node['@graph'], out, depth + 1);
}

function faqs(site, $text) {
  const found = []; const seen = new Set();
  const add = (q, a, source) => { const Q = cut(q, 200); const A = cut(a, 500); if (Q.length < 5 || A.length < 5) return; const k = Q.toLowerCase(); if (seen.has(k) || found.length >= 12) return; seen.add(k); found.push({ question: Q, answer: A, source }); };
  for (const p of site.pages.slice(0, 8)) {
    if (!p.$ || !readable(p)) continue; // an error page's text is not the business's
    p.$('script[type="application/ld+json"]').each((_, el) => {
      let j; try { j = JSON.parse(p.$(el).contents().text() || p.$(el).text()); } catch { return; }
      const pages = []; walk(j, pages);
      for (const f of pages) for (const e of [].concat(f.mainEntity || []).slice(0, 20)) if (e && typeof e === 'object') add(e.name, $text(e.acceptedAnswer && e.acceptedAnswer.text), p.url);
    });
    p.$('details').slice(0, 20).each((_, el) => {
      const d = p.$(el); const sum = d.children('summary').first();
      if (!sum.length) return;
      const q = sum.text(); const a = d.clone().children('summary').remove().end().text();
      if (/\?\s*$/.test(cut(q, 200)) || /faq|question/i.test(`${d.attr('class') || ''} ${d.parent().attr('class') || ''} ${d.parent().attr('id') || ''}`)) add(q, a, p.url);
    });
  }
  return found;
}

function links(site, test, exclude) {
  const out = []; const seen = new Set();
  for (const p of site.pages.slice(0, 8)) {
    if (!p.$ || !readable(p)) continue;
    p.$('a[href]').each((_, el) => {
      if (out.length >= 10) return;
      const a = p.$(el); const url = abs(a.attr('href'), baseOf(p)); // relative links resolve against the page's declared base, as a browser does
      if (!url || seen.has(url)) return;
      const text = cut(a.text() || a.attr('aria-label') || a.attr('title'), 80);
      let pathname = ''; let hostname = ''; try { const u = new URL(url); pathname = u.pathname; hostname = u.hostname; } catch { return; }
      if (!(test.test(text) || test.test(pathname) || test.test(hostname))) return; // path and host are tested apart so "/shop" is not glued to the host name
      if (exclude && exclude.test(text)) return;
      seen.add(url); out.push({ text: text || url, url, source: p.url });
    });
  }
  return out;
}

function photos(site) {
  const out = []; const seen = new Set();
  for (const p of site.pages.slice(0, 6)) {
    if (!p.$ || !readable(p)) continue;
    p.$('img').each((_, el) => {
      if (out.length >= 12) return;
      const i = p.$(el);
      if (i.closest('header, nav, footer').length) return;
      const raw = i.attr('src') || i.attr('data-src') || (i.attr('srcset') || '').split(/\s+/)[0];
      if (!raw || /^data:/i.test(raw) || /\.svg(\?|$)/i.test(raw)) return;
      const url = abs(raw, baseOf(p));
      if (!url || seen.has(url)) return;
      if (NOT_PHOTO.test(`${raw} ${i.attr('alt') || ''} ${i.attr('class') || ''}`)) return;
      const w = Number(i.attr('width')); const h = Number(i.attr('height'));
      if ((Number.isFinite(w) && w > 0 && w < 100) || (Number.isFinite(h) && h > 0 && h < 100)) return;
      seen.add(url); out.push({ url, alt: cut(i.attr('alt'), 120), source: p.url });
    });
  }
  return out;
}

function headlines(site) {
  const out = []; const p = site.home;
  if (!p || !p.$) return out;
  p.$('h1, h2').slice(0, 14).each((_, el) => { const t = cut(p.$(el).text(), 140); if (t.length >= 4 && out.length < 8 && !out.some((x) => x.text === t)) out.push({ text: t, level: el.tagName.toLowerCase(), source: p.url }); });
  return out;
}

/** site: the crawl result ({ home, pages }). Returns { faqs, bookingLinks, purchaseLinks, photos, headlines }. */
export function extractExtras(site) {
  if (!site || !Array.isArray(site.pages)) return { faqs: [], bookingLinks: [], purchaseLinks: [], photos: [], headlines: [] };
  const $text = (html) => cut(cheerio.load(`<div>${String(html || '').slice(0, 4000)}</div>`)('div').text(), 500);
  const booking = links(site, BOOKING);
  return { faqs: faqs(site, $text), bookingLinks: booking, purchaseLinks: links(site, PURCHASE).filter((l) => !booking.some((b) => b.url === l.url)), photos: photos(site), headlines: headlines(site) };
}
