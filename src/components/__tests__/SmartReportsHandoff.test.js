// @vitest-environment jsdom
// Remix host: the native SmartReports studio mounts into this page for a person with paid access (no iframe), calls only this site's same-origin API with that person's
// Clerk token and own key, and offers the direct actions THIS site can open (Video Pages opens its picker with the audit's text copy seeded, as a draft), and each action only opens a studio with the business filled in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const clerkState = vi.hoisted(() => ({ paid: true, listener: null }));
vi.mock('../../lib/clerkEntitlements.js', () => ({
  hasPaidAccess: () => clerkState.paid,
  waitForClerkLoaded: async () => ({ addListener: (cb) => { clerkState.listener = cb; return () => { clerkState.listener = null; }; } }),
}));
const keyState = vi.hoisted(() => ({ key: '' }));
vi.mock('../../lib/openaiKeyHeader.js', () => ({ openaiKeyHeader: () => (keyState.key ? { 'X-OpenAI-Key': keyState.key } : {}) }));
vi.mock('../../lib/thumbnails.js', () => ({ createEditorBanner: () => document.createElement('div') }));
const go = vi.hoisted(() => ({ calls: [] }));
vi.mock('../../lib/smartsalesLinks.js', () => ({ openBusinessPractice: (a) => { go.calls.push(a); } }));
import { SmartReportsPage, SMARTREPORTS_API, createApiFetch, handleAction, leadParams, runHandoff, HOST_ACTIONS } from '../SmartReportsPage.js';
import { BRIEFING_KEY } from '../../lib/smartsales/briefing.ts';

const ORIGIN = 'https://smartreports.example.com';
const body = (over = {}) => ({
  business: { name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber' },
  facts: [{ text: 'Describes itself as: Plumber', provenance: 'discovered', from: 'website', source: 'https://acme.example/', collectedAt: '2026-06-01T12:00:00.000Z' }],
  brand: { colors: ['#0057b8'], logoUrl: '' }, services: [], offers: [], ctas: [], findings: [], proposal: { saved: false, packages: [] }, reportId: 'a'.repeat(32), createdAt: '2026-06-01T12:00:00.000Z', ...over,
});
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };

async function mount(search = '', { answer = () => new Response('{"jobs":[]}', { status: 200, headers: { 'content-type': 'application/json' } }) } = {}) {
  window.history.pushState(null, '', `/smartreports${search}`);
  window.Clerk = { user: { id: 'user_a' }, session: { getToken: async () => 'tok' }, loaded: true };
  const fetchSpy = vi.fn(async () => answer());
  vi.stubGlobal('fetch', fetchSpy);
  const page = SmartReportsPage(); document.body.appendChild(page); await flush();
  return { page, fetchSpy };
}
const urls = (spy) => spy.mock.calls.map((c) => String(c[0]));
const headersOf = (spy, part) => new Headers((spy.mock.calls.find((c) => String(c[0]).includes(part)) || [])[1]?.headers);

