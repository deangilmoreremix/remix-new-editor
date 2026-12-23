// VP-019 Automatic Business Galleries, VP-020 Automatic FAQ Sections, VP-021 Automatic Offer Sections: candidates, order, caps, pin-first, rows, markers,
// creation, apply / undo / refresh, FAQPage data and the offer window. Real normalizeDiscovery / approveProfile; nothing is mocked.
import { describe, expect, it } from 'vitest';
import { addFaq, editFaq, removeItem, editOffer, PROFILE_LIMITS } from '../enhance/businessProfile.js';
import { approvedView } from '../enhance/approvedView.js';
import { approvedExtra, selectExtra, buildExtra, extraTarget, extraOverview, applyExtra, undoExtra, refreshExtra, faqJsonLd, rowsSig, extraStillAuto, EXTRA_CAPS } from '../enhance/extraSections.js';
import { catalogOverview, refreshFromProfile, undoChanges, applyCatalog } from '../enhance/catalogSections.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { previewCreation } from '../enhance/creationSummary.js';
import { buildProposals, componentsOf, findComponent } from '../enhance/profilePatch.js';
import { readMarker } from '../enhance/catalogItems.js';
import { sanitizeProfileBlockProps, answerParts } from '../enhance/profileBlocks.js';
import { applyOfferWindows } from '../enhance/offerWindow.js';
import { defaultConfig, sanitizeConfig, TEMPLATES, sanitizePuck } from './helpers/ohbShape.js';

import { NOW, NOWMS, IMG, pics, RAW, reviewed } from './helpers/task07Fixture.js';
const view = (p) => approvedView(p);
const find = (puck, id) => findComponent(puck, id);
const sectionOf = (puck, type) => componentsOf(puck).filter((c) => c.type === type);
const bare = TEMPLATES.find((t) => !componentsOf(t.editorData).some((c) => ['ImageGallery', 'FaqCard', 'FaqSection', 'ProfileCards', 'FeaturesCard', 'PageImage'].includes(c.type)));
const withFaq = TEMPLATES.find((t) => componentsOf(t.editorData).some((c) => c.type === 'FaqCard'));

