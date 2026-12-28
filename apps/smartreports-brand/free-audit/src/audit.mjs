// The free site audit: crawl a public website, run every check, blend the scores and rank the fixes. No API keys anywhere.
import { accessibility } from './checks/accessibility.mjs';
import { brand } from './checks/brand.mjs';
import { mergeContrast, performance, visual } from './checks/browser.mjs';
import { content } from './checks/content.mjs';
import { conversion } from './checks/conversion.mjs';
import { domain } from './checks/domain.mjs';
import { experience } from './checks/experience.mjs';
import { footprint } from './checks/footprint.mjs';
import { images } from './checks/images.mjs';
import { links } from './checks/links.mjs';
import { local } from './checks/local.mjs';
import { reputation } from './checks/reputation.mjs';
import { security } from './checks/security.mjs';
import { seo } from './checks/seo.mjs';
import { structured } from './checks/structured.mjs';
import { offerings } from './checks/offerings.mjs';
import { opportunities } from './checks/opportunities.mjs';
import { technology } from './checks/technology.mjs';
import { social } from './checks/social.mjs';
import { benchmark, LIGHT_CHECKS } from './benchmark.mjs';
import { crawl } from './crawl.mjs';
import { INDUSTRIES } from './public/sources.mjs';
import { extractExtras } from './profile/extract.mjs';
import { buildProfile } from './profile/build.mjs';
import { annotate } from './annotate.mjs';
import { buildRecommendations } from './recommend.mjs';
import { buildSummary } from './summary.mjs';
import { createPublicApi } from './public/api.mjs';
import { dnsResolver, probeTls, rdapLookup } from './probes.mjs';
import { FetchError, safeFetch } from './safeFetch.mjs';
import { clip, finding, impactOf, impactWord, result } from './util.mjs';

export const REPORT_VERSION = 5;

// How much each category counts towards the overall score.
const WEIGHT = { seo: 20, security: 14, accessibility: 14, conversion: 16, content: 10, links: 8, domain: 6, social: 6, brand: 3, local: 3, images: 5, reputation: 3, performance: 14, visual: 6, footprint: 4, structured: 6, offerings: 8, technology: 3, experience: 8, opportunities: 0 };

