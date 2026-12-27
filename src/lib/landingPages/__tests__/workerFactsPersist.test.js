// The worker-only facts (selling points, calls to action, videos, social links, extra lists, worker meta, brand wording)
// survive the saved-profile sanitizer, keep their provenance, and are never approved by the sanitizer itself.
// Fixture: output of the worker's own extractor (see workerProfileMapping.test.js); NOT a live production run.
import { describe, it, expect } from 'vitest';
import fixture from './fixtures/beamWorkerComplete.json';
import { normalizeDiscovery, approveProfile, mergeRefresh, mergeOwnerDecisions } from '../enhance/businessProfile.js';
import { sanitizeSavedProfile, SAVED_PROFILE_MAX_BYTES } from '../enhance/savedProfile.js';

const NOW = '2026-12-02T00:00:00.000Z';
const WITH_EXTRAS = {
  ...fixture.business_profile,
  jobs: [{ title: 'Chef', source_url: 'https://joes.example/jobs', confidence: 0.4 }],
  menu_items: [{ name: 'Soup', price: '5' }],
  listings: [{ name: 'Flat' }],
  credentials: [{ kind: 'award', text: 'Best of Austin' }],
  brand: { ...fixture.business_profile.brand, personality: 'warm', tone_of_voice: 'friendly' },
};
const discover = (bp = WITH_EXTRAS) => normalizeDiscovery({ status: 'complete', result: { depth: 'complete_profile', pagesCrawled: 2, businessProfile: bp } }, { websiteUrl: 'https://joes.example', scope: 'complete_profile', now: NOW });

describe('saved profile keeps the worker facts', () => {
  const clean = sanitizeSavedProfile(discover());

  it('keeps selling points, calls to action, videos, social links, with provenance', () => {
    expect(clean.sellingPoints[0]).toMatchObject({ text: 'Family owned and licensed since 1999.', kind: 'credential', approved: false });
    expect(clean.sellingPoints[0].provenance).toMatchObject({ sourceUrl: 'https://joes.example/', method: 'page-text', confidence: 0.5 });
    expect(clean.ctas[0]).toMatchObject({ url: 'https://joes.example/book', text: 'Book a table', intent: 'booking', approved: false });
    expect(clean.ctas[0].provenance).toMatchObject({ sourceUrl: 'https://joes.example/', confidence: 0.7 });
    expect(clean.videos[0]).toMatchObject({ url: 'https://joes.example/tour.mp4', rights: 'unreviewed', approved: false });
    expect(clean.socialProfiles).toEqual({ facebook: 'https://www.facebook.com/joespizza' });
  });
  it('keeps extra lists with their own source and the worker meta', () => {
    expect(clean.extras.jobs[0]).toMatchObject({ label: 'Chef', approved: false });
    expect(clean.extras.jobs[0].provenance).toMatchObject({ sourceUrl: 'https://joes.example/jobs', confidence: 0.4 });
    expect(clean.extras.menuItems[0]).toMatchObject({ label: 'Soup', detail: '5' });
    expect(clean.extras.credentials[0]).toMatchObject({ label: 'Best of Austin', kind: 'award' });
    expect(clean.workerMeta).toMatchObject({ contentHash: fixture.business_profile.content_hash, extractionMethod: 'scrapling_static', multiLocation: false });
  });
  it('keeps the brand wording, the tone the worker read and the fonts, with where they were read', () => {
    expect(clean.brand).toMatchObject({ messaging: 'Wood-fired pizza in Austin since 1999.', slogan: 'Slice of Austin', personality: 'warm', toneOfVoice: 'friendly', fonts: ['Lato', 'Playfair Display'] });
    expect(clean.brand.source).toMatchObject({ sourceUrl: 'https://joes.example/', confidence: 0.6 });
    expect(clean.brand.tone).toBeNull();
  });
  it('is idempotent and never approves anything by itself', () => {
    expect(sanitizeSavedProfile(clean)).toEqual(clean);
    const all = [...clean.sellingPoints, ...clean.ctas, ...clean.videos, ...Object.values(clean.extras).flat()];
    expect(all.length).toBeGreaterThan(5);
    expect(all.every((i) => i.approved === false)).toBe(true);
    expect(clean.approvedExtras).toEqual([]);
  });
  it('an item the stored copy ticked stays ticked; an invented tick (not true) does not', () => {
    const ticked = approveProfile(discover(), [discover().sellingPoints[0].id, 'social.facebook', 'brand.messaging', 'brand.fonts']);
    const c = sanitizeSavedProfile(ticked);
    expect(c.sellingPoints[0].approved).toBe(true);
    expect(c.approvedExtras.sort()).toEqual(['brand.fonts', 'brand.messaging', 'social.facebook']);
    const forged = sanitizeSavedProfile({ ...discover(), sellingPoints: [{ ...discover().sellingPoints[0], approved: 'yes' }], approvedExtras: ['social.myspace', 'brand.evil', '__proto__', 'brand.personality'] });
    expect(forged.sellingPoints[0].approved).toBe(false);
    expect(forged.approvedExtras).toEqual(['brand.personality']);   // the others name nothing that exists
  });
  it('rejected or unknown-rights videos can never be approved; rights are checked', () => {
    const v = discover().videos[0];
    const c = sanitizeSavedProfile({ ...discover(), videos: [{ ...v, approved: true, rights: 'rejected' }, { ...v, id: 'v2', url: 'https://joes.example/b.mp4', approved: true, rights: 'bogus' }] });
    expect(c.videos[0]).toMatchObject({ rejected: true, approved: false });
    expect(c.videos[1]).toMatchObject({ rights: 'unreviewed', approved: true });   // approved, but not usable until rights are chosen (approvedView enforces it)
  });
});

