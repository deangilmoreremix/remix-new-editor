// Compares the audited business with a few nearby competitors that publish a website (taken from OpenStreetMap by the footprint check). Each competitor gets a light
// audit: three pages, no public lookups (speed and phone layout come from one separate, light browser pass, see probe), the same guarded fetcher and robots.txt rules as every other audit. The addresses come from OpenStreetMap tags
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
  { id: 'posts', label: 'Blog posts in the feed', unit: 'count', read: (r) => { const b = data(r, 'content').blog; if (!b) return null; if (b.feed && b.feedRead === false) return null; return b.posts || 0; } },
  { id: 'forms', label: 'Contact or enquiry forms', unit: 'count', read: (r) => { const f = data(r, 'conversion').forms; return typeof f === 'number' ? f : null; } },
  { id: 'feedback', label: 'Customer quotes on the site', unit: 'count', read: (r) => (cat(r, 'content') ? (data(r, 'reputation').quotes || 0) : null) },
];
// Checks the light audit runs: only these are compared. (Speed and phone layout need a browser: they come from the separate probe below.)
export const LIGHT_CHECKS = ['seo', 'conversion', 'offerings', 'content', 'brand', 'accessibility', 'reputation', 'images', 'local', 'structured', 'social', 'technology'];

// Speed and phone layout, from one light browser pass per site (see probe below). Lower is better for the first three. A single load is noisy, so figures
// within `near` of each other are called level instead of ranking one site above the other.
export const mobileScore = (m) => {
  if (!m || typeof m.hasViewportMeta !== 'boolean' || typeof m.overflowX !== 'boolean') return null;
  const parts = [[40, m.hasViewportMeta ? 1 : 0], [40, m.overflowX ? 0 : 1]];
  if (Number.isFinite(m.tapTargets) && m.tapTargets > 0) parts.push([20, 1 - Math.min(1, (m.smallTapTargets || 0) / m.tapTargets)]);
  const max = parts.reduce((s, [w]) => s + w, 0);
  return Math.round((parts.reduce((s, [w, f]) => s + w * f, 0) / max) * 100);
};
const num = (v) => (Number.isFinite(v) ? v : null);
export const PROBE_INDICATORS = [
  { id: 'loadTime', label: 'Page load time (desktop)', unit: 'ms', lower: true, near: (a, b) => Math.abs(a - b) < Math.max(400, 0.2 * Math.min(a, b)), read: (p) => num(p && p.desktop && p.desktop.loadMs) },
  { id: 'weight', label: 'Data downloaded by the first page', unit: 'kb', lower: true, near: (a, b) => Math.abs(a - b) < Math.max(60, 0.15 * Math.min(a, b)), read: (p) => (p && p.desktop && Number.isFinite(p.desktop.bytes) && p.desktop.bytes > 0 ? Math.round(p.desktop.bytes / 1024) : null) },
  { id: 'requests', label: 'Requests made by the first page', unit: 'count', lower: true, near: (a, b) => Math.abs(a - b) <= Math.max(3, 0.15 * Math.min(a, b)), read: (p) => (p && p.desktop && Number.isFinite(p.desktop.requests) && p.desktop.requests > 0 ? p.desktop.requests : null) },
  { id: 'phone', label: 'Phone layout (viewport, sideways scroll, tap targets)', unit: 'score', near: (a, b) => Math.abs(a - b) < 5, read: (p) => mobileScore(p && p.mobile) },
];

