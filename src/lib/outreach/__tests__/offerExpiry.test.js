// VO-10 slice C review fix: an approved offer's end is the approved INSTANT; it never lives past it on the personal page or in the public contact answer.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { offerEndFromInput, researchValues } from '../research/personalize.js';
import { approvedProfileFor } from '../personalPage.js';
import { buildProspectVariant } from '../prospectVariant.js';
import { sanitizeVariant } from '../../landingPages/enhance/variants.js';
import { fakeDb } from '../../landingPages/__tests__/helpers/fakeLandingDb.js';
import { setContactVariant } from '../../landingPages/server/contactVariantAdmin.js';
import { getContactVariant } from '../../landingPages/server/contactVariant.js';

const PID = 'Page12345A'; const CID = 'contactABC1';
const prospect = { id: 'a', firstName: 'Ann', company: 'Acme', website: 'https://acme.example' };
const rec = (offerExpiresAt) => ({ identity: 'acme.example', status: 'done', approved: { businessName: 'Acme', offer: '10% off', offerExpiresAt }, overrides: {} });
const variantFor = (expires, now) => { const r = rec(expires); const prof = approvedProfileFor(prospect, r, null, { now }); return buildProspectVariant(prospect, prof, { now }).variant; };
afterEach(() => vi.useRealTimers());

describe('offer end', () => {
  it('a mid-day approved instant is kept whole and the stored variant ends at that instant', () => {
    const now = Date.parse('2026-12-30T09:00:00Z');
    const v = variantFor('2026-12-30T12:00:00.000Z', now);
    expect(v.offer?.endsAt).toBe('2026-12-30T12:00:00.000Z');
    expect(sanitizeVariant(v).offer.endsAt).toBe('2026-12-30T12:00:00.000Z');
  });
  it('the public contact answer stops showing it right after that instant, not at the end of the day', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-30T09:00:00Z'));
    const db = fakeDb({ tables: { landing_pages: [{ id: PID, clerk_user_id: 'u', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null }], landing_page_contacts: [{ id: CID, page_id: PID, clerk_user_id: 'u', fields: { firstname: 'Ann' } }] } });
    await setContactVariant(db, 'u', PID, CID, { headline: 'Hi', offer: { name: '10% off', endsAt: variantFor('2026-12-30T12:00:00.000Z', Date.now()).offer.endsAt } });
    expect((await getContactVariant(db, PID, CID)).offer?.name).toBe('10% off');
    vi.setSystemTime(new Date('2026-12-30T12:00:01Z'));
    expect((await getContactVariant(db, PID, CID))?.offer).toBeUndefined();
  });
  it('the builder also drops an offer whose full instant has passed (even earlier the same day)', () => {
    const prof = { website: 'https://acme.example', approvedFields: ['business.name'], business: { name: { value: 'Acme' } }, assets: [], services: [], products: [], offers: [{ name: '10% off', approved: true, endsAt: '2026-12-30T12:00:00.000Z' }] };
    expect(buildProspectVariant(prospect, prof, { now: Date.parse('2026-12-30T12:00:01Z') }).variant.offer).toBeUndefined();
    expect(buildProspectVariant(prospect, prof, { now: Date.parse('2026-12-30T11:59:00Z') }).variant.offer?.name).toBe('10% off');
  });
  it('a date-only value (no time approved) lasts through that UTC day and not past it', () => {
    expect(sanitizeVariant({ headline: 'x', offer: { name: 'o', endsAt: '2026-12-30' } }).offer.endsAt).toBe('2026-12-30T23:59:59.999Z');
    const prof = { website: 'https://acme.example', approvedFields: ['business.name'], business: { name: { value: 'Acme' } }, assets: [], services: [], products: [], offers: [{ name: 'o', approved: true, endsAt: '2026-12-30' }] };
    expect(buildProspectVariant(prospect, prof, { now: Date.parse('2026-12-30T23:00:00Z') }).variant.offer?.name).toBe('o');
    expect(buildProspectVariant(prospect, prof, { now: Date.parse('2026-12-31T00:00:01Z') }).variant.offer).toBeUndefined();
  });

  it('a typed bare date lasts through that UTC day end to end (Research value, builder, page, public answer); a full timestamp ends at its instant', async () => {
    expect(offerEndFromInput('2026-12-30')).toBe('2026-12-30T23:59:59.999Z');
    expect(offerEndFromInput('2026-12-30T12:00:00Z')).toBe('2026-12-30T12:00:00.000Z');
    expect(offerEndFromInput('soon')).toBe('');
    expect(readFileSync(resolve(process.cwd(), 'src/components/outreach/ResearchPanel.js'), 'utf8')).toContain('offerEndFromInput(exp.value)');
    vi.useFakeTimers();
    for (const [typed, at, shown] of [['2026-12-30', '2026-12-30T20:00:00Z', true], ['2026-12-30', '2026-12-31T00:00:01Z', false], ['2026-12-30T12:00:00Z', '2026-12-30T11:59:00Z', true], ['2026-12-30T12:00:00Z', '2026-12-30T12:00:01Z', false]]) {
      vi.setSystemTime(new Date(at));
      const stored = offerEndFromInput(typed);
      expect(!!researchValues(rec(stored), { now: Date.now() }).values.offer, `${typed} @ ${at} research`).toBe(shown);
      expect(!!variantFor(stored, Date.now()).offer, `${typed} @ ${at} builder`).toBe(shown);
      const db = fakeDb({ tables: { landing_pages: [{ id: PID, clerk_user_id: 'u', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null }], landing_page_contacts: [{ id: CID, page_id: PID, clerk_user_id: 'u', fields: { firstname: 'Ann' } }] } });
      vi.setSystemTime(new Date('2026-12-29T00:00:00Z'));
      await setContactVariant(db, 'u', PID, CID, { headline: 'Hi', offer: { name: 'o', endsAt: stored } });
      vi.setSystemTime(new Date(at));
      expect(!!(await getContactVariant(db, PID, CID))?.offer, `${typed} @ ${at} public answer`).toBe(shown);
    }
  });
});

describe('the Ask guide', () => {
  it('no longer says the studio cannot build personal-page variants', () => {
    const kb = readFileSync(resolve(process.cwd(), 'src/data/askKb/outreach.json'), 'utf8');
    expect(kb).not.toMatch(/does not yet build a personal-page variant/);
    expect(kb).toMatch(/own personal page/);
  });
});
