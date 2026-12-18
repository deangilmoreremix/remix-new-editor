import { describe, expect, it } from 'vitest';
import { EMAIL_TEMPLATES, contactTokenValues, fillTokens, htmlToText, mailMergeCsvFor, normalizeBrand, renderEmail, sanitizeEmailHtml, stepToMjml } from '../emailTemplates';

const brand = { businessName: 'Acme Co', primary: '#112233', logoUrl: 'https://cdn.example.com/logo.png' };
const evil = '<script>alert(1)</script><img src=x onerror=alert(2)>';

describe('template library', () => {
  it('has the nine requested templates with the right sequence lengths', () => {
    expect(EMAIL_TEMPLATES.map((t) => t.id)).toEqual(['business-intro', 'sales-outreach', 'follow-up-sequence', 'video-outreach', 'promo-newsletter', 'customer-reactivation', 'lead-nurturing', 'appointment-booking', 'proposal-follow-up']);
    expect(EMAIL_TEMPLATES.find((t) => t.id === 'follow-up-sequence')!.steps.length).toBeGreaterThanOrEqual(3);
    expect(EMAIL_TEMPLATES.find((t) => t.id === 'follow-up-sequence')!.steps.length).toBeLessThanOrEqual(5);
    expect(EMAIL_TEMPLATES.find((t) => t.id === 'lead-nurturing')!.steps.length).toBe(5);
  });
  it('compiles every step of every template to responsive HTML with brand colour and logo', async () => {
    for (const t of EMAIL_TEMPLATES) {
      for (const s of t.steps) {
        const r = await renderEmail(s, brand, { values: contactTokenValues({ firstName: 'Ann', company: 'Globex' }), link: 'https://go.example.com/p/1', thumbnailUrl: 'https://cdn.example.com/t.gif' });
        expect(r.html).toMatch(/<html/i);
        expect(r.html).toContain('@media');
        expect(r.html).toContain('#112233');
        expect(r.html).toContain('https://cdn.example.com/logo.png');
        expect(r.subject).not.toMatch(/\{\{/);
        expect(r.html).not.toMatch(/\{\{/);
        expect(r.text.length).toBeGreaterThan(20);
      }
    }
  });
});

describe('merge tokens', () => {
  it('fills from the contact, then the fallback, and drops unknown tokens', () => {
    expect(fillTokens('Hi {{firstname}} at {{Company}} {{nope}}', { firstname: 'Ann', company: '' }, { company: 'your business' })).toBe('Hi Ann at your business');
    expect(fillTokens('Hi {{firstname}},\n\nBye', {}, { firstname: 'there' })).toBe('Hi there,\n\nBye');
  });
  it('puts the contact values in the rendered subject and body', async () => {
    const step = EMAIL_TEMPLATES[0].steps[0];
    const r = await renderEmail(step, brand, { values: contactTokenValues({ firstName: 'Ann', company: 'Globex' }), link: 'https://go.example.com/p/1' });
    expect(r.subject).toBe('Hello Ann, an idea for Globex');
    expect(r.html).toContain('Hello Ann');
    expect(r.html).toContain('href="https://go.example.com/p/1"');
    const fb = await renderEmail(step, brand, { link: 'https://go.example.com/p/1' });
    expect(fb.subject).toBe('Hello there, an idea for your business');
  });
  it('uses the thumbnail for the video template and warns when it is missing', async () => {
    const video = EMAIL_TEMPLATES.find((t) => t.id === 'video-outreach')!.steps[0];
    const ok = await renderEmail(video, brand, { link: 'https://go.example.com/p/1', thumbnailUrl: 'https://cdn.example.com/t.gif' });
    expect(ok.html).toContain('https://cdn.example.com/t.gif');
    const none = await renderEmail(video, brand, { link: 'https://go.example.com/p/1' });
    expect(none.warnings.join(' ')).toMatch(/thumbnail/);
  });
});

describe('sanitisation', () => {
  it('escapes hostile merge values and drops script and event handlers', async () => {
    const r = await renderEmail(EMAIL_TEMPLATES[0].steps[0], brand, { values: contactTokenValues({ firstName: evil, company: '"><svg onload=alert(3)>' }), link: 'https://go.example.com/p/1' });
    expect(r.html).not.toMatch(/<script/i);
    expect(r.html).not.toMatch(/<[^>]*\son(error|load)\s*=/i);
    expect(r.html).not.toMatch(/<svg/i);
    expect(r.html).not.toMatch(/<img[^>]*src="x"/i);
    expect(r.html).toContain('&lt;script&gt;');
  });
  it('ignores unsafe link, logo and colour inputs', async () => {
    const r = await renderEmail(EMAIL_TEMPLATES[0].steps[0], { businessName: 'x', primary: 'red;}</style><script>alert(1)</script>', logoUrl: 'javascript:alert(1)' }, { link: 'javascript:alert(1)' });
    expect(r.html).not.toMatch(/javascript:/i);
    expect(r.html).not.toMatch(/<script/i);
    expect(r.warnings.join(' ')).toMatch(/No link/);
    expect(normalizeBrand({ primary: 'red' }).primary).toBe('#4f46e5');
    expect(normalizeBrand({ logoUrl: 'http://insecure.example/logo.png' }).logoUrl).toBe('');
  });
  it('the sanitiser alone strips script, onerror and javascript: URLs from raw HTML', async () => {
    const out = await sanitizeEmailHtml(`<html><head><style>p{color:red}</style></head><body><p onclick="x()">a</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">b</a><iframe src="https://e.com"></iframe></body></html>`);
    expect(out).not.toMatch(/<script|onerror|onclick|javascript:|<iframe/i);
    expect(out).toContain('<style');
    expect(out).toContain('>a</p>');
  });
  it('stepToMjml escapes everything it is given', () => {
    const m = stepToMjml({ heading: '<b>x</b>', preheader: '"', paragraphs: ['<i>'], bullets: ['<u>'], cta: { label: '<a>', url: '' }, video: false, signoff: '&' }, normalizeBrand({}), { link: 'https://a.com/?a=1&b="2"', thumbnailUrl: '' });
    expect(m).not.toContain('<b>x</b>');
    expect(m).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(m).toContain('&quot;2&quot;');
  });
});

describe('outputs', () => {
  it('builds a mail-merge CSV, one row per contact and step, with formula guarding', async () => {
    const tpl = EMAIL_TEMPLATES.find((t) => t.id === 'follow-up-sequence')!;
    const csv = await mailMergeCsvFor(tpl, brand, [{ email: 'a@x.com', firstName: '=HYPERLINK("x")', company: 'Globex', link: 'https://go.example.com/p/1' }, { email: 'b@x.com', firstName: 'Bo', link: 'https://go.example.com/p/2' }]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('Email,First Name,Last Name,Company,Step,Send After Days,Subject,Body,HTML,Link,Thumbnail');
    expect(csv).toContain("'=HYPERLINK");
    expect(csv.match(/\r\n"?a@x\.com|^a@x\.com/gm)!.length + 0).toBeGreaterThan(0);
    expect(csv.split('a@x.com,').length - 1).toBe(tpl.steps.length);
  });
  it('htmlToText keeps link targets and drops styles', () => {
    expect(htmlToText('<style>a{}</style><p>Hi <a href="https://a.com">there</a></p>')).toBe('Hi there (https://a.com)');
  });
});
