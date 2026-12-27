// @vitest-environment jsdom
// The real My Video Pages studio with only the page store and sign-in mocked: the go-live / expiry fields,
// their visible status, and what is sent on Save. (Enforcement is in the database; see availability.test.js
// and supabase/migrations/20261216090000_landing_page_schedule_expiry.sql.)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const kv = vi.hoisted(() => ({ m: new Map() }));
const store = vi.hoisted(() => ({ rows: [], updates: [] }));

vi.mock('../../lib/landingPages/pageDrafts.js', async (orig) => {
  const real = await orig();
  const memory = { get: async (k) => kv.m.get(k), set: async (k, v) => { kv.m.set(k, v); }, del: async (k) => { kv.m.delete(k); } };
  return { ...real, pageDrafts: real.createPageDrafts(memory) };
});
vi.mock('../../lib/supabase.js', () => ({
  supabase: {}, primeSupabaseIdentity: async () => {}, getClerkUserId: () => 'user_1', isSupabaseConfigured: () => true,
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
      if ('goLiveAt' in patch) row.go_live_at = patch.goLiveAt;
      if ('expiresAt' in patch) row.expires_at = patch.expiresAt;
      if ('expiredMessage' in patch) row.expired_message = patch.expiredMessage || null;
      if ('expiredRedirectUrl' in patch) row.expired_redirect_url = patch.expiredRedirectUrl || null;
      if ('published' in patch) row.published = patch.published;
      return { ...row, updated_at: new Date().toISOString() };
    },
  };
});

const { LandingPagesStudio } = await import('../LandingPagesStudio.js');
const { defaultConfig } = await import('../../lib/landingPages/templates.js');
const { toLocalInput } = await import('../../lib/landingPages/availability.js');

const flush = async () => { for (let i = 0; i < 12; i += 1) await vi.advanceTimersByTimeAsync(0); };
const mount = async () => {
  const c = LandingPagesStudio({ embedded: true });
  document.body.appendChild(c);
  await flush();
  return c;
};
const openEditor = async (c) => {
  [...c.querySelectorAll('button')].find((b) => b.textContent === 'Edit').click();
  await flush();
};
const field = (c, label) => c.querySelector(`[aria-label="${label}"]`);
const setField = (input, value, evt = 'change') => { input.value = value; input.dispatchEvent(new Event(evt, { bubbles: true })); };
const badge = (c) => c.querySelector('[role="status"][aria-label="Availability"]').textContent;
const press = async (c, text) => { [...c.querySelectorAll('button')].find((b) => b.textContent === text).click(); await flush(); };
const DAY = 24 * 3600 * 1000;
const localIn = (days) => toLocalInput(new Date(Date.now() + days * DAY).toISOString());

const row = (over = {}) => ({
  id: 'page_aaaa1111', title: 'Original', published: false, video_url: 'https://x.test/v.mp4', config: defaultConfig(),
  view_count: 0, updated_at: new Date(Date.now() - 60_000).toISOString(), source: {},
  go_live_at: null, expires_at: null, expired_message: null, expired_redirect_url: null, ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  kv.m.clear();
  store.updates = [];
  store.rows = [row()];
  document.body.innerHTML = '';
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('My Video Pages: schedule and expiry', () => {
  it('shows labelled fields and "Draft" for an unpublished page with no schedule', async () => {
    const c = await mount(); await openEditor(c);
    expect(field(c, 'Go live at')).toBeTruthy();
    expect(field(c, 'Expires at')).toBeTruthy();
    expect(field(c, 'Message after expiry')).toBeTruthy();
    expect(field(c, 'Redirect after expiry')).toBeTruthy();
    expect(c.textContent).toMatch(/Go live at \(optional\)/);
    expect(badge(c)).toBe('Draft');
  });

  it('an existing live page with no schedule is shown as Live and nothing about the schedule is sent on Save', async () => {
    store.rows = [row({ published: true })];
    const c = await mount(); await openEditor(c);
    expect(badge(c)).toBe('Live');
    await press(c, 'Save');
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0]).not.toHaveProperty('goLiveAt');
    expect(store.updates[0]).not.toHaveProperty('expiresAt');
  });

  it('a future go-live time on a live page reads "Goes live ..." and is saved with Save', async () => {
    store.rows = [row({ published: true })];
    const c = await mount(); await openEditor(c);
    setField(field(c, 'Go live at'), localIn(3));
    expect(badge(c)).toMatch(/^Goes live \w{3} /);
    expect(store.updates).toHaveLength(0); // a live page never saves itself
    await press(c, 'Save');
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0].goLiveAt).toBe(new Date(localIn(3)).toISOString());
    expect(store.updates[0].expiresAt).toBeNull();
  });

  it('shows "Expired" for a page whose expiry has passed, and Live once the expiry is cleared', async () => {
    store.rows = [row({ published: true, expires_at: new Date(Date.now() - DAY).toISOString() })];
    const c = await mount(); await openEditor(c);
    expect(badge(c)).toBe('Expired');
    expect(field(c, 'Expires at').value).toBe(localIn(-1));
    setField(field(c, 'Expires at'), '');
    expect(badge(c)).toBe('Live');
    await press(c, 'Save');
    expect(store.updates[0].expiresAt).toBeNull();
  });

  it('saves the message and https redirect, and refuses an expiry before the start without saving', async () => {
    store.rows = [row({ published: true })];
    const c = await mount(); await openEditor(c);
    setField(field(c, 'Message after expiry'), 'This offer has ended.', 'input');
    setField(field(c, 'Redirect after expiry'), 'https://example.com/next', 'input');
    setField(field(c, 'Go live at'), localIn(2));
    setField(field(c, 'Expires at'), localIn(1));
    expect(c.querySelector('[role="alert"]').textContent).toMatch(/after the go-live/);
    await press(c, 'Save');
    expect(store.updates).toHaveLength(0);

    setField(field(c, 'Expires at'), localIn(5));
    expect(c.querySelector('[role="alert"]').textContent).toBe('');
    await press(c, 'Save');
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0]).toMatchObject({ expiredMessage: 'This offer has ended.', expiredRedirectUrl: 'https://example.com/next' });
  });

  it('rejects a non-https redirect', async () => {
    store.rows = [row({ published: true })];
    const c = await mount(); await openEditor(c);
    setField(field(c, 'Redirect after expiry'), 'http://example.com', 'input');
    expect(c.querySelector('[role="alert"]').textContent).toMatch(/https/);
    await press(c, 'Save');
    expect(store.updates).toHaveLength(0);
  });

  it('a draft page autosaves a schedule change and "Clear schedule" removes it', async () => {
    store.rows = [row({ go_live_at: new Date(Date.now() + 2 * DAY).toISOString() })];
    const c = await mount(); await openEditor(c);
    expect(badge(c)).toMatch(/^Draft: goes live /);
    await press(c, 'Clear schedule');
    await vi.advanceTimersByTimeAsync(2600); await flush();
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0]).toMatchObject({ goLiveAt: null, expiresAt: null, expiredMessage: '', expiredRedirectUrl: '' });
    expect(badge(c)).toBe('Draft');
  });
});