describe('VP-019 gallery candidates', () => {
  it('holds approved, rights-cleared pictures only; the logo is left out; a file name is not used as a description', () => {
    const c = approvedExtra(view(reviewed()), 'gallery', { now: NOWMS });
    const ids = c.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['g0', 'g4', 'plain', 'file'])); expect(ids).not.toContain('logo');
    expect(c.find((x) => x.id === 'g0').name).toBe('Kitchen picture number 0');
    expect(c.find((x) => x.id === 'plain').name).toBe('Luna Trattoria storefront');   // the business name and the category, never empty
    expect(c.find((x) => x.id === 'file').name).toBe('Luna Trattoria office');
  });
  it('unapproved, un-cleared (third party / unreviewed), rejected and broken pictures never get in', () => {
    expect(approvedExtra(view(reviewed(RAW, { rights: 'third_party' })), 'gallery')).toEqual([]);
    expect(approvedExtra(view(reviewed(RAW, { rights: 'unreviewed' })), 'gallery')).toEqual([]);
    expect(approvedExtra(view(reviewed(RAW, { approveAll: false })), 'gallery')).toEqual([]);
    const p = reviewed(RAW, { tweak: (x) => ({ ...x, assets: x.assets.map((a) => (a.id === 'g1' ? { ...a, broken: true } : a.id === 'g2' ? { ...a, rejected: true } : a)) }) });
    const ids = approvedExtra(view(p), 'gallery').map((x) => x.id);
    expect(ids).not.toContain('g1'); expect(ids).not.toContain('g2'); expect(ids).toContain('g3');
  });
  it('the same picture under two addresses (size suffix, tracking) is one picture', () => {
    const raw = { ...RAW, discoveredAssets: [{ id: 'a', sourceUrl: `${IMG}x-300x300.jpg?utm_source=q`, category: 'gallery', altText: 'Dining room' }, { id: 'b', sourceUrl: `${IMG}x.jpg`, category: 'gallery', altText: 'Dining room again' }, { id: 'c', sourceUrl: `${IMG}y.jpg`, category: 'gallery', altText: 'Terrace' }] };
    expect(approvedExtra(view(reviewed(raw)), 'gallery').length).toBeLessThanOrEqual(2);
  });
  it('pictures already in a picture slot are left to it, unless the owner picks them', () => {
    const comps = [{ type: 'PageImage', props: { id: 'pi', src: `${IMG}p0.jpg` } }];
    const c = approvedExtra(view(reviewed()), 'gallery', { comps });
    expect(c.find((x) => x.id === 'g0').auto).toBe(false);
    expect(selectExtra(c, 'gallery', {}).shown.map((x) => x.id)).not.toContain('g0');
    expect(selectExtra(c, 'gallery', { ids: ['g0', 'g1'] }).shown.map((x) => x.id)).toEqual(['g0', 'g1']);
  });
  it('picks keep the owner order, pin-first moves a keyword match first (any script), the cap is 24 and the default 12', () => {
    const c = approvedExtra(view(reviewed()), 'gallery');
    expect(selectExtra(c, 'gallery', { ids: ['g3', 'g1', 'g3', 'nope'] }).shown.map((x) => x.id)).toEqual(['g3', 'g1']);
    expect(selectExtra(c, 'gallery', { pin: 'number 4' }).shown[0].id).toBe('g4');
    expect(selectExtra(c, 'gallery', { pin: 'zzz' }).shown.map((x) => x.id)).toEqual(c.map((x) => x.id));
    const many = { ...RAW, discoveredAssets: Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, sourceUrl: `${IMG}m${i}.jpg`, category: 'gallery', altText: `Picture ${i}` })) };
    const big = approvedExtra(view(reviewed(many)), 'gallery');
    expect(selectExtra(big, 'gallery', {}).shown).toHaveLength(12);
    expect(selectExtra(big, 'gallery', { limit: 99 }).shown).toHaveLength(24);
    expect(selectExtra(big, 'gallery', { limit: -3 }).shown).toHaveLength(1);
    const thai = approvedExtra(view(reviewed({ ...RAW, discoveredAssets: [{ id: 't1', sourceUrl: `${IMG}t1.jpg`, category: 'gallery', altText: 'ห้องอาหาร' }, { id: 't2', sourceUrl: `${IMG}t2.jpg`, category: 'gallery', altText: 'เชฟทำพาสต้า' }] })), 'gallery');
    expect(selectExtra(thai, 'gallery', { pin: 'พาสต้า' }).shown[0].id).toBe('t2');
  });
  it('rows: alt always set, a caption only from an approved description, width and height only when known, a single src', () => {
    const sec = buildExtra(view(reviewed()), 'gallery', { limit: 24 });
    expect(sec.rows.every((r) => r.alt.length > 2 && /^https:\/\//.test(r.src))).toBe(true);
    expect(sec.rows.find((r) => r.src.endsWith('p0.jpg'))).toMatchObject({ alt: 'Kitchen picture number 0', caption: 'Kitchen picture number 0' });
    expect(sec.rows.find((r) => r.src.endsWith('plain.jpg')).caption).toBe('');   // nothing is invented for a caption
    expect(Object.keys(sec.rows[0]).sort()).not.toContain('srcset');
    expect(sec.marker).toMatchObject({ kind: 'gallery', mode: 'auto' });
  });
  it('fewer than two approved pictures: no section', () => {
    const one = buildExtra(view(reviewed({ ...RAW, discoveredAssets: pics(1) })), 'gallery');
    expect(one.rows).toEqual([]); expect(one.enough).toBe(false); expect(one.note).toMatch(/at least 2/);
    expect(buildExtra(view(reviewed({ ...RAW, discoveredAssets: [] })), 'gallery').rows).toEqual([]);
    expect(buildExtra(null, 'gallery').rows).toEqual([]); expect(approvedExtra({}, 'nothing')).toEqual([]);
  });
  it('hostile descriptions and addresses are cleaned; javascript: and http: pictures never appear', () => {
    const raw = { ...RAW, discoveredAssets: [{ id: 'h1', sourceUrl: `${IMG}h1.jpg`, category: 'gallery', altText: '<img src=x onerror=alert(1)>Team lunch' }, { id: 'h2', sourceUrl: `${IMG}h2.jpg`, category: 'gallery', altText: 'Garden <script>alert(1)</script>' }, { id: 'h3', sourceUrl: 'javascript:alert(1)', category: 'gallery', altText: 'bad' }, { id: 'h4', sourceUrl: 'http://img.t7.test/h4.jpg', category: 'gallery', altText: 'insecure' }] };
    const sec = buildExtra(view(reviewed(raw)), 'gallery');
    expect(JSON.stringify(sec.rows)).not.toMatch(/<|onerror|javascript:|script/i);
    expect(sec.rows.map((r) => r.src)).toEqual([`${IMG}h1.jpg`, `${IMG}h2.jpg`]);
  });
});

