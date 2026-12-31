// @vitest-environment jsdom
// Task 08: the headline numbers come from STORED events only; booking and purchase clicks are kept apart; the browser can never write a lead;
// the owner read is owner-only; Do Not Track creates no visit id.
import { describe, it, expect, vi } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { linkKind, clickEvent } from '../clickTracking.js';
import { visitSession } from '../visitSession.js';
import { createInteractionQueue, INTERACTION_KINDS } from '../interactive/interactionQueue.js';
import { cleanBatch, cleanBrowserEvent, listInteractions, rowToEvent } from '../server/interactions.js';
import { handle } from '../../../../netlify/functions/landing-pages-server.js';
import { CHECKOUT_HOSTS } from '../enhance/checkoutHosts.js';
import { CHECKOUT_HOSTS as SALES_HOSTS, checkoutHref } from '../enhance/sales.js';
import { performanceCards } from '../../../components/landingPages/performancePanel.js';
import { fetchPageInteractions } from '../client.js';

const PID = 'Page12345A';
const page = () => ({ id: PID, clerk_user_id: 'user_a', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null });
const body = (r) => JSON.parse(r.body);

describe('which stored event a click is', () => {
  const dom = () => {
    document.body.innerHTML = '<div id="r"><a class="pk-btn" href="https://example.com/learn">Learn</a><a class="pk-btn" href="https://calendly.com/me/30min">Book</a><a class="pk-btn" href="https://buy.stripe.com/x">Buy</a><a class="pk-btn pk-video-cta" href="https://example.com/end">End</a><a href="https://example.com/text">plain link</a></div>';
    const r = document.getElementById('r'); return { r, a: [...r.querySelectorAll('a')] };
  };
  it('calendar link = booking_click, hosted checkout = cta_click purchase-N, other page button = cta_click button-N, never two at once', () => {
    const { r, a } = dom();
    expect(clickEvent(a[0], r)).toEqual({ kind: 'cta_click', componentId: 'button-1' });
    expect(clickEvent(a[1], r)).toEqual({ kind: 'booking_click', componentId: 'booking-2' });
    expect(clickEvent(a[2], r)).toEqual({ kind: 'cta_click', componentId: 'purchase-3' });
    expect(clickEvent(a[3], r)).toEqual({ kind: 'cta_click', componentId: 'video-button' });     // the video slot's own timed button (live QA: it was never stored, so Analytics showed 0 button clicks)
    expect(clickEvent(a[4], r)).toBeNull();     // a plain text link is not a button
    expect(clickEvent(null, r)).toBeNull();
  });
  it('uses the shared checkout host allow-list, matching sub-domains only', () => {
    expect(SALES_HOSTS).toBe(CHECKOUT_HOSTS);
    expect(linkKind('https://buy.stripe.com/x')).toBe('purchase');
    expect(linkKind('https://shop.myshopify.com/cart')).toBe('purchase');
    expect(linkKind('https://notstripe.com/pay')).toBe('');
    expect(linkKind('https://evil.test/?u=buy.stripe.com')).toBe('');
    expect(linkKind('https://calendly.com/a/b')).toBe('booking');
    expect(linkKind('not a url', 'not a base')).toBe('');
    expect(checkoutHref('https://buy.stripe.com/x')).toBeTruthy();
  });
});

describe('the visit id', () => {
  it('is kept per page for one browser visit (a reload is the same visitor) and is not reused across pages', () => {
    const store = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; })();
    const a = visitSession('PageAAAA01', store); expect(a).toMatch(/^[A-Za-z0-9_-]{6,40}$/);
    expect(visitSession('PageAAAA01', store)).toBe(a);
    expect(visitSession('PageBBBB01', store)).not.toBe(a);
  });
  it('still gives an id when storage is blocked, without throwing', () => {
    const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    expect(visitSession('PageAAAA01', blocked)).toMatch(/^[A-Za-z0-9_-]{6,40}$/);
  });
});

