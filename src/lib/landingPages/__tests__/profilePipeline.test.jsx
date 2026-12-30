// @vitest-environment jsdom
// End to end, on data only (no browser, no network): worker business profile -> normalizeDiscovery (via adaptWorkerProfile)
// -> the owner approves SOME facts -> applySiteProfile (what "Create from website" runs) -> real Puck component props ->
// sanitizeConfig (what save and publish run) -> Render (what the editor preview and /p/[slug] both use).
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia = globalThis.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
import { renderToString } from 'react-dom/server';
import { Render } from '@page-editor/core';
import fixture from './fixtures/beamWorkerComplete.json';
import { editorConfig as puckConfig } from '../editor/config.jsx';
import { PageContext } from '../editor/context.js';
import { TEMPLATES, defaultConfig, sanitizeConfig } from './helpers/ohbShape.js';
import { normalizeDiscovery, approveProfile } from '../enhance/businessProfile.js';
import { adaptWorkerProfile } from '../enhance/workerProfile.js';
import { approvedView } from '../enhance/approvedView.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { buildProposals, applyProposals, defaultSelection, componentsOf } from '../enhance/profilePatch.js';
import { plainText, httpsLink, contactLink, sanitizeProfileBlockProps } from '../enhance/profileBlocks.js';

const NOW = '2026-12-02T00:00:00.000Z';
const SRC = { source_url: 'https://joes.example/about', method: 'structured-data', confidence: 0.8 };
const HOSTILE = '<script>alert(1)</script>Evil {{custom3}} [[x]]';

// The worker's own answer (fixture) plus what a Phase 26 worker adds, plus hostile text a website could contain.
const workerProfile = {
  ...fixture.business_profile,
  products: [...fixture.business_profile.products, { name: 'Unapproved Gadget', description: 'never approved', price: 'USD 99', source_url: 'https://joes.example/', confidence: 0.9 }],
  services: [{ name: HOSTILE, description: '<img src=x onerror=alert(1)> Parties', source_url: 'https://joes.example/', confidence: 0.9 }, ...fixture.business_profile.services],
  faqs: [{ question: 'Do you deliver?', answer: 'Yes, within 5 miles.', ...SRC }, { question: 'Secret unapproved question?', answer: 'No.', ...SRC }],
  offers: [{ text: '10% off </style><style>body{display:none}</style>', valid_until: '2027-06-30', ...SRC }],
  ratings: [{ kind: 'aggregate', rating_value: 4.6, best_rating: 5, review_count: 120, item_name: "Joe's Pizza", source_name: 'Google', author: 'Jane Reviewer', text: 'A reviewer sentence that must never appear', published_by: 'site', ...SRC },
    { kind: 'aggregate', rating_value: 3.1, best_rating: 5, review_count: 9, item_name: 'Unapproved rating', ...SRC }],
  events: [{ name: 'Pizza night', start_date: '2027-01-20', location: 'Main St', url: 'https://joes.example/events/1', ...SRC }, { name: 'Unapproved event', start_date: '2027-02-01', ...SRC }, { name: 'Old event', start_date: '2020-01-01', ...SRC }],
  team_members: [{ name: 'Joe Rossi', role: 'Owner', ...SRC }, { name: 'Unapproved Person', role: 'Chef', ...SRC }],
  headlines: [{ text: 'Wood-fired since 1999', subtext: 'Austin, Texas', kind: 'h1', ...SRC }],
  selling_points: [{ text: 'Family owned since 1999', kind: 'credential', ...SRC }, { text: 'Unapproved claim: best in the world', kind: 'other', ...SRC }],
  social_profiles: { facebook: 'https://www.facebook.com/joespizza', instagram: 'https://www.instagram.com/joespizza' },
  ctas: [{ url: 'https://joes.example/book', text: 'Book a table', intent: 'booking', ...SRC }, { url: 'https://evil.example/unapproved', text: 'Unapproved link', intent: 'booking', ...SRC }],
  testimonials: [{ text: 'Best pizza in town', author: 'Ann', source_url: 'https://joes.example/', confidence: 0.9 }],
};
const discovered = [{ id: 'disc_m', sourceUrl: 'https://joes.example/m.jpg', category: 'product', altText: 'Margherita' }, { id: 'disc_t', sourceUrl: 'https://joes.example/tour.jpg', category: 'storefront', altText: 'The shop front' }, { id: 'disc_u', sourceUrl: 'https://joes.example/unchecked.jpg', category: 'product', altText: 'Rights unchecked' }];