describe('VP-020 FAQ candidates and the review edits', () => {
  it('approved questions only, word for word, a repeated question once; markup and tokens removed', () => {
    const c = approvedExtra(view(reviewed()), 'faqs');
    expect(c.map((x) => x.q)).toEqual(['Do you take walk-ins?', 'Is there parking?', 'Vegan options?']);
    expect(c[0].a).toBe('Yes, weekdays before 5pm. See https://luna.test/hours for more.');
    expect(approvedExtra(view(reviewed(RAW, { approveAll: false })), 'faqs')).toEqual([]);
    const hostile = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, faqs: [{ q: '<b>Open</b> late? {{firstname}}', a: 'Yes <script>alert(1)</script></script><b>always</b>' }, { q: '!!!', a: 'x' }, { q: 'No answer', a: '' }] } });
    const rows = buildExtra(view(hostile), 'faqs').rows;
    expect(rows).toHaveLength(1); expect(JSON.stringify(rows)).not.toMatch(/<|script|\{\{/i); expect(rows[0].q).toBe('Open late?');
  });
  it('non-Latin questions are kept and are not mistaken for each other', () => {
    const raw = { ...RAW, business_profile: { ...RAW.business_profile, faqs: [{ q: 'คุณรับจองโต๊ะไหม', a: 'รับจอง' }, { q: 'มีที่จอดรถไหม', a: 'มี' }, { q: 'هل لديكم توصيل؟', a: 'نعم' }] } };
    expect(approvedExtra(view(reviewed(raw)), 'faqs')).toHaveLength(3);
  });
  it('shows 8 by default, at most 20, and says how many are left out', () => {
    const many = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, faqs: Array.from({ length: 50 }, (_, i) => ({ q: `Question number ${i}?`, a: `Answer ${i}.` })) } });
    const c = approvedExtra(view(many), 'faqs');
    expect(c.length).toBeLessThanOrEqual(PROFILE_LIMITS.faqs);
    const r = selectExtra(c, 'faqs', {}); expect(r.shown).toHaveLength(8); expect(r.hidden.length).toBe(c.length - 8);
    expect(selectExtra(c, 'faqs', { limit: 500 }).shown).toHaveLength(EXTRA_CAPS.faqs.max);
    expect(buildExtra(view(many), 'faqs').extra.total).toBe(c.length);   // "showing 8 of N" is drawn from this
  });
  it('pin-first by keyword (a word in the question counts more than one in the answer)', () => {
    const c = approvedExtra(view(reviewed()), 'faqs');
    expect(selectExtra(c, 'faqs', { pin: 'vegan' }).shown[0].q).toBe('Vegan options?');
    expect(selectExtra(c, 'faqs', { pin: 'parking' }).shown[0].q).toBe('Is there parking?');
  });
  it('the owner can add (typed answers are approved), edit and remove; duplicates and empties are refused; the cap holds', () => {
    let p = reviewed();
    const r = addFaq(p, 'Do you cater?', 'Yes, for parties of ten or more.');
    expect(r.error).toBeUndefined(); p = r.profile;
    expect(view(p).faqs.some((f) => f.q === 'Do you cater?' && f.approved)).toBe(true);
    expect(addFaq(p, '  do you CATER ', 'again').error).toMatch(/already/);
    expect(addFaq(p, '', 'a').error).toBeTruthy(); expect(addFaq(p, 'q', '').error).toBeTruthy();
    const id = r.id;
    const e = editFaq(p, id, { a: 'Yes, parties of eight or more.' }); expect(e.profile.faqs.find((f) => f.id === id).a).toBe('Yes, parties of eight or more.');
    expect(editFaq(p, id, { q: '' }).error).toBeTruthy(); expect(editFaq(p, id, { q: 'Is there parking?' }).error).toMatch(/already/);
    p = removeItem(p, 'faqs', id); expect(p.faqs.some((f) => f.id === id)).toBe(false);
    let full = p; for (let i = 0; i < 40; i += 1) { const x = addFaq(full, `Extra question ${i}`, 'a'); if (!x.error) full = x.profile; }
    expect(full.faqs.length).toBeLessThanOrEqual(PROFILE_LIMITS.faqs);
    expect(addFaq(full, 'One more please', 'a').error).toMatch(/up to/);
  });
  it('answers: plain text, https addresses become links, anything else stays text', () => {
    expect(answerParts('Call us. See https://luna.test/hours, or <b>bold</b> javascript:alert(1) and http://bad.test')).toEqual([
      { text: 'Call us. See ' }, { text: 'https://luna.test/hours', href: 'https://luna.test/hours' }, { text: ', or bold javascript:alert(1) and http://bad.test' }]);
    expect(answerParts('x https://a.test/"onclick=1')).toEqual([{ text: 'x ' }, { text: 'https://a.test/', href: 'https://a.test/' }, { text: '"onclick=1' }]);
    expect(answerParts('')).toEqual([]);
  });
});