/** Turns whatever a person typed into an https address, or throws FetchError('BAD_URL'). */
export function normalizeUrl(input) {
  let s = String(input || '').trim();
  if (!s || s.length > 2048 || /\s/.test(s)) throw new FetchError('BAD_URL', 'Enter a website address such as example.com.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let u;
  try { u = new URL(s); } catch { throw new FetchError('BAD_URL', 'That is not a valid website address.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new FetchError('BAD_URL', 'Only http and https addresses can be audited.');
  if (!u.hostname.includes('.') && !u.hostname.includes(':')) throw new FetchError('BAD_URL', 'Enter a full website address such as example.com.');
  u.hash = '';
  return u.href;
}

/** What the person typed beside the address, made safe: a name, an industry from our list, a place and a radius of 1 to 25 km. Anything else is dropped. */
export function cleanHint(h) {
  const x = h && typeof h === 'object' ? h : {};
  const text = (v, n) => String(typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const radius = Math.round(Number(x.radiusKm));
  return { name: text(x.name, 80), industry: INDUSTRIES.some((i) => i.tag === x.industry) ? x.industry : '', place: text(x.place, 100), radiusKm: Number.isFinite(radius) && radius >= 1 ? Math.min(25, radius) : null };
}
const cancelled = () => new FetchError('CANCELLED', 'The audit was cancelled.');
const sleepMs = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref(); });

export const gradeOf = (n) => (n === null ? '–' : n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F');

const CHECKS = [
  ['seo', seo], ['social', social], ['security', security], ['domain', domain], ['links', links],
  ['accessibility', accessibility], ['conversion', conversion], ['content', content], ['brand', brand], ['images', images], ['reputation', reputation], ['local', local],
  ['structured', structured], ['offerings', offerings], ['technology', technology],
];

/**
 * Audits one website. Options (all optional): maxPages, onProgress(stage, fraction), now, allowPrivate and lookup (tests only), and replacements
 * for the network probes: probeTls, rdap, resolver. With `browser` (the browser worker's client) the page is also opened in a real browser for
 * screenshots, Lighthouse and colour contrast; `saveAsset(name, buffer, type)` stores the screenshots. A browser that is missing or fails never
 * fails the audit: that layer is skipped and the report says so.
 */
export async function runAudit(input, opts = {}) {
  const now = opts.now || Date.now;
  const started = now();
  const hint = cleanHint(opts.hint);
  // Cancelling stops the audit at the next step; requests already in flight finish on their own (each has its own time limit).
  const progress = (stage, fraction) => { if (opts.signal && opts.signal.aborted) throw cancelled(); (opts.onProgress || (() => {}))(stage, fraction); };
  const startUrl = normalizeUrl(input);
  const light = opts.light === true; // a quick read of a competitor's site: three pages, only the page checks, no browser and no public lookups
  const fetchOptions = { allowPrivate: opts.allowPrivate || false, lookup: opts.lookup };

  progress('Fetching the homepage and key pages', 0.08);
  // One more try when the homepage timed out or failed to answer; a blocked address or a page that is not a web page is not retried.
  let site;
  try { site = await crawl(startUrl, { maxPages: opts.maxPages || (light ? 3 : 8), fetchOptions, now }); } catch (e) {
    if (!e || (e.code !== 'TIMEOUT' && e.code !== 'HOME_ERROR') || (opts.signal && opts.signal.aborted)) throw e;
    progress('The homepage did not answer; trying once more', 0.1);
    await sleepMs(opts.retryWaitMs ?? 1500);
    if (opts.signal && opts.signal.aborted) throw e; // cancelled during the wait: do not start another crawl
    site = await crawl(startUrl, { maxPages: opts.maxPages || (light ? 3 : 8), fetchOptions, now });
  }
  progress('Reading the pages', 0.12);

  // Free public lookups (map, records, news, social). Off for tests that audit a private fixture, and when passed false.
  const pub = light || opts.publicApi === false ? null : (opts.publicApi || (opts.allowPrivate ? null : createPublicApi({ fetchImpl: (u, x) => safeFetch(u, { ...fetchOptions, ...x }) })));
  const ctx = {
    ...site, startUrl, hint, now, pub, edgarEnabled: Boolean(opts.edgar), keys: opts.keys || {},
    linkLimit: opts.linkLimit,
    fetch: (u, extra = {}) => safeFetch(u, { ...fetchOptions, ...extra }),
    probeTls: opts.probeTls || ((h) => probeTls(h, { allowPrivate: fetchOptions.allowPrivate === true, lookup: opts.lookup })),
    rdap: opts.rdap || ((d) => rdapLookup(d, { fetchImpl: (u, x) => safeFetch(u, { ...fetchOptions, ...x }) })),
    resolver: opts.resolver || dnsResolver,
  };

  // The browser layer runs alongside the checks. Lighthouse also looks at up to two more pages that answered.
  const lhPages = [site.home.url, ...site.pages.filter((p) => p !== site.home && p.status === 200 && !p.error && p.url !== site.home.url).slice(0, 2).map((p) => p.url)];
  const browserRun = opts.browser && !light
    ? Promise.resolve().then(() => opts.browser(site.home.url, { lighthousePages: lhPages })).then((r) => ({ r }), (e) => ({ error: String((e && e.message) || e).slice(0, 160) }))
    : null;

  let done = 0;
  const base = light ? CHECKS.filter(([id]) => LIGHT_CHECKS.includes(id)) : CHECKS;
  const checks = pub ? [...base, ['footprint', footprint]] : base;
  const categories = (await Promise.all(checks.map(async ([id, run]) => {
    let r;
    try { r = await run(ctx); } catch (e) { r = result(id, id, [finding('info', `This check could not run (${String(e.message).slice(0, 80)}).`)], { error: true }); }
    if (r) r.weight = WEIGHT[id];
    progress(`Checked ${r ? r.title : id}`, 0.15 + (0.8 * ++done) / checks.length);
    return r;
  }))).filter(Boolean);
  ctx.prior = (id) => { const c = categories.find((x) => x.id === id); return (c && c.data) || {}; };
  // These two read what the others found, so they run after them.
  if (!light) {
    for (const [id, run] of [['experience', experience], ['opportunities', opportunities]]) {
      let r;
      try { r = run(ctx); } catch (e) { r = result(id, id, [finding('info', `This check could not run (${String(e.message).slice(0, 80)}).`)], { error: true }); }
      if (r) { r.weight = WEIGHT[id]; categories.push(r); }
    }
  }
  // Nearby competitors that publish a website get a light audit while the browser finishes, so the comparison costs little extra time.
  const footprintData = (categories.find((c) => c.id === 'footprint') || {}).data;
  const comparisonRun = !light && pub && opts.competitors !== false && opts.competitors !== 0 && footprintData
    ? Promise.resolve().then(() => benchmark({
      own: { categories }, footprint: footprintData, ownHost: site.host, normalize: normalizeUrl, limit: Number.isFinite(opts.competitors) ? opts.competitors : 3, now, signal: opts.signal,
      probe: opts.probe || (opts.browser && typeof opts.browser.probe === 'function' ? opts.browser.probe : null), ownUrl: site.home && site.home.url ? site.home.url : null,
      lightAudit: opts.competitorAudit || ((u) => runAudit(u, { light: true, now, allowPrivate: opts.allowPrivate, lookup: opts.lookup, resolver: opts.resolver, signal: opts.signal, retryWaitMs: 0 })),
    })).catch(() => null)
    : null;
  let browserNote = null;
  let renderNote = null;
  const screenshots = [];
  const annotations = {};
  if (browserRun) {
    progress('Waiting for the browser checks (screenshots and Lighthouse)', 0.95);
    const b = await browserRun;
    if (b.error || !b.r) browserNote = `The browser checks (screenshots, Lighthouse, colour contrast) were skipped: ${b.error || 'no answer from the browser'}, and the overall score leaves them out.`;
    else {
      ctx.browser = b.r;
      for (const side of ['desktop', 'mobile']) {
        for (const shot of (b.r[side] && b.r[side].shots) || []) {
          let saved = false;
          try { saved = opts.saveAsset ? await opts.saveAsset(shot.name, shot.buffer, 'image/jpeg') : false; } catch { saved = false; }
          if (saved) screenshots.push({ name: shot.name, label: shot.label, width: shot.width, cut: Boolean(shot.cut) });
        }
        // The same first-screen picture with the problems the browser found boxed and numbered (the numbers match the key in the report).
        const fold = ((b.r[side] && b.r[side].shots) || []).find((x) => x.name === `${side}-fold.jpg`);
        if (fold && b.r[side].marks && b.r[side].marks.length && opts.saveAsset) {
          try {
            const a = await annotate(fold.buffer, b.r[side].marks);
            if (a && await opts.saveAsset(`annotated-${side}-fold.jpg`, a.buffer, 'image/jpeg')) {
              screenshots.push({ name: `annotated-${side}-fold.jpg`, label: `${side === 'desktop' ? 'Desktop' : 'Phone'}, first screen, problems numbered`, width: fold.width, cut: false });
              annotations[side] = a.items;
            }
          } catch { /* the plain picture stands */ }
        }
      }
      for (const [id, run] of [['performance', performance], ['visual', visual]]) {
        let r = null;
        try { r = run(ctx); } catch { r = null; }
        if (r) { r.weight = WEIGHT[id]; if (id === 'visual') r.data.screenshots = r.data.screenshots.filter((x) => screenshots.some((y) => y.name === x.name)); categories.push(r); }
      }
      mergeContrast(categories.find((c) => c.id === 'accessibility'), b.r.desktop && b.r.desktop.axe);
      // Refused at both sizes (a 403 or 429 answer, say): nothing was measured, so say so instead of leaving the cards out without a word.
      const refused = b.r.errors && (b.r.errors.desktop || b.r.errors.mobile);
      if (!b.r.desktop && !b.r.mobile && refused) renderNote = `The page could not be opened in the browser (${clip(refused, 110)}), so speed, the screenshots, the look-and-mobile checks and colour contrast were not measured, and the overall score leaves them out.`;
      if (b.r.blocked && b.r.blocked.length) browserNote = `The browser was stopped from loading ${b.r.blocked.length} address${b.r.blocked.length > 1 ? 'es' : ''} that are not public websites.`;
    }
  }
  const ORDER = [...CHECKS.map(([i]) => i), 'experience', 'opportunities', 'performance', 'visual', 'footprint'];
  categories.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

  progress('Comparing with nearby competitors', 0.97);
  const comparison = comparisonRun ? await comparisonRun : null;
  // Every finding says when it was collected and where it was seen: a page address, or a short description for lookups that are not pages (DNS records).
  const collectedAt = new Date(now()).toISOString();
  const sourceOf = (c) => (c.id === 'domain' ? `DNS and registration records for ${site.host}` : c.id === 'footprint' ? 'OpenStreetMap, Wikidata, GLEIF and other public records' : c.id === 'performance' || c.id === 'visual' ? `${site.home.url} (opened in a browser)` : site.home.url);
  // A finding about one page says when that page was fetched; the pages (and robots.txt and the sitemap) each carry their own time. Anything else gets the audit-wide time.
  const fetchedAtOf = new Map();
  const keyOf = (u) => { try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, ''); } catch { return String(u); } };
  for (const p of site.pages) if (p.fetchedAt) fetchedAtOf.set(keyOf(p.url), p.fetchedAt);
  if (site.robots && site.robots.fetchedAt) fetchedAtOf.set(keyOf(site.robots.url), site.robots.fetchedAt);
  if (site.sitemap && site.sitemap.fetchedAt && site.sitemap.url) fetchedAtOf.set(keyOf(site.sitemap.url), site.sitemap.fetchedAt);
  for (const c of categories) for (const fd of c.findings) {
    if (!fd.source) fd.source = sourceOf(c);
    fd.collectedAt = fd.collectedAt || fetchedAtOf.get(keyOf(fd.source)) || collectedAt;
  }

  // A browser was asked for but speed and look were not measured (refused page, browser down, or a category with only info lines such as "Lighthouse could not score the homepage", which has no score): the overall score is then over the other checks only.
  const missing = browserRun ? ['performance', 'visual'].filter((id) => !categories.some((c) => c.id === id && c.score !== null)).map((id) => ({ id, title: id === 'performance' ? 'Speed' : 'Look and mobile' })) : [];
  const scored = categories.filter((c) => c.score !== null);
  const wsum = scored.reduce((n, c) => n + c.weight, 0);
  const overall = wsum ? Math.round(scored.reduce((n, c) => n + c.score * c.weight, 0) / wsum) : null;

  const fixes = [];
  for (const c of categories) for (const fd of c.findings) {
    if (fd.severity !== 'fail' && fd.severity !== 'warn') continue;
    const impact = impactOf(fd.severity, fd.weight, c.weight);
    fixes.push({ category: c.id, categoryTitle: c.title, severity: fd.severity, text: fd.text, fix: fd.fix || null, source: fd.source, collectedAt: fd.collectedAt, impact: impactWord(impact), rank: impact });
  }
  fixes.sort((a, b) => b.rank - a.rank);

  const notes = [ctx.browser
    ? 'The page checks read what the site serves without running its JavaScript; speed, screenshots and colour contrast come from a real browser.'
    : 'This audit reads the public pages the site serves, without running its JavaScript, so sites that draw their content in the browser are only partly visible.'];
  if (browserNote) notes.push(browserNote);
  if (renderNote) notes.push(renderNote);
  if (site.robotsBlocked) notes.push(`${site.robotsBlocked} page${site.robotsBlocked > 1 ? 's were' : ' was'} skipped because the site’s robots.txt asks crawlers to stay out.`);
  if (site.home.truncated) notes.push('The homepage was very large, so only the first part was read.');

  const report = {
    version: REPORT_VERSION,
    url: startUrl, finalUrl: site.home.url, host: site.host,
    business: (categories.find((c) => c.id === 'local') || {}).data || {},
    startedAt: new Date(started).toISOString(), durationMs: now() - started,
    overall, grade: gradeOf(overall),
    partial: missing.length > 0, missing, // true: the score covers only the checks that could be measured, so read the grade as provisional
    categories: categories.map(({ id, title, score, weight, findings, data }) => ({ id, title, score, grade: gradeOf(score), weight, findings, data })),
    priorityFixes: fixes.slice(0, 12).map(({ rank, ...rest }) => rest),
    counts: { fail: fixes.filter((x) => x.severity === 'fail').length, warn: fixes.filter((x) => x.severity === 'warn').length },
    pages: site.pages.map((p) => ({ url: p.url, status: p.status, bytes: p.bytes, ms: p.ms, title: (p.$ && p.$('head > title').first().text().replace(/\s+/g, ' ').trim()) || null, error: p.error || null })),
    palette: ((categories.find((c) => c.id === 'brand') || {}).data || {}).palette || [],
    screenshots,
    annotations,
    notes,
  };
  if (light) { report.light = true; return report; }
  report.input = hint;
  report.comparison = comparison;
  report.profile = buildProfile(report, extractExtras(site), hint);
  report.summary = buildSummary(report);
  report.recommendations = buildRecommendations(report);
  return report;
}
