// @vitest-environment jsdom
// The real My Video Pages studio with a stub Supabase client: saves are also sent to landing_page_revisions, and the
// History panel merges those "saved online" versions with the ones kept on this device. Restore goes through Save.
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
    pageShareUrl: (page) => `https://smartvid.app/p/${page.slug || page.id}`,
    listPages: async () => store.rows,
    updatePage: async (_c, id, patch) => {
      store.updates.push({ id, ...patch });
      const row = store.rows.find((r) => r.id === id);
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
      return { ...row };
    },
  };
});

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
  document.body.innerHTML = '';
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('My Video Pages: server-side history', () => {
  it('sends a revision to landing_page_revisions after a save', async () => {
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'Online one'); await vi.advanceTimersByTimeAsync(2600); await flush();
    expect(store.inserts).toHaveLength(1);
    expect(store.inserts[0].table).toBe('landing_page_revisions');
    expect(store.inserts[0].row).toMatchObject({ page_id: 'page_aaaa1111', clerk_user_id: 'user_1', title: 'Online one', label: 'Autosaved' });
  });
  it('merges saved-online and this-device versions in the History panel, and restoring an online one goes through Save', async () => {
    store.online = [{ rev: 1, title: 'From my laptop', config: defaultConfig(), label: 'Published', created_at: new Date(Date.now() - 3_600_000).toISOString() }];
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'On this phone'); await vi.advanceTimersByTimeAsync(2600); await flush();
    await openHistory(c);
    const rows = [...c.querySelectorAll('button')].filter((b) => b.textContent === 'Restore').map((b) => b.parentElement.textContent);
    const idx = rows.findIndex((t) => t.includes('From my laptop'));
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(rows[idx]).toContain('saved online');
    expect(rows.some((t) => t.includes('this device'))).toBe(true);
    const before = store.updates.length;
    [...c.querySelectorAll('button')].filter((b) => b.textContent === 'Restore')[idx].click();
    await flush();
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/restore this version/i));
    expect(titleField(c).value).toBe('From my laptop');
    expect(store.updates.length).toBe(before); // nothing is written until Save
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'Save').click();
    await flush();
    expect(store.updates.at(-1)).toMatchObject({ id: 'page_aaaa1111', title: 'From my laptop' });
  });
  it('offline: saving still works and History shows this device only', async () => {
    store.offline = true;
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'Offline edit'); await vi.advanceTimersByTimeAsync(2600); await flush();
    expect(store.updates).toHaveLength(1);
    await openHistory(c);
    const rows = [...c.querySelectorAll('button')].filter((b) => b.textContent === 'Restore').map((b) => b.parentElement.textContent);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((t) => t.includes('this device') && !t.includes('saved online'))).toBe(true);
    expect(rows.some((t) => t.includes('Offline edit'))).toBe(true);
  });
});
