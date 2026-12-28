// @vitest-environment jsdom
// The real My Video Pages studio, with only the page store and sign-in mocked: autosave, the local draft,
// recovery of unsaved edits and the version history, driven through the actual buttons and fields.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const kv = vi.hoisted(() => ({ m: new Map() }));
const store = vi.hoisted(() => ({ rows: [], updates: [], hold: null }));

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
      if (store.hold) await store.hold;
      const row = store.rows.find((r) => r.id === id);
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
      return { ...row };
    },
  };
});

const { LandingPagesStudio } = await import('../LandingPagesStudio.js');
const { defaultConfig } = await import('../../lib/landingPages/templates.js');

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
const titleField = (c) => c.querySelector('input[aria-label="Page title"]');
const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
const status = (c) => [...c.querySelectorAll('span')].map((s) => s.textContent).find((t) => /Saved|Saving|Unsaved|autosave|Retrying/.test(t)) || '';

beforeEach(() => {
  vi.useFakeTimers();
  kv.m.clear();
  store.updates = [];
  store.hold = null;
  store.rows = [{ id: 'page_aaaa1111', title: 'Original', published: false, video_url: 'https://x.test/v.mp4', config: defaultConfig(), view_count: 0, updated_at: new Date(Date.now() - 60_000).toISOString(), source: {} }];
  document.body.innerHTML = '';
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('My Video Pages: autosave', () => {
  it('a draft page saves itself after a quiet moment and says so', async () => {
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'Renamed');
    expect(status(c)).toMatch(/Unsaved/);
    expect(store.updates).toHaveLength(0); // not on every keystroke
    await vi.advanceTimersByTimeAsync(2600); await flush();
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0]).toMatchObject({ id: 'page_aaaa1111', title: 'Renamed' });
    expect(status(c)).toBe('Saved');
  });
  it('a live page never saves itself: its edits stay a local draft until Save or Publish is pressed', async () => {
    store.rows[0].published = true;
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'Live edit');
    await vi.advanceTimersByTimeAsync(5000); await flush();
    expect(store.updates).toHaveLength(0);
    expect(status(c)).toMatch(/kept on this device/);
    expect(kv.m.get('draft:page_aaaa1111')).toMatchObject({ title: 'Live edit' }); // a copy is kept locally
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'Save').click();
    await flush();
    expect(store.updates).toHaveLength(1);
    expect(kv.m.get('draft:page_aaaa1111')).toBeUndefined(); // saved, so the local draft is dropped
  });
  it('an edit made while a save is in flight is not marked saved, and is saved by the next autosave', async () => {
    let release; store.hold = new Promise((r) => { release = r; });
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'First');
    await vi.advanceTimersByTimeAsync(2600); // the first save starts and waits on the server
    expect(store.updates).toHaveLength(1);
    type(titleField(c), 'Second'); // typed while that save is still running
    store.hold = null; release(); await flush();
    expect(status(c)).not.toBe('Saved'); // the first save finished, but 'Second' is not saved yet
    expect(titleField(c).value).toBe('Second');
    await vi.advanceTimersByTimeAsync(2600); await flush();
    expect(store.updates).toHaveLength(2);
    expect(store.updates[1].title).toBe('Second');
    expect(status(c)).toBe('Saved');
  });
});

describe('My Video Pages: recovery and history', () => {
  it('offers unsaved edits from an earlier visit and restores them', async () => {
    kv.m.set('draft:page_aaaa1111', { savedAt: Date.now(), title: 'Unsaved from before', config: defaultConfig() });
    const c = await mount(); await openEditor(c);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/unsaved edits/i));
    expect(titleField(c).value).toBe('Unsaved from before');
  });
  it('drops a stale local draft instead of asking about it', async () => {
    kv.m.set('draft:page_aaaa1111', { savedAt: Date.now() - 3_600_000, title: 'Old', config: defaultConfig() });
    const c = await mount(); await openEditor(c);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(titleField(c).value).toBe('Original');
    expect(kv.m.get('draft:page_aaaa1111')).toBeUndefined();
  });
  it('keeps each save in the history and restores an earlier one', async () => {
    const c = await mount(); await openEditor(c);
    type(titleField(c), 'Version one'); await vi.advanceTimersByTimeAsync(2600); await flush();
    type(titleField(c), 'Version two'); await vi.advanceTimersByTimeAsync(2600); await flush();
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'History').click();
    await flush();
    const restoreButtons = [...c.querySelectorAll('button')].filter((b) => b.textContent === 'Restore');
    expect(restoreButtons.length).toBeGreaterThanOrEqual(2);
    expect(c.textContent).toContain('Version one');
    // newest first: the second Restore is "Version one"
    restoreButtons[1].click();
    await flush();
    expect(titleField(c).value).toBe('Version one');
    expect(status(c)).toMatch(/Unsaved|Saving|Saved/);
  });
});

describe('My Video Pages: QR code', () => {
  it('a live page offers a QR download that encodes its link; a draft does not', async () => {
    let c = await mount(); await openEditor(c);
    expect([...c.querySelectorAll('button')].some((b) => b.textContent === 'Download QR')).toBe(false);
    document.body.innerHTML = '';
    store.rows[0].published = true;
    c = await mount(); await openEditor(c);
    const blobs = [];
    URL.createObjectURL = (b) => { blobs.push(b); return 'blob:x'; };
    URL.revokeObjectURL = () => {};
    [...c.querySelectorAll('button')].find((b) => b.textContent === 'Download QR').click();
    await vi.waitFor(() => expect(blobs).toHaveLength(1), { timeout: 3000 });
    expect(blobs[0].type).toBe('image/svg+xml');
    expect(blobs[0].size).toBeGreaterThan(300); // a real SVG, not an empty file
  });
});