describe('limits and hostile input', () => {
  it('caps lists and clips strings', () => {
    const p = discover();
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const c = sanitizeSavedProfile({
      ...p,
      sellingPoints: many(100, (i) => ({ id: `s${i}`, text: `${'x'.repeat(500)}${i}`, kind: 'k'.repeat(90), provenance: { sourceUrl: 'https://joes.example/' } })),
      ctas: many(100, (i) => ({ url: `https://joes.example/c${i}`, text: 't'.repeat(300), intent: 'weird' })),
      videos: many(100, (i) => ({ url: `https://joes.example/v${i}.mp4` })),
      socialProfiles: Object.fromEntries(many(40, (i) => [`net${i}`, `https://n${i}.test/x`])),
      extras: { jobs: many(100, (i) => ({ id: `j${i}`, label: 'l'.repeat(400) + i, detail: 'd'.repeat(900) })), nope: [{ label: 'x' }] },
    });
    expect(c.sellingPoints).toHaveLength(20); expect(c.sellingPoints[0].text.length).toBeLessThanOrEqual(180); expect(c.sellingPoints[0].kind.length).toBeLessThanOrEqual(20);
    expect(c.ctas).toHaveLength(30); expect(c.ctas[0].text.length).toBeLessThanOrEqual(80); expect(c.ctas[0].intent).toBe('other');
    expect(c.videos).toHaveLength(24);   // Task 03 raised the video limit from 12 to 24 (PROFILE_LIMITS.videos)
    expect(Object.keys(c.socialProfiles)).toHaveLength(12);
    expect(c.extras.jobs).toHaveLength(12); expect(c.extras.jobs[0].label.length).toBeLessThanOrEqual(120); expect(c.extras.jobs[0].detail.length).toBeLessThanOrEqual(300);
    expect(c.extras.nope).toBeUndefined();
    expect(JSON.stringify(c).length).toBeLessThanOrEqual(SAVED_PROFILE_MAX_BYTES);
  });
  it('drops non-https, credentialed and secret-bearing addresses and private items', () => {
    const p = discover();
    const c = sanitizeSavedProfile({
      ...p,
      ctas: [{ url: 'http://joes.example/a' }, { url: 'javascript:alert(1)' }, { url: 'https://u:p@joes.example/a' }, { url: 'https://joes.example/a?token=zzz' }, { url: 'https://joes.example/ok', private: true }, { url: 'https://joes.example/fine', text: 'Fine', provenance: { sourceUrl: 'http://x.test/' } }],
      videos: [{ url: 'http://x.test/v.mp4' }, { url: 'https://x.test/v.mp4?api_key=1' }],
      socialProfiles: { facebook: 'https://u:p@fb.test/x', x: 'http://x.test', 'bad key!': 'https://ok.test', ok: 'https://ok.test/p' },
      extras: { jobs: [{ label: 'Secret', url: 'https://j.test/?secret=1', evil: 'x', private: true }, { label: 'Open', url: 'http://j.test' }] },
    });
    expect(c.ctas.map((x) => x.url)).toEqual(['https://joes.example/fine']);
    expect(c.ctas[0].provenance.sourceUrl).toBe('');
    expect(c.videos).toEqual([]);
    expect(c.socialProfiles).toEqual({ ok: 'https://ok.test/p' });
    expect(c.extras.jobs).toMatchObject([{ label: 'Open', url: '' }]);
    expect(JSON.stringify(c)).not.toMatch(/evil|token=|secret=/);
  });
  it('an over-size profile loses unapproved worker facts before approved ones', () => {
    const p = approveProfile(discover(), [discover().ctas[0].id]);
    p.extras.jobs = Array.from({ length: 12 }, (_, i) => ({ ...p.extras.jobs[0], id: `job-${i}`, label: `Job ${i}`, detail: 'd'.repeat(300) }));
    p.assets = Array.from({ length: 120 }, (_, i) => ({ id: `a-${i}`, url: `https://img.test/p${i}.jpg`, category: 'product', alt: 'x'.repeat(160), context: 'y'.repeat(240), provenance: { sourceUrl: 'https://img.test/' + 'z'.repeat(300) } }));
    const c = sanitizeSavedProfile(p);
    expect(JSON.stringify(c).length).toBeLessThanOrEqual(SAVED_PROFILE_MAX_BYTES);
    expect(c.ctas[0].approved).toBe(true);
  });
});

