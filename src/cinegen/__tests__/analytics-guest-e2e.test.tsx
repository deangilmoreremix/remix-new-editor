// @vitest-environment jsdom
// End to end, as a guest: the real Analytics tab, the real guest identity (token exchange + signed client), the real
// published-video lookup and the real Analytics screen, against an in-memory stand-in for the database that applies the
// owner rule (a request only sees rows owned by the token's `sub`). Only the network edge is faked.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';

const SERVER = vi.hoisted(() => ({
  tokens: { 'tok-AAA': 'guest_AAA', 'tok-BBB': 'guest_BBB' } as Record<string, string>,
  seen: [] as { sub: string | null; what: string }[],
}));

vi.mock('@cinegen/components/workspace/workspace-shell', () => ({
  useWorkspace: () => ({
    state: { timelines: [{ id: 't1', name: 'Roofing ad', aspect: '16:9' }], activeTimelineId: 't1', assets: [], overlays: [] },
    projectId: 'p1',
    dispatch: () => {},
  }),
}));
vi.mock('@cinegen/components/overview/published-overview', () => ({ PublishedOverview: () => null }));
vi.mock('../../lib/supabase.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getSupabaseUrl: () => 'https://db.example.test',
  getSupabaseAnonKey: () => 'anon-key',
}));

const VIDEO = { id: 'guestvid001', title: 'Roofing ad', published: true, view_count: 15, updated_at: '2026-11-20T00:00:00Z', slug: null, privacy: 'unlisted', revision: 1, project: {}, owner: 'guest_AAA' };
const RPC: Record<string, (a: { p_video_id: string }) => unknown> = {
  video_analytics_summary: () => ({ plays: 12, unique_viewers: 7, completion_rate: 0.5, avg_watch_seconds: 20, cta_clicks: 3, call_clicks: 0, leads: 2, page_visits: 15 }),
  video_analytics_timeseries: () => [{ day: '2026-11-20', plays: 12 }],
  video_retention_curve: () => Array.from({ length: 100 }, (_, bucket) => ({ bucket, viewers: Math.max(0, 12 - Math.floor(bucket / 10)), base: 12 })),
  video_cta_performance: () => [],
  video_section_engagement: () => [],
};

/** The database's view of one request: which owner the bearer token names. */
let currentSub: (token: string | null) => string | null;
/** supabase-js stand-in: signs every call through the client's own `fetch` (so the guest token is what proves the owner). */
function fakeCreateClient(url: string, _key: string, opts: { global: { fetch: (u: string, i: RequestInit) => Promise<Response> } }) {
  const whoAmI = async (what: string) => {
    const res = await opts.global.fetch(`${url}/rest/v1/${what}`, {});
    const auth = (res as unknown as { __auth?: string }).__auth ?? null;
    const sub = currentSub(auth);
    SERVER.seen.push({ sub, what });
    return sub;
  };
  const table = (name: string) => {
    const filters: [string, unknown][] = [];
    const b: Record<string, unknown> = {};
    const rows = async () => {
      const sub = await whoAmI(name);
      if (name !== 'published_videos') return [];
      return [VIDEO].filter((v) => v.owner === sub && filters.every(([c, val]) => (v as Record<string, unknown>)[c] === val)).map(({ owner: _o, ...v }) => v);
    };
    for (const m of ['select', 'order', 'limit', 'gte', 'lt']) b[m] = () => b;
    b.eq = (c: string, v: unknown) => { filters.push([c, v]); return b; };
    b.maybeSingle = async () => ({ data: (await rows())[0] ?? null, error: null });
    b.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => rows().then((data) => ({ data, error: null })).then(ok, bad);
    return b;
  };
  return {
    from: table,
    rpc: async (name: string, args: { p_video_id: string }) => {
      const sub = await whoAmI(`rpc/${name}`);
      const fn = RPC[name];
      if (!fn) return { data: null, error: { message: 'unknown function' } };
      return sub === VIDEO.owner && args.p_video_id === VIDEO.id ? { data: fn(args), error: null } : { data: null, error: { message: 'not found' } };
    },
  };
}
vi.mock('@supabase/supabase-js', () => ({ createClient: (...a: Parameters<typeof fakeCreateClient>) => fakeCreateClient(...a) }));

import { AnalyticsTab } from '../components/analytics/analytics-tab';
import { __resetGuestIdentityForTests } from '../../lib/guestIdentity.js';

/** fetch for the network edge: the guest-token function, and a bearer-echo for database calls. */
function stubNetwork(asGuest: 'AAA' | 'BBB') {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    if (url.includes('/.netlify/functions/guest-token')) {
      return new Response(JSON.stringify({ ok: true, sub: `guest_${asGuest}`, token: `tok-${asGuest}`, credential: `cred-${asGuest}`, expires_in: 3600 }), { status: 200 });
    }
    const auth = new Headers(init.headers as HeadersInit).get('Authorization');
    const res = new Response('{}', { status: 200 });
    (res as unknown as { __auth: string | null }).__auth = auth ? auth.replace(/^Bearer /, '') : null;
    return res;
  });
}

beforeEach(() => {
  SERVER.seen.length = 0;
  __resetGuestIdentityForTests();
  currentSub = (t) => (t ? SERVER.tokens[t] ?? null : null);
  window.localStorage.clear();
  window.localStorage.setItem('remix.cinegen.published.v1', JSON.stringify({ 'p1:t1': VIDEO.id }));
  delete (window as unknown as { Clerk?: unknown }).Clerk; // signed out
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Analytics for a guest-published video (end to end)', () => {
  it('shows the guest their own video\'s real numbers, signed as that guest, without an account', async () => {
    stubNetwork('AAA');
    render(<AnalyticsTab />);

    // the real Analytics screen, filled from the guest's own rows
    const host = await screen.findByTestId('guest-analytics');
    await waitFor(() => expect(within(host).getByText('Video plays')).toBeTruthy(), { timeout: 5000 });
    const card = (label: string) => within(host).getByText(label).closest('.sv-stat') as HTMLElement;
    expect(card('Video plays').textContent).toContain('12');
    expect(card('Leads captured').textContent).toContain('2');
    expect(card('Completion rate').textContent).toContain('50%');

    // it says what a guest does not get, and offers no account-only views
    expect(screen.getByTestId('guest-analytics-note').textContent).toMatch(/without an account/);
    expect(screen.queryByRole('tab', { name: /Audience|Retarget|Alerts/ })).toBeNull();

    // every database request this screen made was signed by guest AAA, none anonymously
    expect(SERVER.seen.length).toBeGreaterThan(3);
    expect(SERVER.seen.every((r) => r.sub === 'guest_AAA')).toBe(true);
    expect(SERVER.seen.some((r) => r.what === 'rpc/video_analytics_summary')).toBe(true);
  });

  it('shows another guest nothing of it: a different browser never sees this video\'s numbers', async () => {
    stubNetwork('BBB'); // same stored video id (e.g. a copied id), but another guest identity
    render(<AnalyticsTab />);

    await waitFor(() => expect(screen.getByText(/Publish this video first|not available/i)).toBeTruthy(), { timeout: 5000 });
    expect(screen.queryByTestId('guest-analytics')).toBeNull();
    expect(screen.queryByText('Video plays')).toBeNull();
    expect(SERVER.seen.length).toBeGreaterThan(0);
    expect(SERVER.seen.every((r) => r.sub === 'guest_BBB')).toBe(true);
  });
});
