// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { crawlSite } from '../crawler.js';
import { parseRobotsTxt } from '../robots.js';
import { runSiteAudit } from '../runAudit.js';
import { BAD, DUP_A, DUP_B, GOOD, LOGIN, memoryFetcher } from './fixtures.js';

const SITE = {
  '/': { html: GOOD.replace('</main>', '<a href="/services">S</a><a href="/gone">gone</a><a href="/secret/x">s</a><a href="https://ext.test/ok">e</a><a href="https://ext.test/dead">d</a></main>') },
  '/services': { html: BAD }, '/contact': { html: DUP_A }, '/secret/x': { html: DUP_B },
  '/robots.txt': { html: 'User-agent: *\nDisallow: /secret/\nSitemap: https://site.test/sitemap.xml', type: 'text/plain' },
  '/sitemap.xml': { html: '<urlset><url><loc>https://site.test/contact</loc></url></urlset>', type: 'application/xml' },
  'https://ext.test/ok': { status: 200, html: 'ok' }, 'https://calendly.com/smith/estimate': { status: 200, html: 'ok' }, 'https://ext.test/dead': { status: 404, html: '' },
};

describe('robots parser', () => {
  it('longest match wins; Allow can override a broader Disallow; wildcards work', () => {
    const r = parseRobotsTxt('User-agent: *\nDisallow: /a/\nAllow: /a/public\nDisallow: /*.pdf$\nCrawl-delay: 2');
    expect(r.isAllowed('/a/x')).toBe(false); expect(r.isAllowed('/a/public/p')).toBe(true); expect(r.isAllowed('/f.pdf')).toBe(false); expect(r.isAllowed('/f.pdf?x')).toBe(true); expect(r.crawlDelaySec).toBe(2);
  });
  it('detects disallow-all and prefers a group for our own bot token', () => {
    expect(parseRobotsTxt('User-agent: *\nDisallow: /').status).toBe('disallow-all');
    expect(parseRobotsTxt('User-agent: *\nDisallow: /\nUser-agent: SmartVideoSiteAuditBot\nAllow: /').status).not.toBe('disallow-all');
  });
});

describe('crawlSite', () => {
  it('crawls within robots, finds broken links (HEAD) and reads the sitemap', async () => {
    const m = memoryFetcher(SITE);
    const c = await crawlSite({ startUrl: 'https://site.test/', fetcher: m.fetcher, maxPages: 6 });
    expect(c.ok).toBe(true);
    expect(c.pages.map((p) => new URL(p.url).pathname).sort()).toEqual(['/', '/contact', '/services']);
    expect(c.skippedByRobots).toContain('https://site.test/secret/x');
    expect(m.calls.some((x) => x.url.includes('/secret/') && x.method === 'GET')).toBe(false);
    const broken = c.linkCheck.broken.map((b) => b.url);
    expect(broken).toEqual(expect.arrayContaining(['https://site.test/gone', 'https://ext.test/dead']));
    expect(broken).not.toContain('https://ext.test/ok');
    expect(c.linkCheck.skipped.find((l) => l.url.includes('/secret/'))?.reason).toBe('robots.txt');
    expect(c.sitemap).toMatchObject({ found: true, urls: 1 });
    expect(c.robots.status).toBe('rules');
    expect(m.calls.filter((x) => x.method === 'HEAD').length).toBeGreaterThan(0);
  });

  it('caps pages and link checks and flags truncation; link concurrency never exceeds 5', async () => {
    const many = { '/': { html: `<html><head><title>x</title></head><body>${Array.from({ length: 80 }, (_, i) => `<a href="/p${i}">p${i}</a>`).join('')}</body></html>` } };
    for (let i = 0; i < 80; i += 1) many[`/p${i}`] = { html: `<html><head><title>P${i}</title></head><body><a href="/q${i}">q</a></body></html>` };
    const m = memoryFetcher(many);
    const c = await crawlSite({ startUrl: 'https://site.test/', fetcher: m.fetcher, maxPages: 4, maxLinkChecks: 50 });
    expect(c.pages.length).toBe(4);
    expect(c.truncated).toBe(true);
    expect(c.linkCheck.checked).toBeLessThanOrEqual(50);
    expect(m.maxInflight).toBeLessThanOrEqual(5);
  });

  it('returns a partial, truncated result when the time budget runs out', async () => {
    let t = 0; const now = () => t;
    const site = { '/': { html: '<html><head><title>x</title></head><body><a href="/a">a</a><a href="/b">b</a></body></html>' }, '/a': { html: '<html></html>' }, '/b': { html: '<html></html>' } };
    const m = memoryFetcher(site);
    const slow = async (u, o) => { t += 3000; return m.fetcher(u, o); };
    const c = await crawlSite({ startUrl: 'https://site.test/', fetcher: slow, maxPages: 8, budgetMs: 8000, now });
    expect(c.ok).toBe(true); expect(c.truncated).toBe(true); expect(c.truncatedReason).toMatch(/time budget/);
  });

  it('treats a login wall as CONTENT_RESTRICTED and a refused address as blocked', async () => {
    const wall = memoryFetcher({ '/': { html: LOGIN } });
    expect((await runSiteAudit({ url: 'https://site.test/', fetcher: wall.fetcher })).code).toBe('CONTENT_RESTRICTED');
    const forbidden = memoryFetcher({ '/': { status: 403, html: 'no' } });
    expect((await runSiteAudit({ url: 'https://site.test/', fetcher: forbidden.fetcher })).code).toBe('CONTENT_RESTRICTED');
    const refused = await runSiteAudit({ url: 'https://169.254.169.254/', fetcher: async (url) => ({ ok: false, status: 0, url, error: 'blocked' }) });
    expect(refused).toMatchObject({ ok: false, code: 'ADDRESS_NOT_ALLOWED' });
  });

  it('runSiteAudit builds a prioritised report with evidence, CSV and Markdown', async () => {
    const r = (await runSiteAudit({ url: 'https://site.test/', fetcher: memoryFetcher(SITE).fetcher, maxPages: 6 })).report;
    expect(r.summary.total).toBe(r.checklist.length);
    const sev = r.checklist.map((i) => ({ high: 0, medium: 1, low: 2 })[i.severity]);
    expect([...sev].sort()).toEqual(sev);
    expect(r.checklist.some((i) => i.id === 'broken-link')).toBe(true);
    expect(r.speedPlan.label).toMatch(/not measured/i);
    expect(r.keywords.limitation).toMatch(/cannot provide Google search volumes or ranking history/);
    expect(r.accessibility.items.length).toBeGreaterThan(0);
    expect(r.disclaimers.join(' ')).toMatch(/not evidence that the site is losing/);
  });
});
