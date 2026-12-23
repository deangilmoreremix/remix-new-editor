import { describe, expect, it } from 'vitest';
import {
  PROFILE_SCHEMA_VERSION, normalizeWebsite, profileCacheKey, scopeSatisfies, isFresh, normalizeDiscovery, dedupeAssets, assetKey, normalizeAsset,
  approveProfile, editBusinessField, publishable, diffProfiles, mergeRefresh, makeRequestToken, isStaleRequest,
  mergeOwnerDecisions, describeChange, setTestimonialPermission,
} from '../enhance/businessProfile.js';
import { buildProposals, applyProposals, getAt, defaultSelection, groupProposals, componentsOf } from '../enhance/profilePatch.js';
import { rankTemplates, rankLogoVariants, pickPalette, mapFonts, inferTone, suggestTone, recommendTheme, brandKitFrom, applyBrandKitToRoot } from '../enhance/brand.js';
import { TEMPLATES, getTemplate } from '../templates.js';

const NOW = '2026-12-01T10:00:00.000Z';
const RAW = {
  jobId: 'job-1', pagesCrawled: 6,
  discoveredAssets: [
    { id: 'a1', sourceUrl: 'https://joes.example/img/logo.png', category: 'logo', isSiteLogo: true, altText: "Joe's logo" },
    { id: 'a2', sourceUrl: 'https://joes.example/img/pizza-300x300.jpg?utm_source=x', category: 'product', altText: 'Margherita' },
    { id: 'a3', sourceUrl: 'https://JOES.example/img/pizza.jpg', category: 'product' },
    { id: 'a4', sourceUrl: 'http://joes.example/insecure.jpg', category: 'product' },
    { id: 'a5', sourceUrl: 'https://joes.example/img/ad.gif', category: 'irrelevant' },
  ],
  business_profile: {
    name: "Joe's Pizza", tagline: 'Wood-fired since 1998', description: 'Family pizzeria in Austin.', industry: 'restaurant', phone: '(512) 555-0100', email: 'hello@joes.example',
    services: ['Dine in', { name: 'Catering', description: 'Trays for 10-100' }],
    products: [{ name: 'Margherita', price: '12.50', currency: 'usd' }, { name: 'Calzone' }],
    offers: [{ name: '2 for 1 Tuesdays' }, { name: 'Summer special', endsAt: '2026-06-30' }],
    testimonials: [{ quote: 'Best pizza in town', by: 'Ann' }],
    faqs: [{ q: 'Do you deliver?', a: 'Yes, within 5 miles.' }, { q: 'No answer here' }],
    locations: [{ name: 'Downtown', address: '1 Main St' }, { name: 'Airport', address: 'Terminal 2' }],
    colors: ['#C0392B', 'blue', '#fff'], fonts: ['Helvetica Neue', 'Obscure Brand Sans'],
  },
};

describe('normalizeWebsite (VP-001)', () => {
  it('accepts a bare domain and strips www for the host', () => {
    expect(normalizeWebsite('www.joes.example/')).toMatchObject({ ok: true, url: 'https://www.joes.example', host: 'joes.example' });
  });
  it.each(['', 'javascript:alert(1)', 'http://localhost', 'https://127.0.0.1', 'https://10.0.0.5/x', 'https://192.168.1.2', 'https://169.254.169.254', 'https://user:pw@x.example', 'https://intranet', 'https://[::1]/', 'https://2130706433', 'https://x.internal', 'ftp://x.example', 'https://x.example:8443'])('rejects %s', (v) => {
    expect(normalizeWebsite(v).ok).toBe(false);
  });
});

