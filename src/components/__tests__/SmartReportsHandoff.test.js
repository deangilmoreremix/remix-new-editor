// @vitest-environment jsdom
// Task 07, remix host: the SmartReports page believes a message only from its own frame, at the service's origin, and only a well-formed one. It answers a hello with
// the actions THIS site can open (Video Pages opens its picker with the audit's text copy seeded, as a draft), and each action only opens a studio with the business filled in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/clerkEntitlements.js', () => ({ hasPaidAccess: () => true, waitForClerkLoaded: async () => ({ addListener: () => () => {} }) }));
vi.mock('../../lib/openaiKeyHeader.js', () => ({ openaiKeyHeader: () => ({}) }));
vi.mock('../../lib/thumbnails.js', () => ({ createEditorBanner: () => document.createElement('div') }));
const go = vi.hoisted(() => ({ calls: [] }));
vi.mock('../../lib/smartsalesLinks.js', () => ({ openBusinessPractice: (a) => { go.calls.push(a); } }));
import { SmartReportsPage, runHandoff, HOST_ACTIONS } from '../SmartReportsPage.js';
import { BRIEFING_KEY } from '../../lib/smartsales/briefing.ts';

const ORIGIN = 'https://smartreports.example.com';
const body = (over = {}) => ({
  business: { name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber' },
  facts: [{ text: 'Describes itself as: Plumber', provenance: 'discovered', from: 'website', source: 'https://acme.example/', collectedAt: '2026-06-01T12:00:00.000Z' }],
  brand: { colors: ['#0057b8'], logoUrl: '' }, services: [], offers: [], ctas: [], findings: [], proposal: { saved: false, packages: [] }, reportId: 'a'.repeat(32), createdAt: '2026-06-01T12:00:00.000Z', ...over,
});
const handoff = (action, payload = body()) => ({ type: 'smartreports:handoff', v: 1, action, payload });
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };

async function mount(search = '') {
  window.history.pushState(null, '', `/smartreports${search}`);
  window.Clerk = { user: { id: 'user_a' }, session: { getToken: async () => 'tok' }, loaded: true };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ url: `${ORIGIN}/_gate/exchange?token=T` }), { status: 200, headers: { 'content-type': 'application/json' } })));
  const page = SmartReportsPage(); document.body.appendChild(page); await flush();
  const frame = page.querySelector('iframe');
  const post = vi.spyOn(frame.contentWindow, 'postMessage');
  const send = (data, { origin = ORIGIN, source = frame.contentWindow } = {}) => { window.dispatchEvent(new window.MessageEvent('message', { data, origin, source })); };
  return { page, frame, post, send };
}

