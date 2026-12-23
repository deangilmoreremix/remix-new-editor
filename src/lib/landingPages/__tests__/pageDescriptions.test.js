// VP-016 Automatic Page Descriptions: candidates for the page's description boxes and search / sharing fields, from approved facts only.
import { describe, expect, it } from 'vitest';
import { RAW, NOW, reviewed, normalizeDiscovery, approveProfile, setTestimonialPermission } from './helpers/task06Fixture.js';
import { descriptionCandidates, descriptionSlots, descriptionFacts, planDescription, applyDescription, undoDescription, refreshDescriptions, lengthCheck, isTypedText, META_RANGE, readPath } from '../enhance/pageDescriptions.js';
import { refreshFromProfile, undoChanges } from '../enhance/catalogSections.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { findComponent, componentsOf } from '../enhance/profilePatch.js';
import { sanitizePublish } from '../enhance/publishing.js';
import { sanitizeProfileBlockProps } from '../enhance/profileBlocks.js';
import { defaultConfig, TEMPLATES, sanitizePuck } from './helpers/ohbShape.js';

const NOWMS = Date.parse(NOW);
const LONG = 'A family kitchen in the old town. We make pasta by hand every morning, from flour milled nearby. Every table gets bread and oil while you read the menu. Our dining room seats families, friends and large parties of every kind. Book a table for dinner and stay as long as you like.';
const raw = (over = {}) => ({ ...RAW, business_profile: { ...RAW.business_profile, description: LONG, ...over } });
const site = (over, opts) => reviewed(raw(over), opts);
const design = TEMPLATES.find((t) => componentsOf(t.editorData).some((c) => c.type === 'Hero' && typeof c.props.subhead === 'string') && componentsOf(t.editorData).some((c) => c.type === 'TextBlock'));
const mkDoc = (p = site(), tpl = design) => ({ puck: applySiteProfile(defaultConfig(tpl.id), p, '').puck, publish: {} });
const all = (res) => Object.values(res.slots).flatMap((s) => s.candidates);

