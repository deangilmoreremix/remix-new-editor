// VP-017 Automatic Product Sections / VP-018 Automatic Service Sections: items, order, caps, pin-first, cards, markers, refresh, undo.
import { describe, expect, it } from 'vitest';
import { RAW, NOW, IMG, reviewed, approveLink, idOf, normalizeDiscovery, approveProfile } from './helpers/task06Fixture.js';
import { approvedView } from '../enhance/approvedView.js';
import { approvedCatalog, selectCatalog, catalogCard, catalogFeature, iconForName, catalogTargets, buildSection, sectionSig, readMarker, isStillAuto, pinScore, excerptOf, CATALOG_CAPS } from '../enhance/catalogItems.js';
import { applyCatalog, undoCatalog, refreshFromProfile, undoChanges, catalogOverview } from '../enhance/catalogSections.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { previewCreation } from '../enhance/creationSummary.js';
import { componentsOf, findComponent } from '../enhance/profilePatch.js';
import { sanitizeProfileBlockProps } from '../enhance/profileBlocks.js';
import { ICON_KEYS } from '../siteIcons.js';
import { defaultConfig, sanitizeConfig, TEMPLATES, sanitizePuck } from './helpers/ohbShape.js';

const NOWMS = Date.parse(NOW);
const view = (p) => approvedView(p);
const withFeatures = TEMPLATES.find((t) => componentsOf(t.editorData).filter((c) => c.type === 'FeaturesCard').length >= 2);
const withNoFeatures = TEMPLATES.find((t) => !componentsOf(t.editorData).some((c) => c.type === 'FeaturesCard' || c.type === 'ProfileCards'));
const pcs = (puck) => componentsOf(puck).filter((c) => c.type === 'ProfileCards');

describe('approvedCatalog and selectCatalog', () => {
  it('holds approved items only, once each, and caps what it looks at', () => {
    const p = reviewed();
    expect(approvedCatalog(view(p), 'products').map((i) => i.name)).toEqual(['Margherita', 'Tiramisu', 'Olive oil']);
    expect(approvedCatalog(view(p), 'services').map((i) => i.name)).toEqual(['Dine in', 'Catering', 'Pizza delivery']);
    const dup = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, services: [{ name: 'Dine in' }, { name: '  dine   IN ' }, { name: 'Dine-in!' }, { name: '<b>Catering</b>' }, { name: '' }, { name: '!!!' }] } });
    expect(approvedCatalog(view(dup), 'services').map((i) => i.name.replace(/<[^>]+>/g, ''))).toEqual(['Dine in', 'Catering']);   // duplicates once, empty and symbol-only names dropped
    const huge = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, products: Array.from({ length: 500 }, (_, i) => ({ name: `Item ${i}` })) } });
    expect(approvedCatalog(view(huge), 'products').length).toBeLessThanOrEqual(CATALOG_CAPS.scan);
    expect(approvedCatalog(null, 'products')).toEqual([]);
    expect(approvedCatalog({}, 'nothing')).toEqual([]);
  });
  it('shows the first 6 by default, never more than 12, and says how many are hidden', () => {
    const huge = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, products: Array.from({ length: 40 }, (_, i) => ({ name: `Gadget ${i}` })) } });
    const list = approvedCatalog(view(huge), 'products');
    const r = selectCatalog(list, {});
    expect(r.shown).toHaveLength(6); expect(r.hidden).toHaveLength(34); expect(r.total).toBe(40); expect(r.mode).toBe('auto');
    expect(selectCatalog(list, { limit: 99 }).shown).toHaveLength(12);
    expect(selectCatalog(list, { limit: 0 }).shown).toHaveLength(6);   // a zero or junk limit falls back to the default
    expect(selectCatalog(list, { limit: -4 }).shown).toHaveLength(1);
  });
  it('keeps the owner\'s order, drops an id that is not approved, and pins a prospect match first', () => {
    const p = reviewed(); const l = approvedCatalog(view(p), 'products');
    const ids = (n) => l.find((i) => i.name === n).id;
    expect(selectCatalog(l, { ids: [ids('Olive oil'), ids('Margherita'), 'prod-not-approved', ids('Olive oil')] }).shown.map((i) => i.name)).toEqual(['Olive oil', 'Margherita']);
    const pinned = selectCatalog(l, { pin: 'dessert, tiramisu' });
    expect(pinned.shown[0].name).toBe('Tiramisu'); expect(pinned.pinned).toEqual([ids('Tiramisu')]);
    expect(selectCatalog(l, { pin: 'wood-fired' }).shown[0].name).toBe('Margherita');   // a description match counts too
    expect(selectCatalog(l, { pin: 'zzz' }).shown.map((i) => i.name)).toEqual(['Margherita', 'Tiramisu', 'Olive oil']);   // no match: nothing moves
    expect(selectCatalog(l, { ids: [ids('Olive oil'), ids('Tiramisu')], pin: 'tiramisu' }).shown.map((i) => i.name)).toEqual(['Tiramisu', 'Olive oil']);
    expect(pinScore({ name: '寿司セット', description: '' }, ['寿司'])).toBe(2);
  });
});

