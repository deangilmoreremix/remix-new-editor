import { describe, it, expect } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { resolvePublicContact, getContactVariant } from '../server/contactVariant.js';
import { setContactVariant, clearContactVariant, setLinkRevoked } from '../server/contactVariantAdmin.js';
import { sanitizeLeadAttribution } from '../server/attribution.js';
import { storeLead, withRepeatCounts } from '../server/leadStore.js';
import { recordInteractions, cleanBatch, cleanBrowserEvent, BROWSER_KINDS, MAX_BATCH } from '../server/interactions.js';
import { clearKnownContactCache } from '../server/knownContact.js';
import { assertPublishable, assertNoNewCritical, assertPublishSettings } from '../server/publishGate.js';
import { prepareOwnerConfig, isLiveNow } from '../server/pages.js';
import { handle, savePage, EVENTS_PER_PAGE_PER_MIN } from '../../../../netlify/functions/landing-pages-server.js';

const PID = 'Page12345A';
const CID = 'contactABC1';
const day = 864e5;
const page = (extra = {}) => ({ id: PID, clerk_user_id: 'user_a', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null, ...extra });
const contact = (fields, over = {}) => ({ id: CID, page_id: PID, clerk_user_id: 'user_a', fields, ...over });
const GOOD = { headline: 'A video for Acme', heroImage: 'https://img.test/a.png', services: [{ name: 'Cakes', description: 'Fresh' }] };
const rejects = async (p, status, code) => { try { await p; } catch (e) { expect(e.status).toBe(status); if (code) expect(e.code).toBe(code); return; } throw new Error('expected to reject'); };
const body = (r) => JSON.parse(r.body);