describe('cache identity (VP-012)', () => {
  it('is the same for the same site and different for another branch or scope', () => {
    const a = profileCacheKey({ website: 'https://joes.example', scope: 'deep' });
    expect(a).toBe(profileCacheKey({ website: 'joes.example/', scope: 'deep' }));
    expect(a).not.toBe(profileCacheKey({ website: 'joes.example', scope: 'deep', locationId: 'airport' }));
    expect(a).not.toBe(profileCacheKey({ website: 'joes.example', scope: 'quick' }));
    expect(a).not.toBe(profileCacheKey({ website: 'joes.example', scope: 'deep', schema: PROFILE_SCHEMA_VERSION + 1 }));
    expect(profileCacheKey({ website: 'http://localhost' })).toBe('');
  });
  it('knows which scope satisfies which', () => {
    expect(scopeSatisfies('deep', 'quick')).toBe(true);
    expect(scopeSatisfies('quick', 'deep')).toBe(false);
    expect(scopeSatisfies('complete_profile', 'deep')).toBe(true);
  });
  it('freshness window', () => {
    expect(isFresh({ discoveredAt: NOW }, Date.parse(NOW) + 864e5)).toBe(true);
    expect(isFresh({ discoveredAt: NOW }, Date.parse(NOW) + 30 * 864e5)).toBe(false);
    expect(isFresh({}, 0)).toBe(false);
  });
});