describe('catalogCard: the fields of one card', () => {
  const p = approveLink(reviewed(), 'products', 'Margherita');
  const v = view(p);
  it('has the name, an approved and cleared picture, the price as published, a sentence-trimmed excerpt and the approved link', () => {
    const c = catalogCard(v, 'products', approvedCatalog(v, 'products')[0], { now: NOWMS });
    expect(c).toMatchObject({ title: 'Margherita', image: `${IMG}marg.jpg`, meta: 'USD 12.50', text: 'Wood-fired classic. Tomato, mozzarella and basil.', url: 'https://luna.test/buy/margherita', linkLabel: 'Buy now' });
    expect(c.icon).toBeUndefined();   // a picture replaces the icon
  });
  it('a link only when the owner approved it; a picture only when approved and rights-cleared', () => {
    const plain = reviewed(); const v2 = view(plain);
    const c = catalogCard(v2, 'products', approvedCatalog(v2, 'products')[0]);
    expect(c.url).toBe(''); expect(c.linkLabel).toBe('');
    const third = reviewed(RAW, { rights: 'third_party' }); const v3 = view(third);
    expect(catalogCard(v3, 'products', approvedCatalog(v3, 'products')[0]).image).toBe('');
    const unreviewed = reviewed(RAW, { rights: 'unreviewed' });
    expect(catalogCard(view(unreviewed), 'products', approvedCatalog(view(unreviewed), 'products')[0]).image).toBe('');
    const service = approveLink(reviewed(), 'services', 'Dine in');
    expect(catalogCard(view(service), 'services', approvedCatalog(view(service), 'services')[0])).toMatchObject({ url: 'https://luna.test/book', linkLabel: 'Book now' });
  });
  it('missing price, description and picture stay empty (never "undefined"), with an icon from the fixed set', () => {
    const c = catalogCard(v, 'services', { id: 's', name: 'Pizza delivery' });
    expect(c).toMatchObject({ title: 'Pizza delivery', text: '', meta: '', image: '', url: '' });
    expect(ICON_KEYS).toContain(c.icon);
    expect(JSON.stringify(c)).not.toMatch(/undefined|null|NaN/);
    const odd = catalogCard(v, 'products', { id: 'x', name: 'Odd', price: Number.NaN, description: undefined, images: [null, 5] });
    expect(JSON.stringify(odd)).not.toMatch(/undefined|null|NaN/); expect(odd.meta).toBe('');
  });
  it('strips markup and markers, and handles non-Latin and very long text', () => {
    const c = catalogCard(v, 'products', { id: 'h', name: '<script>alert(1)</script>Evil {{first}} [[x]] <img src=x onerror=alert(2)>', description: '<b>Nice</b> <img src=x onerror=1> text. Second {{tok}} sentence.' });
    expect(c.title).toBe('Evil x'); expect(c.text).toBe('Nice text. Second sentence.');
    expect(JSON.stringify(c)).not.toMatch(/<|onerror|\{\{|\[\[/);
    expect(catalogCard(v, 'services', { id: 'j', name: '寿司セット', description: 'おいしい寿司。新鮮です。毎日届きます。' })).toMatchObject({ title: '寿司セット', text: 'おいしい寿司。新鮮です。毎日届きます。' });
    const long = catalogCard(v, 'products', { id: 'l', name: 'N'.repeat(400), description: `${'Word '.repeat(300)}end.` });
    expect(long.title.length).toBeLessThanOrEqual(100); expect(long.text.length).toBeLessThanOrEqual(200);
    expect(excerptOf('One. Two is a longer second sentence. Three.', 20)).toEqual({ text: 'One.', shortened: true });
    expect(excerptOf('', 20).text).toBe('');
  });
  it('feature rows carry the icon, name and excerpt with the price', () => {
    const f = catalogFeature(v, 'products', approvedCatalog(v, 'products')[0]);
    expect(f).toMatchObject({ title: 'Margherita' }); expect(f.text).toMatch(/Wood-fired classic.*USD 12.50/); expect(ICON_KEYS).toContain(f.icon);
  });
});

describe('icons by keyword', () => {
  it('are deterministic, from the fixed set, with a neutral default', () => {
    expect(iconForName('Teeth cleaning', 'services')).toBe('heart'); expect(iconForName('Roof repair')).toBe('gear'); expect(iconForName('Wedding catering')).toBe('cutlery');
    expect(iconForName('Zzz Qqq')).toBe('check'); expect(iconForName('Zzz Qqq', 'products')).toBe('tag'); expect(iconForName('')).toBe('check'); expect(iconForName(null)).toBe('check');
    for (let i = 0; i < 3; i += 1) expect(iconForName('Car detailing')).toBe(iconForName('Car detailing'));
    ['Dentist', 'Plumbing', '寿司', 'Яблоко', '😀'].forEach((n) => expect(ICON_KEYS).toContain(iconForName(n)));
  });
});

describe('catalogTargets', () => {
  it('uses an earlier filled section, a ProfileCards of that role, a free feature-card section, else a new one', () => {
    const comps = componentsOf(withFeatures.editorData);
    const t = catalogTargets(comps);
    expect(t.services.type).toBe('FeaturesCard'); expect(t.products.type).toBe('FeaturesCard'); expect(t.services.id).not.toBe(t.products.id);
    const none = catalogTargets(componentsOf(withNoFeatures.editorData));
    expect(none.services).toMatchObject({ type: 'ProfileCards', id: null, existing: false });
    const own = catalogTargets([{ type: 'ProfileCards', props: { id: 'pc-x', role: 'products' } }], { kinds: ['products'] });
    expect(own.products).toMatchObject({ type: 'ProfileCards', id: 'pc-x', existing: true });
  });
});

describe('Create from website: sections filled from the approved items', () => {
  const p = reviewed();
  it('fills the design\'s own feature cards (or adds a section) with approved items only and marks them auto-filled', () => {
    const cfg = applySiteProfile(defaultConfig(withFeatures.id), p, '', { catalog: {} });
    const marked = componentsOf(cfg.puck).filter((c) => readMarker(c.props));
    expect(marked.map((c) => readMarker(c.props).kind).sort()).toEqual(['contact', 'gallery', 'products', 'services']);
    const flat = JSON.stringify(cfg.puck);
    expect(flat).toContain('Margherita'); expect(flat).toContain('Dine in'); expect(flat).not.toMatch(/SECRET/);
    marked.forEach((c) => expect(isStillAuto(c.props)).toBe(true));
    const bare = applySiteProfile(defaultConfig(withNoFeatures.id), p, '');
    expect(pcs(bare.puck).map((c) => c.props.role).sort()).toEqual(expect.arrayContaining(['products', 'services']));
  });
  it('the owner\'s pick, order, cap and pinned keyword decide what is written; the summary says "n of m"', () => {
    const l = approvedCatalog(view(p), 'products'); const a = l.find((i) => i.name === 'Olive oil').id; const b = l.find((i) => i.name === 'Margherita').id;
    const cfg = applySiteProfile(defaultConfig(withNoFeatures.id), p, '', { catalog: { products: { ids: [a, b] } } });
    expect(findComponent(cfg.puck, 'pc-products').props.items.map((i) => i.title)).toEqual(['Olive oil', 'Margherita']);
    expect(JSON.stringify(cfg.puck)).not.toContain('Tiramisu');
    const s = previewCreation(p, withNoFeatures.id, { now: NOWMS, catalog: { products: { ids: [a, b] } } });
    const f = s.filled.find((x) => x.catalog?.kind === 'products');
    expect(f.catalog).toMatchObject({ shown: 2, total: 3, hidden: 1, newSection: true }); expect(f.from).toMatch(/Olive oil, Margherita.*showing 2 of 3/);
    const pinned = applySiteProfile(defaultConfig(withNoFeatures.id), p, '', { catalog: { products: { pin: 'tiramisu' } } });
    expect(findComponent(pinned.puck, 'pc-products').props.items[0].title).toBe('Tiramisu');
  });
  it('pins by the approved industry when no keyword is typed, and "pin: false" turns that off', () => {
    const food = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, industry: 'dessert', products: [{ name: 'Margherita' }, { name: 'Tiramisu', description: 'A dessert.' }] } });
    expect(findComponent(applySiteProfile(defaultConfig(withNoFeatures.id), food, '').puck, 'pc-products').props.items[0].title).toBe('Tiramisu');
    expect(findComponent(applySiteProfile(defaultConfig(withNoFeatures.id), food, '', { catalog: { products: { pin: false } } }).puck, 'pc-products').props.items[0].title).toBe('Margherita');
  });
  it('an empty or unapproved catalog adds nothing (no empty section)', () => {
    const none = reviewed(RAW, { approveNames: [] });
    const cfg = applySiteProfile(defaultConfig(withNoFeatures.id), none, '');
    expect(pcs(cfg.puck).filter((c) => ['products', 'services'].includes(c.props.role))).toHaveLength(0);
    expect(JSON.stringify(componentsOf(cfg.puck).filter((c) => c.type !== 'ImageGallery'))).not.toMatch(/Margherita|Dine in/);   // (approved pictures may still go into the gallery)
  });
  it('hostile names are plain text in the page', () => {
    const hostile = reviewed({ ...RAW, business_profile: { ...RAW.business_profile, products: [{ name: '<img src=x onerror=alert(1)>Bad "quote" & <b>bold</b>', description: 'javascript:alert(1) <script>x</script>' }] } });
    const cfg = applySiteProfile(defaultConfig(withNoFeatures.id), hostile, '');
    expect(JSON.stringify(findComponent(cfg.puck, 'pc-products').props)).not.toMatch(/<|onerror|<script/);
  });
});

describe('the marker survives saving and loading, and never carries anything unsafe', () => {
  it('stays through sanitizePuck and sanitizeConfig; a hostile marker is cleaned or dropped', () => {
    const p = reviewed();
    const cfg = applySiteProfile(defaultConfig(withNoFeatures.id), p, '');
    const round = sanitizeConfig(JSON.parse(JSON.stringify(sanitizeConfig({ ...cfg, template: withNoFeatures.id }))));
    const sec = findComponent(round.puck, 'pc-services');
    expect(readMarker(sec.props)).toMatchObject({ kind: 'services', mode: 'auto' }); expect(isStillAuto(sec.props)).toBe(true);
    const fe = applySiteProfile(defaultConfig(withFeatures.id), p, '');
    const back = sanitizePuck(JSON.parse(JSON.stringify(fe.puck)));
    componentsOf(back).filter((c) => readMarker(c.props)).forEach((c) => expect(isStillAuto(c.props)).toBe(true));
    const bad = sanitizeProfileBlockProps('ProfileCards', { id: 'a', role: 'services', items: [{ title: 'x', icon: '<svg onload=1>' }, { title: 'y', icon: 'heart' }], autoFilled: { kind: 'evil', sig: 'zz' } });
    expect(bad.autoFilled).toBeUndefined(); expect(bad.items[0].icon).toBeUndefined(); expect(bad.items[1].icon).toBe('heart');
    const worse = sanitizeProfileBlockProps('ProfileCards', { id: 'a', role: 'products', items: [], autoFilled: { kind: 'products', mode: 'x', ids: ['<b>', 'p-1', ...Array(40).fill('q')], pin: ['<script>a</script>pin', 'ok'], limit: 999, sig: 'abc123<' } });
    expect(worse.autoFilled.ids.length).toBeLessThanOrEqual(12); expect(JSON.stringify(worse.autoFilled)).not.toMatch(/<|script/); expect(worse.autoFilled.limit).toBe(12);
  });
  it('a hand edit makes the section "not auto" and a text change in the sanitizer does not', () => {
    const cfg = applySiteProfile(defaultConfig(withNoFeatures.id), reviewed(), '');
    const sec = findComponent(cfg.puck, 'pc-products');
    expect(isStillAuto(sec.props)).toBe(true);
    expect(isStillAuto({ ...sec.props, items: sec.props.items.map((i, n) => (n ? i : { ...i, title: `${i.title} (edited)` })) })).toBe(false);
    expect(sectionSig([])).not.toBe(sectionSig([{ title: 'a' }]));
  });
});

describe('the editor: choose, apply, undo, refresh', () => {
  const p = reviewed();
  const fresh = () => applySiteProfile(defaultConfig(withNoFeatures.id), p, '').puck;
  it('catalogOverview lists the approved items with how many show and the section state', () => {
    const o = catalogOverview(p, fresh());
    const prod = o.find((x) => x.kind === 'products');
    expect(prod).toMatchObject({ total: 3, state: 'auto', hiddenCount: 0 }); expect(prod.items.map((i) => i.name)).toEqual(['Margherita', 'Tiramisu', 'Olive oil']);
    expect(prod.items.find((i) => i.name === 'Margherita')).toMatchObject({ hasPicture: true, price: 'USD 12.50', hasDescription: true, shown: true });
    expect(JSON.stringify(o)).not.toMatch(/SECRET/);
    expect(catalogOverview(p, withNoFeatures.editorData).find((x) => x.kind === 'services').state).toBe('new');
  });
  it('applyCatalog writes the pick into the section and undoCatalog puts it back; a section added is removed again', () => {
    const base = fresh(); const l = approvedCatalog(view(p), 'products');
    const r = applyCatalog(base, p, 'products', { ids: [l[2].id, l[0].id] });
    expect(r.applied).toBe(true); expect(findComponent(r.data, 'pc-products').props.items.map((i) => i.title)).toEqual(['Olive oil', 'Margherita']);
    expect(readMarker(findComponent(r.data, 'pc-products').props)).toMatchObject({ mode: 'picked' });
    const u = undoCatalog(r.data, r.change); expect(u.restored).toBe(true); expect(findComponent(u.data, 'pc-products').props.items.map((i) => i.title)).toEqual(['Margherita', 'Tiramisu', 'Olive oil']);
    const added = applyCatalog(withNoFeatures.editorData, p, 'services', {});
    expect(added.change.inserted).toBe(true); expect(pcs(added.data).some((c) => c.props.role === 'services')).toBe(true);
    expect(pcs(undoCatalog(added.data, added.change).data).some((c) => c.props.role === 'services')).toBe(false);
    const edited = JSON.parse(JSON.stringify(r.data)); findComponent(edited, 'pc-products').props.items[0].title = 'Mine';
    expect(undoCatalog(edited, r.change).restored).toBe(false);   // edited since: left alone
  });
  it('never overwrites an edited or a design-own section without confirmation, and refuses nothing-to-show', () => {
    const base = fresh(); const typed = JSON.parse(JSON.stringify(base)); findComponent(typed, 'pc-products').props.items[0].text = 'My own words';
    expect(applyCatalog(typed, p, 'products', {}).reason).toBe('edited');
    expect(applyCatalog(typed, p, 'products', {}, { confirmed: true }).applied).toBe(true);
    const design = withFeatures.editorData;
    expect(applyCatalog(design, p, 'services', {}).reason).toBe('unmarked');
    expect(applyCatalog(design, reviewed(RAW, { approveNames: [] }), 'services', {}).reason).toBe('no-items');
    expect(applyCatalog(design, p, 'nonsense', {}).reason).toBe('kind');
  });
  it('Refresh re-applies only to sections still marked auto-filled; a hand-edited one is kept (unless confirmed)', () => {
    const base = fresh();
    const doc = { puck: JSON.parse(JSON.stringify(base)), publish: {} };
    findComponent(doc.puck, 'pc-products').props.items[0].title = 'Hand written';   // the owner edits a product card
    const grown = reviewed(RAW, { extra: (q) => approveProfile(q, [idOf(q, 'services', 'Pizza delivery')]) });
    const noCatering = reviewed(RAW, { approveNames: ['Margherita', 'Tiramisu', 'Olive oil', 'Dine in', 'Pizza delivery', 'Downtown'] });
    const r = refreshFromProfile(doc, noCatering, { now: NOWMS });
    expect(r.kept.map((k) => k.kind)).toEqual(['products']);   // left alone
    expect(findComponent(r.doc.puck, 'pc-products').props.items[0].title).toBe('Hand written');
    expect(r.refreshed.map((k) => k.kind)).toContain('services');
    expect(findComponent(r.doc.puck, 'pc-services').props.items.map((i) => i.title)).toEqual(['Dine in', 'Pizza delivery']);   // Catering was un-approved: it leaves the page
    expect(JSON.stringify(r.doc.puck)).not.toContain('Catering');
    const forced = refreshFromProfile(doc, noCatering, { now: NOWMS, confirmIds: ['pc-products'] });
    expect(findComponent(forced.doc.puck, 'pc-products').props.items[0].title).toBe('Margherita');
    const again = refreshFromProfile(r.doc, noCatering, { now: NOWMS });
    expect(again.refreshed.filter((x) => x.kind !== 'text')).toHaveLength(0);   // nothing new to change
    const undone = undoChanges(r.doc, r.changes);
    expect(findComponent(undone.doc.puck, 'pc-services').props.items.map((i) => i.title)).toEqual(['Dine in', 'Catering', 'Pizza delivery']);
    void grown;
  });
  it('Refresh keeps an owner\'s pick and order, and empties a section whose items are all un-approved', () => {
    const base = fresh(); const l = approvedCatalog(view(p), 'products');
    const picked = applyCatalog(base, p, 'products', { ids: [l[2].id, l[1].id] }).data;
    const r = refreshFromProfile({ puck: picked }, p, { now: NOWMS });
    expect(findComponent(r.doc.puck, 'pc-products').props.items.map((i) => i.title)).toEqual(['Olive oil', 'Tiramisu']);
    const none = reviewed(RAW, { approveNames: ['Dine in'] });
    const e = refreshFromProfile({ puck: picked }, none, { now: NOWMS });
    expect(e.emptied.map((x) => x.kind)).toEqual(['products', 'contact']); expect(findComponent(e.doc.puck, 'pc-products').props.items).toEqual([]);
    expect(JSON.stringify(findComponent(e.doc.puck, 'pc-products').props)).not.toContain('Olive oil');
  });
  it('a page with no auto-filled section is left exactly as it is', () => {
    const doc = { puck: JSON.parse(JSON.stringify(withFeatures.editorData)), publish: {} };
    const r = refreshFromProfile(doc, p, { now: NOWMS });
    expect(r.doc.puck).toEqual(doc.puck); expect(r.changes).toEqual([]);
  });
  it('two businesses never mix: B\'s refresh cannot bring A\'s items back', () => {
    const a = fresh();
    const b = reviewed({ ...RAW, business_profile: { name: 'Harbor Dental', products: [{ name: 'Whitening kit' }], services: [{ name: 'Cleaning' }] } }, { website: 'https://harbor.test' });
    const r = refreshFromProfile({ puck: a }, b, { now: NOWMS });
    const flat = JSON.stringify(['pc-products', 'pc-services'].map((id) => findComponent(r.doc.puck, id).props));
    expect(flat).not.toMatch(/Margherita|Dine in|Catering/); expect(flat).toMatch(/Whitening kit/);
  });
});

describe('a Products / Services section needs no pictures to look right', () => {
  it('cards with nothing but a name carry a deterministic icon and no image or price fields', () => {
    const n = normalizeDiscovery({ ...RAW, business_profile: { name: 'X', products: [{ name: 'Just a name' }] } }, { websiteUrl: 'https://x.test', now: NOW });
    const q = approveProfile(n, ['business.name', n.products[0].id]);
    const cfg = applySiteProfile(defaultConfig(withNoFeatures.id), q, '');
    const card = findComponent(cfg.puck, 'pc-products').props.items[0];
    expect(card).toMatchObject({ title: 'Just a name', image: '', meta: '', text: '', url: '', icon: 'tag' });
  });
});

describe('the cards layout (pictures and approved links instead of the design\'s feature list)', () => {
  it('puts a kind into a new picture-card section and leaves the design\'s feature cards alone', () => {
    const p = approveLink(reviewed(), 'products', 'Margherita');
    const tpl = defaultConfig(withFeatures.id);
    const plain = applySiteProfile(tpl, p, '');
    const cards = applySiteProfile(tpl, p, '', { catalog: { products: { layout: 'cards' } } });
    const marked = (cfg, kind) => componentsOf(cfg.puck).find((c) => c.props?.autoFilled?.kind === kind);
    expect(marked(plain, 'products').type).toBe('FeaturesCard');
    expect(marked(cards, 'products').type).toBe('ProfileCards');
    const m = marked(cards, 'products').props.items.find((i) => /Margherita/.test(i.title));
    expect(m).toMatchObject({ image: `${IMG}marg.jpg`, url: 'https://luna.test/buy/margherita', linkLabel: 'Buy now' });
    expect(marked(cards, 'services').type).toBe('FeaturesCard');   // the other kind is unchanged
    const ov = catalogOverview(p, tpl.puck, { products: { layout: 'cards' } }).find((o) => o.kind === 'products');
    expect(ov.target.type).toBe('ProfileCards');
    expect(catalogOverview(p, tpl.puck, {}).find((o) => o.kind === 'products').target.type).toBe('FeaturesCard');
    const r = applyCatalog(tpl.puck, p, 'products', { layout: 'cards' });
    expect(r.applied && r.change.inserted).toBe(true);
  });
});
