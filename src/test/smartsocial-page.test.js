import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { renderSmartSocialHtml, smartsocialHead, SMARTSOCIAL_SCREENS, SMARTSOCIAL_FEATURES, SMARTSOCIAL_NAME, SMARTSOCIAL_OPEN_URL, SMARTSOCIAL_ICONS, SMARTSOCIAL_MARK, SMARTSOCIAL_LOGO, SMARTSOCIAL_DEMO_URL } from '../components/guides/renderSmartSocial.js';
import { SMARTSOCIAL_HOST } from '../components/guides/renderSmartSocial.js';
import { NAV_GROUPS } from '../lib/studioRoutes.js';
import { mountSmartSocialPage } from '../components/guides/mountSmartSocialPage.js';

describe('SmartSocial public page', () => {
  const html = renderSmartSocialHtml();
  it('is branded SmartSocial and only mentions Postmill in the licence attribution', () => {
    expect(html).toContain(SMARTSOCIAL_NAME);
    const withoutFooter = html.replace(/<footer[\s\S]*<\/footer>/, '');
    expect(/postmill/i.test(withoutFooter)).toBe(false);
    expect(html).toMatch(/AGPL-3\.0/);
    expect(html).toContain('github.com/postmill-ai/postmill-app');
  });
  it('makes no automatic-posting promise and states approval and own-key rules', () => {
    expect(html).toMatch(/nothing is posted automatically/i);
    expect(html).toMatch(/explicitly approve/i);
    expect(html).toMatch(/your own key/i);
  });
  it('every screenshot it links exists, and the open button goes to the app route', () => {
    for (const s of SMARTSOCIAL_SCREENS) expect(fs.existsSync(path.join(process.cwd(), 'public', 'social-preview', `${s.id}.webp`))).toBe(true);
    expect(html).toContain(`href="${SMARTSOCIAL_OPEN_URL}"`);
    expect(SMARTSOCIAL_FEATURES.length).toBeGreaterThanOrEqual(6);
  });
  it('has no testimonials, prices or customer-count claims', () => {
    expect(html).not.toMatch(/\$\s?\d|per month|testimonial|trusted by|\d+\s*\+?\s*(customers|users|channels)/i);
  });
  it('the supplied icon files exist and the page uses them as its favicon', () => {
    for (const i of SMARTSOCIAL_ICONS) expect(fs.existsSync(path.join(process.cwd(), 'public', i.href))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'public', SMARTSOCIAL_MARK))).toBe(true);
    const app = document.createElement('div');
    document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/favicon.ico" />');
    mountSmartSocialPage(app);
    const hrefs = [...document.head.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')].map((l) => l.getAttribute('href'));
    expect(hrefs).not.toContain('/favicon.ico');
    expect(hrefs).toContain('/smartsocial/icon-192.png');
  });
  it('the header uses the supplied logo file, which exists and is a transparent PNG', () => {
    expect(SMARTSOCIAL_LOGO).toBe('/smartsocial/logo.png');
    const file = path.join(process.cwd(), 'public', SMARTSOCIAL_LOGO);
    expect(fs.existsSync(file)).toBe(true);
    const buf = fs.readFileSync(file);
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    expect(buf[25]).toBe(6); // PNG colour type 6 = RGBA
    expect(html).toContain('src="/smartsocial/logo.png"');
    expect(fs.existsSync(path.join(process.cwd(), 'public/smartsocial/logo-light.png'))).toBe(true);
  });
  it('links to the public demo page, which needs no sign-in', () => {
    expect(SMARTSOCIAL_DEMO_URL).toBe('/#/smartsocial-demo');
    expect(html).toContain(`href="${SMARTSOCIAL_DEMO_URL}">Try the demo`);
  });
  it('head has a canonical URL for the origin', () => {
    expect(smartsocialHead('https://smartvid.app/').canonical).toBe('https://smartvid.app/smartsocial/');
  });
  it('mounts into the app container and sets the title', () => {
    const app = document.createElement('div');
    mountSmartSocialPage(app);
    expect(app.querySelector('[data-smartsocial]')).not.toBeNull();
    expect(document.title).toMatch(/SmartSocial/);
  });
  it('carries this app\'s own branding: SmartVideo AI, a way back, and its own Terms, Privacy and support links', () => {
    expect(SMARTSOCIAL_HOST.name).toBe('SmartVideo AI');
    expect(html).toContain('Back to SmartVideo AI');
    expect(html).toContain('part of SmartVideo AI');
    expect(html).toContain('<a href="/terms">Terms</a>');
    expect(html).toContain('<a href="/privacy">Privacy</a>');
    expect(html).toContain('<a href="mailto:support@smartvid.app">Support</a>');
    expect(smartsocialHead('https://smartvid.app').title).toMatch(/\| SmartVideo AI$/);
    expect(html).not.toMatch(/GO AI/);
  });
  it('SmartSocial is in the side menu, Marketing & Outreach group', () => {
    const marketing = NAV_GROUPS.find((g) => g.title === 'Marketing & Outreach');
    expect(marketing.items.map((i) => i.id)).toContain('social');
    expect(NAV_GROUPS.find((g) => g.title === 'Utilities').items.map((i) => i.id)).not.toContain('social');
  });
});
