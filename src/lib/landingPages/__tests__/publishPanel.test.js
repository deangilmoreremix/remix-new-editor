// Search and sharing box (VP-106/107/108/111/114) and the edge function's link-preview facts.
import { describe, it, expect } from 'vitest';
import QR from 'qrcode';
import { publishPanel, withPublishField, sharingPictures, previewMeta, OFFERED_VISIBILITY } from '../../../components/landingPages/publishPanel.js';
import { previewFacts } from '../../../../netlify/edge-functions/page-meta.js';
import { sanitizeConfig } from '../templates.js';

const mk = (over = {}) => ({ id: 'abcd1234efgh', title: 'Winter menu', published: true, poster_url: 'https://cdn.example.com/p.jpg', ...over, config: { subhead: 'Ring 555 123 4567 or mail me@x.com', ...(over.config || {}) } });

describe('publish settings', () => {
  it('stores each field bounded; private only when the database can hide it', () => {
    const c = withPublishField({}, 'seoTitle', 'x'.repeat(200));
    expect(c.publish.seoTitle.length).toBe(70);
    expect(withPublishField(c, 'visibility', 'unlisted').publish.visibility).toBe('unlisted');
    expect(withPublishField(c, 'visibility', 'private').publish.visibility).toBe('public');
    expect(withPublishField(c, 'ogImage', 'http://x.test/a.png').publish.ogImage).toBe('');
    expect(withPublishField(c, 'visibility', 'private', { allowPrivate: true }).publish.visibility).toBe('private');
    expect(withPublishField(c, 'slug', 'my-page').publish.slug).toBe('my-page');
    expect(OFFERED_VISIBILITY).toEqual(['public', 'unlisted']);
  });
  it('survives the page save round trip', () => {
    const saved = sanitizeConfig(withPublishField(withPublishField({}, 'metaDescription', 'A short summary'), 'visibility', 'unlisted'));
    expect(saved.publish.metaDescription).toBe('A short summary');
    expect(saved.publish.visibility).toBe('unlisted');
  });
  it('previews the search and social text the way the public page builds it, without email or phone', () => {
    const m = previewMeta(mk());
    expect(m.title).toBe('Winter menu');
    expect(m.description).not.toMatch(/@|555/);
    expect(previewMeta(mk({ config: { publish: { seoTitle: 'Menu | Luna', visibility: 'unlisted' } } })).robots.index).toBe(false);
  });
});

describe('edge function link preview facts', () => {
  it('uses the owner settings, falls back to title and sub-headline, and hides contact details', () => {
    const f = previewFacts(mk({ config: { publish: { seoTitle: 'Menu | Luna', metaDescription: 'Winter dishes', ogTitle: 'Social title', ogImage: 'https://cdn.example.com/og.png', visibility: 'public' } } }));
    expect(f).toMatchObject({ title: 'Menu | Luna', description: 'Winter dishes', ogTitle: 'Social title', ogDescription: 'Winter dishes', image: 'https://cdn.example.com/og.png', noindex: false });
    const g = previewFacts(mk());
    expect(g.title).toBe('Winter menu'); expect(g.description).not.toMatch(/@|555/); expect(g.image).toBe('https://cdn.example.com/p.jpg');
  });
  it('asks search engines to skip unlisted pages and every personal link; ignores a non-https picture', () => {
    expect(previewFacts(mk({ config: { publish: { visibility: 'unlisted' } } })).noindex).toBe(true);
    expect(previewFacts(mk(), { personal: true }).noindex).toBe(true);
    expect(previewFacts(mk({ poster_url: 'http://insecure.test/p.jpg' })).image).toBe('');
    expect(previewFacts(mk({ config: { publish: { ogImage: 'javascript:alert(1)' } } })).image).toBe('https://cdn.example.com/p.jpg');
  });
});

describe('branded sharing pictures', () => {
  it('builds a card and QR for a published https page, nothing for a draft', async () => {
    const url = 'https://smartvid.app/p/abcd1234efgh';
    const qr = await QR.toString(url, { type: 'svg', margin: 1 });
    const out = sharingPictures(mk({ config: { editor: { root: { props: { accent: '#b02a37' } } }, brandKit: { name: 'Luna <b>' } } }), url, qr);
    expect(out.card).toContain('width="1200" height="630"'); expect(out.card).toContain('#b02a37'); expect(out.card).toContain('Luna &lt;b&gt;'); expect(out.card).not.toContain('<b>');
    expect(out.qr).toContain('stroke="#b02a37"');
    expect(sharingPictures(mk(), '', '').card).toBe('');
    expect(sharingPictures(mk(), 'http://insecure.test/p/x', qr).card).toBe('');
  });
});

describe('panel DOM', () => {
  const setup = (page) => {
    let current = page; const changes = [];
    const node = publishPanel({ getPage: () => current, onChange: (c) => { current = { ...current, config: c }; changes.push(c); }, getTitle: () => current.title, pageUrl: (id) => `https://smartvid.app/p/${id}`, makeQr: (u) => QR.toString(u, { type: 'svg', margin: 1 }) });
    document.body.append(node);
    return { node, changes, get: () => current };
  };
  it('writes typed values into config.publish, shows the preview and offers only public / unlisted', async () => {
    const t = setup(mk());
    const seo = t.node.querySelector('[data-publish-field="seoTitle"]');
    seo.value = 'Luna winter menu'; seo.dispatchEvent(new Event('input', { bubbles: true }));
    expect(t.get().config.publish.seoTitle).toBe('Luna winter menu');
    expect(t.node.querySelector('[data-meta-title]').textContent).toBe('Luna winter menu');
    const vis = t.node.querySelector('[data-publish-field="visibility"]');
    expect([...vis.options].map((o) => o.value)).toEqual(['public', 'unlisted']);
    vis.value = 'unlisted'; vis.dispatchEvent(new Event('change', { bubbles: true }));
    expect(t.get().config.publish.visibility).toBe('unlisted');
    expect(t.node.textContent).toMatch(/asked to skip this page/);
    const og = t.node.querySelector('[data-publish-field="ogImage"]');
    og.value = 'http://nope.test/a.png'; og.dispatchEvent(new Event('change', { bubbles: true }));
    expect(t.node.querySelector('[role="alert"]').textContent).toMatch(/https/);
    expect(t.get().config.publish.ogImage).toBe('');
    await new Promise((r) => setTimeout(r, 20));
    expect(t.node.querySelector('[data-share-assets] svg')).toBeTruthy();
    t.node.remove();
  });
  it('says to publish first for a draft and disables the downloads', async () => {
    const t = setup(mk({ published: false }));
    await new Promise((r) => setTimeout(r, 20));
    expect(t.node.querySelector('[data-share-assets]').textContent).toMatch(/Publish the page first/);
    expect([...t.node.querySelectorAll('[data-share-assets] button')].filter((b) => b.textContent.includes('Social card') || b.textContent.includes('QR')).every((b) => b.disabled)).toBe(true);
    t.node.remove();
  });
});