describe('older saved profiles still load', () => {
  it('a profile saved before these fields existed sanitizes to empty worker facts and the old brand shape', () => {
    const old = sanitizeSavedProfile({ schemaVersion: 1, id: 'bp-old', revision: 3, website: 'https://old.test', scope: 'deep', discoveredAt: NOW, business: { name: { value: 'Old Co', sourceUrl: 'https://old.test/', method: 'page-text' } }, approvedFields: ['business.name'], brand: { colors: ['#ff0000'], fonts: ['Lato'], logoId: '', tone: null } });
    expect(old.business.name.value).toBe('Old Co');
    expect(old.sellingPoints).toEqual([]); expect(old.ctas).toEqual([]); expect(old.videos).toEqual([]); expect(old.socialProfiles).toEqual({});
    expect(old.extras).toEqual({ jobs: [], menuItems: [], listings: [], credentials: [] });
    expect(old.workerMeta).toBeUndefined(); expect(old.approvedExtras).toEqual([]);
    expect(Object.keys(old.brand).sort()).toEqual(['colors', 'fonts', 'logoId', 'tone']);
    expect(old.approvedFields).toEqual(['business.name']);
  });
});

describe('refresh keeps the owner decisions on worker facts', () => {
  it('mergeRefresh and mergeOwnerDecisions carry ticks, rights and unchanged approvals; new or changed arrive unticked', () => {
    const first = discover();
    let p = approveProfile(first, [first.sellingPoints[0].id, first.ctas[0].id, first.videos[0].id, first.extras.jobs[0].id, 'social.facebook', 'brand.messaging', 'brand.personality']);
    p = { ...p, videos: p.videos.map((v) => ({ ...v, rights: 'owned' })) };
    const changed = discover({ ...WITH_EXTRAS, brand: { ...WITH_EXTRAS.brand, messaging: 'A new line.' }, social_profiles: { facebook: 'https://www.facebook.com/joespizza' }, selling_points: [...WITH_EXTRAS.selling_points, { text: 'New claim.', kind: 'other', source_url: 'https://joes.example/', method: 'page-text', confidence: 0.4 }] });
    [mergeRefresh(p, changed), mergeOwnerDecisions(p, changed)].forEach((m) => {
      expect(m.sellingPoints.find((s) => s.text.startsWith('Family')).approved).toBe(true);
      expect(m.sellingPoints.find((s) => s.text === 'New claim.').approved).toBe(false);
      expect(m.ctas[0].approved).toBe(true);
      expect(m.videos[0]).toMatchObject({ approved: true, rights: 'owned' });
      expect(m.extras.jobs[0].approved).toBe(true);
      expect(m.approvedExtras.sort()).toEqual(['brand.personality', 'social.facebook']);   // messaging changed -> must be ticked again
    });
  });
});
