// @vitest-environment jsdom
// Saved items ("Save to Content") follow the account: signed in they are content_library rows with source 'saved'
// and no storage file; signed out they stay in this browser. A browser's signed-out list moves to the first account
// that signs in here, once; another account never sees it.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = { user: null, rows: [], failInsert: false, deleted: [] };
  let n = 0;
  // A tiny owner-scoped stand-in for content_library, enforcing the table's owner-only policies.
  const query = () => {
    const filters = [];
    let op = 'select';
    let payload = null;
    const visible = () => state.rows.filter((r) => r.uploaded_by === state.user && filters.every((f) => f(r)));
    const run = () => {
      if (!state.user) return { data: null, error: { message: 'permission denied' } };
      if (op === 'insert') {
        if (state.failInsert) return { data: null, error: { message: 'network' } };
        const list = Array.isArray(payload) ? payload : [payload];
        if (list.some((r) => r.uploaded_by !== state.user)) return { data: null, error: { message: 'row-level security' } };
        const added = list.map((r) => ({ id: `row-${++n}`, created_at: new Date(Date.now() + n).toISOString(), ...r }));
        state.rows.push(...added);
        return { data: added, error: null };
      }
      if (op === 'delete') {
        const gone = visible();
        state.deleted.push(...gone);
        state.rows = state.rows.filter((r) => !gone.includes(r));
        return { data: null, error: null };
      }
      return { data: visible(), error: null };
    };
    const q = {
      select() { return q; },
      insert(p) { op = 'insert'; payload = p; return q; },
      delete() { op = 'delete'; return q; },
      eq(col, val) { filters.push((r) => r[col] === val); return q; },
      in(col, vals) { filters.push((r) => vals.includes(r[col])); return q; },
      order() { return q; },
      single: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error: error || (data?.length ? null : { message: 'none' }) }; },
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  return { state, supabase: { from: () => query() }, deleteUploadedFiles: vi.fn(async () => {}) };
});

vi.mock('../lib/supabase.js', () => ({
  supabase: h.supabase,
  isSupabaseConfigured: () => true,
  getUserKey: () => h.state.user || 'anonymous',
  getClerkUserId: () => h.state.user,
  primeSupabaseIdentity: async () => {},
}));
vi.mock('../lib/uploadService.js', () => ({ uploadFileToStorage: vi.fn(), deleteUploadedFiles: h.deleteUploadedFiles }));

import { saveToContent, listContentLibrary, deleteFromContentLibrary, removeSavedContent, isSavedToContent, SAVED_KEY, SAVED_OWNER_KEY } from '../lib/contentLibrary.js';

const settle = () => new Promise((r) => setTimeout(r, 0));
const urls = (list) => list.map((i) => i.url).sort();

beforeEach(() => {
  localStorage.clear();
  h.state.user = null; h.state.rows = []; h.state.failInsert = false; h.state.deleted = [];
  h.deleteUploadedFiles.mockClear();
});

describe('saved items follow the account', () => {
  it('signed in: a saved item becomes the account\'s row, with no storage file', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4', prompt: 'a red car', model: 'kling', studio: 'video' });
    await settle();
    expect(h.state.rows).toHaveLength(1);
    expect(h.state.rows[0]).toMatchObject({ url: 'https://cdn.test/a.mp4', source: 'saved', storage_path: '', uploaded_by: 'user_A', title: 'a red car', description: 'kling', type: 'video', mime_type: 'video/mp4' });
    // Nothing is left waiting in this browser once the account has it.
    expect(localStorage.getItem(`${SAVED_KEY}:user_A`)).toBeNull();
    const list = await listContentLibrary();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ source: 'saved', prompt: 'a red car', model: 'kling' });
  });

  it('the account sees its saved items in a fresh browser', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    localStorage.clear();
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/a.mp4']);
    expect(isSavedToContent('https://cdn.test/a.mp4')).toBe(true);
  });

  it('another account on the same browser never sees them, and signed out sees none', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    h.state.user = 'user_B';
    expect(await listContentLibrary()).toEqual([]);
    expect(isSavedToContent('https://cdn.test/a.mp4')).toBe(false);
    h.state.user = null;
    expect(await listContentLibrary()).toEqual([]);
  });

  it('saving the same link twice adds one row', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    localStorage.clear(); // a second browser
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    expect(h.state.rows).toHaveLength(1);
  });

  it('a failed write stays waiting in this browser, is still shown, and is sent on the next load', async () => {
    h.state.user = 'user_A';
    h.state.failInsert = true;
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    expect(h.state.rows).toHaveLength(0);
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/a.mp4']);
    h.state.failInsert = false;
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/a.mp4']);
    expect(h.state.rows).toHaveLength(1);
    expect(localStorage.getItem(`${SAVED_KEY}:user_A`)).toBeNull();
  });

  it('signed out: saved in this browser only', async () => {
    saveToContent({ url: 'https://cdn.test/x.png' });
    await settle();
    expect(h.state.rows).toHaveLength(0);
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/x.png']);
  });
});

describe('the browser\'s signed-out list moves to the first account, once', () => {
  it('the first account to sign in gets it; a later account does not', async () => {
    saveToContent({ url: 'https://cdn.test/x.png', prompt: 'logo' });
    h.state.user = 'user_A';
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/x.png']);
    expect(h.state.rows.map((r) => [r.uploaded_by, r.url])).toEqual([['user_A', 'https://cdn.test/x.png']]);
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('user_A');
    expect(localStorage.getItem(SAVED_KEY)).toBeNull();

    // Signed out again, then someone else saves and another account signs in: nothing more moves.
    h.state.user = null;
    saveToContent({ url: 'https://cdn.test/y.png' });
    h.state.user = 'user_B';
    expect(await listContentLibrary()).toEqual([]);
    expect(h.state.rows.filter((r) => r.uploaded_by === 'user_B')).toEqual([]);
  });
});

describe('removing a saved item', () => {
  it('deletes only the row: no storage delete for a saved link', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    const [item] = await listContentLibrary();
    await deleteFromContentLibrary(item.id);
    expect(h.state.rows).toHaveLength(0);
    expect(h.deleteUploadedFiles).not.toHaveBeenCalled();
    expect(isSavedToContent('https://cdn.test/a.mp4')).toBe(false);
  });

  it('an upload still deletes its file', async () => {
    h.state.user = 'user_A';
    h.state.rows.push({ id: 'up-1', uploaded_by: 'user_A', url: 'https://storage.test/u/f.pdf', storage_path: 'smartvideo/user_A/f.pdf', source: 'upload' });
    await deleteFromContentLibrary('up-1');
    expect(h.deleteUploadedFiles).toHaveBeenCalledWith(['smartvideo/user_A/f.pdf']);
    expect(h.state.rows).toHaveLength(0);
  });

  it('removeSavedContent by link removes it from the account too', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    removeSavedContent('https://cdn.test/a.mp4');
    await settle();
    expect(h.state.rows).toHaveLength(0);
    expect(h.deleteUploadedFiles).not.toHaveBeenCalled();
  });
});
