// Compares the audited business with a few nearby competitors that publish a website (taken from OpenStreetMap by the footprint check). Each competitor gets a light
// audit: three pages, no browser, no public lookups, the same guarded fetcher and robots.txt rules as every other audit. The addresses come from OpenStreetMap tags
// written by strangers, so each is validated and every request is made through the guarded fetcher (private addresses are refused there).
// Only what both sides could measure is compared. Something that could not be measured is shown as "not measured" and left out of the ranking; it is never turned into a zero.
import { bare, hostOf } from './util.mjs';

// A "competitor" whose website is really a social or directory page is not a website to audit.
const NOT_SITES = new Set(['facebook.com', 'm.facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'linkedin.com', 'youtube.com', 'tiktok.com', 'yelp.com', 'google.com', 'maps.google.com', 'goo.gl', 'g.page', 'linktr.ee', 'wa.me', 'tripadvisor.com', 'yellowpages.com', 'wikipedia.org', 'wikidata.org', 'openstreetmap.org']);
const notSite = (host) => { const h = bare(host); return NOT_SITES.has(h) || [...NOT_SITES].some((s) => h.endsWith(`.${s}`)); };

/** Up to `limit` nearby businesses with a usable website of their own (not the audited site, not a social or directory page, one per host). */
export function pickCompetitors(list, ownHost, limit = 3, normalize = (u) => new URL(u).href) {
  const seen = new Set([bare(String(ownHost || '').toLowerCase())]);
  const picked = [];
  const skipped = [];
  for (const c of list || []) {
    if (!c || !c.website) continue;
    let url;
    try { url = normalize(c.website); } catch { skipped.push({ name: c.name, reason: 'its website address is not usable' }); continue; }
    const host = bare(hostOf(url));
    if (!host || seen.has(host)) continue;
    if (notSite(host)) { skipped.push({ name: c.name, reason: 'its web address is a social or directory page' }); continue; }
    seen.add(host);
    if (picked.length < limit) picked.push({ name: String(c.name || host).slice(0, 80), url, host, distanceM: Number.isFinite(c.distanceM) ? c.distanceM : null });
  }
  return { picked, skipped };
}

const cat = (r, id) => (r.categories || []).find((c) => c.id === id);
const data = (r, id) => (cat(r, id) || {}).data || {};
const scoreOf = (r, id) => { const c = cat(r, id); return c && c.score !== null && c.score !== undefined ? c.score : null; };

// Each indicator is read the same way from a full audit and from a light one. higher = better. `value` is a number or null (null = not measured).
export const INDICATORS = [
  { id: 'seo', label: 'Search optimisation', unit: 'score', read: (r) => scoreOf(r, 'seo') },
  { id: 'conversion', label: 'Lead capture', unit: 'score', read: (r) => scoreOf(r, 'conversion') },
  { id: 'offerings', label: 'Product and service presentation', unit: 'score', read: (r) => scoreOf(r, 'offerings') },
  { id: 'content', label: 'Content quality', unit: 'score', read: (r) => scoreOf(r, 'content') },
  { id: 'brand', label: 'Branding', unit: 'score', read: (r) => scoreOf(r, 'brand') },
  { id: 'accessibility', label: 'Accessibility (static checks)', unit: 'score', read: (r) => scoreOf(r, 'accessibility') },
  { id: 'video', label: 'Videos on the site', unit: 'count', read: (r) => { const v = data(r, 'content').videos; return v ? (v.embeds || 0) + (v.files || 0) : null; } },
  { id: 'posts', label: 'Blog posts in the feed', unit: 'count', read: (r) => { const b = data(r, 'content').blog; return b ? b.posts || 0 : null; } },
  { id: 'forms', label: 'Contact or enquiry forms', unit: 'count', read: (r) => { const f = data(r, 'conversion').forms; return typeof f === 'number' ? f : null; } },
  { id: 'feedback', label: 'Customer quotes on the site', unit: 'count', read: (r) => (cat(r, 'content') ? (data(r, 'reputation').quotes || 0) : null) },
];
// Checks the light audit runs: only these are compared. (Speed and mobile layout need a browser, so they are not compared.)
export const LIGHT_CHECKS = ['seo', 'conversion', 'offerings', 'content', 'brand', 'accessibility', 'reputation', 'images', 'local', 'structured', 'social', 'technology'];

const show = (ind, v) => (v === null || v === undefined ? 'not measured' : ind.unit === 'score' ? `${v}/100` : String(v));

/** Builds the comparison table from the audited report and the light audits of the competitors. */
export function compareSites(own, audits) {
  const indicators = INDICATORS.map((ind) => {
    const you = ind.read(own);
    const them = audits.map((a) => ({ name: a.name, host: a.host, value: a.report ? ind.read(a.report) : null }));
    const measured = them.filter((t) => t.value !== null);
    let position = null;
    if (you !== null && measured.length) {
      const better = measured.filter((t) => t.value > you).length;
      const worse = measured.filter((t) => t.value < you).length;
      position = better === 0 && worse === 0 ? 'level' : better === 0 ? 'ahead' : worse === 0 ? 'behind' : 'mixed';
    }
    return { id: ind.id, label: ind.label, unit: ind.unit, you: { value: you, display: show(ind, you) }, competitors: them.map((t) => ({ ...t, display: show(ind, t.value) })), position, measuredAgainst: measured.length };
  });
  const behind = indicators.filter((i) => i.position === 'behind' || i.position === 'mixed');
  const ahead = indicators.filter((i) => i.position === 'ahead');
  return { indicators, ahead: ahead.map((i) => i.label), behind: behind.map((i) => i.label) };
}

/**
 * Audits up to `limit` competitors, a few at a time, and compares them with the audited business.
 * lightAudit(url) must return a report or throw; deadlineMs caps the whole stage so partial results are returned instead of making the audit wait.
 */
export async function benchmark({ own, footprint, ownHost, normalize, lightAudit, limit = 3, concurrency = 3, perSiteMs = 25_000, deadlineMs = 60_000, now = Date.now, signal }) {
  // The business's own figures are taken now, before the browser layer adds its colour-contrast results to the accessibility score: the competitors are read without a browser, so the two sides must be measured the same way.
  const ownNow = { categories: (own.categories || []).map((c) => ({ id: c.id, score: c.score, data: c.data })) };
  const { picked, skipped } = pickCompetitors(footprint && footprint.competitors, ownHost, Math.min(5, Math.max(1, limit)), normalize);
  const collectedAt = new Date(now()).toISOString();
  if (!picked.length) {
    const reason = footprint && footprint.competitors && footprint.competitors.length ? 'None of the nearby businesses found has a website of its own to compare with.' : 'No nearby businesses were found on OpenStreetMap, so there is nothing to compare with. (Coverage varies by area.)';
    return { collectedAt, status: 'none', reason, competitors: [], skipped, indicators: [], ahead: [], behind: [], notes: [] };
  }
  const results = picked.map((c) => ({ ...c, status: 'pending', report: null, error: null }));
  const started = Date.now(); // real elapsed time (the injected clock only stamps the report)
  let next = 0;
  const one = async (r) => {
    if (signal && signal.aborted) { r.status = 'skipped'; r.error = 'The audit was cancelled.'; return; }
    let timer;
    try {
      r.report = await Promise.race([lightAudit(r.url), new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('took too long'), { code: 'TIMEOUT' })), perSiteMs); })]);
      r.status = 'audited';
    } catch (e) {
      r.status = 'failed';
      r.error = e && e.code === 'TIMEOUT' ? 'The site took too long to answer.' : e && (e.code === 'BLOCKED_ADDRESS' || e.code === 'BLOCKED_PORT') ? 'The address is not a public website.' : e && e.code === 'DNS_FAILED' ? 'The site’s address does not exist.' : e && (e.code === 'HOME_ERROR' || e.code === 'NOT_HTML') ? String(e.message).slice(0, 100) : 'The site could not be read.';
    } finally { clearTimeout(timer); }
  };
  const worker = async () => { while (next < results.length && Date.now() - started < deadlineMs) await one(results[next++]); };
  await Promise.all(Array.from({ length: Math.min(concurrency, results.length) }, worker));
  for (const r of results) if (r.status === 'pending') { r.status = 'skipped'; r.error = 'There was not enough time to read this site.'; }
  const audited = results.filter((r) => r.status === 'audited');
  const { indicators, ahead, behind } = compareSites(ownNow, audited.map((r) => ({ name: r.name, host: r.host, report: r.report })));
  // The table has one column per audited competitor; the others are listed with the reason.
  return {
    collectedAt, status: audited.length ? 'compared' : 'failed',
    reason: audited.length ? null : 'None of the nearby competitors’ websites could be read.',
    competitors: results.map((r) => ({ name: r.name, url: r.url, host: r.host, distanceM: r.distanceM, status: r.status, error: r.error, source: r.url, collectedAt, overall: r.report ? r.report.overall : null })),
    skipped, indicators, ahead, behind,
    notes: ['Competitors were read lightly (three pages, no browser), so speed and mobile layout were not compared; everything else uses the same checks as the audit above.', 'Competitor names and websites come from OpenStreetMap, where coverage varies; a competitor is only included when it lists a website there.', 'A value shown as “not measured” was not found or could not be read; it is left out of the comparison, not counted as zero.'],
  };
}
