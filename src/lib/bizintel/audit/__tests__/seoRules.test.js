// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { extractPage } from '../pageExtract.js';
import { auditPageSeo, auditSiteSeo } from '../seoRules.js';
import { BAD, GOOD, DUP_A, DUP_B } from './fixtures.js';

const ids = (list) => list.map((i) => i.id);

describe('page SEO rules', () => {
  it('a well-formed page raises no high or medium page issues', () => {
    const p = extractPage(GOOD, 'https://site.test/');
    const bad = auditPageSeo(p, { isHome: true }).filter((i) => i.severity !== 'low');
    expect(bad).toEqual([]);
    expect(p.ctas.map((c) => c.kind)).toEqual(expect.arrayContaining(['phone', 'booking']));
    expect(p.forms[0]).toMatchObject({ lead: true, hasEmail: true });
    expect(p.schemaTypes).toContain('LocalBusiness');
  });

  it('flags a long title, missing description, missing H1, missing alt, no viewport, heading skip, thin content', () => {
    const p = extractPage(BAD, 'https://site.test/bad');
    const issues = auditPageSeo(p, { isHome: true });
    expect(ids(issues)).toEqual(expect.arrayContaining(['title-long', 'description-missing', 'h1-missing', 'img-alt-missing', 'viewport-missing', 'lang-missing', 'thin-content', 'schema-missing', 'og-missing']));
    const alt = issues.find((i) => i.id === 'img-alt-missing');
    expect(alt.severity).toBe('high');
    expect(alt.evidence[0]).toContain('<img');
    expect(issues.find((i) => i.id === 'title-long').evidence[0]).toContain('Very long page title');
  });

  it('flags multiple H1s, short titles, noindex and an off-site canonical', () => {
    const html = '<html lang="en"><head><title>Hi</title><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://other.test/x"><meta name="viewport" content="width=device-width,user-scalable=no"></head><body><h1>A</h1><h1>B</h1><h3>c</h3></body></html>';
    const issues = auditPageSeo(extractPage(html, 'https://site.test/p'));
    expect(ids(issues)).toEqual(expect.arrayContaining(['title-short', 'h1-multiple', 'noindex', 'canonical-offsite', 'viewport-zoom', 'heading-skip']));
  });

  it('finds duplicate titles and descriptions across pages, orphans and robots/sitemap problems', () => {
    const a = extractPage(DUP_A, 'https://site.test/'); const b = extractPage(DUP_B, 'https://site.test/b');
    const c = extractPage('<html><head><title>Orphan</title></head><body><h1>x</h1></body></html>', 'https://site.test/orphan');
    const out = auditSiteSeo([a, b, c], { robots: { status: 'disallow-all', sitemaps: [] }, sitemap: { found: false, tried: ['https://site.test/sitemap.xml'] }, startUrl: 'http://site.test/' });
    expect(ids(out)).toEqual(expect.arrayContaining(['duplicate-title', 'duplicate-description', 'orphan-page', 'robots-disallow-all', 'sitemap-missing', 'not-https']));
    expect(out.find((i) => i.id === 'duplicate-title').evidence).toContain('https://site.test/b');
    expect(out.find((i) => i.id === 'orphan-page').url).toBe('https://site.test/orphan');
  });
});