function reviewed() {
  const raw = { status: 'complete', result: { depth: 'complete_profile', pagesCrawled: 2, businessProfile: workerProfile, discoveredAssets: discovered } };
  const p = normalizeDiscovery(raw, { websiteUrl: 'https://joes.example', scope: 'complete_profile', now: NOW });
  const by = (list, f) => list.find(f).id;
  const ids = [
    'business.name', 'business.tagline', 'business.description', 'business.phone', 'business.email',
    by(p.services, (s) => /Evil/.test(s.name)), by(p.products, (x) => x.name === 'Margherita'), by(p.faqs, (f) => /deliver/.test(f.q)), p.offers[0].id,
    by(p.testimonials, () => true),   // approved, but the owner never confirmed permission: must stay off the page
    by(p.ratings, (r) => r.value === 4.6), by(p.events, (e) => e.name === 'Pizza night'), by(p.events, (e) => e.name === 'Old event'), by(p.team, (m) => m.name === 'Joe Rossi'),
    by(p.sellingPoints, (s) => /Family/.test(s.text)), by(p.ctas, (c) => /book$/.test(c.url)), 'social.facebook',
    p.assets.find((a) => a.url.endsWith('/m.jpg')).id, p.assets.find((a) => a.url.endsWith('/tour.jpg')).id, p.assets.find((a) => a.url.endsWith('/unchecked.jpg')).id,
    p.assets.find((a) => a.url.endsWith('/logo.png')).id,
  ];
  const ok = approveProfile(p, ids);
  // The owner states picture rights: the first two are theirs, the third was left unchecked.
  return { ...ok, assets: ok.assets.map((a) => (/\/(m|tour|logo)\./.test(a.url) ? { ...a, rights: 'owned' } : a)) };
}

const page = { id: 'abc12345', title: 'Intro', video_url: 'https://x.supabase.co/storage/v1/object/public/uploads/u/clip.mp4', poster_url: null };
const html = (data, preview = false) => renderToString(<PageContext.Provider value={{ page, tokens: {}, handlers: {}, preview }}><Render config={puckConfig} data={data} /></PageContext.Provider>);
const types = (data) => componentsOf(data).map((c) => c.type);
const pick = (data, type, role) => componentsOf(data).filter((c) => c.type === type && (!role || c.props.role === role));
const UNAPPROVED = ['Unapproved Gadget', 'Secret unapproved question', 'Unapproved rating', 'Unapproved event', 'Unapproved Person', 'Unapproved claim', 'evil.example', 'Unapproved link', 'unchecked.jpg', 'Rights unchecked', 'Best pizza in town', 'A reviewer sentence', 'Jane Reviewer', 'instagram'];
const HOSTILE_MARKUP = /<script|<img|<style|onerror|javascript:|\{\{custom3\}\}|\[\[x\]\]/i;

// a design that has a hero, a feature card and a footer; one that has none of the card sections
const rich = TEMPLATES.find((t) => ['NavBar', 'Hero', 'FeaturesCard', 'FaqCard', 'QuoteCard', 'CtaBar', 'Footer', 'ContactBand'].every((c) => types(t.editorData).includes(c)) && types(t.editorData).filter((c) => c === 'FeaturesCard').length >= 2);
const lean = TEMPLATES.find((t) => ['Hero', 'Footer'].every((c) => types(t.editorData).includes(c)) && !types(t.editorData).some((c) => ['FeaturesCard', 'PageImage', 'Countdown'].includes(c)));