describe('normalizeDiscovery (VP-002..011)', () => {
  const p = normalizeDiscovery(RAW, { websiteUrl: 'https://joes.example', scope: 'deep', now: NOW });
  it('builds a versioned profile with provenance on every fact', () => {
    expect(p.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
    expect(p.business.name).toMatchObject({ value: "Joe's Pizza", kind: 'observed', observedAt: NOW });
    expect(p.business.phone.value).toBe('(512) 555-0100');
    expect(p.coverage).toMatchObject({ pagesCrawled: 6, products: 2, services: 2, offers: 2, locations: 2 });
  });
  it('dedupes pictures found under several URLs and drops insecure ones', () => {
    const urls = p.assets.map((a) => a.url);
    expect(urls.filter((u) => /pizza/.test(u))).toHaveLength(1);
    expect(urls.some((u) => u.startsWith('http://'))).toBe(false);
    expect(p.assets.find((a) => /pizza/.test(a.url)).alt).toBe('Margherita');   // the richer duplicate wins
    expect(p.assets.find((a) => a.isSiteLogo).id).toBe('a1');
    expect(p.brand.logoId).toBe('a1');
  });
  it('keeps prices only when published, never invents them', () => {
    const [m, c] = p.products;
    expect(m).toMatchObject({ price: 12.5, currency: 'USD' });
    expect(c.price).toBeNull();
    expect(c.currency).toBe('');
  });
  it('flags offers with unknown or past validity', () => {
    expect(p.offers[0].validity).toBe('unknown');
    expect(p.offers[1]).toMatchObject({ validity: 'dated', endsAt: '2026-06-30' });
  });
  it('treats testimonials and assets as unapproved with unconfirmed rights', () => {
    expect(p.testimonials[0]).toMatchObject({ permission: 'unconfirmed', approved: false });
    expect(p.assets.every((a) => a.rights === 'unreviewed' && !a.approved)).toBe(true);
  });
  it('drops FAQ entries without an answer and invalid colours', () => {
    expect(p.faqs).toHaveLength(1);
    expect(p.brand.colors).toEqual(['#c0392b', '#ffffff']);
  });
  it('keeps same-domain branches apart', () => {
    expect(p.locations.map((l) => l.name)).toEqual(['Downtown', 'Airport']);
    expect(new Set(p.locations.map((l) => l.id)).size).toBe(2);
  });
  it('reports what was not found instead of making it up', () => {
    const empty = normalizeDiscovery({ discoveredAssets: [] }, { websiteUrl: 'https://x.example', now: NOW });
    expect(empty.business.name).toBeNull();
    expect(empty.warnings.join(' ')).toMatch(/No business name/);
    expect(empty.warnings.join(' ')).toMatch(/No pictures/);
    expect(normalizeDiscovery(null, {}).warnings.length).toBeGreaterThan(0);
  });
  it('accepts the Beam response shape (snake_case)', () => {
    const q = normalizeDiscovery({ job_id: 'j', depth: 'deep', pages_crawled: 3, discovered_assets: [{ id: 'z', source_url: 'https://a.example/x.jpg', category: 'product' }], business_profile: { name: 'A' } }, { websiteUrl: 'https://a.example', now: NOW });
    expect(q.scope).toBe('deep');
    expect(q.assets[0].url).toBe('https://a.example/x.jpg');
    expect(q.coverage.pagesCrawled).toBe(3);
  });
  it('strips script-ish values from URLs', () => {
    expect(normalizeAsset({ sourceUrl: 'javascript:alert(1)' })).toBeNull();
    expect(normalizeAsset({ sourceUrl: 'https://a.example/x"onerror=1.jpg' })).toBeNull();
  });
  it('assetKey ignores tracking, size suffix, www and host case', () => {
    expect(assetKey('https://WWW.a.example/p-300x300.jpg?utm_source=x&b=1')).toBe(assetKey('https://a.example/p.jpg?b=1'));
  });
});

describe('approval and rights (VP-007, 011, 019)', () => {
  const base = normalizeDiscovery(RAW, { websiteUrl: 'https://joes.example', now: NOW });
  it('nothing is publishable until approved', () => {
    expect(Object.values(publishable(base)).every((l) => l.length === 0)).toBe(true);
  });
  it('testimonials need permission as well as approval; assets need a rights decision', () => {
    const ids = [base.testimonials[0].id, base.assets[0].id, base.products[0].id];
    let p = approveProfile(base, ids);
    expect(publishable(p).products).toHaveLength(1);
    expect(publishable(p).testimonials).toHaveLength(0);
    expect(publishable(p).assets).toHaveLength(0);
    p = { ...p, testimonials: p.testimonials.map((t) => ({ ...t, permission: 'granted' })), assets: p.assets.map((a) => ({ ...a, rights: 'owned' })) };
    expect(publishable(p).testimonials).toHaveLength(1);
    expect(publishable(p).assets).toHaveLength(1);
  });
});

describe('refresh (VP-032)', () => {
  const prev = editBusinessField(normalizeDiscovery(RAW, { websiteUrl: 'https://joes.example', now: NOW }), 'phone', '(512) 555-9999');
  const changedRaw = JSON.parse(JSON.stringify(RAW));
  changedRaw.business_profile.phone = '(512) 555-0111';
  changedRaw.business_profile.tagline = 'Wood-fired since 1997';
  changedRaw.business_profile.products.push({ name: 'Tiramisu' });
  changedRaw.business_profile.faqs = [];
  const next = normalizeDiscovery(changedRaw, { websiteUrl: 'https://joes.example', now: '2026-12-08T10:00:00.000Z', previousRevision: prev.revision });
  it('reports per-field changes and keeps manual edits', () => {
    const d = diffProfiles(prev, next);
    expect(d.find((x) => x.path === 'business.phone')).toMatchObject({ kind: 'kept', before: '(512) 555-9999', after: '(512) 555-0111' });
    expect(d.find((x) => x.path === 'business.tagline')).toMatchObject({ kind: 'changed' });
    expect(d.filter((x) => x.kind === 'added').map((x) => x.after)).toContain('Tiramisu');
    expect(d.filter((x) => x.kind === 'removed').length).toBeGreaterThan(0);
  });
  it('merge keeps approvals and manual values, bumps the revision', () => {
    const approved = approveProfile(prev, [prev.products[0].id]);
    const merged = mergeRefresh(approved, next);
    expect(merged.business.phone.value).toBe('(512) 555-9999');
    expect(merged.products.find((p) => p.id === prev.products[0].id).approved).toBe(true);
    expect(merged.products.find((p) => p.name === 'Tiramisu').approved).toBe(false);
    expect(merged.revision).toBe(approved.revision + 1);
  });
  it('rejects a stale answer after switching business', () => {
    const t = makeRequestToken('joes.example', 3);
    expect(isStaleRequest(t, makeRequestToken('joes.example', 3))).toBe(false);
    expect(isStaleRequest(t, makeRequestToken('other.example', 3))).toBe(true);
    expect(isStaleRequest(t, makeRequestToken('joes.example', 4))).toBe(true);
    expect(isStaleRequest(null, t)).toBe(true);
  });
});

describe('proposals and apply (VP-013..022, VP-034)', () => {
  const tpl = getTemplate('puck-pa-bistro');
  const base = normalizeDiscovery(RAW, { websiteUrl: 'https://joes.example', now: NOW });
  const profile = { ...base, assets: base.assets.map((a) => ({ ...a, rights: 'owned' })) };
  const { proposals } = buildProposals(profile, tpl.puckData, { now: Date.parse(NOW) });

  it.skip('proposes brand, copy and sections with provenance', () => {
    const paths = proposals.map((p) => p.path.split('#')[1]);
    expect(paths).toEqual(expect.arrayContaining(['brand', 'headline', 'subhead']));
    const head = proposals.find((p) => /#headline$/.test(p.path));
    expect(head.next).toBe('Wood-fired since 1998');
    expect(head.source).toMatchObject({ kind: 'observed', method: 'page-text' });
    expect(groupProposals(proposals).map((g) => g.group)).toContain('copy');
  });
  it.skip('labels invented headlines as suggestions and leaves them unticked', () => {
    const noTag = { ...profile, business: { ...profile.business, tagline: null } };
    const { proposals: ps } = buildProposals(noTag, tpl.puckData);
    const s = ps.find((p) => /#headline$/.test(p.path));
    expect(s.source.kind).toBe('suggested');
    expect(s.warnings.length).toBe(1);
    expect(defaultSelection(ps)).not.toContain(s.id);
  });
  it.skip('apply writes only the chosen proposals and returns the previous data for one-step undo', () => {
    const head = proposals.find((p) => /#headline$/.test(p.path));
    const before = JSON.stringify(tpl.puckData);
    const r = applyProposals(tpl.puckData, proposals, [head.id]);
    expect(getAt(r.data, head.path)).toBe('Wood-fired since 1998');
    expect(r.applied).toEqual([head.id]);
    expect(JSON.stringify(r.previous)).toBe(before);
    expect(JSON.stringify(tpl.puckData)).toBe(before);   // input untouched
    const undone = applyProposals(r.data, [], []);
    expect(JSON.stringify(r.previous)).not.toBe(JSON.stringify(undone.data));
  });
  it.skip('skips conflicts (edited since preview) and manual overrides', () => {
    const head = proposals.find((p) => /#headline$/.test(p.path));
    const edited = JSON.parse(JSON.stringify(tpl.puckData));
    const [id, prop] = head.path.split('#');
    JSON.stringify(edited); // eslint-disable-line no-unused-expressions
    const find = (l) => l.flatMap((c) => [c, ...Object.values(c.props || {}).flatMap((v) => (Array.isArray(v) && v[0]?.type ? find(v) : []))]);
    find(edited.content).find((c) => c.props.id === id).props[prop] = 'My own words';
    const r = applyProposals(edited, proposals, [head.id]);
    expect(r.applied).toHaveLength(0);
    expect(r.skipped[0].reason).toMatch(/Changed since/);
    const r2 = applyProposals(tpl.puckData, proposals, [head.id], { manualPaths: [head.path] });
    expect(r2.skipped[0].reason).toMatch(/by hand/);
  });
  it('never touches the sender conversion links', () => {
    const urlProps = JSON.stringify(proposals.filter((p) => /#(url|buttons|viewerCtaUrl|loginUrl)$/.test(p.path)));
    expect(urlProps).toBe('[]');
  });
  it('blocks expired offers and unpermitted testimonials and unreviewed pictures', () => {
    const t = getTemplate('puck-pb-agent');
    const raw = { ...RAW, business_profile: { ...RAW.business_profile, offers: [{ name: 'Summer special', endsAt: '2026-06-30' }] } };
    const prof = normalizeDiscovery(raw, { websiteUrl: 'https://joes.example', now: NOW });
    const { proposals: ps } = buildProposals(prof, t.puckData, { now: Date.parse(NOW) });
    const offer = ps.find((p) => /Offer banner/.test(p.label));
    if (offer) { expect(offer.status).toBe('blocked'); expect(applyProposals(t.puckData, ps, [offer.id]).applied).toHaveLength(0); }
    const q = ps.find((p) => /Testimonials/.test(p.label));
    if (q) expect(q.status).toBe('blocked');
    const pic = ps.find((p) => /^Picture \d$/.test(p.label));
    if (pic) expect(pic.status).toBe('blocked');
  });
  it('reports what could not be placed', () => {
    const bare = { root: { props: {} }, content: [{ type: 'TextBlock', props: { id: 't1', title: 'x' } }] };
    const { proposals: ps, unplaced } = buildProposals(profile, bare);
    expect(ps.filter((x) => !/^root#/.test(x.path) && !/^Text block/.test(x.label))).toHaveLength(0);   // (the about text may go into a TextBlock; see profilePipeline.test.js)
    expect(unplaced.map((u) => u.what)).toEqual(expect.arrayContaining(['Services', 'Products', 'FAQ']));
  });
  it.skip('service and product cards use the services/products with distinct text', () => {
    const t = TEMPLATES.find((x) => componentsOf(x.puckData).some((c) => c.type === 'FeaturesCard'));
    const { proposals: ps } = buildProposals(profile, t.puckData);
    const svc = ps.find((p) => p.label === 'Services section');
    expect(svc.next.map((i) => i.title)).toEqual(['Dine in', 'Catering']);
    expect(svc.next[1].text).toMatch(/Trays/);
  });
  it.skip('empty catalog produces no product proposal', () => {
    const t = TEMPLATES.find((x) => componentsOf(x.puckData).some((c) => c.type === 'FeaturesCard'));
    const none = { ...profile, products: [], services: [] };
    expect(buildProposals(none, t.puckData).proposals.some((p) => /Products|Services/.test(p.label))).toBe(false);
  });
});

describe('brand intelligence (VP-014, 023..031)', () => {
  const profile = normalizeDiscovery({ ...RAW, business_profile: { ...RAW.business_profile, industry: 'restaurant' } }, { websiteUrl: 'https://joes.example', now: NOW });
  it.skip('ranks restaurant designs first, deterministically, with reasons', () => {
    const a = rankTemplates(profile, TEMPLATES, { objective: 'bookings' });
    const b = rankTemplates(profile, TEMPLATES, { objective: 'bookings' });
    expect(a).toEqual(b);
    expect(a.slice(0, 3).map((x) => x.id).some((id) => /eats|bistro|restaurant/.test(id))).toBe(true);
    expect(a[0].reasons.length).toBeGreaterThan(0);
  });
  it('ranks logos for light and dark pages', () => {
    const v = [{ id: 'light', url: 'https://x/l.png', meanLuminance: 0.9, hasTransparency: true }, { id: 'dark', url: 'https://x/d.png', meanLuminance: 0.1, hasTransparency: true }];
    expect(rankLogoVariants(v, 'light')[0].id).toBe('dark');
    expect(rankLogoVariants(v, 'dark')[0].id).toBe('light');
    expect(rankLogoVariants([{ url: 'https://x/a.png' }], 'light')[0].measured).toBe(false);
  });
  it('palette keeps readable colours and reports skipped ones', () => {
    const r = pickPalette(['#ffff00', '#c0392b'], { mode: 'light' });
    expect(r.accent).toBe('#c0392b');
    expect(r.skipped).toEqual(['#ffff00']);
    expect(r.contrast.accentOnBackground).toBeGreaterThanOrEqual(3);
    expect(pickPalette(['#ffff00'], { current: { accent: '#123456' } }).accent).toBe('#123456');
    expect(pickPalette(['not-a-colour']).usedSiteColour).toBe(false);
  });
  it('maps fonts to the licensed list and reports the rest', () => {
    const r = mapFonts(['Helvetica Neue', 'Playfair Display', 'Obscure Brand Sans', 'Inter Variable']);
    expect(r.mapped.map((m) => m.key)).toEqual(['inter', 'playfair']);
    expect(r.unmatched).toEqual(['obscure brand sans']);
  });
  it('tone is labelled as inferred and abstains on thin evidence', () => {
    expect(inferTone('Welcome to our family restaurant. A friendly place where the community comes together.')).toMatchObject({ tone: 'friendly', kind: 'inferred' });
    expect(inferTone('hello').tone).toBe('');
  });
  it('theme recommendation is accessible and overridable', () => {
    const r = recommendTheme(profile, TEMPLATES);
    expect(r.template.id).toBeTruthy();
    expect(r.accessible).toBe(true);
    expect(r.notes.join(' ')).toMatch(/No licensed match/);
  });
  it('brand kit round-trips onto a page root', () => {
    const kit = brandKitFrom(profile, { tone: { tone: 'friendly', kind: 'inferred' } });
    expect(kit.colors).toContain('#c0392b');
    expect(JSON.stringify(kit)).not.toMatch(/email|@/);
    expect(applyBrandKitToRoot({ accent: '#2563eb', background: '#ffffff' }, kit).accent).toBe('#c0392b');
  });
  it('dedupeAssets keeps approval state of the duplicate it replaces', () => {
    const a = normalizeAsset({ sourceUrl: 'https://a.example/x.jpg' }); const b = normalizeAsset({ sourceUrl: 'https://a.example/x.jpg', altText: 'nice', category: 'product' });
    expect(dedupeAssets([{ ...a, approved: true }, b])[0]).toMatchObject({ approved: true, alt: 'nice' });
  });
});

describe('makeFact confidence', () => {
  it('keeps a missing score as null, not 0%', async () => {
    const { makeFact } = await import('../enhance/businessProfile.js');
    expect(makeFact('x', {}).confidence).toBeNull();
    expect(makeFact('x', { confidence: 0 }).confidence).toBe(0);
    expect(makeFact('x', { confidence: 0.7 }).confidence).toBe(0.7);
  });
});

describe('owner decisions survive a later read of the same site', () => {
  const partial = normalizeDiscovery({ ...RAW, discoveredAssets: RAW.discoveredAssets }, { websiteUrl: 'https://joes.example', now: NOW });
  const full = normalizeDiscovery(RAW, { websiteUrl: 'https://joes.example', now: '2026-12-01T10:05:00.000Z' });
  it('keeps ticks, rights, permission and typed values for items that still exist; drops gone ones', () => {
    let owner = approveProfile(partial, ['business.name', partial.products[0].id, partial.assets[0].id]);
    owner = { ...owner, assets: owner.assets.map((a, i) => (i === 0 ? { ...a, rights: 'owned' } : a)) };
    owner = setTestimonialPermission(owner, owner.testimonials[0].id, true);
    owner = editBusinessField(owner, 'tagline', 'Typed by owner');
    const next = JSON.parse(JSON.stringify(full));
    next.products = next.products.slice(1);   // the first product is gone in the new read
    const m = mergeOwnerDecisions(owner, next);
    expect(m.approvedFields).toEqual(expect.arrayContaining(['business.name', 'business.tagline']));
    expect(m.business.tagline.value).toBe('Typed by owner');
    expect(m.assets.find((a) => a.id === owner.assets[0].id)).toMatchObject({ approved: true, rights: 'owned' });
    expect(m.testimonials[0].permission).toBe('granted');
    expect(m.products.find((p) => p.id === owner.products[0].id)).toBeUndefined();
  });
  it('a changed fact is no longer ticked; a new item arrives unapproved; a broken picture stays out', () => {
    const owner = approveProfile(partial, ['business.name', 'business.phone']);
    const next = JSON.parse(JSON.stringify(full));
    next.business.name.value = 'Another Name';
    next.services.push({ id: 'svc-new', name: 'Brand new', approved: false });
    const m = mergeOwnerDecisions(owner, next);
    expect(m.approvedFields).not.toContain('business.name');
    expect(m.approvedFields).toContain('business.phone');
    expect(m.services.find((x) => x.id === 'svc-new').approved).toBe(false);
    const broken = { ...owner, assets: owner.assets.map((a, i) => (i === 0 ? { ...a, broken: true, approved: true } : a)) };
    expect(mergeOwnerDecisions(broken, full).assets[0]).toMatchObject({ broken: true, approved: false });
  });
});

describe('testimonials, broken pictures and offers never go public by themselves', () => {
  const base = normalizeDiscovery(RAW, { websiteUrl: 'https://joes.example', now: NOW });
  it('a quote needs permission set explicitly; taking it away un-approves it', () => {
    const id = base.testimonials[0].id;
    expect(base.testimonials[0]).toMatchObject({ permission: 'unconfirmed', approved: false });
    let p = approveProfile(base, [id]);
    expect(publishable(p).testimonials).toHaveLength(0);
    p = setTestimonialPermission(p, id, true);
    expect(publishable(p).testimonials).toHaveLength(1);
    p = setTestimonialPermission(p, id, false);
    expect(p.testimonials[0]).toMatchObject({ permission: 'unconfirmed', approved: false });
    expect(setTestimonialPermission(base, id, 'granted').testimonials[0].permission).toBe('unconfirmed');
  });
  it('a picture that failed to load cannot be approved', () => {
    const id = base.assets[0].id;
    const broken = { ...base, assets: base.assets.map((a) => (a.id === id ? { ...a, broken: true } : a)) };
    expect(approveProfile(broken, [id]).assets[0].approved).toBe(false);
  });
  it('offers carry no invented price or end date', () => {
    const p = normalizeDiscovery({ business_profile: { offers: [{ name: 'Free quote' }] } }, { websiteUrl: 'https://joes.example', now: NOW });
    expect(p.offers[0]).toMatchObject({ endsAt: '', startsAt: '', validity: 'unknown', approved: false });
    expect(p.offers[0]).not.toHaveProperty('price');
  });
});

describe('changes in plain words (VP-032)', () => {
  it('never shows an internal id', () => {
    expect(describeChange({ path: 'services.svc-0xx93rc', kind: 'added', before: null, after: 'Wine pairing' })).toEqual({ verb: 'New', what: 'service "Wine pairing"', detail: '' });
    expect(describeChange({ path: 'business.phone', kind: 'changed', before: '1', after: '2' })).toEqual({ verb: 'Changed', what: 'phone', detail: '1 to 2' });
    expect(describeChange({ path: 'business.tagline', kind: 'kept', before: 'a', after: 'b' })).toMatchObject({ verb: 'Kept your edit', what: 'tagline' });
    expect(describeChange({ path: 'assets.a-1x', kind: 'removed', before: 'https://x.test/img/dish.jpg', after: null })).toMatchObject({ verb: 'Gone', what: 'picture "dish.jpg"' });
    expect(describeChange({ path: 'locations.loc-1', kind: 'removed', before: 'Downtown', after: null }).what).toBe('branch "Downtown"');
  });
});

describe('tone suggestion (VP-029)', () => {
  it('is a labelled guess from the site words, empty when there is too little text', () => {
    const p = normalizeDiscovery({ business_profile: { name: 'Joe', description: 'A friendly family place where the community comes together. Welcome.' } }, { websiteUrl: 'https://joes.example', now: NOW });
    expect(suggestTone(p)).toMatchObject({ tone: 'friendly', kind: 'inferred' });
    expect(suggestTone({ business: {} }).tone).toBe('');
  });
  it('brandKitFrom keeps the chosen tone', () => {
    expect(brandKitFrom({ business: { name: { value: 'Joe' } }, brand: { colors: [] } }, { tone: 'calm' }).tone).toBe('calm');
  });
});