describe('VP-021 offer candidates', () => {
  it('approved LIVE offers only: expired, not-yet-started and unapproved ones are left out, and the picker says so', () => {
    const v = view(reviewed());
    expect(approvedExtra(v, 'offers', { now: NOWMS }).map((x) => x.name)).toEqual(['Lunch deal', 'Open all year']);
    expect(approvedExtra(view(reviewed(RAW, { approveAll: false })), 'offers', { now: NOWMS })).toEqual([]);
    const ov = extraOverview(v, defaultConfig(bare.id).puck, 'offers', {}, { now: NOWMS });
    expect(ov.total).toBe(2); expect(ov.note).toMatch(/2 approved offers are not running now/);
  });
  it('a card: terms and discount as published, "Until <date>" only with a real end date, price as published, the link only when approved', () => {
    const p = reviewed();
    const sec = buildExtra(view(p), 'offers', {}, { now: NOWMS });
    const lunch = sec.rows.find((r) => r.title === 'Lunch deal'); const open = sec.rows.find((r) => r.title === 'Open all year');
    expect(lunch).toMatchObject({ meta: expect.stringContaining('Until 2026-12-31'), validUntil: '2026-12-31', url: '' });
    expect(lunch.text).toMatch(/Any pasta and a drink/); expect(lunch.text).toMatch(/20% off/);
    expect(open.meta).toBe(''); expect(open.validUntil).toBeUndefined(); expect(open.text).toBe('No end date was published.');   // no deadline, no scarcity, nothing invented
    const id = p.offers.find((o) => o.name === 'Lunch deal').id;
    const ok = editOffer(p, id, { linkApproved: true }).profile;
    expect(buildExtra(view(ok), 'offers', {}, { now: NOWMS }).rows.find((r) => r.title === 'Lunch deal')).toMatchObject({ url: 'https://luna.test/lunch', linkLabel: 'See the offer' });
    const hostile = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, offers: [{ name: '<b>Deal</b> <script>x</script>', terms: 'javascript:alert(1)', url: 'javascript:alert(1)' }] } });
    const h = buildExtra(view(hostile), 'offers', {}, { now: NOWMS }).rows[0];
    expect(h.title).toBe('Deal'); expect(h.url).toBe(''); expect(JSON.stringify(h)).not.toMatch(/</);   // no markup; a javascript: address is plain words, never a link
  });
  it('the section hides itself at render time when its last offer ends, and the rest of the page stays', () => {
    const cfg = applySiteProfile(defaultConfig(bare.id), reviewed(), '', {});
    const sec = sectionOf(cfg.puck, 'ProfileCards').find((c) => c.props.role === 'offers');
    expect(sec).toBeTruthy();
    const during = applyOfferWindows(cfg.puck, Date.parse('2026-12-15T12:00:00Z'));
    expect(sectionOf(during, 'ProfileCards').find((c) => c.props.role === 'offers').props.items.map((i) => i.title)).toEqual(expect.arrayContaining(['Lunch deal']));
    const after = applyOfferWindows(cfg.puck, Date.parse('2027-01-02T00:00:00Z'));
    expect(sectionOf(after, 'ProfileCards').find((c) => c.props.role === 'offers').props.items.map((i) => i.title)).toEqual(['Open all year']);   // the dated one is gone, the undated stays
    const only = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, offers: [{ name: 'Lunch deal', endsAt: '2026-12-31' }] } });
    const one = applySiteProfile(defaultConfig(bare.id), only, '', {});
    const gone = applyOfferWindows(one.puck, Date.parse('2027-01-02T00:00:00Z'));
    expect(sectionOf(gone, 'ProfileCards').some((c) => c.props.role === 'offers')).toBe(false);
    expect(gone.content.length).toBe(one.puck.content.length - 1);   // exactly that section went; the layout is intact
  });
});