const show = (ind, v) => (v === null || v === undefined ? 'not measured' : ind.unit === 'score' ? `${v}/100` : ind.unit === 'ms' ? (v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(1)} s`) : ind.unit === 'kb' ? (v >= 1024 ? `${(v / 1024).toFixed(1)} MB` : `${v} KB`) : String(v));

/** Builds the comparison table from the audited report and the light audits of the competitors. */
export function compareSites(own, audits, ownProbe = null) {
  const probed = Boolean(ownProbe) || audits.some((a) => a.probe);
  const list = [
    ...INDICATORS.map((ind) => ({ ind, you: ind.read(own), of: (a) => (a.report ? ind.read(a.report) : null) })),
    ...(probed ? PROBE_INDICATORS.map((ind) => ({ ind, you: ind.read(ownProbe), of: (a) => (a.probe ? ind.read(a.probe) : null) })) : []),
  ];
  const indicators = list.map(({ ind, you, of }) => {
    const them = audits.map((a) => ({ name: a.name, host: a.host, value: of(a) }));
    const measured = them.filter((t) => t.value !== null);
    // better/worse: how many competitors beat this business, and how many it beats, with level figures (within `near`) counted as neither.
    const beats = (a, b) => (a === b || (ind.near && ind.near(a, b)) ? 0 : (ind.lower ? a < b : a > b) ? 1 : -1);
    let position = null;
    if (you !== null && measured.length) {
      const better = measured.filter((t) => beats(t.value, you) === 1).length;
      const worse = measured.filter((t) => beats(t.value, you) === -1).length;
      position = better === 0 && worse === 0 ? 'level' : better === 0 ? 'ahead' : worse === 0 ? 'behind' : 'mixed';
    }
    return { id: ind.id, label: ind.label, unit: ind.unit, ...(ind.lower ? { lower: true } : {}), you: { value: you, display: show(ind, you) }, competitors: them.map((t) => ({ ...t, display: show(ind, t.value), ...(t.value !== null && you !== null ? { theyAre: beats(t.value, you) === 1 ? 'better' : beats(t.value, you) === -1 ? 'worse' : 'level' } : {}) })), position, measuredAgainst: measured.length };
  });
  const behind = indicators.filter((i) => i.position === 'behind' || i.position === 'mixed');
  const ahead = indicators.filter((i) => i.position === 'ahead');
  return { indicators, ahead: ahead.map((i) => i.label), behind: behind.map((i) => i.label) };
}

/**
 * Audits up to `limit` competitors, a few at a time, and compares them with the audited business.
 * lightAudit(url) must return a report or throw; deadlineMs caps the whole stage so partial results are returned instead of making the audit wait.
 */
export async function benchmark({ own, footprint, ownHost, normalize, lightAudit, limit = 3, concurrency = 3, perSiteMs = 25_000, deadlineMs = 60_000, now = Date.now, signal, probe = null, ownUrl = null, probeSiteMs = 40_000, probeDeadlineMs = 75_000, probeQueueMs = 210_000 }) {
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
  // Speed and phone layout: one light browser pass per site, one site at a time (the browser serves one page at a time anyway), the business's own site first so both
  // sides are measured the same way. A site is probed only once its light audit worked, so a dead address costs no browser time. Anything that does not finish in
  // time is left unmeasured and said so; it is never scored.
  let ownProbe = null;
  let ownProbeError = null;
  let probeChain = Promise.resolve();
  // The clocks below start when a probe is actually running in the browser, never while it waits its turn behind a full render (which can take minutes). A probe
  // function that queues reports its start through onStart; one that does not (a test double) is timed from the call. The stage budget counts from the first start.
  let probeStage = null;
  const probeOne = async (url) => {
    let timer;
    try {
      if (signal && signal.aborted) return { error: 'The audit was cancelled.' };
      if (probeStage !== null && Date.now() - probeStage >= probeDeadlineMs) return { error: 'There was not enough time to measure this site.' };
      const out = await new Promise((resolve, reject) => {
        const begin = () => {
          if (timer) return;
          if (probeStage === null) probeStage = Date.now();
          const left = Math.max(1, Math.min(probeSiteMs, probeDeadlineMs - (Date.now() - probeStage)));
          timer = setTimeout(() => reject(Object.assign(new Error('took too long'), { code: 'TIMEOUT' })), left);
        };
        if (!probe.queues) begin();
        Promise.resolve().then(() => probe(url, { onStart: begin, signal, maxWait: probeStage === null ? probeQueueMs : Math.max(1, probeDeadlineMs - (Date.now() - probeStage)) })).then(resolve, reject);
      });
      const errs = (out && out.errors) || {};
      const mine = { desktop: out && out.desktop ? { loadMs: out.desktop.loadMs, bytes: out.desktop.bytes, requests: out.desktop.requests } : null, mobile: out && out.mobile ? { hasViewportMeta: out.mobile.hasViewportMeta, overflowX: out.mobile.overflowX, tapTargets: out.mobile.tapTargets, smallTapTargets: out.mobile.smallTapTargets, tinyText: out.mobile.tinyText } : null };
      if (!mine.desktop && !mine.mobile) return { error: errs.desktop || errs.mobile || 'The page could not be opened in the browser.' };
      return { probe: { ...mine, errors: errs, collectedAt: new Date(now()).toISOString() } };
    } catch (e) {
      return { error: e && e.code === 'TIMEOUT' ? 'The page took too long to measure.' : e && /busy/.test(String(e.message)) ? 'The browser was busy.' : 'The page could not be measured in the browser.' };
    } finally { clearTimeout(timer); }
  };
  if (probe && ownUrl) probeChain = probeChain.then(async () => { const o = await probeOne(ownUrl); ownProbe = o.probe || null; ownProbeError = o.error || null; });
  const enqueueProbe = (r) => { if (!probe) return; probeChain = probeChain.then(async () => { const o = await probeOne(r.url); r.probe = o.probe || null; r.probeError = o.error || null; }); };
  let next = 0;
  const comparedHosts = new Set();
  const one = async (r) => {
    if (signal && signal.aborted) { r.status = 'skipped'; r.error = 'The audit was cancelled.'; return; }
    let timer;
    try {
      r.report = await Promise.race([lightAudit(r.url), new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('took too long'), { code: 'TIMEOUT' })), perSiteMs); })]);
      // A listed website can redirect to the audited business or to another competitor: compare each real site once, and never the business with itself.
      const finalHost = bare(String((r.report && r.report.host) || r.host).toLowerCase());
      if (finalHost && finalHost !== r.host && (finalHost === bare(String(ownHost || '').toLowerCase()) || comparedHosts.has(finalHost))) {
        r.report = null; r.status = 'skipped'; r.error = 'Its website address leads to a site that is already in the comparison.';
        return;
      }
      comparedHosts.add(finalHost || r.host);
      r.status = 'audited';
      enqueueProbe(r);
    } catch (e) {
      r.status = 'failed';
      r.error = e && e.code === 'TIMEOUT' ? 'The site took too long to answer.' : e && (e.code === 'BLOCKED_ADDRESS' || e.code === 'BLOCKED_PORT') ? 'The address is not a public website.' : e && e.code === 'DNS_FAILED' ? 'The site’s address does not exist.' : e && (e.code === 'HOME_ERROR' || e.code === 'NOT_HTML') ? String(e.message).slice(0, 100) : 'The site could not be read.';
    } finally { clearTimeout(timer); }
  };
  const worker = async () => { while (next < results.length && Date.now() - started < deadlineMs) await one(results[next++]); };
  await Promise.all(Array.from({ length: Math.min(concurrency, results.length) }, worker));
  for (const r of results) if (r.status === 'pending') { r.status = 'skipped'; r.error = 'There was not enough time to read this site.'; }
  await probeChain;
  const audited = results.filter((r) => r.status === 'audited');
  const probedAny = Boolean(ownProbe) || audited.some((r) => r.probe);
  const { indicators, ahead, behind } = compareSites(ownNow, audited.map((r) => ({ name: r.name, host: r.host, report: r.report, probe: r.probe })), ownProbe);
  const probeInfo = !probe ? { status: 'unavailable', reason: 'No browser is set up for this audit, so speed and phone layout were not compared.' }
    : !probedAny ? { status: 'failed', reason: `Speed and phone layout could not be measured${ownProbeError ? ` (${ownProbeError.replace(/\.$/, '')})` : ''}.` }
    : { status: ownProbe ? 'measured' : 'partial', reason: ownProbe ? null : `This business's own page could not be measured in the same pass${ownProbeError ? ` (${ownProbeError.replace(/\.$/, '')})` : ''}, so its row is "not measured".`, collectedAt: new Date(now()).toISOString(), own: ownProbe };
  // The table has one column per audited competitor; the others are listed with the reason.
  return {
    collectedAt, status: audited.length ? 'compared' : 'failed',
    reason: audited.length ? null : 'None of the nearby competitors’ websites could be read.',
    competitors: results.map((r) => ({ name: r.name, url: r.url, host: r.host, distanceM: r.distanceM, status: r.status, error: r.error, source: r.url, collectedAt, overall: r.report ? r.report.overall : null,
      ...(probe && r.status === 'audited' ? { probe: r.probe ? { status: 'measured', collectedAt: r.probe.collectedAt, source: r.url } : { status: 'not_measured', error: r.probeError || 'The page could not be measured in the browser.', source: r.url } } : {}) })),
    probe: probeInfo, skipped, indicators, ahead, behind,
    notes: [probedAny ? 'Competitors were read lightly (three pages, no browser) for everything except speed and phone layout, which come from one extra browser pass per site: a single load at desktop size (load time, data downloaded, requests) and one at phone size (viewport tag, sideways scrolling, tap-target size). One load is a sample, not an average, so figures close together are called level. This is not Lighthouse, so the numbers are not comparable with the Speed score above.' : `Competitors were read lightly (three pages, no browser), so speed and phone layout were not compared. ${probeInfo.reason}`, 'Competitor names and websites come from OpenStreetMap, where coverage varies; a competitor is only included when it lists a website there.', 'A value shown as “not measured” was not found or could not be read; it is left out of the comparison, not counted as zero.'],
  };
}
