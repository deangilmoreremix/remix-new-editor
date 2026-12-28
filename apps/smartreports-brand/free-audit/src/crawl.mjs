// Fetches a site's homepage and a few of its important pages, politely: robots.txt is honoured for everything after the homepage, a handful of
// pages at most, three requests at a time.
import * as cheerio from 'cheerio';
import { FetchError, safeFetch } from './safeFetch.mjs';
import { abs, bare, baseOf, hostOf, pathAndQuery, sameSite } from './util.mjs';

/** Parses a robots.txt: the group for our crawler (or for everyone), and any Sitemap lines. */
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(raw.replace(/#.*/, '').trim());
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(value.toLowerCase());
    } else if (key === 'sitemap') sitemaps.push(value);
    else if ((key === 'disallow' || key === 'allow') && cur) cur.rules.push({ allow: key === 'allow', path: value });
  }
  // A site may repeat a user agent in several groups; the rules of every group that names us count together (RFC 9309), the "*" groups only if none does.
  const named = groups.filter((g) => g.agents.some((a) => a !== '*' && 'smartreportssiteaudit'.includes(a.replace(/[^a-z]/g, ''))));
  const mine = named.length ? named : groups.filter((g) => g.agents.includes('*'));
  const rules = mine.flatMap((g) => g.rules).filter((r) => r.path);
  const toRe = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
  return {
    sitemaps,
    disallowAll: rules.some((r) => !r.allow && r.path === '/') && !rules.some((r) => r.allow && r.path === '/'),
    allows(path) {
      let best = null;
      for (const r of rules) {
        if (toRe(r.path).test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
      }
      return !best || best.allow;
    },
  };
}

/** The <loc> addresses of a sitemap (one level of index files followed by the caller). */
export function parseSitemap(xml) {
  const urls = [...String(xml || '').matchAll(/<loc>\s*([^<\s][^<]*?)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  return { urls, isIndex: /<sitemapindex/i.test(xml) };
}

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|ico|zip|mp4|mov|mp3|wav|docx?|xlsx?|pptx?|css|js|xml|json|txt)(\?|$)/i;
const PRIORITY = [/contact/, /about/, /service|solution|what-we-do/, /pric|plan|packages/, /product|shop|menu/, /book|appointment|quote|schedule/, /blog|news|article|resources/, /team|staff/, /location|area|visit/, /faq|help|support/, /review|testimonial|case/];

function pickLinks(home, limit) {
  const seen = new Set([home.url.replace(/\/$/, '')]);
  const found = [];
  const base = baseOf(home);
  home.$('a[href]').each((_, el) => {
    const u = abs(home.$(el).attr('href'), base);
    if (!u || !sameSite(u, home.url) || SKIP_EXT.test(new URL(u).pathname)) return;
    const key = u.replace(/\/$/, '');
    if (seen.has(key)) return;
    seen.add(key);
    const hay = `${new URL(u).pathname} ${home.$(el).text()}`.toLowerCase();
    const rank = PRIORITY.findIndex((re) => re.test(hay));
    found.push({ u, rank: rank < 0 ? 99 : rank });
  });
  return found.sort((a, b) => a.rank - b.rank).slice(0, limit).map((f) => f.u);
}

const isHtml = (res) => /html/i.test(String(res.headers['content-type'] || '')) || (!res.headers['content-type'] && /<html|<!doctype/i.test(res.text.slice(0, 500)));

function asPage(res, fetchedAt) {
  return { fetchedAt, url: res.url, status: res.status, headers: res.headers, ms: res.ms, bytes: res.body.length, truncated: res.truncated, chain: res.chain, certError: res.certError, html: res.text, document: true, $: cheerio.load(res.text) };
}

/** Fetches the homepage and up to maxPages - 1 more pages. Throws FetchError when the homepage cannot be fetched. */
export async function crawl(startUrl, { maxPages = 8, concurrency = 3, fetchOptions = {}, now = Date.now } = {}) {
  const get = (u, extra = {}) => safeFetch(u, { ...fetchOptions, ...extra });
  const stamp = () => new Date(now()).toISOString(); // each page keeps the moment it was fetched, so a finding can say when that very page was read
  const res = await get(startUrl);
  if (res.status >= 400) throw new FetchError('HOME_ERROR', `The site answered ${res.status} for ${startUrl}.`);
  if (!isHtml(res)) throw new FetchError('NOT_HTML', 'That address is not a web page.');
  const home = asPage(res, stamp());
  const origin = new URL(home.url).origin;

  let robots = { status: 0, text: '', rules: parseRobots(''), url: `${origin}/robots.txt`, fetchedAt: stamp() };
  try { const r = await get(`${origin}/robots.txt`, { maxBytes: 200_000, timeoutMs: 8000 }); robots = { status: r.status, text: r.status === 200 ? r.text : '', rules: parseRobots(r.status === 200 ? r.text : ''), url: `${origin}/robots.txt`, fetchedAt: stamp() }; } catch { /* no robots.txt */ }

  const sitemap = { status: 0, urls: [], url: null };
  for (const candidate of [...robots.rules.sitemaps, `${origin}/sitemap.xml`].slice(0, 3)) {
    try {
      const r = await get(candidate, { maxBytes: 2_000_000, timeoutMs: 8000 });
      if (r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.text)) continue;
      let parsed = parseSitemap(r.text);
      if (parsed.isIndex && parsed.urls[0]) {
        const child = await get(parsed.urls[0], { maxBytes: 2_000_000, timeoutMs: 8000 }).catch(() => null);
        if (child && child.status === 200) parsed = parseSitemap(child.text);
      }
      Object.assign(sitemap, { status: 200, url: candidate, fetchedAt: stamp(), urls: parsed.urls.filter((u) => sameSite(u, home.url)).slice(0, 500) });
      break;
    } catch { /* try the next candidate */ }
  }

  const wanted = pickLinks(home, maxPages - 1);
  for (const u of sitemap.urls) {
    if (wanted.length >= maxPages - 1) break;
    const a = abs(u, home.url);
    if (a && !wanted.includes(a) && a.replace(/\/$/, '') !== home.url.replace(/\/$/, '') && !SKIP_EXT.test(new URL(a).pathname)) wanted.push(a);
  }
  const allowed = wanted.filter((u) => robots.rules.allows(pathAndQuery(u)));
  const blocked = wanted.length - allowed.length;

  const pages = [home];
  // A link and the page it redirects to are one page: /index.html answering with a redirect to / must not be measured, or reported as a duplicate, a second time.
  const norm = (u) => { try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, ''); } catch { return String(u); } };
  const seen = new Set([norm(home.url)]);
  const add = (page) => { const k = norm(page.url); if (seen.has(k)) return; seen.add(k); pages.push(page); };
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, allowed.length) }, async () => {
    while (next < allowed.length) {
      const u = allowed[next++];
      try {
        const r = await get(u, { timeoutMs: 10_000 });
        const at = stamp();
        if (isHtml(r)) add(asPage(r, at));
        else add({ fetchedAt: at, url: r.url, status: r.status, headers: r.headers, ms: r.ms, bytes: r.body.length, html: '', $: cheerio.load('') });
      } catch (e) { add({ fetchedAt: stamp(), url: u, status: 0, error: e.code || 'ERROR', headers: {}, ms: 0, bytes: 0, html: '', $: cheerio.load('') }); }
    }
  }));
  return { home, pages, origin, host: bare(hostOf(home.url)), robots, sitemap, robotsBlocked: blocked, requestedHttps: startUrl.startsWith('https:') };
}