describe('creation: a design with no place gets the three sections; a design with its own place is filled', () => {
  const cfg = applySiteProfile(defaultConfig(bare.id), reviewed(), '', {});
  it('adds a gallery, an accordion and an offer section, each marked auto-filled with its own approved items only', () => {
    const g = sectionOf(cfg.puck, 'ImageGallery')[0]; const f = sectionOf(cfg.puck, 'FaqSection')[0]; const o = sectionOf(cfg.puck, 'ProfileCards').find((c) => c.props.role === 'offers');
    expect(readMarker(g.props)).toMatchObject({ kind: 'gallery' }); expect(readMarker(f.props)).toMatchObject({ kind: 'faqs' }); expect(readMarker(o.props)).toMatchObject({ kind: 'offers' });
    expect(g.props.images.length).toBeGreaterThanOrEqual(2); expect(g.props.images.every((i) => i.alt)).toBe(true); expect(g.props.lightbox).toBe('yes');
    expect(f.props.items.map((i) => i.q)).toEqual(['Do you take walk-ins?', 'Is there parking?', 'Vegan options?']);
    const all = JSON.stringify(cfg.puck);
    ['Summer special', 'Spring tasting', 'Later.', 'repeat that must not'].forEach((x) => expect(all).not.toContain(x));
    expect(JSON.stringify(g.props.images)).not.toContain('logo.png');   // the logo belongs to the menu bar, never the gallery
    expect(extraStillAuto(g.props) && extraStillAuto(f.props) && extraStillAuto(o.props)).toBe(true);
  });
  it('unapproved, unlicensed and rejected items are absent from the config and its JSON', () => {
    const p = reviewed(RAW, { rights: 'unreviewed', tweak: (x) => ({ ...x, faqs: x.faqs.map((q) => (q.q === 'Vegan options?' ? { ...q, approved: false } : q)) }) });
    const c = applySiteProfile(defaultConfig(bare.id), p, '', {});
    expect(sectionOf(c.puck, 'ImageGallery')).toHaveLength(0);
    expect(JSON.stringify(c.puck)).not.toContain('Vegan options');
  });
  it('a design with its own question card has it filled (and marked) instead of a new section', () => {
    const c = applySiteProfile(defaultConfig(withFaq.id), reviewed(), '', {});
    expect(sectionOf(c.puck, 'FaqSection')).toHaveLength(0);
    const card = sectionOf(c.puck, 'FaqCard').find((x) => readMarker(x.props)?.kind === 'faqs');
    expect(card.props.items.map((i) => i.q)).toContain('Is there parking?');
    expect(JSON.stringify(card.props.items)).not.toContain('Is there a free trial');
  });
  it('the owner\'s pick, order, layout and pin carry into creation, and the creation summary lists the sections and the items', () => {
    const sel = { gallery: { ids: ['g3', 'g1'], layout: 'carousel', limit: 2 }, faqs: { ids: ['x'], pin: false } };
    const v = view(reviewed());
    const ids = approvedExtra(v, 'faqs').map((f) => f.id);
    const c = applySiteProfile(defaultConfig(bare.id), reviewed(), '', { catalog: { ...sel, faqs: { ids: [ids[2], ids[0]] } } });
    const g = sectionOf(c.puck, 'ImageGallery')[0];
    expect(g.props.images.map((i) => i.alt)).toEqual(['Kitchen picture number 3', 'Kitchen picture number 1']); expect(g.props.layout).toBe('carousel');
    expect(sectionOf(c.puck, 'FaqSection')[0].props.items.map((i) => i.q)).toEqual(['Vegan options?', 'Do you take walk-ins?']);
    const s = previewCreation(reviewed(), bare.id, { catalog: { gallery: { ids: ['g0', 'g1'] } }, now: NOWMS });
    const line = s.filled.find((x) => /Picture gallery/.test(x.label));
    expect(line.catalog).toMatchObject({ kind: 'gallery', shown: 2, newSection: true }); expect(line.from).toMatch(/Kitchen picture number 0/);
    expect(s.filled.some((x) => /Questions and answers/.test(x.label) && /Do you take walk-ins/.test(x.from))).toBe(true);
    expect(s.filled.some((x) => /Offers section/.test(x.label) && /Lunch deal/.test(x.from))).toBe(true);
  });
  it('sender destinations are never overwritten: the page\'s own buttons, the bar link and the form stay as the design had them', () => {
    const base = defaultConfig(bare.id);
    const c = applySiteProfile(base, reviewed(), '', {});
    const urls = (puck) => JSON.stringify(componentsOf(puck).filter((x) => !['ImageGallery', 'FaqSection'].includes(x.type) && !(x.type === 'ProfileCards')).map((x) => [x.type, x.props.url, x.props.buttonUrl, x.props.ctaUrl, x.props.href, x.props.bookingUrl]));
    expect(urls(c.puck)).toBe(urls(base.puck));
  });
  it('a hand-typed approved link on an offer is kept on the card; the sender\'s CtaBar url is untouched', () => {
    const p = reviewed();
    const id = p.offers.find((o) => o.name === 'Lunch deal').id;
    const ok = editOffer(p, id, { linkApproved: true }).profile;
    const t = TEMPLATES.find((x) => componentsOf(x.editorData).some((c) => c.type === 'CtaBar'));
    const base = defaultConfig(t.id);
    const c = applySiteProfile(base, ok, '', {});
    const bar = (puck) => componentsOf(puck).find((x) => x.type === 'CtaBar');
    expect(bar(c.puck).props.url).toBe(bar(base.puck).props.url);
    const o = sectionOf(c.puck, 'ProfileCards').find((x) => x.props.role === 'offers');
    expect(o.props.items.find((i) => i.title === 'Lunch deal').url).toBe('https://luna.test/lunch');
  });
});

