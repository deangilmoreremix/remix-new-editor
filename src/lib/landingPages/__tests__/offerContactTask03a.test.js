// Task 03A-2: offer windows at render time, the sender-owned guard, worker payload compatibility (old and new shape), phone and offer helpers.
import { describe, it, expect } from 'vitest';
import oldShape from './fixtures/beamWorkerComplete.json';
import newShape from './fixtures/workerNewShape.json';
import { normalizeDiscovery, approveProfile, dedupeOffers, validateContactValue } from '../enhance/businessProfile.js';
import { applyOfferWindows, hasOfferWindows, nextOfferBoundary, windowState } from '../enhance/offerWindow.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { approvedView } from '../enhance/approvedView.js';
import { buildProposals, applyProposals, defaultSelection, restoreSenderOwned, isSenderOwnedPath, componentsOf } from '../enhance/profilePatch.js';
import { validatePhone, countryHint, phoneKey, offerStatusLabel, offerDuplicateKeys, offerIsLive } from '../enhance/factUtils.js';
import { sanitizeSavedProfile } from '../enhance/savedProfile.js';
import { defaultConfig } from '../templates.js';

const NOW = '2026-12-02T00:00:00.000Z';
const NOW_MS = Date.parse(NOW);
const disc = (fx, site) => normalizeDiscovery({ status: 'complete', jobId: 'j', result: { depth: 'complete_profile', pagesCrawled: fx.pages_crawled, businessProfile: fx.business_profile, discoveredAssets: [] } }, { websiteUrl: site, scope: 'complete_profile', now: NOW });

describe('offer windows decided when the page is drawn', () => {
  const data = (extra = []) => ({ root: { props: {} }, content: [
    { type: 'CtaBar', props: { id: 'c1', text: 'Winter special', url: 'https://sender.example/book', offerFrom: '', offerUntil: '2026-12-31' } },
    { type: 'Countdown', props: { id: 'k1', label: 'Ends in', endsAt: '2026-12-31T23:59:00Z' } },
    { type: 'PackagesCard', props: { id: 'p1', plans: [], offerLabel: 'Winter', offerEndsAt: '2026-12-31T23:59:00Z' } },
    ...extra,
  ] });
  const byId = (d, id) => d.content.find((c) => c.props.id === id);
  it('keeps a live offer exactly as saved', () => {
    const d = data();
    expect(applyOfferWindows(d, NOW_MS)).toEqual(d);
  });
  it('after the end the offer words and clock go, the sender button and the layout stay', () => {
    const later = Date.parse('2027-01-02T00:00:00Z');
    const r = applyOfferWindows(data(), later);
    expect(r.content).toHaveLength(3);
    expect(byId(r, 'c1').props).toMatchObject({ text: '', url: 'https://sender.example/book' });
    expect(byId(r, 'p1').props).toMatchObject({ offerEndsAt: '', offerLabel: '' });
    expect(byId(r, 'k1').props.endsAt).toBe('2026-12-31T23:59:00Z');   // the Countdown draws its own "This offer has ended"
    expect(JSON.stringify(r)).not.toMatch(/Winter special/);
  });
  it('a future offer is not live until it starts and is idempotent', () => {
    const d = data([{ type: 'Countdown', props: { id: 'k2', offerFrom: '2027-03-01', endsAt: '2027-03-31T00:00:00Z' } }, { type: 'ProfileCards', props: { id: 'o1', role: 'offers', items: [{ title: 'Spring', validFrom: '2027-03-01', validUntil: '2027-03-31' }, { title: 'No end' }] } }]);
    const r = applyOfferWindows(d, NOW_MS);
    expect(byId(r, 'k2')).toBeUndefined();
    expect(byId(r, 'o1').props.items.map((i) => i.title)).toEqual(['No end']);
    expect(applyOfferWindows(r, NOW_MS)).toEqual(r);
    const live = applyOfferWindows(d, Date.parse('2027-03-05T00:00:00Z'));
    expect(byId(live, 'k2')).toBeTruthy(); expect(byId(live, 'o1').props.items).toHaveLength(2);
  });
  it('no end date means no expiry, and an undated page needs no clock watching', () => {
    expect(windowState('', '', Date.parse('2040-01-01'))).toBe('live');
    expect(hasOfferWindows({ content: [{ type: 'Hero', props: { id: 'h' } }] })).toBe(false);
    expect(nextOfferBoundary(data(), NOW_MS)).toBe(Date.parse('2026-12-31T23:59:00Z') + 1);
  });
});

