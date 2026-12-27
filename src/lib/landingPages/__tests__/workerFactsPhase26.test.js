// Phase 26 worker facts: published ratings, events, team members (name and role only), headlines, industry hints.
// Inline fixtures in the worker's snake_case shape (small, hand-written; NOT a live production run).
import { describe, it, expect } from 'vitest';
import fixture from './fixtures/beamWorkerComplete.json';
import { normalizeDiscovery, approveProfile, mergeRefresh, mergeOwnerDecisions } from '../enhance/businessProfile.js';
import { sanitizeSavedProfile, SAVED_PROFILE_MAX_BYTES } from '../enhance/savedProfile.js';

const NOW = '2026-12-02T00:00:00.000Z';
const SRC = { source_url: 'https://joes.example/about', method: 'structured-data', confidence: 0.8 };
const FACTS = {
  ...fixture.business_profile,
  ratings: [{ kind: 'aggregate', rating_value: 4.6, best_rating: 5, review_count: 120, item_name: "Joe's Pizza", author: 'Jane Reviewer', text: 'Great!', published_by: 'site', ...SRC },
    { kind: 'aggregate', rating_value: 9, best_rating: 5, ...SRC }, { kind: 'x', rating_value: null }],
  events: [{ name: 'Pizza night', start_date: '2026-12-20', location: 'Main St', url: 'https://joes.example/events/1', ...SRC }, { name: '' }],
  team_members: [{ name: 'Joe Rossi', role: 'Owner', profile_url: 'https://joes.example/joe', email: 'joe@x.test', ...SRC }],
  headlines: [{ text: 'Wood-fired since 1999', subtext: 'Austin', kind: 'h1', ...SRC }],
  industry_hints: [{ value: 'restaurant', label: 'Restaurant', kind: 'schema', ...SRC }],
};
const discover = (bp = FACTS) => normalizeDiscovery({ status: 'complete', result: { depth: 'complete_profile', pagesCrawled: 2, businessProfile: bp } }, { websiteUrl: 'https://joes.example', scope: 'complete_profile', now: NOW });
const KEYS = ['ratings', 'events', 'team', 'headlines', 'industryHints'];