describe('the config keeps the new roles and fields, and stays safe', () => {
  it('survives sanitizePuck / sanitizeConfig round trips with markers, layout, total and still-auto', () => {
    const cfg = applySiteProfile(defaultConfig(bare.id), reviewed(), '', { catalog: { gallery: { layout: 'masonry' } } });
    const round = sanitizeConfig(JSON.parse(JSON.stringify(sanitizeConfig({ ...cfg, template: bare.id }))));
    const g = sectionOf(round.puck, 'ImageGallery')[0]; const f = sectionOf(round.puck, 'FaqSection')[0]; const o = sectionOf(round.puck, 'ProfileCards').find((c) => c.props.role === 'offers');
    expect(g.props.layout).toBe('masonry'); expect(g.props.total).toBeGreaterThan(0);
    expect([g, f, o].every((c) => extraStillAuto(c.props))).toBe(true);
    expect(f.props.items[0]).toEqual({ q: 'Do you take walk-ins?', a: 'Yes, weekdays before 5pm. See https://luna.test/hours for more.' });
  });
  it('the sanitizers drop hostile fields, markup, javascript: sources and a forged marker', () => {
    const g = sanitizeProfileBlockProps('ImageGallery', { id: 'a b<', layout: 'evil', lightbox: 'maybe', total: '9e9', images: [{ src: 'javascript:alert(1)', alt: 'x' }, { src: 'https://a.test/1.jpg', alt: '<script>x</script>y', caption: '<b>c</b>', width: 'NaN', height: 600, onerror: 'x' }], autoFilled: { kind: 'evil', sig: 'zz' } });
    expect(g.images).toEqual([{ src: 'https://a.test/1.jpg', alt: 'y', caption: 'c' }]); expect(g.layout).toBe('grid'); expect(g.lightbox).toBe('yes'); expect(g.autoFilled).toBeUndefined(); expect(g.total).toBe(9999);
    const f = sanitizeProfileBlockProps('FaqSection', { items: [{ q: '<i>Q</i>', a: '<script>a</script>A', evil: 1 }, { q: 'no answer' }, ...Array.from({ length: 60 }, (_, i) => ({ q: `q${i}`, a: 'a' }))] });
    expect(f.items[0]).toEqual({ q: 'Q', a: 'A' }); expect(f.items).toHaveLength(20);
    const m = sanitizeProfileBlockProps('ImageGallery', { images: [], autoFilled: { kind: 'gallery', mode: 'picked', ids: Array(80).fill('a1'), pin: ['<b>x</b>yz'], limit: 999, sig: 'abc123' } }).autoFilled;
    expect(m.ids.length).toBeLessThanOrEqual(24); expect(m.limit).toBe(24); expect(m.pin).toEqual(['x yz']);
  });
  it('sanitizePuck keeps a gallery of 24 and a FaqSection', () => {
    const puck = sanitizePuck({ content: [{ type: 'ImageGallery', props: { id: 'ig', images: Array.from({ length: 24 }, (_, i) => ({ src: `https://a.test/${i}.jpg`, alt: 'a' })) } }, { type: 'FaqSection', props: { id: 'fq', items: [{ q: 'Q?', a: 'A' }] } }], root: { props: {} } });
    expect(puck.content[0].props.images).toHaveLength(24); expect(puck.content[1].props.items).toHaveLength(1);
  });
});