describe('sender-owned destinations are never overwritten by discovery', () => {
  it('isSenderOwnedPath knows booking, button, form and contact destinations', () => {
    ['c#url', 'c#bookingUrl', 'x#ctaHref', 'f#afterSubmitUrl', 'f#toEmail', 'f#phone', 'h#buttons[0].url'].forEach((p) => expect(isSenderOwnedPath(p)).toBe(true));
    ['f#text', 'c#links', 'c#details'].forEach((p) => expect(isSenderOwnedPath(p)).toBe(false));
  });
  it('restoreSenderOwned puts the sender values back', () => {
    const before = { content: [{ type: 'CtaBar', props: { id: 'a', text: 'x', url: 'https://me.example/book' } }] };
    const after = { content: [{ type: 'CtaBar', props: { id: 'a', text: 'y', url: 'https://them.example/' } }] };
    expect(restoreSenderOwned(before, after).content[0].props).toEqual({ id: 'a', text: 'y', url: 'https://me.example/book' });
  });
  it('approved contacts from the site never change CTA urls, hero buttons or the sender phone and email', () => {
    const p = approveProfile(disc(newShape, 'https://acme.example'), (() => { const q = disc(newShape, 'https://acme.example'); return ['business.phone', 'business.email', ...q.contacts.map((c) => c.id)]; })());
    const cfg = defaultConfig('editable-pb-agent');
    const hrefs = (puck) => JSON.stringify(componentsOf(puck).filter((c) => c.type !== 'ContactDetails').map((c) => [c.type, c.props.url, c.props.href, c.props.buttons, c.props.cta, c.props.bookingUrl, c.props.afterSubmitUrl]));
    const out = applySiteProfile(cfg, p);
    expect(hrefs(out.editor)).toBe(hrefs(cfg.editor));
    // hand-forged proposals for a sender path are refused too
    const bar = componentsOf(cfg.editor).find((c) => c.type === 'CtaBar');
    const forged = [{ id: 'f1', path: `${bar.props.id}#url`, label: 'x', group: 'contact', old: bar.props.url, next: 'https://prospect.example/', status: 'proposed' }];
    const res = applyProposals(cfg.editor, forged, ['f1']);
    expect(componentsOf(res.data).find((c) => c.type === 'CtaBar').props.url).toBe(bar.props.url);
    expect(res.skipped?.length || 0).toBeGreaterThanOrEqual(1);
  });
});

describe('worker payload compatibility (recorded fixtures)', () => {
  it('an older worker payload without offers/contact_points/video_items fields still maps', () => {
    expect(oldShape.business_profile.contact_points).toBeUndefined();
    const p = disc(oldShape, 'https://joes.example');
    expect(p.business.name.value).toBe("Joe's Pizza");
    expect(p.offers).toHaveLength(1);
    expect(p.offers[0]).toMatchObject({ approved: false });
    expect(p.offers[0].endsAt || '').toBe('');
    expect(p.contacts.every((c) => c.approved === false)).toBe(true);
  });
  it('a newer payload with new offer and contact fields and unknown extra fields maps', () => {
    const p = disc(newShape, 'https://acme.example');
    const tune = p.offers.find((o) => /tune-up/i.test(o.name));
    expect(tune).toMatchObject({ price: 89, currency: 'USD', endsAt: '2026-12-31', startsAt: '2026-11-01', approved: false });
    expect(tune.discountPercent).toBe(20);
    expect(p.offers.find((o) => /Open day/i.test(o.name))).toBeTruthy();
    expect(p.contacts.length).toBeGreaterThan(0);
    expect(p.contacts.every((c) => c.approved === false)).toBe(true);
    expect(JSON.stringify(p)).not.toMatch(/future_unknown_field|new_top_level_field/);
  });
  it('the new and old payloads round-trip through the saved-profile sanitizer', () => {
    [disc(oldShape, 'https://joes.example'), disc(newShape, 'https://acme.example')].forEach((p) => {
      const s = sanitizeSavedProfile(p);
      expect(s.offers.length).toBe(p.offers.length);
    });
  });
  it('an offer with no published end date stays undated: never a made-up one', () => {
    const p = disc(newShape, 'https://acme.example');
    p.offers.filter((o) => !o.endsAt).forEach((o) => expect(offerStatusLabel(o, NOW_MS)).toMatch(/No end date published/));
    expect(offerStatusLabel({ endsAt: '2026-01-01' }, NOW_MS)).toMatch(/Ended/);
    expect(offerStatusLabel({ startsAt: '2027-03-01' }, NOW_MS)).toMatch(/Starts/);
    expect(offerIsLive({ endsAt: '2026-01-01' }, NOW_MS)).toBe(false);
    expect(offerIsLive({ startsAt: '2027-03-01' }, NOW_MS)).toBe(false);
  });
});

describe('phone, country and duplicate helpers', () => {
  it('validates with a country hint and gives E.164 and a national display', () => {
    const r = validatePhone('020 7946 0958', { country: 'GB' });
    expect(r.ok).toBe(true); expect(r.e164).toBe('+442079460958'); expect(r.national).toMatch(/020 7946 0958/);
    expect(validatePhone('abc').ok).toBe(false);
    expect(validatePhone('123').ok).toBe(false);
  });
  it('country comes from the address or the domain', () => {
    expect(countryHint('1 High St, London SW1A 1AA', 'https://x.example')).toBe('GB');
    expect(countryHint('', 'https://shop.example.co.uk')).toBe('GB');
    expect(countryHint('1 Main St, Austin, TX 78701', '')).toBe('US');
  });
  it('the same number written two ways is one key', () => {
    expect(phoneKey('(512) 555-0100', 'US')).toBe(phoneKey('+1 512 555 0100', 'US'));
    expect(validateContactValue('email', 'nope').ok).toBe(false);
  });
  it('offer duplicates: same title+terms, or same source+discount', () => {
    const a = { name: 'Tune-up', terms: 'New only', sourceUrl: 'https://a/', discount: '20% off' };
    const b = { name: 'tune-up', terms: 'new only', sourceUrl: 'https://b/', discount: '10% off' };
    const c = { name: 'Other', terms: '', sourceUrl: 'https://a/', discount: '20% off' };
    const ka = offerDuplicateKeys(a); expect(offerDuplicateKeys(b).some((k) => ka.includes(k))).toBe(true); expect(offerDuplicateKeys(c).some((k) => ka.includes(k))).toBe(true);
    expect(dedupeOffers([a, b, c].map((o, i) => ({ ...o, id: 'o' + i }))).length).toBe(1);
  });
});
