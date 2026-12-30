// @vitest-environment jsdom
// D5: when Publish is refused (the server's checks, or the owner declines sample content) the studio shows a visible message listing why,
// with a button that opens "Check this page".
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const kv = vi.hoisted(() => ({ m: new Map() }));
const store = vi.hoisted(() => ({ rows: [], fail: null }));

vi.mock('../../lib/landingPages/pageDrafts.js', async (orig) => {
  const real = await orig();
  const memory = { get: async (k) => kv.m.get(k), set: async (k, v) => { kv.m.set(k, v); }, del: async (k) => { kv.m.delete(k); } };
  return { ...real, pageDrafts: real.createPageDrafts(memory) };
});
vi.mock('../../lib/supabase.js', () => ({ supabase: {}, primeSupabaseIdentity: async () => {}, getClerkUserId: () => 'user_1', isSupabaseConfigured: () => true }));
vi.mock('../../lib/brandStore.js', () => ({ listBrands: () => [] }));
vi.mock('../../lib/landingPages/client.js', async (orig) => {
  const real = await orig();
  return {
    ...real, pageUrl: (id) => `https://smartvid.app/p/${id}`, pageShareUrl: (p) => `https://smartvid.app/p/${p.slug || p.id}`, listPages: async () => store.rows,
    updatePage: async (_c, id, patch) => {
      if (store.fail && patch.published === true) throw store.fail;
      const row = store.rows.find((r) => r.id === id); if ('published' in patch) row.published = patch.published;
      return { ...row, updated_at: new Date().toISOString() };
    },
  };
});

const { LandingPagesStudio } = await import('../LandingPagesStudio.js');
const { defaultConfig } = await import('../../lib/landingPages/templates.js');
const flush = async () => { for (let i = 0; i < 12; i += 1) await vi.advanceTimersByTimeAsync(0); };
const row = () => ({ id: 'page_aaaa1111', title: 'Original', published: false, video_url: 'https://x.test/v.mp4', config: defaultConfig(), view_count: 0, updated_at: new Date(Date.now() - 60000).toISOString(), source: {}, go_live_at: null, expires_at: null, expired_message: null, expired_redirect_url: null });

beforeEach(() => { vi.useFakeTimers(); kv.m.clear(); store.fail = null; store.rows = [row()]; document.body.innerHTML = ''; vi.spyOn(window, 'confirm').mockReturnValue(true); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('Publish blocked is visible (D5)', () => {
  it('lists the reasons and opens Check this page', async () => {
    store.fail = Object.assign(new Error('The page did not pass the publish checks.'), { code: 'PUBLISH_BLOCKED', issues: [{ message: 'The button has no link.' }, { message: 'The video is missing.' }] });
    const c = LandingPagesStudio({ embedded: true }); document.body.appendChild(c); await flush();
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'Edit').click(); await flush();
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'Publish').click(); await flush();
    const note = c.querySelector('[data-publish-blocked]');
    expect(note.hidden).toBe(false);
    expect(note.getAttribute('aria-live')).toBe('assertive');
    expect(note.textContent).toMatch(/Not published/);
    expect(note.textContent).toMatch(/The button has no link\./);
    expect(note.textContent).toMatch(/The video is missing\./);
    const checks = c.querySelector('[data-quality-panel]');
    expect(checks.open).toBe(false);
    note.querySelector('[data-open-checks]').click();
    expect(checks.open).toBe(true);
  });

  it('clears the message once the page publishes', async () => {
    store.fail = Object.assign(new Error('Nope.'), { code: 'PUBLISH_BLOCKED', issues: [] });
    const c = LandingPagesStudio({ embedded: true }); document.body.appendChild(c); await flush();
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'Edit').click(); await flush();
    const pub = () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Publish');
    pub().click(); await flush();
    expect(c.querySelector('[data-publish-blocked]').hidden).toBe(false);
    store.fail = null; pub().click(); await flush();
    expect(c.querySelector('[data-publish-blocked]').hidden).toBe(true);
  });
});