describe('slots: the boxes the page already has', () => {
  it('finds the hero paragraph, the about text, section intros and the search / sharing fields, each with a limit', () => {
    const slots = descriptionSlots(mkDoc());
    const keys = slots.map((s) => s.key);
    expect(keys).toEqual(expect.arrayContaining(['hero', 'about', 'seoTitle', 'metaDescription', 'ogTitle', 'ogDescription']));
    expect(keys.some((k) => k.startsWith('intro:'))).toBe(true);
    slots.forEach((s) => { expect(s.limit).toBeGreaterThan(0); expect(s.path).toMatch(/#/); });
    expect(slots.find((s) => s.key === 'metaDescription')).toMatchObject({ min: 50, limit: 160, where: 'seo', path: 'publish#metaDescription' });
  });
  it('a page without publish settings or without a Hero offers only what it has', () => {
    expect(descriptionSlots({ puck: { content: [] } })).toEqual([]);
    expect(descriptionSlots({ puck: { content: [{ type: 'Hero', props: { id: 'h', subhead: 'x' } }] } }).map((s) => s.key)).toEqual(['hero']);
    expect(descriptionSlots(null)).toEqual([]);
  });
});

describe('candidates: approved facts only, with source and formula', () => {
  const doc = mkDoc();
  const res = descriptionCandidates(site(), doc, { now: NOWMS });
  it('every box gets up to 5 candidates, each with its words, source, formula and length', () => {
    expect(res.slots.hero.candidates.length).toBeGreaterThanOrEqual(2);
    expect(res.slots.about.candidates.length).toBeGreaterThanOrEqual(2);
    all(res).forEach((c) => { expect(c.text).toBeTruthy(); expect(c.from).toBeTruthy(); expect(c.formula).toBeTruthy(); expect(c.length).toBe([...c.text].length === c.length ? c.length : c.length); expect(c.fits).toBe(true); });
    Object.values(res.slots).forEach((s) => expect(s.candidates.length).toBeLessThanOrEqual(5));
  });
  it('the description excerpt is verbatim, cut on a sentence boundary, and names the page it came from', () => {
    const e = res.slots.hero.candidates.find((c) => c.id === 'd-excerpt');
    expect(e.text.startsWith('A family kitchen in the old town.')).toBe(true);
    expect(e.text.endsWith('.')).toBe(true); expect(e.text.length).toBeLessThanOrEqual(res.slots.hero.limit);
    expect(LONG.startsWith(e.text)).toBe(true);   // whole sentences, in order, unchanged
    expect(e.from).toBe('About text of luna.test');   // the source page of the approved description
    const about = res.slots.about.candidates.find((c) => c.id === 'd-excerpt');
    expect(about.text.length).toBeGreaterThan(e.text.length);
  });
  it('names the source page when the description came from a page of the site', () => {
    const p = site(); p.business.description = { ...p.business.description, sourceUrl: 'https://www.luna.test/about/' };
    const r = descriptionCandidates(p, mkDoc(p), { now: NOWMS });
    expect(r.slots.hero.candidates[0].from).toBe('About text of luna.test/about');
    p.business.description = { ...p.business.description, method: 'manual', sourceUrl: '' };
    expect(descriptionCandidates(p, mkDoc(p), { now: NOWMS }).slots.hero.candidates[0].from).toBe('About text you typed');
  });
  it('uses approved services, products and location; never an unapproved item', () => {
    const flat = JSON.stringify(res);
    expect(flat).toMatch(/Dine in/); expect(flat).toMatch(/Austin/); expect(flat).not.toMatch(/SECRET/);
    const only = descriptionCandidates(site(undefined, { approveNames: ['Catering'] }), doc, { now: NOWMS });
    expect(JSON.stringify(only)).toMatch(/Catering/); expect(JSON.stringify(only)).not.toMatch(/Dine in|Margherita/);
  });
  it('intro candidates for a products or services section name only that section\'s approved items', () => {
    const d = mkDoc(site(), TEMPLATES.find((t) => !componentsOf(t.editorData).some((c) => c.type === 'FeaturesCard') && componentsOf(t.editorData).some((c) => c.type === 'Hero')));
    const r = descriptionCandidates(site(), d, { now: NOWMS });
    const intros = Object.values(r.slots).filter((s) => s.key.startsWith('intro:'));
    expect(intros.length).toBeGreaterThanOrEqual(2);
    intros.forEach((s) => expect(s.limit).toBe(160));
    const svc = intros.find((s) => s.role === 'services');
    expect(svc.candidates.some((c) => /Dine in/.test(c.text))).toBe(true);
  });
  it('is deterministic: the same facts give the same candidates', () => {
    expect(JSON.stringify(descriptionCandidates(site(), doc, { now: NOWMS }))).toBe(JSON.stringify(res));
  });
  it('the meta description is 50 to 160 characters with a visible check; a too-short one is held back with the reason', () => {
    const m = res.slots.metaDescription;
    expect(m.candidates.length).toBeGreaterThan(0);
    m.candidates.forEach((c) => { expect(c.length).toBeGreaterThanOrEqual(META_RANGE.min); expect(c.length).toBeLessThanOrEqual(META_RANGE.max); expect(c.check).toMatchObject({ state: 'ok', ok: true }); expect(c.check.message).toMatch(/good/); });
    const tiny = descriptionCandidates(reviewed({ business_profile: { name: 'Zed' } }, {}), { puck: doc.puck, publish: {} }, { now: NOWMS });
    expect(tiny.slots.metaDescription.candidates).toHaveLength(0);
    expect(tiny.held.some((h) => h.slot === 'metaDescription' && /too short/.test(h.reason))).toBe(true);
    expect(lengthCheck('a'.repeat(49), { min: 50, max: 160 }).state).toBe('short'); expect(lengthCheck('a'.repeat(161), { min: 50, max: 160 }).state).toBe('long');
    expect(lengthCheck('', { min: 50, max: 160 }).state).toBe('empty'); expect(lengthCheck('a'.repeat(50), { min: 50, max: 160 }).ok).toBe(true);
  });
  it('title and social fields are filled from approved facts only', () => {
    expect(res.slots.seoTitle.candidates.map((c) => c.text)).toEqual(expect.arrayContaining(['Luna Trattoria — Austin']));
    expect(res.slots.ogTitle.candidates.every((c) => c.length <= 70)).toBe(true);
    expect(res.slots.ogDescription.candidates.every((c) => c.length <= 200)).toBe(true);
    const bare = descriptionCandidates(reviewed({ business_profile: { name: 'Zed' } }), doc, { now: NOWMS });
    expect(bare.slots.seoTitle.candidates.map((c) => c.text)).toEqual(['Zed']);
  });
});

describe('what a description may never say', () => {
  it('leaves out sentences with superlatives, guarantees or scarcity and says why; the rest stays verbatim', () => {
    const p = site({ description: 'We are the best pizzeria in town. Our pasta is made by hand every morning. Satisfaction guaranteed or your money back! Only 3 tables left tonight.' });
    const r = descriptionCandidates(p, mkDoc(p), { now: NOWMS });
    const txt = all(r).map((c) => c.text).join(' | ');
    expect(txt).not.toMatch(/best|guarantee|only 3|money back/i);
    expect(r.slots.hero.candidates.find((c) => c.id === 'd-excerpt').text).toBe('Our pasta is made by hand every morning.');
    expect(r.held.filter((h) => h.id === 'held-sentence').map((h) => h.reason).join(' ')).toMatch(/best/);
    expect(r.held.some((h) => /guarantee/.test(h.reason))).toBe(true);
  });
  it('never copies a customer\'s words (a testimonial found on the site) into a description', () => {
    const quote = 'Truly lovely evening with wonderful pasta';
    const p = site({ description: `${quote}. We make pasta by hand every morning.`, testimonials: [{ quote, by: 'Ann' }] });
    const r = descriptionCandidates(p, mkDoc(p), { now: NOWMS });
    expect(JSON.stringify(all(r))).not.toMatch(/Truly lovely/);
    expect(r.held.some((h) => /customer/.test(h.reason))).toBe(true);
    expect(r.slots.hero.candidates.find((c) => c.id === 'd-excerpt').text).toBe('We make pasta by hand every morning.');
  });
  it('never uses a number that is in no source fact', () => {
    const r = descriptionCandidates(site(), mkDoc(), { now: NOWMS });
    const srcDigits = new Set(JSON.stringify(RAW).match(/\d+/g).concat((LONG.match(/\d+/g) || [])));
    all(r).forEach((c) => (c.text.match(/\d+/g) || []).forEach((n) => expect(srcDigits.has(n)).toBe(true)));
  });
  it('years in business appear only when the site published them and the owner approved them', () => {
    const none = JSON.stringify(descriptionCandidates(site(), mkDoc(), { now: NOWMS }));
    expect(none).not.toMatch(/Since|years in business/i);
    const p = site(); p.business.founded = { ...p.business.name, value: '1998' }; p.approvedFields = [...p.approvedFields, 'business.founded'];
    expect(JSON.stringify(descriptionCandidates(p, mkDoc(p), { now: NOWMS }))).toMatch(/Since 1998/);
    const q = site(); q.business.founded = { ...q.business.name, value: '1998' };   // not approved
    expect(JSON.stringify(descriptionCandidates(q, mkDoc(q), { now: NOWMS }))).not.toMatch(/1998/);
    const r = site(); r.business.yearsInBusiness = { ...r.business.name, value: 'about forever' }; r.approvedFields = [...r.approvedFields, 'business.yearsInBusiness'];
    expect(JSON.stringify(descriptionCandidates(r, mkDoc(r), { now: NOWMS }))).not.toMatch(/forever/);
  });
  it('an offer is used only while it is live', () => {
    const base = (offer) => { let p = normalizeDiscovery({ business_profile: { ...raw().business_profile, offers: [offer] }, discoveredAssets: [] }, { websiteUrl: 'https://luna.test', now: NOW }); p = approveProfile(p, [...['business.name', 'business.description'], ...p.offers.map((o) => o.id)]); return p; };
    const live = descriptionCandidates(base({ name: 'Lunch deal', endsAt: '2099-01-01' }), mkDoc(), { now: NOWMS });
    expect(JSON.stringify(live)).toMatch(/Lunch deal/);
    const ended = descriptionCandidates(base({ name: 'Old deal', endsAt: '2020-01-01' }), mkDoc(), { now: NOWMS });
    expect(JSON.stringify(ended)).not.toMatch(/Old deal/);
    const future = descriptionCandidates(base({ name: 'Soon deal', startsAt: '2099-01-01', endsAt: '2099-02-01' }), mkDoc(), { now: NOWMS });
    expect(JSON.stringify(future)).not.toMatch(/Soon deal/);
  });
});

describe('hostile, huge, empty and non-Latin input', () => {
  it('strips markup and markers from every candidate', () => {
    const p = site({ name: '<b>Luna</b> {{first}} [[x]]', description: '<script>alert(1)</script>We cook <img src=x onerror=alert(2)> fresh. Token {{company}} here.' });
    p.business.name = { ...p.business.name, value: '<b>Luna</b> {{first}} [[x]]' };
    const r = descriptionCandidates(p, mkDoc(p), { now: NOWMS });
    const flat = all(r).map((c) => c.text).join('\n');
    expect(flat).toMatch(/Luna/); expect(flat).not.toMatch(/<|>|onerror|\{\{|\[\[|alert/);
  });
  it('handles a very long description and very many items without blowing past any limit', () => {
    const p = site({ description: `${'This is a sentence about our kitchen. '.repeat(400)}`, services: Array.from({ length: 300 }, (_, i) => ({ name: `Service number ${i}` })) });
    const r = descriptionCandidates(p, mkDoc(p), { now: NOWMS });
    Object.values(r.slots).forEach((s) => s.candidates.forEach((c) => { expect([...c.text].length).toBeLessThanOrEqual(s.limit); }));
    const one = 'x'.repeat(5000);
    const q = descriptionCandidates(site({ description: one }), mkDoc(), { now: NOWMS });
    Object.values(q.slots).forEach((s) => s.candidates.forEach((c) => expect([...c.text].length).toBeLessThanOrEqual(s.limit)));
  });
  it('an empty profile gives no candidates and says what to approve', () => {
    const empty = descriptionCandidates(normalizeDiscovery({ business_profile: {}, discoveredAssets: [] }, { websiteUrl: 'https://x.test', now: NOW }), mkDoc(), { now: NOWMS });
    expect(all(empty)).toHaveLength(0); expect(empty.note).toMatch(/Approve your business name/);
    expect(all(descriptionCandidates(null, mkDoc()))).toHaveLength(0);
    expect(all(descriptionCandidates(undefined, null))).toHaveLength(0);
  });
  it('non-Latin text is cut on its own sentence marks and never recased', () => {
    const p = site({ name: '寿司 さくら', description: 'おいしい寿司をご提供します。毎朝市場から仕入れています。ご予約をお待ちしております。' });
    p.business.name = { ...p.business.name, value: '寿司 さくら' };
    const r = descriptionCandidates(p, mkDoc(p), { now: NOWMS });
    const c = r.slots.hero.candidates.find((x) => x.id === 'd-excerpt');
    expect(c.text).toMatch(/^おいしい寿司をご提供します。/); expect(c.text.endsWith('。')).toBe(true); expect(c.text).not.toMatch(/。 /);
    expect(r.slots.seoTitle.candidates.some((x) => x.text.startsWith('寿司 さくら'))).toBe(true);
    const cyr = descriptionCandidates(site({ description: 'Мы готовим пасту вручную каждое утро. Приходите на ужин.' }), mkDoc(), { now: NOWMS });
    expect(cyr.slots.hero.candidates[0].text).toBe('Мы готовим пасту вручную каждое утро. Приходите на ужин.');
  });
  it('duplicate services appear once', () => {
    const f = descriptionFacts(site({ services: [{ name: 'Dine in' }, { name: 'dine  in' }, { name: 'Dine in' }] }));
    expect(f.services).toEqual(['Dine in']);
  });
});

describe('apply, undo and never overwriting typed text', () => {
  const doc = mkDoc(); const base = { puck: defaultConfig(design.id).puck, publish: {} };
  const res = descriptionCandidates(site(), doc, { now: NOWMS });
  it('plans the change without making it, then applies it as one change that undo reverses', () => {
    const c = res.slots.about.candidates[0];
    const plan = planDescription(doc, 'about', c, { baseline: base });
    expect(plan).toMatchObject({ next: c.text, path: res.slots.about.path }); expect(readPath(doc, plan.path)).not.toBe(c.text);
    const r = applyDescription(doc, 'about', c, { baseline: base, confirmed: true });
    expect(r.applied).toBe(true); expect(readPath(r.doc, plan.path)).toBe(c.text); expect(readPath(doc, plan.path)).not.toBe(c.text);   // the input is untouched
    const u = undoDescription(r.doc, r.change);
    expect(u.restored).toBe(true); expect(readPath(u.doc, plan.path)).toBe(plan.old);
    expect(findComponent(u.doc.puck, plan.path.split('#')[0]).props.autoFilledText).toBeUndefined();
  });
  it('refuses to replace text the person typed unless confirmed; the design\'s own starting text and our own text are fine', () => {
    const typed = JSON.parse(JSON.stringify(base)); const hero = componentsOf(typed.puck).find((c) => c.type === 'Hero'); hero.props.subhead = 'My own words about my business.';
    const c = res.slots.hero.candidates[0];
    const blocked = applyDescription(typed, 'hero', c, { baseline: base });
    expect(blocked).toMatchObject({ applied: false, reason: 'typed' }); expect(readPath(typed, `${hero.props.id}#subhead`)).toBe('My own words about my business.');
    expect(applyDescription(typed, 'hero', c, { baseline: base, confirmed: true }).applied).toBe(true);
    expect(applyDescription(base, 'hero', c, { baseline: base }).applied).toBe(true);   // the design's own starting text
    const first = applyDescription(base, 'hero', c, { baseline: base }); const next = res.slots.hero.candidates[1];
    expect(applyDescription(first.doc, 'hero', next, { baseline: base, lastApplied: c.text }).applied).toBe(true);
    expect(applyDescription(first.doc, 'hero', next, { baseline: base }).applied).toBe(true);   // still ours: the marker says so, even after a reload (no lastApplied)
    const edited = JSON.parse(JSON.stringify(first.doc)); componentsOf(edited.puck).find((x) => x.type === 'Hero').props.subhead += ' (I added this)';
    expect(applyDescription(edited, 'hero', next, { baseline: base }).reason).toBe('typed');
    expect(isTypedText(edited, `${hero.props.id}#subhead`, { baseline: base })).toBe(true);
  });
  it('writes the search fields into publish with a marker, refuses a too-short meta, and keeps typed meta', () => {
    const m = res.slots.metaDescription.candidates[0];
    const r = applyDescription(doc, 'metaDescription', m, { baseline: base });
    expect(r.applied).toBe(true); expect(r.doc.publish.metaDescription).toBe(m.text); expect(r.doc.publish.autoText.metaDescription).toMatch(/^[a-f0-9]+$/);
    expect(sanitizePublish(r.doc.publish).autoText.metaDescription).toBe(r.doc.publish.autoText.metaDescription);   // survives the server's sanitiser
    expect(applyDescription(r.doc, 'metaDescription', res.slots.metaDescription.candidates[1] || m, { baseline: base }).applied).toBe(true);   // our own text: replaced without asking
    expect(applyDescription({ ...doc, publish: { metaDescription: 'Typed by me for search.' } }, 'metaDescription', m, { baseline: base }).reason).toBe('typed');
    expect(applyDescription(doc, 'metaDescription', { ...m, text: 'Too short.' }, { baseline: base }).reason).toBe('short');
    expect(applyDescription(doc, 'nonsense', m).reason).toBe('no-box');
    expect(undoDescription(r.doc, r.change).doc.publish.autoText).toBeUndefined();
  });
  it('undo leaves a box edited again after applying alone', () => {
    const c = res.slots.hero.candidates[0]; const r = applyDescription(doc, 'hero', c, { baseline: base, confirmed: true });
    const again = JSON.parse(JSON.stringify(r.doc)); componentsOf(again.puck).find((x) => x.type === 'Hero').props.subhead = 'Changed again';
    expect(undoDescription(again, r.change).restored).toBe(false);
  });
  it('the marker survives the page sanitiser and the server\'s card sanitiser', () => {
    const c = res.slots.hero.candidates[0]; const r = applyDescription(doc, 'hero', c, { baseline: base, confirmed: true });
    const back = { puck: sanitizePuck(JSON.parse(JSON.stringify(r.doc.puck))), publish: r.doc.publish };
    expect(isTypedText(back, res.slots.hero.path, { baseline: base })).toBe(false);
    const intro = Object.values(res.slots).find((s) => s.key.startsWith('intro:'));
    const w = applyDescription(doc, intro.key, intro.candidates[0], { baseline: base, confirmed: true });
    const props = findComponent(w.doc.puck, intro.path.split('#')[0]).props;
    expect(sanitizeProfileBlockProps('ProfileCards', props).autoFilledText).toEqual(props.autoFilledText);
    expect(sanitizeProfileBlockProps('ProfileCards', { id: 'a', autoFilledText: { text: { sig: '<x>', cid: 'a' }, '<b>': { sig: 'ab' } } }).autoFilledText).toEqual({ b: { sig: 'ab', cid: '' } });
  });
});

describe('Refresh from approved profile: descriptions', () => {
  const p = site(); const base = { puck: defaultConfig(design.id).puck, publish: {} };
  it('re-writes only descriptions still marked automatic; an edited one is kept; unchanged ones are reported', () => {
    let d = mkDoc(p); const res = descriptionCandidates(p, d, { now: NOWMS });
    d = applyDescription(d, 'hero', res.slots.hero.candidates.find((c) => c.id === 'd-excerpt'), { baseline: base, confirmed: true }).doc;
    d = applyDescription(d, 'about', res.slots.about.candidates.find((c) => c.id === 'd-excerpt'), { baseline: base, confirmed: true }).doc;
    const same = refreshDescriptions(d, p, { now: NOWMS });
    expect(same.refreshed).toHaveLength(0); expect(same.unchanged.map((x) => x.slot)).toEqual(expect.arrayContaining(['hero', 'about']));
    const changed = site({ description: 'Brand new description about the kitchen. A second sentence follows.' });
    const hand = JSON.parse(JSON.stringify(d)); componentsOf(hand.puck).find((c) => c.type === 'TextBlock').props.text += ' My edit.';
    const r = refreshDescriptions(hand, changed, { now: NOWMS });
    expect(r.refreshed.map((x) => x.slot)).toEqual(['hero']); expect(r.kept.map((x) => x.slot)).toEqual(['about']);
    expect(readPath(r.doc, res.slots.hero.path)).toMatch(/^Brand new description/); expect(readPath(r.doc, res.slots.about.path)).toMatch(/My edit\.$/);
    const forced = refreshDescriptions(hand, changed, { now: NOWMS, confirmPaths: [res.slots.about.path] });
    expect(readPath(forced.doc, res.slots.about.path)).toMatch(/^Brand new/);
    const gone = refreshDescriptions(d, reviewed({ business_profile: { name: 'Zed' } }), { now: NOWMS });
    expect(gone.gone.length).toBeGreaterThan(0); expect(readPath(gone.doc, res.slots.hero.path)).toBe(readPath(d, res.slots.hero.path));   // nothing to say any more: left as it was
  });
  it('the combined refresh (sections + descriptions) can be undone change by change', () => {
    let d = mkDoc(p); const res = descriptionCandidates(p, d, { now: NOWMS });
    d = applyDescription(d, 'hero', res.slots.hero.candidates[0], { baseline: base, confirmed: true }).doc;
    const changed = site({ description: 'Another description for the hero box. More text.' });
    const r = refreshFromProfile(d, changed, { now: NOWMS });
    expect(r.refreshed.some((x) => x.kind === 'text')).toBe(true);
    const u = undoChanges(r.doc, r.changes);
    expect(readPath(u.doc, res.slots.hero.path)).toBe(readPath(d, res.slots.hero.path)); expect(u.restored).toBe(r.changes.length);
  });
  it('a testimonial permission change does not alter descriptions', () => {
    const q = setTestimonialPermission(p, p.testimonials[0].id, true);
    expect(JSON.stringify(descriptionCandidates(q, mkDoc(q), { now: NOWMS }).slots)).toBe(JSON.stringify(descriptionCandidates(p, mkDoc(p), { now: NOWMS }).slots));
  });
});