describe('editor: apply, undo, refresh from the approved profile', () => {
  const base = () => defaultConfig(bare.id).puck;
  it('the picker overview covers pictures, questions and offers with the same rows as products and services', () => {
    const ov = catalogOverview(reviewed(), base(), {});
    expect(ov.map((o) => o.kind)).toEqual(['services', 'products', 'gallery', 'faqs', 'offers', 'contact']);
    const g = ov.find((o) => o.kind === 'gallery');
    expect(g).toMatchObject({ label: 'Picture gallery', state: 'new', maxLimit: 24, limit: 12 }); expect(g.items[0].thumb).toMatch(/^https:/);
    expect(ov.find((o) => o.kind === 'faqs')).toMatchObject({ total: 3, shownIds: expect.any(Array) });
  });
  it('apply writes a new section, undo removes it; applying again over a hand edit asks first', () => {
    const p = reviewed();
    const r = applyCatalog(base(), p, 'faqs', { ids: approvedExtra(view(p), 'faqs').map((x) => x.id).slice(0, 2) }, { now: NOWMS });
    expect(r.applied).toBe(true); expect(r.change).toMatchObject({ kind: 'extra', inserted: true, shown: 2, total: 3 });
    expect(sectionOf(r.data, 'FaqSection')[0].props.items).toHaveLength(2); expect(sectionOf(r.data, 'FaqSection')[0].props.total).toBe(3);
    const u = undoChanges({ puck: r.data }, [r.change]); expect(u.restored).toBe(1); expect(sectionOf(u.doc.puck, 'FaqSection')).toHaveLength(0);
    const edited = JSON.parse(JSON.stringify(r.data)); sectionOf(edited, 'FaqSection')[0].props.items[0].a = 'My own words.';
    expect(applyCatalog(edited, p, 'faqs', {}, { now: NOWMS })).toMatchObject({ applied: false, reason: 'edited' });
    expect(applyCatalog(edited, p, 'faqs', {}, { now: NOWMS, confirmed: true }).applied).toBe(true);
    expect(undoChanges({ puck: edited }, [r.change])).toMatchObject({ restored: 0, skipped: 1 });   // edited since: undo leaves it alone
  });
  it('a gallery of one picture is refused, with its own reason', () => {
    const p = reviewed({ ...RAW, discoveredAssets: pics(1) });
    expect(applyCatalog(base(), p, 'gallery', {}, { now: NOWMS })).toMatchObject({ applied: false, reason: 'too-few' });
  });
  it('Refresh: an approved change flows in, a hand-edited section is kept, an un-approved item leaves, and it can be undone', () => {
    const p = reviewed();
    const cfg = applySiteProfile(defaultConfig(bare.id), p, '', {});
    // 1) the owner un-approves a question and edits the offers section by hand
    const p2 = { ...p, faqs: p.faqs.map((q) => (q.q === 'Is there parking?' ? { ...q, approved: false } : q)) };
    const doc = { puck: JSON.parse(JSON.stringify(cfg.puck)), publish: {} };
    const off = sectionOf(doc.puck, 'ProfileCards').find((c) => c.props.role === 'offers'); off.props.items[0].text = 'My own hand-written offer text.';
    const r = refreshFromProfile(doc, p2, { now: NOWMS });
    expect(r.refreshed.map((x) => x.kind)).toContain('faqs');
    expect(sectionOf(r.doc.puck, 'FaqSection')[0].props.items.map((i) => i.q)).toEqual(['Do you take walk-ins?', 'Vegan options?']);
    expect(r.kept.map((x) => x.kind)).toContain('offers');
    expect(sectionOf(r.doc.puck, 'ProfileCards').find((c) => c.props.role === 'offers').props.items[0].text).toBe('My own hand-written offer text.');
    // 2) replacing the kept one is possible only when the owner confirms it by id
    const forced = refreshFromProfile(r.doc, p2, { now: NOWMS, confirmIds: [off.props.id] });
    expect(sectionOf(forced.doc.puck, 'ProfileCards').find((c) => c.props.role === 'offers').props.items[0].text).not.toBe('My own hand-written offer text.');
    // 3) undo puts the questions back
    const u = undoChanges(r.doc, r.changes); expect(u.restored).toBeGreaterThan(0);
    expect(sectionOf(u.doc.puck, 'FaqSection')[0].props.items).toHaveLength(3);
  });
  it('Refresh keeps the owner\'s picked order and pin, and empties a section whose items are all gone', () => {
    const p = reviewed();
    const ids = approvedExtra(view(p), 'faqs').map((x) => x.id);
    const cfg = applySiteProfile(defaultConfig(bare.id), p, '', { catalog: { faqs: { ids: [ids[2], ids[1]] } } });
    expect(readMarker(sectionOf(cfg.puck, 'FaqSection')[0].props)).toMatchObject({ mode: 'picked', ids: [ids[2], ids[1]] });
    const r = refreshFromProfile({ puck: cfg.puck }, p, { now: NOWMS });
    expect(r.unchanged.map((x) => x.kind)).toContain('faqs');
    const none = { ...p, faqs: p.faqs.map((q) => ({ ...q, approved: false })) };
    const e = refreshFromProfile({ puck: cfg.puck }, none, { now: NOWMS });
    expect(e.emptied.map((x) => x.kind)).toContain('faqs'); expect(sectionOf(e.doc.puck, 'FaqSection')[0].props.items).toEqual([]);
  });
  it('Refresh drops an offer that ended since the page was created; with none running the section is empty', () => {
    const p = reviewed();
    const cfg = applySiteProfile(defaultConfig(bare.id), p, '', {});
    const later = Date.parse('2027-01-05T00:00:00Z');
    const r = refreshFromProfile({ puck: cfg.puck }, p, { now: later });
    expect(sectionOf(r.doc.puck, 'ProfileCards').find((c) => c.props.role === 'offers').props.items.map((i) => i.title)).toEqual(['Open all year']);
  });
});

