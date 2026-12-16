// The free site audit: crawl a public website, run every check, blend the scores and rank the fixes. No API keys anywhere.
import { accessibility } from './checks/accessibility.mjs';
import { brand } from './checks/brand.mjs';
import { content } from './checks/content.mjs';
import { conversion } from './checks/conversion.mjs';
import { domain } from './checks/domain.mjs';
import { links } from './checks/links.mjs';
import { local } from './checks/local.mjs';
import { security } from './checks/security.mjs';
import { seo } from './checks/seo.mjs';
import { social } from './checks/social.mjs';
import { crawl } from './crawl.mjs';
import { dnsResolver, probeTls, rdapLookup } from './probes.mjs';
import { FetchError, safeFetch } from './safeFetch.mjs';
import { finding, result } from './util.mjs';

export const REPORT_VERSION = 1;

// How much each category counts towards the overall score.
const WEIGHT = { seo: 20, security: 14, accessibility: 14, conversion: 16, content: 10, links: 8, domain: 6, social: 6, brand: 3, local: 3 };
const IMPACT_WORD = (n) => (n >= 6 ? 'high' : n >= 3 ? 'medium' : 'low');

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

export const gradeOf = (n) => (n === null ? '–' : n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F');

const CHECKS = [
  ['seo', seo], ['social', social], ['security', security], ['domain', domain], ['links', links],
  ['accessibility', accessibility], ['conversion', conversion], ['content', content], ['brand', brand], ['local', local],
];

/**
 * Audits one website. Options (all optional): maxPages, onProgress(stage, fraction), now, allowPrivate and lookup (tests only), and replacements
 * for the network probes: probeTls, rdap, resolver.
 */
export async function runAudit(input, opts = {}) {
  const now = opts.now || Date.now;
  const started = now();
  const progress = opts.onProgress || (() => {});
  const startUrl = normalizeUrl(input);
  const fetchOptions = { allowPrivate: opts.allowPrivate || false, lookup: opts.lookup };

  progress('Fetching the homepage and key pages', 0.08);
  const site = await crawl(startUrl, { maxPages: opts.maxPages || 8, fetchOptions });

  const ctx = {
    ...site, startUrl, now,
    linkLimit: opts.linkLimit,
    fetch: (u, extra = {}) => safeFetch(u, { ...fetchOptions, ...extra }),
    probeTls: opts.probeTls || ((h) => probeTls(h, { allowPrivate: fetchOptions.allowPrivate === true, lookup: opts.lookup })),
    rdap: opts.rdap || ((d) => rdapLookup(d, { fetchImpl: (u, x) => safeFetch(u, { ...fetchOptions, ...x }) })),
    resolver: opts.resolver || dnsResolver,
  };

  let done = 0;
  const categories = await Promise.all(CHECKS.map(async ([id, run]) => {
    let r;
    try { r = await run(ctx); } catch (e) { r = result(id, id, [finding('info', `This check could not run (${String(e.message).slice(0, 80)}).`)], { error: true }); }
    r.weight = WEIGHT[id];
    progress(`Checked ${r.title}`, 0.15 + (0.8 * ++done) / CHECKS.length);
    return r;
  }));
  categories.sort((a, b) => CHECKS.findIndex(([i]) => i === a.id) - CHECKS.findIndex(([i]) => i === b.id));

  const scored = categories.filter((c) => c.score !== null);
  const wsum = scored.reduce((n, c) => n + c.weight, 0);
  const overall = wsum ? Math.round(scored.reduce((n, c) => n + c.score * c.weight, 0) / wsum) : null;

  const fixes = [];
  for (const c of categories) for (const fd of c.findings) {
    if (fd.severity !== 'fail' && fd.severity !== 'warn') continue;
    const impact = (fd.severity === 'fail' ? 2 : 1) * fd.weight * (c.weight / 10);
    fixes.push({ category: c.id, categoryTitle: c.title, severity: fd.severity, text: fd.text, fix: fd.fix || null, impact: IMPACT_WORD(impact), rank: impact });
  }
  fixes.sort((a, b) => b.rank - a.rank);

  const notes = ['This audit reads the public pages the site serves, without running its JavaScript, so sites that draw their content in the browser are only partly visible.'];
  if (site.robotsBlocked) notes.push(`${site.robotsBlocked} page${site.robotsBlocked > 1 ? 's were' : ' was'} skipped because the site’s robots.txt asks crawlers to stay out.`);
  if (site.home.truncated) notes.push('The homepage was very large, so only the first part was read.');

  return {
    version: REPORT_VERSION,
    url: startUrl, finalUrl: site.home.url, host: site.host,
    business: (categories.find((c) => c.id === 'local') || {}).data || {},
    startedAt: new Date(started).toISOString(), durationMs: now() - started,
    overall, grade: gradeOf(overall),
    categories: categories.map(({ id, title, score, weight, findings, data }) => ({ id, title, score, grade: gradeOf(score), weight, findings, data })),
    priorityFixes: fixes.slice(0, 12).map(({ rank, ...rest }) => rest),
    counts: { fail: fixes.filter((x) => x.severity === 'fail').length, warn: fixes.filter((x) => x.severity === 'warn').length },
    pages: site.pages.map((p) => ({ url: p.url, status: p.status, bytes: p.bytes, ms: p.ms, title: (p.$ && p.$('head > title').first().text().replace(/\s+/g, ' ').trim()) || null, error: p.error || null })),
    palette: ((categories.find((c) => c.id === 'brand') || {}).data || {}).palette || [],
    notes,
  };
}
