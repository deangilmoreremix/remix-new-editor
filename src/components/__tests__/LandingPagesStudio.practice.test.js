// @vitest-environment jsdom
// The real My Video Pages studio: the "Practice Sales Call" button saves only what is on the page and opens SmartSales AI.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const kv = vi.hoisted(() => ({ m: new Map() }));
const store = vi.hoisted(() => ({ rows: [], updates: [], inserts: [], online: [], offline: false }));

vi.mock('../../lib/landingPages/pageDrafts.js', async (orig) => {
  const real = await orig();
  const memory = { get: async (k) => kv.m.get(k), set: async (k, v) => { kv.m.set(k, v); }, del: async (k) => { kv.m.delete(k); } };
  return { ...real, pageDrafts: real.createPageDrafts(memory) };
});
vi.mock('../../lib/supabase.js', () => ({
  supabase: {
    from: (table) => {
      if (store.offline) throw new Error('offline');
      return {
        insert: async (row) => { store.inserts.push({ table, row }); return { error: null }; },
        select: () => { const c = { eq: () => c, order: () => c, limit: async () => ({ data: store.online, error: null }) }; return c; },
      };
    },
  },
  primeSupabaseIdentity: async () => {}, getClerkUserId: () => 'user_1', isSupabaseConfigured: () => true,
}));
vi.mock('../../lib/brandStore.js', () => ({ listBrands: () => [] }));
vi.mock('../../lib/landingPages/client.js', async (orig) => {
  const real = await orig();
  return {
    ...real,
    pageUrl: (id) => `https://smartvid.app/p/${id}`,
    listPages: async () => store.rows,
    updatePage: async (_c, id, patch) => {
      store.updates.push({ id, ...patch });
      const row = store.rows.find((r) => r.id === id);
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
      return { ...row };
    },
  };
});

vi.mock('../../lib/routeUrl.js', () => ({ goTo: vi.fn() }));
const { goTo } = await import('../../lib/routeUrl.js');
const { peekBriefing, clearBriefing } = await import('../../lib/smartsales/briefing.ts');
const { LandingPagesStudio } = await import('../LandingPagesStudio.js');
const { defaultConfig } = await import('../../lib/landingPages/templates.js');

const flush = async () => { for (let i = 0; i < 12; i += 1) await vi.advanceTimersByTimeAsync(0); };
const mount = async () => { const c = LandingPagesStudio({ embedded: true }); document.body.appendChild(c); await flush(); return c; };
const openEditor = async (c) => { [...c.querySelectorAll('button')].find((b) => b.textContent === 'Edit').click(); await flush(); };
const titleField = (c) => c.querySelector('input[aria-label="Page title"]');
const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
const openHistory = async (c) => { [...c.querySelectorAll('button')].find((b) => b.textContent === 'History').click(); await flush(); };

beforeEach(() => {
  vi.useFakeTimers();
  kv.m.clear();
  Object.assign(store, { updates: [], inserts: [], online: [], offline: false });
  store.rows = [{ id: 'page_aaaa1111', title: 'Original', published: false, video_url: 'https://x.test/v.mp4', config: defaultConfig(), view_count: 0, updated_at: new Date(Date.now() - 60_000).toISOString(), source: {} }];
  localStorage.clear(); clearBriefing(); goTo.mockReset();
  document.body.innerHTML = '';
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('My Video Pages: Practice Sales Call', () => {
  it('a page that did not come from a business website hands over only its title, saves no briefing and never sends anything', async () => {
    const c = await mount(); await openEditor(c);
    c.querySelector('button[data-practice-call]').click();
    expect(peekBriefing()).toBeNull();
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo.mock.calls[0][0]).toBe('smartsales');
    expect(store.inserts).toHaveLength(0);
  });
  it('a page made from a business website saves that business and site, then opens SmartSales', async () => {
    store.rows[0].config = { ...store.rows[0].config };
    store.rows[0].source = { from: 'website', website: 'https://acme.example' };
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'Acme Dental');
    c.querySelector('button[data-practice-call]').click();
    const b = peekBriefing();
    expect(b?.businessName).toBe('Acme Dental');
    expect(b?.website).toBe('https://acme.example');
    expect(goTo).toHaveBeenCalledWith('smartsales', expect.objectContaining({ intent: 'practice', source: 'video' }));
  });
});
