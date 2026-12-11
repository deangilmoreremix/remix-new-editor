import { describe, it, expect } from 'vitest';
import { LEGAL_PAGES, LEGAL_CONTACT } from '../data/legalPages.js';
import { renderLegalHtml, legalHead } from '../components/guides/renderGuide.js';

describe('legal pages', () => {
  it('has privacy and terms with unique section ids', () => {
    expect(Object.keys(LEGAL_PAGES).sort()).toEqual(['privacy', 'terms']);
    for (const p of Object.values(LEGAL_PAGES)) {
      const ids = p.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(p.title).toBeTruthy();
      expect(p.description.length).toBeGreaterThan(50);
    }
  });

  it('privacy names the main providers and the contact', () => {
    const html = renderLegalHtml(LEGAL_PAGES.privacy);
    for (const name of ['Clerk', 'Stripe', 'Supabase', 'Netlify', 'MuAPI', 'OpenAI', 'Resend']) expect(html).toContain(name);
    expect(html).toContain(LEGAL_CONTACT);
  });

  it('terms state the refund window, lifetime meaning and Hong Kong law', () => {
    const html = renderLegalHtml(LEGAL_PAGES.terms);
    expect(html).toMatch(/7 days/);
    expect(html).toMatch(/10 days/);
    expect(html).toMatch(/life of the Service/);
    expect(html).toMatch(/laws of Hong Kong/);
  });

  it('renders one h1, a contents list and escapes text', () => {
    const html = renderLegalHtml({ ...LEGAL_PAGES.terms, intro: '<script>x</script>' });
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain('sg-legal-toc');
    expect(html).not.toContain('<script>x</script>');
  });

  it('head has an absolute trailing-slash canonical and WebPage JSON-LD', () => {
    const h = legalHead(LEGAL_PAGES.privacy, 'https://smartvid.app');
    expect(h.canonical).toBe('https://smartvid.app/privacy/');
    expect(h.jsonLd.map((j) => j['@type'])).toEqual(['WebPage', 'BreadcrumbList']);
  });
});
