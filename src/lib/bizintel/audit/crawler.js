/**
 * Bounded, polite site crawl for the audit. Pure orchestration: every network call goes through an injected `fetcher`
 * (the server passes one that is behind the SSRF guard), so this file is testable without a network.
 *
 * fetcher(url, { method: 'GET'|'HEAD', maxBytes }) -> Promise<{ ok, status, url, contentType, text?, error?, restricted? }>
 *   `url` is the final address after redirects. A fetcher must never throw for a blocked or failed request; it returns
 *   { ok:false, error } instead (error 'blocked' = refused by the SSRF guard).
 */
import { extractPage, normalizeUrl, sameSite } from './pageExtract.js';
import { parseRobotsTxt, ROBOTS_NOT_FOUND, AUDIT_BOT_TOKEN } from './robots.js';

export const CRAWL_LIMITS = Object.freeze({ maxPages: 8, maxLinkChecks: 50, linkConcurrency: 5, pageConcurrency: 3, maxPageBytes: 1_500_000, budgetMs: 20_000 });
const PRIORITY = /(contact|about|service|pricing|price|book|appointment|faq|review|testimonial|location|area|quote|menu|product)/i;
const LOGIN_PATH = /(^|\/)(log-?in|sign-?in|account\/login|wp-login\.php|auth|sso)(\/|$|\?)/i;

/** True when a fetched page is a login wall rather than a public page. */
export function looksRestricted(res, html = '') {
  if (res.status === 401 || res.status === 403) return true;
  if (res.restricted) return true;
  try { if (LOGIN_PATH.test(new URL(res.url).pathname)) return true; } catch { /* */ }
  const h = String(html).slice(0, 60000);
  const words = h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return /<input[^>]+type=["']?password/i.test(h) && words < 120;
}

async function pool(items, size, fn, shouldStop) {
  const queue = [...items]; const results = [];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) { if (shouldStop?.()) return; const item = queue.shift(); results.push(await fn(item)); }
  }));
  return results;
}

async function readSitemap(fetcher, url, depth, seen, out, limit) {
  if (depth > 1 || seen.has(url) || out.length >= limit) return false;
  seen.add(url);
  const res = await fetcher(url, { method: 'GET', maxBytes: 1_000_000 });
  if (!res.ok || !res.text || !/<(urlset|sitemapindex)/i.test(res.text)) return false;
  const locs = [...res.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => { try { return new URL(m[1].replace(/&amp;/g, '&'), url).toString(); } catch { return ''; } }).filter(Boolean);
  if (/<sitemapindex/i.test(res.text)) { for (const l of locs.slice(0, 3)) await readSitemap(fetcher, l, depth + 1, seen, out, limit); }
  else out.push(...locs);
  return true;
}

/**
 * @param {{startUrl:string, fetcher:Function, maxPages?:number, maxLinkChecks?:number, budgetMs?:number, now?:()=>number, userAgentToken?:string}} o
 */