describe('normalizeDiscovery carries the new worker facts', () => {
  const p = discover();
  it('keeps each with its source, unapproved, dropping invalid ratings', () => {
    expect(p.ratings).toHaveLength(1);
    expect(p.ratings[0]).toMatchObject({ value: 4.6, best: 5, reviewCount: 120, publishedBy: 'site', approved: false, label: '4.6 out of 5 (120 reviews)' });
    expect(p.ratings[0].provenance).toMatchObject({ sourceUrl: 'https://joes.example/about', confidence: 0.8 });
    expect(p.events[0]).toMatchObject({ name: 'Pizza night', startDate: '2026-12-20', approved: false });
    expect(p.headlines[0].text).toBe('Wood-fired since 1999');
    expect(p.industryHints[0]).toMatchObject({ value: 'restaurant', label: 'Restaurant' });
    KEYS.forEach((k) => p[k].forEach((i) => expect(i.approved).toBe(false)));
  });
  it('team keeps name and role only; a rating keeps no reviewer name or review text', () => {
    expect(p.team).toHaveLength(1);
    expect(Object.keys(p.team[0]).sort()).toEqual(['approved', 'id', 'name', 'provenance', 'role']);
    expect(JSON.stringify(p)).not.toMatch(/Jane Reviewer|Great!|joe@x\.test|joes\.example\/joe"/);
  });
  it('a worker without the keys gives empty lists', () => {
    const q = discover(fixture.business_profile);
    KEYS.forEach((k) => expect(q[k]).toEqual([]));
  });
});

describe('saved profile', () => {
  it('survives the sanitizer, is idempotent, never approves by itself, ticks need explicit true', () => {
    const c = sanitizeSavedProfile(discover());
    KEYS.forEach((k) => expect(c[k].length).toBeGreaterThan(0));
    expect(sanitizeSavedProfile(c)).toEqual(c);
    KEYS.forEach((k) => c[k].forEach((i) => expect(i.approved).toBe(false)));
    const ticked = approveProfile(discover(), [discover().ratings[0].id, discover().team[0].id]);
    const t = sanitizeSavedProfile(ticked);
    expect(t.ratings[0].approved).toBe(true); expect(t.team[0].approved).toBe(true); expect(t.events[0].approved).toBe(false);
    const forged = sanitizeSavedProfile({ ...discover(), ratings: [{ ...discover().ratings[0], approved: 'yes' }] });
    expect(forged.ratings[0].approved).toBe(false);
  });
  it('drops extra person fields, http or credentialed source urls and out-of-range ratings; keeps caps', () => {
    const base = discover();
    const c = sanitizeSavedProfile({
      ...base,
      team: [{ ...base.team[0], email: 'a@b.test', phone: '1', profileUrl: 'https://x.test', provenance: { sourceUrl: 'http://insecure.test/x', method: 'worker' } }],
      events: [{ ...base.events[0], url: 'https://u:p@evil.test/x', description: 'd'.repeat(900) }],
      ratings: [{ ...base.ratings[0], value: 11, best: 5 }, { ...base.ratings[0], id: 'ok', value: 4, best: 5 }],
    });
    expect(Object.keys(c.team[0]).sort()).toEqual(['approved', 'id', 'name', 'provenance', 'role']);
    expect(c.team[0].provenance.sourceUrl).toBe('');
    expect(c.events[0].url).toBe(''); expect(c.events[0].description).toHaveLength(300);
    expect(c.ratings.map((r) => r.value)).toEqual([4]);
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const big = sanitizeSavedProfile({ ...base, team: many(80, (i) => ({ name: `P${i}`, role: 'r' })), events: many(80, (i) => ({ name: `E${i}` })), ratings: many(40, (i) => ({ value: i % 5, best: 5, itemName: `i${i}` })), headlines: many(40, (i) => ({ text: `H${i}` })), industryHints: many(40, (i) => ({ value: `v${i}` })) });
    expect(big.team).toHaveLength(30); expect(big.events).toHaveLength(20); expect(big.ratings).toHaveLength(10); expect(big.headlines).toHaveLength(12); expect(big.industryHints).toHaveLength(12);
    expect(JSON.stringify(big).length).toBeLessThanOrEqual(SAVED_PROFILE_MAX_BYTES);
  });
  it('an older saved profile loads with empty lists', () => {
    const old = sanitizeSavedProfile({ schemaVersion: 1, id: 'bp-old', revision: 2, website: 'https://old.test', business: { name: { value: 'Old', sourceUrl: 'https://old.test/', method: 'page-text' } } });
    KEYS.forEach((k) => expect(old[k]).toEqual([]));
  });
});

describe('refresh keeps ticks while the value is unchanged', () => {
  it('mergeRefresh and mergeOwnerDecisions', () => {
    const first = discover();
    const p = approveProfile(first, [first.ratings[0].id, first.events[0].id, first.team[0].id, first.headlines[0].id, first.industryHints[0].id]);
    const changed = discover({ ...FACTS, ratings: [{ ...FACTS.ratings[0], rating_value: 4.1 }], team_members: [...FACTS.team_members, { name: 'New Person', role: 'Chef', ...SRC }] });
    [mergeRefresh(p, changed), mergeOwnerDecisions(p, changed)].forEach((m) => {
      expect(m.ratings[0].approved).toBe(false);   // value changed: must be ticked again
      expect(m.events[0].approved).toBe(true); expect(m.headlines[0].approved).toBe(true); expect(m.industryHints[0].approved).toBe(true);
      expect(m.team.find((t) => t.name === 'Joe Rossi').approved).toBe(true);
      expect(m.team.find((t) => t.name === 'New Person').approved).toBe(false);
    });
    const same = mergeRefresh(p, discover());
    expect(same.ratings[0].approved).toBe(true);
  });
});