describe('SmartReports page: the native studio and its direct actions', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); go.calls.length = 0; clerkState.paid = true; keyState.key = ''; });
  afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); delete window.Clerk; });

  it('offers practice, thumbnail, Video Pages, personalize and outreach', () => { expect(HOST_ACTIONS).toEqual(['practice', 'thumbnail', 'video-page', 'personalize', 'outreach']); });

  it('practice saves a SmartSales briefing and opens SmartSales; nothing is sent to the business', async () => {
    await runHandoff({ action: 'practice', payload: body({ findings: [{ id: 'seo-1', title: 'Shared titles', action: 'Write a unique title for each page.', impact: 'high', effort: 'low', priority: 'high', service: 'Local SEO tune-up', evidence: [] }] }) });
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

  // ---- the native studio in this page ----
  it('draws the studio into the page for a person with paid access: no iframe, no other site', async () => {
    const { page } = await mount();
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('.sr-studio')).not.toBeNull();
    expect(page.querySelector('a[href*="github.com/deangilmoreremix/remix-new-editor"]')).not.toBeNull();   // the AGPL source link stays
  });

  it('asks only this site\'s own API, with the person\'s Clerk token, and wakes the service first', async () => {
    const { fetchSpy } = await mount();
    const seen = urls(fetchSpy);
    expect(seen.length).toBeGreaterThan(0);
    for (const u of seen) expect(u.startsWith(`${SMARTREPORTS_API}/`)).toBe(true);
    expect(seen).toContain(`${SMARTREPORTS_API}/health`);
    expect(seen.some((u) => u.startsWith(`${SMARTREPORTS_API}/jobs`))).toBe(true);
    expect(headersOf(fetchSpy, '/jobs').get('authorization')).toBe('Bearer tok');
  });

  it('sends the person\'s own OpenAI key only as the x-openai-key header of those calls, and nothing without one', async () => {
    const none = await mount();
    expect(headersOf(none.fetchSpy, '/jobs').get('x-openai-key')).toBeNull();
    document.body.innerHTML = ''; vi.unstubAllGlobals();
    keyState.key = 'sk-test-' + 'k'.repeat(40);
    const own = await mount();
    expect(headersOf(own.fetchSpy, '/jobs').get('x-openai-key')).toBe(keyState.key);
    for (const u of urls(own.fetchSpy)) expect(u).not.toContain(keyState.key);
    expect(document.body.innerHTML).not.toContain(keyState.key);
  });

  it('shows Unlock and asks nothing when the person has no paid access', async () => {
    clerkState.paid = false;
    const { page, fetchSpy } = await mount();
    expect(page.querySelector('.sr-studio')).toBeNull();
    expect(page.textContent).toMatch(/included with SmartVideo full access/);
    expect(page.querySelector('button')?.textContent).toBe('Unlock');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('starts clean when another person signs in, and removes everything when the page closes', async () => {
    const { page, fetchSpy } = await mount();
    const first = page.querySelector('.sr-studio');
    window.Clerk.user = { id: 'user_b' };
    clerkState.listener?.(); await flush();
    expect(page.querySelector('.sr-studio')).not.toBe(first);
    expect(first.isConnected).toBe(false);
    clerkState.paid = false; clerkState.listener?.(); await flush();
    expect(page.querySelector('.sr-studio')).toBeNull();
    clerkState.paid = true; clerkState.listener?.(); await flush();
    page.cleanup(); await flush();
    expect(page.querySelector('.sr-studio')).toBeNull();
    const calls = fetchSpy.mock.calls.length; await flush();
    expect(fetchSpy.mock.calls.length).toBe(calls);   // nothing keeps polling after the page closed
  });

  it('asks the person to sign in again when the service says they are signed out', async () => {
    const { page } = await mount('', { answer: () => new Response('{"error":"UNAUTHENTICATED"}', { status: 401, headers: { 'content-type': 'application/json' } }) });
    await flush(); await flush();
    expect(page.querySelector('.sr-studio')).toBeNull();
    expect(page.textContent).toMatch(/Sign in or unlock/);
  });

  it('reads a business from Lead Finder as the free audit\'s prefill, only when it is a web address', () => {
    const p = leadParams(`website=${encodeURIComponent('https://acme.example/')}&name=Acme%20Co&place=Austin`);
    expect([p.get('audit'), p.get('name'), p.get('place')]).toEqual(['https://acme.example/', 'Acme Co', 'Austin']);
    expect(leadParams(`website=${encodeURIComponent('javascript:alert(1)')}`).get('audit')).toBeNull();
    expect(leadParams('').get('audit')).toBeNull();
  });

  it('createApiFetch adds the token when there is one, and sends the call anyway when signed out', async () => {
    const base = vi.fn(async () => new Response('{}'));
    await createApiFetch(() => ({ session: { getToken: async () => 'abc' } }), base)('/api/smartreports/v1/jobs', { headers: { 'X-Requested-With': 'smartreports' } });
    expect(new Headers(base.mock.calls[0][1].headers).get('authorization')).toBe('Bearer abc');
    expect(new Headers(base.mock.calls[0][1].headers).get('x-requested-with')).toBe('smartreports');
    await createApiFetch(() => ({ session: { getToken: async () => { throw new Error('signed out'); } } }), base)('/x');
    expect(new Headers(base.mock.calls[1][1].headers).get('authorization')).toBeNull();
  });

  it('checks what an audit says before any studio opens: an action this site does not offer, or a business without a name, opens nothing', async () => {
    const events = [];
    expect(await handleAction({ action: 'delete-everything', payload: body() })).toMatch(/could not be opened/);
    expect(await handleAction({ action: 'practice', payload: { business: { name: '' } } })).toMatch(/could not be opened/);
    expect(await handleAction({ action: 'practice', payload: 'not an object' })).toMatch(/could not be opened/);
    expect(await handleAction()).toMatch(/could not be opened/);
    expect(go.calls).toEqual([]); expect(localStorage.getItem(BRIEFING_KEY)).toBeNull(); expect(events).toEqual([]);
    // a good one goes through the same path, with its text fields cleaned
    expect(await handleAction({ action: 'practice', payload: body({ business: { name: 'Acme <b>Plumbing</b>', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber' } }) })).toBe('');
    expect(go.calls).toHaveLength(1);
  });
});