export async function crawlSite(o) {
  const lim = { ...CRAWL_LIMITS, ...Object.fromEntries(Object.entries(o).filter(([k, v]) => k in CRAWL_LIMITS && v != null)) };
  const now = o.now || Date.now; const started = now(); const deadline = started + lim.budgetMs;
  const over = (reserve = 0) => now() + reserve >= deadline;
  const fetcher = o.fetcher; const notes = []; let truncated = false; let truncatedReason = '';
  const markTruncated = (r) => { if (!truncated) { truncated = true; truncatedReason = r; } };
  const start = normalizeUrl(o.startUrl);
  if (!start) return { ok: false, error: 'invalid_url' };

  // ---- the home page first: it decides the real origin (after redirects) and whether the site is a login wall
  const first = await fetcher(start, { method: 'GET', maxBytes: lim.maxPageBytes });
  if (!first.ok && first.error === 'blocked') return { ok: false, error: 'blocked' };
  if (!first.ok && !first.status) return { ok: false, error: first.error || 'unreachable' };
  if (looksRestricted(first, first.text || '')) return { ok: false, error: 'CONTENT_RESTRICTED', status: first.status };
  const origin = new URL(first.url || start).origin;

  // ---- robots.txt and sitemap
  const robotsRes = await fetcher(`${origin}/robots.txt`, { method: 'GET', maxBytes: 200_000 });
  const robotsFound = robotsRes.ok && robotsRes.status === 200 && !/<html/i.test((robotsRes.text || '').slice(0, 300));
  const robots = robotsFound ? parseRobotsTxt(robotsRes.text, o.userAgentToken || AUDIT_BOT_TOKEN) : ROBOTS_NOT_FOUND;
  const allowed = (u) => { try { const x = new URL(u); return robots.isAllowed(x.pathname + x.search); } catch { return false; } };
  const abs = (u) => { try { return new URL(u, origin).toString(); } catch { return ''; } };
  const tried = [...new Set([...(robots.sitemaps || []).map(abs), `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`])].filter((u) => u && sameSite(u, origin)).slice(0, 4);
  const sitemapUrls = []; const seenMaps = new Set(); let sitemapFound = false;
  for (const m of tried) { if (over(3000)) break; if (await readSitemap(fetcher, m, 0, seenMaps, sitemapUrls, 500)) sitemapFound = true; if (sitemapFound && sitemapUrls.length) break; }

  // ---- crawl
  const pages = []; const failed = []; const skippedByRobots = []; const restrictedPages = [];
  const seen = new Set(); const status = new Map();
  const take = (res, requested) => {
    const finalUrl = normalizeUrl(res.url || requested) || requested;
    seen.add(finalUrl); seen.add(requested); status.set(finalUrl, res.status || 0);
    if (!res.ok || !res.text || !/html|xml/i.test(res.contentType || 'text/html')) { failed.push({ url: requested, status: res.status || 0, error: res.error || (res.ok ? 'not_html' : 'http_error') }); return null; }
    if (looksRestricted(res, res.text)) { restrictedPages.push(requested); return null; }
    const page = extractPage(res.text, finalUrl); page.status = res.status; pages.push(page); return page;
  };
  take(first, start);
  if (!pages.length) return { ok: false, error: restrictedPages.length ? 'CONTENT_RESTRICTED' : 'unreachable' };

  const candidates = () => {
    const known = new Set(seen); const list = [];
    const add = (u, w) => { const n = normalizeUrl(u); if (!n || known.has(n) || !sameSite(n, origin) || /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|css|js|ico|xml)(\?|$)/i.test(n)) return; known.add(n); list.push({ url: n, w }); };
    pages.forEach((p, pi) => p.internalLinks.forEach((l) => add(l, (PRIORITY.test(l) ? 0 : 2) + (pi ? 1 : 0))));
    sitemapUrls.forEach((l) => add(l, PRIORITY.test(l) ? 1 : 3));
    return list.sort((a, b) => a.w - b.w).map((x) => x.url);
  };
  while (pages.length < lim.maxPages && !over(4000)) {
    const room = lim.maxPages - pages.length;
    const batch = [];
    for (const u of candidates()) { if (batch.length >= Math.min(room, lim.pageConcurrency)) break; if (!allowed(u)) { if (!skippedByRobots.includes(u)) skippedByRobots.push(u); seen.add(u); continue; } batch.push(u); seen.add(u); }
    if (!batch.length) break;
    await pool(batch, lim.pageConcurrency, async (u) => { if (over(2000)) return; take(await fetcher(u, { method: 'GET', maxBytes: lim.maxPageBytes }), u); });
    if (robots.crawlDelaySec) await new Promise((r) => setTimeout(r, Math.min(1000, robots.crawlDelaySec * 1000)));
  }
  if (pages.length >= lim.maxPages && candidates().length) markTruncated(`page limit of ${lim.maxPages} reached`);
  if (over(4000) && candidates().length && pages.length < lim.maxPages) markTruncated('time budget reached');

  // ---- broken-link check (HEAD, falling back to GET), capped, concurrency-limited
  const parents = new Map();
  pages.forEach((p) => p.links.forEach((l) => { if (!parents.has(l.href)) parents.set(l.href, new Set()); parents.get(l.href).add(p.url); }));
  const toCheck = [...parents.keys()].filter((u) => !status.has(u));
  const capped = toCheck.slice(0, lim.maxLinkChecks);
  if (toCheck.length > capped.length) markTruncated(`link check limited to ${lim.maxLinkChecks} links`);
  const links = [];
  pages.forEach((p) => status.get(p.url) != null && links.push({ url: p.url, status: status.get(p.url), state: 'OK', parents: [...(parents.get(p.url) || [])].slice(0, 3), crawled: true }));
  // A page the crawl itself asked for and could not read is a broken link too (unless it is only restricted or rate-limited).
  failed.forEach((f) => { if (f.error === 'not_html') return; const st = f.status || 0; links.push({ url: f.url, status: st, state: [401, 403, 429, 999].includes(st) ? 'SKIPPED' : f.error === 'blocked' ? 'SKIPPED' : 'BROKEN', reason: st ? '' : f.error || 'no response', parents: [...(parents.get(f.url) || [])].slice(0, 3), crawled: true }); });
  await pool(capped, lim.linkConcurrency, async (u) => {
    const parentList = [...parents.get(u)].slice(0, 3);
    if (sameSite(u, origin) && !allowed(u)) { links.push({ url: u, status: 0, state: 'SKIPPED', reason: 'robots.txt', parents: parentList }); return; }
    let r = await fetcher(u, { method: 'HEAD', maxBytes: 20_000 });
    if (!r.status || r.status === 405 || r.status === 501 || r.status === 403 || r.status >= 500) { const g = await fetcher(u, { method: 'GET', maxBytes: 20_000 }); if (g.status || !r.status) r = g; }
    const st = r.status || 0;
    const state = st >= 200 && st < 400 ? 'OK' : [401, 403, 429, 999].includes(st) ? 'SKIPPED' : r.error === 'blocked' ? 'SKIPPED' : 'BROKEN';
    links.push({ url: u, status: st, state, reason: state === 'SKIPPED' ? (r.error === 'blocked' ? 'address not allowed' : 'blocked or restricted (not checked)') : r.error && !st ? r.error : '', parents: parentList });
  }, () => over(500));
  if (over(500) && links.filter((l) => !l.crawled).length < capped.length) markTruncated('time budget reached during link check');

  return {
    ok: true, startUrl: start, origin, homeHtml: first.text || '', pages, failed, restrictedPages, skippedByRobots: skippedByRobots.slice(0, 20),
    robots: { status: robots.status, found: robotsFound, sitemaps: robots.sitemaps, crawlDelaySec: robots.crawlDelaySec },
    sitemap: { found: sitemapFound, urls: sitemapUrls.length, sample: sitemapUrls.slice(0, 5), tried },
    linkCheck: { checked: links.filter((l) => !l.crawled).length + failed.length, links, broken: links.filter((l) => l.state === 'BROKEN'), skipped: links.filter((l) => l.state === 'SKIPPED') },
    truncated, truncatedReason, elapsedMs: now() - started, notes,
  };
}