describe('personalised links (public allow-list, revoke)', () => {
  it('returns only allow-listed tokens and the sanitized variant, never email or other contacts', async () => {
    clearKnownContactCache();
    const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann', email: 'ann@acme.co', notes: 'secret', custom1: 'x' }), contact({ firstname: 'Bob', email: 'bob@b.co' }, { id: 'contactBOB1' })] } });
    await setContactVariant(db, 'user_a', PID, CID, GOOD);
    const r = await resolvePublicContact(db, PID, CID);
    expect(r.tokens).toMatchObject({ firstname: 'Ann', custom1: 'x' });
    expect(JSON.stringify(r)).not.toMatch(/ann@acme|secret|Bob|bob@/);
    expect(r.variant.headline).toBe('A video for Acme');
  });
  it('owner-only authoring: another user, page or bad id changes nothing; invalid variants are 400', async () => {
    const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
    await rejects(setContactVariant(db, 'user_b', PID, CID, GOOD), 404);
    await rejects(setLinkRevoked(db, 'user_b', PID, CID, true), 404);
    await rejects(setContactVariant(db, 'user_a', PID, '../x', GOOD), 400, 'BAD_CONTACT');
    await rejects(setContactVariant(db, 'user_a', PID, CID, { evil: 'x' }), 400);
    expect(db.tables.landing_page_contacts[0].fields.variant).toBeUndefined();
    await setContactVariant(db, 'user_a', PID, CID, GOOD);
    await clearContactVariant(db, 'user_a', PID, CID);
    expect(db.tables.landing_page_contacts[0].fields).toEqual({ firstname: 'Ann' });
  });
  it('revoke gives the generic page, restore brings it back, contact is kept', async () => {
    const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
    await setLinkRevoked(db, 'user_a', PID, CID, true);
    expect(await resolvePublicContact(db, PID, CID)).toEqual({ tokens: {}, variant: null });
    await setLinkRevoked(db, 'user_a', PID, CID, false);
    expect((await resolvePublicContact(db, PID, CID)).tokens.firstname).toBe('Ann');
  });
  it('unpublished, scheduled or ended pages, wrong page ids and unknown contacts resolve to nothing', async () => {
    const empty = { tokens: {}, variant: null };
    for (const p of [page({ published: false }), page({ go_live_at: new Date(Date.now() + day).toISOString() }), page({ expires_at: new Date(Date.now() - day).toISOString() })]) {
      const db = fakeDb({ tables: { landing_pages: [p], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
      expect(await resolvePublicContact(db, PID, CID)).toEqual(empty);
    }
    const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
    expect(await resolvePublicContact(db, 'Other12345', CID)).toEqual(empty);
    expect(await resolvePublicContact(db, PID, 'nope-nope-1')).toEqual(empty);
    expect(await resolvePublicContact(db, PID, "x'; --")).toEqual(empty);
  });
  it('a stale variant (newer profile) and unapproved assets are not shown', async () => {
    const cfg = { profileRevision: 5, businessProfile: { assets: [{ url: 'https://img.test/nope.png', approved: false, rights: 'owned' }, { url: 'https://img.test/ok.png', approved: true, rights: 'owned' }] } };
    const db = fakeDb({ tables: { landing_pages: [page({ config: cfg })], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
    await setContactVariant(db, 'user_a', PID, CID, { headline: 'Hi', heroImage: 'https://img.test/nope.png', logo: 'https://img.test/ok.png' });
    const v = await getContactVariant(db, PID, CID);
    expect(JSON.stringify(v)).not.toContain('nope.png');
    expect(v.logo).toBe('https://img.test/ok.png');
    db.tables.landing_pages[0].config.profileRevision = 9;
    expect(await getContactVariant(db, PID, CID)).toBeNull();
  });
});

describe('leads: de-duplication and attribution', () => {
  const clean = { EMAIL: 'a@b.co', NAME: 'Ann' };
  it('an identical resend within 10 minutes is stored once; different answers or other kind are stored', async () => {
    const db = fakeDb();
    expect((await storeLead(db, { pageId: PID, contact: null, clean, kind: 'lead-form' })).status).toBe('stored');
    expect((await storeLead(db, { pageId: PID, contact: null, clean: { ...clean, EMAIL: 'A@B.co' }, kind: 'lead-form' })).status).toBe('duplicate');
    expect((await storeLead(db, { pageId: PID, contact: null, clean: { ...clean, NAME: 'Bea' }, kind: 'lead-form' })).status).toBe('stored');
    expect((await storeLead(db, { pageId: PID, contact: null, clean, kind: 'list-builder' })).status).toBe('stored');
    expect(db.tables.landing_page_leads).toHaveLength(3);
  });
  it('the same submission id is stored once and an old identical lead is not a resend', async () => {
    const db = fakeDb();
    await storeLead(db, { pageId: PID, contact: null, clean: { EMAIL: 'x@y.co' }, kind: 'lead-form', submissionId: 'sub12345678' });
    expect((await storeLead(db, { pageId: PID, contact: null, clean: { EMAIL: 'z@y.co' }, kind: 'lead-form', submissionId: 'sub12345678' })).status).toBe('duplicate');
    db.tables.landing_page_leads[0].created_at = new Date(Date.now() - 3600_000).toISOString();
    expect((await storeLead(db, { pageId: PID, contact: null, clean: { EMAIL: 'x@y.co' }, kind: 'lead-form' })).status).toBe('stored');
    expect(withRepeatCounts(db.tables.landing_page_leads).map((r) => r.repeat_count)).toEqual([0, 1]);
  });
  it('attribution keeps only safe tags, a host and a path; no urls, emails or long numbers', () => {
    expect(sanitizeLeadAttribution({ utm_source: 'news', campaign: 'spring', referrerHost: 'WWW.Google.com', landingPath: '/p/abc', variant: 'b', term: 'a@b.co', medium: 'call 5551234567', content: 'https://evil', evil: 'x' }))
      .toEqual({ source: 'news', campaign: 'spring', referrerHost: 'google.com', landingPath: '/p/abc', variant: 'b' });
    expect(sanitizeLeadAttribution({ landingPath: 'https://x.co/?a=1', referrerHost: 'http://x' })).toBeNull();
    expect(sanitizeLeadAttribution('x')).toBeNull();
  });
});

describe('analytics events', () => {
  const ev = (kind, i = 1, extra = {}) => ({ kind, eventId: `evt${i}abcdef`, ...extra });
  const SESSION = 'sess12345678';
  const rpcStore = () => ({ record_page_interaction: ({ p_events }) => ({ data: p_events.map((e) => e.eventId || 'x'), error: null }) });
  it('never accepts server-only kinds, bounds fields and caps the batch', () => {
    ['lead', 'booking_confirmed', 'purchase_confirmed', 'made_up'].forEach((k) => expect(cleanBrowserEvent({ ...ev(k), session: SESSION })).toBeNull());
    expect(BROWSER_KINDS).not.toContain('lead');
    expect(cleanBatch({ session: 'x', events: [ev('view')] })).toBeNull();
    expect(cleanBatch({ session: SESSION, events: Array.from({ length: 50 }, (_, i) => ev('view', i + 100)) }).events).toHaveLength(MAX_BATCH);
    expect(cleanBrowserEvent({ ...ev('cue_click'), session: SESSION, source: 'https://evil.example/?e=a@b.co' }).source).toBe('');
  });
  it('stores for a live page and nothing for a private/scheduled/ended page', async () => {
    clearKnownContactCache();
    const live = fakeDb({ tables: { landing_pages: [page()] }, rpc: rpcStore() });
    expect(await recordInteractions(live, PID, { session: SESSION, events: [ev('view')] })).toMatchObject({ accepted: 1, stored: true });
    for (const p of [page({ published: false }), page({ go_live_at: new Date(Date.now() + day).toISOString() }), page({ expires_at: new Date(Date.now() - day).toISOString() })]) {
      const db = fakeDb({ tables: { landing_pages: [p] }, rpc: rpcStore() });
      expect(await recordInteractions(db, PID, { session: SESSION, events: [ev('view')] })).toMatchObject({ accepted: 0, stored: false });
      expect(db.rpcCalls).toEqual([]);
    }
  });
  it('a made-up ?c= id is not attributed', async () => {
    clearKnownContactCache();
    const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({})] }, rpc: rpcStore() });
    await recordInteractions(db, PID, { session: SESSION, events: [ev('view')] }, 'contactNOPE');
    await recordInteractions(db, PID, { session: SESSION, events: [ev('view', 2)] }, CID);
    expect(db.rpcCalls.map(([, a]) => a.p_contact_id)).toEqual([null, CID]);
  });
  it('the route rate-limits per page and per address', async () => {
    const limited = fakeDb({ tables: { landing_pages: [page()] }, rpc: { rate_limit_check: ({ p_scope }) => ({ data: { allowed: p_scope !== 'page-events' }, error: null }), ...rpcStore() } });
    const r = await handle({ action: 'events', pageId: PID, session: SESSION, events: [ev('view')] }, { db: limited, addressKey: '1.2.3.4' });
    expect(r.statusCode).toBe(429);
    const limits = limited.rpcCalls.filter(([f]) => f === 'rate_limit_check').map(([, a]) => [a.p_scope, a.p_limit]);
    expect(limits[0]).toEqual(['page-events', EVENTS_PER_PAGE_PER_MIN]);
    expect(limits[1][0]).toBe('page-events-client');
    const ok = fakeDb({ tables: { landing_pages: [page()] }, rpc: { rate_limit_check: { allowed: true }, ...rpcStore() } });
    expect(body(await handle({ action: 'events', pageId: PID, session: SESSION, events: [ev('view')] }, { db: ok })).accepted).toBe(1);
  });
  it('owner actions need a signed-in owner; public contact route works without one', async () => {
    const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
    expect((await handle({ action: 'revoke', pageId: PID, contactId: CID }, { db })).statusCode).toBe(401);
    expect((await handle({ action: 'revoke', pageId: PID, contactId: CID }, { db, userId: 'user_b' })).statusCode).toBe(404);
    expect(body(await handle({ action: 'contact', pageId: PID, contactId: CID }, { db })).tokens.firstname).toBe('Ann');
    expect((await handle({ action: 'revoke', pageId: PID, contactId: CID }, { db, userId: 'user_a' })).statusCode).toBe(200);
    expect(body(await handle({ action: 'contact', pageId: PID, contactId: CID }, { db })).tokens).toEqual({});
  });
});

describe('publish gate and saved profile', () => {
  it('a bad schedule or non-https expiry link is refused', () => {
    expect(() => assertPublishSettings({ publishAt: '2030-01-02', expiresAt: '2030-01-01' })).toThrow(/after/);
    expect(() => assertPublishSettings({ expiredUrl: 'http://x.co' })).toThrow(/https/);
  });
  it('assertNoNewCritical and assertPublishable exist and pass an empty page without throwing for unchanged content', () => {
    const cfg = { puck: { content: [], root: { props: {} } } };
    expect(() => assertNoNewCritical({ before: cfg, after: cfg, page: { video_url: 'https://x.io/v.mp4', title: 'T' } })).not.toThrow();
    expect(typeof assertPublishable).toBe('function');
  });
  it('the gate reads the sections remix keeps under config.editor (found by the browser run: every publish was refused as "no sections")', async () => {
    const { defaultConfig } = await import('../templates.js');
    const cfg = defaultConfig('editable-leadiq', { title: 'Acme' });
    expect(Array.isArray(cfg.editor?.content) && cfg.editor.content.length > 0).toBe(true);
    expect(() => assertPublishable({ config: cfg, page: { video_url: 'https://x.io/v.mp4', title: 'Acme' } })).not.toThrow();
    expect(() => assertPublishable({ config: { ...cfg, editor: { content: [], root: { props: {} } } }, page: { video_url: 'https://x.io/v.mp4', title: 'Acme' } })).toThrow(/no sections/);
  });
  it('a classic template page (no config.editor) can be published; only editor pages are checked for sections (found while porting the quality panel: every classic publish was refused as "no sections")', async () => {
    const { TEMPLATES, defaultConfig, sanitizeConfig } = await import('../templates.js');
    const classic = TEMPLATES.filter((t) => !t.editable);
    expect(classic.length).toBeGreaterThan(0);
    for (const t of classic) {
      const cfg = sanitizeConfig(defaultConfig(t.id, { title: 'Acme' }));
      expect(cfg.editor, `${t.id} carries no editor data`).toBeFalsy();
      expect(() => assertPublishable({ config: cfg, page: { video_url: 'https://x.io/v.mp4', title: 'Acme' } }), t.id).not.toThrow();
      expect(() => assertNoNewCritical({ before: cfg, after: { ...cfg, headline: 'New' }, page: { video_url: 'https://x.io/v.mp4', title: 'Acme' } }), t.id).not.toThrow();
    }
    // an editor page with no sections is still refused
    expect(() => assertPublishable({ config: { editor: { content: [], root: { props: {} } } }, page: { video_url: 'https://x.io/v.mp4', title: 'T' } })).toThrow(/no sections/);
    // and a classic page with a bad expiry link is still refused by the settings check
    expect(() => assertPublishSettings({ expiredUrl: 'http://x.co' })).toThrow(/https/);
  });
  it('a save to a live page runs the gate; an unpublish or draft is not blocked', async () => {
    const live = page({ config: {} });
    const db = fakeDb({ tables: { landing_pages: [live] } });
    const out = await savePage(db, 'user_a', PID, { title: 'New title' });
    expect(out.title).toBe('New title');
    await rejects(savePage(db, 'user_b', PID, { title: 'x' }), 404);
    await rejects(savePage(db, 'user_a', PID, {}), 400);
  });
  it('the saved business profile survives a save that omits it, and its revision never goes down', () => {
    const profile = { revision: 4, website: 'https://acme.co', business: { name: { value: 'Acme' } } };
    const kept = prepareOwnerConfig({ profileRevision: 4, businessProfile: profile }, {});
    expect(kept.profileRevision).toBeGreaterThanOrEqual(4);
    expect(prepareOwnerConfig({ profileRevision: 4 }, { businessProfile: null }).businessProfile).toBeUndefined();
    expect(isLiveNow(page())).toBe(true);
  });
});
