// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { analyzeKeywords, contentTokens, ngrams, nounPhrases, suggestInternalLinks, tfidf, tokenize } from '../keywords.js';

const page = (url, title, text, extra = {}) => ({ url, title, h1: [title], headings: [], text, internalLinks: [], navLabels: [], ...extra });
const PAGES = [
  page('https://a.test/', 'Austin Roof Repair', 'We do roof repair and emergency roof repair in Austin. Our roofers fix leaking roofs. Roof repair is our main service.', { internalLinks: ['https://a.test/about'] }),
  page('https://a.test/about', 'About Smith', 'Family roofers. Roof repair experts in Austin Texas. Gutter cleaning too. Gutter cleaning and gutter installation. Gutter cleaning prices vary.'),
];

describe('keyword analysis (in-house)', () => {
  it('tokenizes, drops stopwords and short words', () => {
    expect(tokenize("The roofer's 2 trucks")).toEqual(['the', 'roofer', 'trucks']);
    expect(contentTokens('The roof and the gutter are here')).toEqual(['roof', 'gutter']);
  });
  it('builds n-grams that never start or end on a stopword', () => {
    const g = ngrams('roof repair in austin and gutter cleaning', 2);
    expect(g).toContain('roof repair'); expect(g).toContain('gutter cleaning'); expect(g).not.toContain('repair in'); expect(g).not.toContain('and gutter');
  });
  it('TF-IDF ranks a term that is concentrated on one page above a term spread evenly', () => {
    const t = tfidf([{ url: 'a', text: 'roof roof roof gutter' }, { url: 'b', text: 'gutter gutter gutter gutter roof' }, { url: 'c', text: 'paint paint paint roof' }]);
    const score = Object.fromEntries(t.map((x) => [x.term, x.score]));
    expect(score.paint).toBeGreaterThan(score.roof);
    expect(t.find((x) => x.term === 'paint').pages).toEqual(['c']);
  });
  it('extracts noun phrases with compromise', () => {
    const p = nounPhrases('We offer emergency roof repair. Emergency roof repair is available. Our gutter cleaning service is popular.').map((x) => x.phrase);
    expect(p.some((x) => x.includes('roof repair'))).toBe(true);
  });
  it('labels the output, states the limitation and suggests a missing page for a repeated topic', () => {
    const r = analyzeKeywords(PAGES);
    expect(r.label).toBe('Terms found on your pages and suggested topics');
    expect(r.limitation).toContain('cannot provide Google search volumes or ranking history');
    expect(r.topTerms.map((t) => t.term)).toEqual(expect.arrayContaining(['roof', 'gutter']));
    expect(r.missingServicePages.some((m) => /gutter cleaning/.test(m.term))).toBe(true);
    expect(r.missingStandardPages.map((m) => m.slug)).toEqual(expect.arrayContaining(['pricing', 'faq', 'contact']));
    expect(JSON.stringify(r)).not.toMatch(/search volume of|monthly searches|rank(s|ed)? #/i);
  });
  it('suggests internal links for weakly linked and mentioned-but-unlinked pages', () => {
    const pages = [page('https://a.test/', 'Home', 'We do gutter cleaning near you and emergency roof repair.', { internalLinks: [] }), page('https://a.test/gutter', 'Gutter Cleaning', 'x'), page('https://a.test/roof', 'Emergency Roof Repair', 'y', { internalLinks: ['https://a.test/'] })];
    const s = suggestInternalLinks(pages);
    expect(s.some((x) => x.kind === 'weakly-linked' && x.to === 'https://a.test/gutter')).toBe(true);
    expect(s.some((x) => x.kind === 'mentioned-not-linked' && x.anchor === 'gutter cleaning')).toBe(true);
  });
});