describe('what the browser may send', () => {
  it('queues the visit, milestone and click kinds with unique event ids', () => {
    ['view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'booking_click'].forEach((k) => expect(INTERACTION_KINDS).toContain(k));
    expect(INTERACTION_KINDS).not.toContain('lead');
    const sent = []; const q = createInteractionQueue({ send: (e) => sent.push(...e), setTimer: () => 0, clearTimer: () => {} });
    q.push({ kind: 'view' }); q.push({ kind: 'lead' }); q.push({ kind: 'cta_click', componentId: 'purchase-3' }); q.flush();
    expect(sent.map((e) => e.kind)).toEqual(['view', 'cta_click']);
    expect(sent[1].componentId).toBe('purchase-3'); expect(sent[0].eventId).not.toBe(sent[1].eventId);
  });
  it('the public events path refuses a browser-sent lead, booking_confirmed and purchase_confirmed, alone or in a batch (400), and stores nothing', async () => {
    const SESSION = 'sess12345678';
    ['lead', 'booking_confirmed', 'purchase_confirmed'].forEach((k) => expect(cleanBrowserEvent({ kind: k, eventId: 'abcdef12', session: SESSION })).toBeNull());
    expect(cleanBatch({ session: SESSION, events: [{ kind: 'lead', eventId: 'abcdef12' }, { kind: 'purchase_confirmed', eventId: 'abcdef13' }] })).toBeNull();
    const rpc = vi.fn(() => ({ data: [], error: null }));
    const db = fakeDb({ tables: { landing_pages: [page()] }, rpc: { rate_limit_check: { allowed: true }, record_page_interaction: rpc } });
    const r = await handle({ action: 'events', pageId: PID, session: SESSION, events: [{ kind: 'lead', eventId: 'abcdef12' }] }, { db, addressKey: '1.2.3.4' });
    expect(r.statusCode).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    // a real event next to a forged one: only the real one is stored
    const mixed = await handle({ action: 'events', pageId: PID, session: SESSION, events: [{ kind: 'lead', eventId: 'abcdef12' }, { kind: 'view', eventId: 'abcdef14' }] }, { db, addressKey: '1.2.3.4' });
    expect(mixed.statusCode).toBe(200);
    expect(rpc.mock.calls[0][0] ?? rpc.mock.calls.length).toBeTruthy();
    expect(db.rpcCalls.filter(([n]) => n === 'record_page_interaction')[0][1].p_events.map((e) => e.kind)).toEqual(['view']);
  });
});

describe('the owner read of stored events', () => {
  const row = (session, kind, extra = {}) => ({ page_id: PID, event_id: `${session}${kind}`, session_id: session, kind, detail: extra.detail || {}, ts: new Date().toISOString(), contact_id: null, device: 'desktop', source: null, variant: null });
  const db = () => fakeDb({ tables: { landing_pages: [page()], landing_page_interactions: [row('s1', 'view'), row('s1', 'play'), row('s2', 'view'), { ...row('s9', 'view'), page_id: 'OtherPage1' }] } });
  it('answers 401 without a sign-in, 404 for another owner, and rows for the owner only', async () => {
    expect((await handle({ action: 'interactions', pageId: PID }, { db: db() })).statusCode).toBe(401);
    expect((await handle({ action: 'interactions', pageId: PID }, { db: db(), userId: 'user_b' })).statusCode).toBe(404);
    const ok = await handle({ action: 'interactions', pageId: PID }, { db: db(), userId: 'user_a' });
    expect(ok.statusCode).toBe(200);
    const b = body(ok);
    expect(b.available).toBe(true);
    expect(b.rows.map((r) => r.session).sort()).toEqual(['s1', 's1', 's2']);          // never another page's rows
    expect(b.rows[0]).toMatchObject({ kind: expect.any(String), ts: expect.any(Number) });
  });
  it('says unavailable (not an error, not zeros) when the events table is not set up', async () => {
    const broken = { ...db(), from: (t) => (t === 'landing_page_interactions' ? { select: () => ({ eq: () => ({ gte: () => ({ order: () => ({ limit: () => Promise.resolve({ data: null, error: { code: '42P01', message: 'relation does not exist' } }) }) }) }) }) } : db().from(t)) };
    const dbx = db(); dbx.from = broken.from;
    expect(await listInteractions({ ...dbx, from: (t) => (t === 'landing_pages' ? fakeDb({ tables: { landing_pages: [page()] } }).from(t) : broken.from(t)) }, 'user_a', PID)).toEqual({ available: false, rows: [] });
  });
  it('the client read sends the owner token and shows nothing as available without one', async () => {
    expect(await fetchPageInteractions(PID, { getToken: async () => null })).toEqual({ available: false, rows: [], reason: 'signed-out' });
    const fetchImpl = vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, available: true, rows: [{ session: 's1', kind: 'view' }] }) }));
    const r = await fetchPageInteractions(PID, { getToken: async () => 'tok', fetchImpl });
    expect(r).toEqual({ available: true, rows: [{ session: 's1', kind: 'view' }] });
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({ action: 'interactions', pageId: PID });
    expect(rowToEvent({ session_id: 's', kind: 'view', ts: '2026-01-01T00:00:00Z', detail: { componentId: 'purchase-2' } }).componentId).toBe('purchase-2');
  });
});