describe('fixture -> adaptWorkerProfile -> approved facts -> Puck props', () => {
  it('adaptWorkerProfile turns the worker fixture into the camelCase shape normalizeDiscovery reads', () => {
    const a = adaptWorkerProfile(workerProfile);
    expect(a.products[0]).toMatchObject({ name: 'Margherita', currency: 'USD' });
    expect(a.team[0]).toMatchObject({ name: 'Joe Rossi', role: 'Owner' });
    expect(a.ratings[0]).toMatchObject({ value: 4.6, reviewCount: 120 });
    expect(a.headlines[0].text).toBe('Wood-fired since 1999');
  });

  it('there are designs to exercise', () => { expect(rich).toBeTruthy(); expect(lean).toBeTruthy(); });

  describe('a design that already has hero, card, FAQ, banner and footer sections', () => {
    const profile = reviewed();
    const cfg = applySiteProfile(defaultConfig(rich.id), profile, 'friendly');
    const data = cfg.puck;
    const flat = JSON.stringify(data);

    it('writes the approved facts into the existing components\' own props', async () => {
      const hero = pick(data, 'Hero')[0].props;
      expect(hero.headline).toBe('Slice of Austin');                       // approved tagline wins over the generic template line
      expect(hero.subhead).toMatch(/^Joe opened the first shop/);          // approved description
      expect(pick(data, 'NavBar')[0].props).toMatchObject({ brand: "Joe's Pizza", logo: 'https://joes.example/logo.png' });
      const cards = pick(data, 'FeaturesCard');
      expect(cards[0].props.items.map((i) => i.title)).toEqual(['Evil x']);       // the approved service only (Catering was not approved); markup, script text and token removed
      expect(cards[1].props.items[0]).toMatchObject({ title: 'Margherita' });
      expect(cards[1].props.items[0].text).toMatch(/USD 12.5/);
      expect(pick(data, 'FaqCard')[0].props.items).toEqual([{ q: 'Do you deliver?', a: 'Yes, within 5 miles.' }]);
      expect(pick(data, 'CtaBar')[0].props.text).toMatch(/^10% off/);
      expect(pick(data, 'CtaBar')[0].props.url).toBe(rich.editorData.content.find((c) => c.type === 'CtaBar').props.url);   // the sender's button is untouched
      const foot = pick(data, 'Footer')[0].props;
      expect(foot.text).toMatch(/\+1 \(512\) 555-0100/);
      expect(foot.links.map((l) => l.url)).toEqual(expect.arrayContaining(['https://www.facebook.com/joespizza', 'https://joes.example/book']));
      // the primary site colour #c0392b, lightened just enough to read as text on this design's page (4.5:1)
      expect(data.root.props.accent).toMatch(/^#[0-9a-f]{6}$/); expect(data.root.props.accent).not.toBe('#2563eb');
      const { contrastRatio: cr } = await import('../templates.js'); expect(cr(data.root.props.accent, data.root.props.background || '#ffffff')).toBeGreaterThanOrEqual(4.5);
    });
    it('adds sections for what no existing component holds (team, events, ratings, spare pictures)', () => {
      const team = pick(data, 'ProfileCards', 'team')[0].props;
      expect(team.items).toEqual([{ image: '', imageAlt: '', title: 'Joe Rossi', text: 'Owner', meta: '', url: '', linkLabel: '' }]);
      const events = pick(data, 'ProfileCards', 'events')[0].props.items;
      expect(events).toHaveLength(1);                                       // the past event and the unapproved one are left out
      expect(events[0]).toMatchObject({ title: 'Pizza night', meta: '2027-01-20', url: 'https://joes.example/events/1' });
      const ratings = pick(data, 'ProfileCards', 'ratings')[0].props.items;
      expect(ratings).toEqual([{ image: '', imageAlt: '', title: '4.6 out of 5 (120 reviews)', text: "Joe's Pizza · via Google", meta: '', url: '', linkLabel: '' }]);
      const gallery = pick(data, 'ImageGallery')[0]?.props;
      const spare = (gallery?.images || []).map((i) => i.src);
      expect(spare.every((u) => /^https:\/\/joes\.example\//.test(u))).toBe(true);
      expect(spare).not.toContain('https://joes.example/unchecked.jpg');
      // every new section sits before the closing sections, in front of the contact form and footer
      const order = data.content.map((c) => c.type);
      const lastNew = Math.max(...order.map((t, i) => (t === 'ProfileCards' || t === 'ImageGallery' ? i : -1)));
      expect(lastNew).toBeLessThan(order.indexOf('Footer'));
    });
    it('leaves every unapproved fact, every unconfirmed quote and every unchecked picture off the page', () => {
      UNAPPROVED.forEach((s) => expect(flat, s).not.toContain(s));
      expect(html(data)).not.toMatch(new RegExp(UNAPPROVED.join('|'), 'i'));
      expect(pick(data, 'QuoteCard')[0].props.quotes).toEqual(rich.editorData.content.flatMap((c) => c.props?.items || []).find((c) => c.type === 'QuoteCard')?.props.quotes || pick(rich.editorData, 'QuoteCard')[0].props.quotes);
    });
    it('neutralises hostile facts: no markup, no token or accent markers, no unsafe links in what was written', () => {
      const written = JSON.stringify([...pick(data, 'FeaturesCard'), ...pick(data, 'ProfileCards'), ...pick(data, 'ImageGallery'), pick(data, 'CtaBar')[0].props.text, pick(data, 'Footer')[0].props]);
      expect(written).not.toMatch(HOSTILE_MARKUP);
      const out = html(data);
      expect(out).not.toMatch(/<script|onerror=|href="javascript:|src="javascript:|<style[^>]*>\s*body/i);
    });
    it('keeps the profile private on the config and records the kit, tone included', () => {
      expect(cfg.businessProfile.website).toBe(profile.website);
      expect(cfg.brandKit).toMatchObject({ name: "Joe's Pizza", tone: 'friendly' });
    });
    it('passes sanitizeConfig (save and publish) with its shape unchanged, twice', () => {
      const once = sanitizeConfig(cfg);
      expect(once.puck).toEqual(cfg.puck);
      expect(sanitizeConfig(once)).toEqual(once);
      expect(componentsOf(once.puck).map((c) => c.props.id)).toEqual(componentsOf(cfg.puck).map((c) => c.props.id));
    });
    it('renders the new sections the same in the editor preview and on the published page', () => {
      const frag = (out, sel) => { const d = document.createElement('div'); d.innerHTML = out; return [...d.querySelectorAll(sel)].map((n) => n.outerHTML).join(''); };
      const sel = '.pk-pcards, .pk-gallery, .pk-footer';
      const published = html(data, false); const preview = html(data, true);
      expect(frag(published, sel)).toBeTruthy();
      expect(frag(published, sel)).toBe(frag(preview, sel));
      expect(published).toContain('4.6 out of 5 (120 reviews)');
      expect(published).toContain('Pizza night');
      expect(published).toContain('Joe Rossi');
    });
    it('is idempotent: a second pass proposes nothing that is switched on by default', () => {
      const again = buildProposals(approvedView(profile), data, { insert: true });
      expect(defaultSelection(again.proposals)).toEqual([]);
      expect(types(applyProposals(data, again.proposals, defaultSelection(again.proposals)).data)).toEqual(types(data));
    });
  });

  describe('a design that has no card sections', () => {
    const profile = reviewed();
    it('reports what has no place when sections may not be added, and fills new sections when they may', () => {
      const view = approvedView(profile);
      const none = buildProposals(view, lean.editorData);
      expect(none.unplaced.map((u) => u.what)).toEqual(expect.arrayContaining(['Services', 'Products', 'Team', 'Events', 'Ratings']));
      const withNew = buildProposals(view, lean.editorData, { insert: true });
      expect(withNew.proposals.filter((p) => p.insert).map((p) => p.insert.block.props.role).sort()).toEqual(expect.arrayContaining(['events', 'products', 'ratings', 'services', 'team']));
      const { data } = applyProposals(lean.editorData, withNew.proposals, defaultSelection(withNew.proposals));
      expect(pick(data, 'ProfileCards', 'products')[0].props.items[0]).toMatchObject({ title: 'Margherita', meta: 'USD 12.50', image: 'https://joes.example/m.jpg', imageAlt: 'Margherita' });
      expect(sanitizeConfig({ template: lean.id, puck: data }).puck).toEqual(data);
      expect(() => html(data)).not.toThrow();
    });
    it('writes nothing for a profile where nothing is approved', () => {
      const raw = normalizeDiscovery({ status: 'complete', result: { businessProfile: workerProfile, discoveredAssets: discovered } }, { websiteUrl: 'https://joes.example', now: NOW });
      const cfg = applySiteProfile(defaultConfig(lean.id), raw);
      expect(cfg.puck.content).toEqual(defaultConfig(lean.id).puck.content);
    });
  });

  it('optional proposals (about text, contact details, selling points) are listed but not applied by default', () => {
    const profile = reviewed();
    const { proposals } = buildProposals(approvedView(profile), defaultConfig(rich.id).puck, { insert: true });
    const optional = proposals.filter((p) => /Text block|Contact form text/.test(p.label));
    expect(optional.length).toBeGreaterThan(0);
    optional.forEach((p) => expect(defaultSelection(proposals)).not.toContain(p.id));
    const chosen = applyProposals(defaultConfig(rich.id).puck, proposals, [...optional, ...proposals.filter((p) => /Hero tick list/.test(p.label))].map((p) => p.id)).data;
    expect(JSON.stringify(chosen)).toContain('Family owned since 1999');
  });
});

describe('text and link scrubbing', () => {
  it('plainText removes tags (even nested), markers and control characters', () => {
    expect(plainText('<scr<script>ipt>alert(1)</scr</script>ipt> hi')).not.toMatch(/<|>/);
    expect(plainText('a {{custom3}} [[b]]\u0000c')).toBe('a b c');
    expect(plainText('fewer than <5 miles', 50)).toBe('fewer than <5 miles');
    expect(plainText('x'.repeat(500), 10)).toHaveLength(10);
  });
  it('httpsLink and contactLink accept only safe links', () => {
    expect(httpsLink('https://a.test/x?y=1')).toBe('https://a.test/x?y=1');
    ['http://a.test', 'javascript:alert(1)', 'data:text/html,x', 'https://a.test/"onload="x', "https://a.test/'x", 'https://a.test/a b', 'https://a.test/(x)', '//a.test'].forEach((u) => expect(httpsLink(u), u).toBe(''));
    expect(contactLink('mailto:a@b.test')).toBe('mailto:a@b.test');
    expect(contactLink('tel:+15125550100')).toBe('tel:+15125550100');
    expect(contactLink('javascript:alert(1)')).toBe('');
  });
  it('the section sanitizer keeps only known props and is idempotent', () => {
    const dirty = { id: 'pc x!', role: 'nope', title: HOSTILE, style: 'x', dangerouslySetInnerHTML: { __html: '<b>' }, items: [{ title: HOSTILE, image: 'javascript:1', url: 'javascript:1', onclick: 'x', text: 't' }, {}], showWhen: { mobile: false } };
    const clean = sanitizeProfileBlockProps('ProfileCards', dirty);
    expect(Object.keys(clean).sort()).toEqual(['id', 'items', 'role', 'showWhen', 'text', 'title']);
    expect(clean.role).toBe('services');
    expect(JSON.stringify(clean)).not.toMatch(HOSTILE_MARKUP);
    expect(clean.items).toHaveLength(1);
    expect(sanitizeProfileBlockProps('ProfileCards', clean)).toEqual(clean);
    const many = sanitizeProfileBlockProps('ImageGallery', { images: Array.from({ length: 30 }, (_, i) => ({ src: `https://a.test/${i}.jpg`, alt: 'x', evil: 1 })) });
    expect(many.images).toHaveLength(24);
    expect(many.images[0]).toEqual({ src: 'https://a.test/0.jpg', alt: 'x', caption: '' });
  });
});
