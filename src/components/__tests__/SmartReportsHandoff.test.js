// @vitest-environment jsdom
// Task 07, remix host: the SmartReports page believes a message only from its own frame, at the service's origin, and only a well-formed one. It answers a hello with
// the actions THIS site can open (not Video Pages: this site's picker has no "create from a website" start), and each action only opens a studio with the business filled in.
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

  it('offers practice and thumbnail only', () => { expect(HOST_ACTIONS).toEqual(['practice', 'thumbnail']); });

  it('answers a hello with the offered actions, to the frame origin only', async () => {
    const { send, post } = await mount();
    send({ type: 'smartreports:hello', v: 1 });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual([{ type: 'smartreports:host', v: 1, actions: ['practice', 'thumbnail'] }, ORIGIN]);
  });

  it('ignores another origin, another window, a bad shape or an action this site does not offer', async () => {
    const { send, post } = await mount();
    send({ type: 'smartreports:hello', v: 1 }, { origin: 'https://evil.example' });
    send(handoff('practice'), { origin: 'https://evil.example' });
    send(handoff('practice'), { source: window }); send(handoff('practice'), { source: null });
    send({ ...handoff('practice'), v: 9 }); send(handoff('video-page')); send(handoff('delete-everything')); send(handoff('practice', { business: { name: '' } })); send('practice'); send(null);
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

  it('thumbnail opens the designer with the business as its personalization', async () => {
    const opened = [];
    await runHandoff({ action: 'thumbnail', payload: body() }, { openDesigner: (ctx) => { opened.push(ctx); } });
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ source: 'smartreports', personalization: { businessName: 'Acme Plumbing', website: 'https://acme.example/', brandColor: '#0057b8' } });
    expect(await runHandoff({ action: 'video-page', payload: body() })).toMatch(/not available/);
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