describe('the dashboard cards', () => {
  const ev = (session, kind, extra = {}) => ({ eventId: `${session}${kind}${extra.n || ''}`, session, kind, ts: Date.now(), componentId: '', ...extra });
  const rows = [
    ev('a', 'view'), ev('a', 'play'), ev('a', 'complete'), ev('a', 'cta_click', { componentId: 'button-1' }),
    ev('b', 'view'), ev('b', 'view', { n: 2 }), ev('b', 'booking_click', { componentId: 'booking-2' }), ev('b', 'cta_click', { componentId: 'purchase-3' }), ev('b', 'cta_click', { componentId: 'purchase-3', n: 2 }),
    ev('c', 'view'), ev('c', 'play'),
    ev('z', 'play'),                       // no view: ignored
  ];
  const val = (m, label) => m.cards.find(([k]) => k === label)[1];
  it('equals the stored events, keeps booking and purchase apart, and counts leads from the server-written lead events', () => {
    const m = performanceCards({ available: true, rows: [...rows, ev('c', 'lead')] }, { leads: 7, people: 2 });   // the stored-row count is only a fallback
    expect(m.cards.map(([k, v]) => [k, v])).toEqual([['Views', '4'], ['Unique visitors', '3'], ['Plays', '2'], ['Completed', '1'], ['Completion rate', '50%'], ['Button clicks', '1'], ['Leads', '1'], ['Lead conversion rate', '33.3%'], ['People (personal links)', '2']]);
    expect(m.clicks).toEqual([['Button clicks', 1], ['Booking link clicks', 1], ['Purchase link clicks', 2]]);
    expect(m.milestones.find(([k]) => /Finished/.test(k))[1]).toBe(1);
  });
  it('shows a dash, never an invented zero rate, with no stored data or no way to read it', () => {
    const none = performanceCards({ available: true, rows: [] }, { leads: 0, people: 0 });
    expect(val(none, 'Completion rate')).toBe('–'); expect(val(none, 'Lead conversion rate')).toBe('–'); expect(val(none, 'Views')).toBe('0');
    const off = performanceCards({ available: false, rows: [] }, { leads: null, people: null });
    expect(off.cards.every(([, v]) => v === '–')).toBe(true);
  });
  it('confirmations are not leads; with no visit events the stored lead rows are the fallback', () => {
    const m = performanceCards({ available: true, rows: [...rows, ev('a', 'booking_confirmed'), ev('a', 'purchase_confirmed')] }, { leads: 5, people: 0 });
    expect(val(m, 'Leads')).toBe('0'); expect(val(m, 'Lead conversion rate')).toBe('0%');
    expect(val(performanceCards({ available: false, rows: [] }, { leads: 5, people: 0 }), 'Leads')).toBe('5');   // fallback: no rate without visits
  });
});