describe('VP-020 FAQPage structured data', () => {
  const page = () => applySiteProfile(defaultConfig(bare.id), reviewed(), '', {}).puck;
  it('contains exactly the approved questions the page shows, word for word', () => {
    const ld = JSON.parse(faqJsonLd(page()));
    expect(ld['@type']).toBe('FAQPage');
    expect(ld.mainEntity.map((q) => q.name)).toEqual(['Do you take walk-ins?', 'Is there parking?', 'Vegan options?']);
    expect(ld.mainEntity[0].acceptedAnswer.text).toBe('Yes, weekdays before 5pm. See https://luna.test/hours for more.');
  });
  it('is empty without approved FAQs, for a design\'s sample questions, and for a section the owner edited by hand', () => {
    expect(faqJsonLd(defaultConfig(withFaq.id).puck)).toBe('');
    expect(faqJsonLd({ content: [{ type: 'FaqSection', props: { id: 'x', items: [{ q: 'Made up?', a: 'Yes.' }] } }] })).toBe('');
    const edited = JSON.parse(JSON.stringify(page())); sectionOf(edited, 'FaqSection')[0].props.items[0].a = 'Changed by the owner.';
    expect(faqJsonLd(edited)).toBe('');
    expect(faqJsonLd(null)).toBe(''); expect(faqJsonLd({})).toBe('');
  });
  it('escapes everything that could end the script element or break a line', () => {
    const p = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, faqs: [{ q: 'Is 5 < 6 & 7 > 3?', a: 'Yes: a < b </script><script>alert(1)</script> \u2028 end' }] } });
    const out = faqJsonLd(applySiteProfile(defaultConfig(bare.id), p, '', {}).puck);
    expect(out).not.toMatch(/<|>|&|\u2028/); expect(out).not.toMatch(/<\/script/i);
    expect(JSON.parse(out).mainEntity[0].name).toBe('Is 5 6 & 7 3?');   // a stray angle bracket is removed from every approved text
  });
  it('the sections that are not shown are not in it (a FaqSection hidden for the visitor is gone from the data first)', () => {
    const data = page(); data.content = data.content.filter((c) => c.type !== 'FaqSection');
    expect(faqJsonLd(data)).toBe('');
  });
});

describe('integrity helpers', () => {
  it('rowsSig changes with any edit and extraTarget prefers a marked section', () => {
    expect(rowsSig('faqs', [{ q: 'a', a: 'b' }])).not.toBe(rowsSig('faqs', [{ q: 'a', a: 'c' }]));
    const t = extraTarget([{ type: 'FaqSection', props: { id: 'x', items: [], autoFilled: { kind: 'faqs', sig: 'abc', mode: 'auto', ids: [], pin: [], limit: 8 } } }, { type: 'FaqCard', props: { id: 'y', items: [] } }], 'faqs');
    expect(t).toEqual({ type: 'FaqSection', id: 'x', existing: true });
    expect(extraTarget([], 'offers')).toEqual({ type: 'ProfileCards', id: null, existing: false });
  });
  it('buildProposals reports nothing for an empty profile and never throws on junk', () => {
    expect(() => buildProposals({}, defaultConfig(bare.id).puck, { insert: true })).not.toThrow();
    expect(() => refreshExtra(null, null)).not.toThrow(); expect(undoExtra({}, null)).toMatchObject({ restored: false });
    expect(applyExtra({ content: [] }, null, 'gallery')).toMatchObject({ applied: false });
    expect(find(defaultConfig(bare.id).puck, 'nope')).toBeNull();
  });
});