describe('SmartReports page: messages from its frame', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); go.calls.length = 0; });
  afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); delete window.Clerk; });

  it('offers practice, thumbnail, Video Pages, personalize and outreach', () => { expect(HOST_ACTIONS).toEqual(['practice', 'thumbnail', 'video-page', 'personalize', 'outreach']); });

  it('answers a hello with the offered actions, to the frame origin only', async () => {
    const { send, post } = await mount();
    send({ type: 'smartreports:hello', v: 1 });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual([{ type: 'smartreports:host', v: 1, actions: ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach'] }, ORIGIN]);
  });

  it('ignores another origin, another window, a bad shape or an action this site does not offer', async () => {
    const { send, post } = await mount();
    send({ type: 'smartreports:hello', v: 1 }, { origin: 'https://evil.example' });
    send(handoff('practice'), { origin: 'https://evil.example' });
    send(handoff('practice'), { source: window }); send(handoff('practice'), { source: null });
    send({ ...handoff('practice'), v: 9 }); send(handoff('delete-everything')); send(handoff('practice', { business: { name: '' } })); send('practice'); send(null);
    await flush();
    expect(post).not.toHaveBeenCalled(); expect(go.calls).toEqual([]); expect(localStorage.getItem(BRIEFING_KEY)).toBeNull();
  });

  it('practice saves a SmartSales briefing and opens SmartSales; nothing is sent to the business', async () => {
    const { send } = await mount();
    send(handoff('practice', body({ findings: [{ id: 'seo-1', title: 'Shared titles', action: 'Write a unique title for each page.', impact: 'high', effort: 'low', priority: 'high', service: 'Local SEO tune-up', evidence: [] }] })));
    await flush();
    const b = JSON.parse(localStorage.getItem(BRIEFING_KEY));
    expect(b).toMatchObject({ v: 1, source: 'smartreports', businessName: 'Acme Plumbing', website: 'https://acme.example/' });
    expect(b.facts.map((f) => f.provenance)).toEqual(['discovered', 'assumed']);
    expect(go.calls).toEqual([{ source: 'smartreports', businessName: 'Acme Plumbing' }]);
  });

  it('practice does not open SmartSales when the browser would not keep the briefing, and passes the audited industry when it did', async () => {
    go.calls.length = 0;
    expect(await runHandoff({ action: 'practice', payload: body() }, { save: () => null })).toMatch(/would not keep the business for SmartSales AI/);
    expect(go.calls).toEqual([]);
    const saved = []; await runHandoff({ action: 'practice', payload: body({ business: { name: 'Acme Coaching', website: 'https://acme.example/', industry: 'Business coach', place: 'Austin', category: 'Business coach' } }) }, { save: (b) => { saved.push(b); return b; } });
    expect(saved[0]).toMatchObject({ category: 'Business coach', industryId: 'coaches' }); expect(go.calls).toHaveLength(1);
  });

  it('thumbnail waits for the designer, so a designer that cannot load reaches the caller instead of vanishing', async () => {
    await expect(runHandoff({ action: 'thumbnail', payload: body() }, { openDesigner: async () => { throw new Error('chunk failed'); } })).rejects.toThrow('chunk failed');
  });

  it('outreach adds nothing while another tab holds the Video Outreach draft lock, and says so', async () => {
    const request = vi.fn(async (_n, _o, cb) => cb(null));   // ifAvailable: not granted
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { locks: { request } }));
    let opened = 0;
    const withMail = body({ business: { name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber', email: "o'brien@acme.example" } });
    expect(await runHandoff({ action: 'outreach', payload: withMail }, { goOutreach: () => { opened += 1; } })).toMatch(/open for editing in another tab/);
    expect(request).toHaveBeenCalledWith('smartvideo-outreach-draft', { ifAvailable: true }, expect.any(Function));
    expect(localStorage.getItem('outreach-draft-v1')).toBeNull(); expect(opened).toBe(0);
    vi.unstubAllGlobals();
    // lock free: written inside it, with an apostrophe address kept
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { locks: { request: async (_n, _o, cb) => cb({}) } }));
    expect(await runHandoff({ action: 'outreach', payload: withMail }, { goOutreach: () => { opened += 1; } })).toMatch(/draft as a prospect/);
    expect(JSON.parse(localStorage.getItem('outreach-draft-v1')).contacts[0].email).toBe("o'brien@acme.example"); expect(opened).toBe(1);
    vi.unstubAllGlobals();
  });

  it('thumbnail opens the designer with the business as its personalization', async () => {
    const opened = [];
    await runHandoff({ action: 'thumbnail', payload: body() }, { openDesigner: (ctx) => { opened.push(ctx); } });
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ source: 'smartreports', personalization: { businessName: 'Acme Plumbing', website: 'https://acme.example/', brandColor: '#0057b8' } });
    expect(await runHandoff({ action: 'nothing-here', payload: body() })).toMatch(/not available/);
  });

  it('video page opens the Video Pages picker with the audit\'s text copy ready: no video, nothing saved, and a notice when there is no business name', async () => {
    const opened = [];
    expect(await runHandoff({ action: 'video-page', payload: body() }, { openVideoPages: (o) => { opened.push(o); } })).toBe('');
    expect(opened).toHaveLength(1);
    expect(opened[0].auditSeed.headline).toMatch(/Acme Plumbing/);
    expect(opened[0]).not.toHaveProperty('video');
    expect(await runHandoff({ action: 'video-page', payload: body({ business: { name: '' } }) }, { openVideoPages: (o) => { opened.push(o); } })).toMatch(/no business name/);
    expect(opened).toHaveLength(1);
  });

  it('personalize opens the Personalization modal with no picture or video, the business filled in, and generates nothing', async () => {
    const opened = [];
    expect(await runHandoff({ action: 'personalize', payload: body({ services: ['Drain cleaning'], offers: ['10% off'], ctas: [{ text: 'Book online', url: 'https://acme.example/book', intent: 'booking' }] }) }, { openPersonalization: (o) => { opened.push(o); } })).toBe('');
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ access: 'authenticated', originStudio: 'smartreports', initialGuidedStep: 1 });
    expect(opened[0].source).toMatchObject({ mediaType: 'prompt-only', sourceMedia: null, id: 'smartreports:acme.example' });
    expect(opened[0].initialClient).toMatchObject({ audience: 'customer', businessName: 'Acme Plumbing', productService: 'Drain cleaning', offer: '10% off', callToAction: 'Book online', website: 'https://acme.example/' });
    expect(opened[0].initialClient).not.toHaveProperty('phone'); expect(opened[0].initialClient).not.toHaveProperty('email');
  });

  it('outreach adds the business to the Video Outreach draft as a prospect, opens Video Outreach, and sends nothing', async () => {
    const withMail = body({ business: { name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber', email: 'office@acme.example' } });
    let opened = 0; const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy);
    expect(await runHandoff({ action: 'outreach', payload: withMail }, { goOutreach: () => { opened += 1; } })).toMatch(/draft as a prospect\. Nothing has been sent/);
    expect(opened).toBe(1); expect(fetchSpy).not.toHaveBeenCalled();
    const d = JSON.parse(localStorage.getItem('outreach-draft-v1'));
    expect(d.contacts).toHaveLength(1); expect(d.contacts[0]).toMatchObject({ email: 'office@acme.example', company: 'Acme Plumbing', website: 'https://acme.example/' }); expect(d.campaign).toBeUndefined();
    expect(await runHandoff({ action: 'outreach', payload: withMail }, { goOutreach: () => { opened += 1; } })).toMatch(/already a contact/);   // not added twice
    expect(JSON.parse(localStorage.getItem('outreach-draft-v1')).contacts).toHaveLength(1);
  });

  it('outreach changes nothing without a published email, or when a campaign was already generated, and does not open Video Outreach', async () => {
    let opened = 0; const deps = { goOutreach: () => { opened += 1; } };
    expect(await runHandoff({ action: 'outreach', payload: body() }, deps)).toMatch(/published no business email/);
    expect(localStorage.getItem('outreach-draft-v1')).toBeNull();
    localStorage.setItem('outreach-draft-v1', JSON.stringify({ version: 1, campaign: { id: 'c1' } })); const was = localStorage.getItem('outreach-draft-v1');
    expect(await runHandoff({ action: 'outreach', payload: body({ business: { name: 'Acme', website: 'https://acme.example/', industry: '', place: '', category: '', email: 'office@acme.example' } }) }, deps)).toMatch(/already generated/);
    expect(localStorage.getItem('outreach-draft-v1')).toBe(was); expect(opened).toBe(0);
  });

  it('accepts at most ten handoffs a minute', async () => {
    const { send } = await mount();
    for (let i = 0; i < 15; i += 1) send(handoff('practice'));
    await flush();
    expect(go.calls).toHaveLength(10);
  });

  it('starts the frame on the free audit with a business from Lead Finder in the address', async () => {
    const { frame } = await mount(`?website=${encodeURIComponent('https://acme.example/')}&name=Acme%20Co&place=Austin`);
    const u = new URL(frame.src);
    expect([u.searchParams.get('token'), u.searchParams.get('audit'), u.searchParams.get('name'), u.searchParams.get('place')]).toEqual(['T', 'https://acme.example/', 'Acme Co', 'Austin']);
  });
  it('ignores an address that is not a web address', async () => {
    const { frame } = await mount(`?website=${encodeURIComponent('javascript:alert(1)')}`);
    expect(new URL(frame.src).searchParams.get('audit')).toBeNull();
  });
});
