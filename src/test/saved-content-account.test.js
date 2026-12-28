// @vitest-environment jsdom
// Saved items ("Save to Content") follow the account: signed in they are content_library rows with source 'saved'
// and no storage file; signed out they stay in this browser. A browser's signed-out list moves to the first account
// that signs in here, once; another account never sees it.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = { user: null, rows: [], failInsert: false, failDelete: false, hangInsert: false, insertGate: null, deleteGate: null, deleted: [], tokenReady: undefined, beforeInsert: null };
  let n = 0;
  // A tiny owner-scoped stand-in for content_library, enforcing the table's owner-only policies.
  const query = () => {
    const filters = [];
    let op = 'select';
    let payload = null;
    const visible = () => state.rows.filter((r) => r.uploaded_by === state.user && filters.every((f) => f(r)));
    const run = () => {
      // tokenReady === false: the Supabase sign-in token isn't ready yet, so the owner-only policy refuses the request.
      if (!state.user || state.tokenReady === false) return { data: null, error: { message: 'permission denied' } };
      if (op === 'insert') {
        if (state.failInsert) return { data: null, error: { message: 'network' } };
        const list = Array.isArray(payload) ? payload : [payload];
        if (list.some((r) => r.uploaded_by !== state.user)) return { data: null, error: { message: 'row-level security' } };
        // beforeInsert lets a test act as another browser writing first, between this tab's check and its insert.
        if (state.beforeInsert) { const f = state.beforeInsert; state.beforeInsert = null; f(); }
        // The unique index content_library_saved_owner_url: one saved row per account and link (a batch is all or nothing).
        const taken = (r) => r.source === 'saved' && state.rows.some((x) => x.source === 'saved' && x.uploaded_by === r.uploaded_by && x.url === r.url);
        if (list.some(taken) || new Set(list.filter((r) => r.source === 'saved').map((r) => r.url)).size < list.filter((r) => r.source === 'saved').length) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "content_library_saved_owner_url"' } };
        }
        const added = list.map((r) => ({ id: `row-${++n}`, created_at: new Date(Date.now() + n).toISOString(), ...r }));
        state.rows.push(...added);
        return { data: added, error: null };
      }
      if (op === 'delete') {
        if (state.failDelete) return { data: null, error: { message: 'network' } };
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
      then: (resolve, reject) => {
        if (state.hangInsert && op === 'insert') return new Promise(() => {}).then(resolve, reject);
        // deleteGate holds a delete in flight until the test releases it.
        if (op === 'delete' && state.deleteGate) return state.deleteGate.then(run).then(resolve, reject);
        if (op === 'insert' && state.insertGate) return state.insertGate.then(run).then(resolve, reject);
        return Promise.resolve(run()).then(resolve, reject);
      },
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
  primeSupabaseIdentity: async () => { if (h.state.tokenReady === false) h.state.tokenReady = true; },
}));
vi.mock('../lib/uploadService.js', () => ({ uploadFileToStorage: vi.fn(), deleteUploadedFiles: h.deleteUploadedFiles }));

import { saveToContent, listContentLibrary, deleteFromContentLibrary, removeSavedContent, isSavedToContent, claimSavedItems, SAVED_KEY, SAVED_OWNER_KEY, SYNC_WAIT_MS } from '../lib/contentLibrary.js';
import { claimSavedItemsIfSignedIn } from '../lib/savedClaim.js';

const settle = () => new Promise((r) => setTimeout(r, 0));
const urls = (list) => list.map((i) => i.url).sort();

beforeEach(() => {
  localStorage.clear();
  h.state.user = null; h.state.rows = []; h.state.failInsert = false; h.state.failDelete = false; h.state.hangInsert = false; h.state.insertGate = null; h.state.deleteGate = null; h.state.deleted = []; h.state.tokenReady = undefined; h.state.beforeInsert = null;
  delete window.Clerk;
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

describe('review fixes (#524)', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('a removal whose account delete fails stays hidden, and the next load deletes the row', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    h.state.failDelete = true;
    removeSavedContent('https://cdn.test/a.mp4');
    await settle();
    expect(h.state.rows).toHaveLength(1); // the delete failed
    expect(await listContentLibrary()).toEqual([]); // ...but the item does not come back
    h.state.failDelete = false;
    expect(await listContentLibrary()).toEqual([]);
    expect(h.state.rows).toHaveLength(0);
    expect(localStorage.getItem('sv_saved_deleted:user_A')).toBeNull();
  });

  it('saving again after a removal that has not reached the account keeps the item', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    h.state.failDelete = true;
    removeSavedContent('https://cdn.test/a.mp4');
    await settle();
    h.state.failDelete = false;
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    await settle();
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/a.mp4']);
    expect(h.state.rows).toHaveLength(1);
  });

  it('listing straight after a save adds one row, not two', async () => {
    h.state.user = 'user_A';
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    const list = await listContentLibrary(); // starts while the save's own write is still running
    await settle();
    expect(urls(list)).toEqual(['https://cdn.test/a.mp4']);
    expect(h.state.rows).toHaveLength(1);
  });

  it('a hung account write does not keep Content from loading', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    h.state.user = 'user_A';
    h.state.hangInsert = true;
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    let list = null;
    const pending = listContentLibrary().then((l) => { list = l; });
    await vi.advanceTimersByTimeAsync(SYNC_WAIT_MS - 1);
    expect(list).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(urls(list)).toEqual(['https://cdn.test/a.mp4']); // still shown, waiting to be sent
  });

  it('a hung account write holds later ones in this browser: they stay shown, and nothing is written twice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    h.state.user = 'user_C'; // its own account: the test above leaves user_A's write hung
    h.state.hangInsert = true;
    saveToContent({ url: 'https://cdn.test/a.mp4' }); // this write never finishes
    await vi.advanceTimersByTimeAsync(0);
    h.state.hangInsert = false;
    saveToContent({ url: 'https://cdn.test/b.mp4' }); // waits behind it, never alongside it
    let list = null;
    const pending = listContentLibrary().then((l) => { list = l; });
    await vi.advanceTimersByTimeAsync(SYNC_WAIT_MS * 3);
    await pending;
    expect(urls(list)).toEqual(['https://cdn.test/a.mp4', 'https://cdn.test/b.mp4']); // both shown, waiting
    expect(h.state.rows).toEqual([]);
    expect(urls(JSON.parse(localStorage.getItem('sv_saved_content:user_C')))).toEqual(['https://cdn.test/a.mp4', 'https://cdn.test/b.mp4']);
  });
});

describe('review fixes, round 3 (#524)', () => {
  it('the signed-out list moves to the account when it signs in, before Content is opened', () => {
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    h.state.user = 'user_D';
    claimSavedItems(); // called by the router on the next page change
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('user_D');
    expect(localStorage.getItem(SAVED_KEY)).toBeNull();
    expect(urls(JSON.parse(localStorage.getItem('sv_saved_content:user_D')))).toEqual(['https://cdn.test/a.mp4']);
  });

  it('a full browser keeps the signed-out list, unclaimed, to try again later', () => {
    saveToContent({ url: 'https://cdn.test/a.mp4' });
    h.state.user = 'user_D';
    const store = localStorage.setItem.getMockImplementation();
    // The browser refuses the copy into the account's queue.
    localStorage.setItem.mockImplementation((key, value) => {
      if (key === 'sv_saved_content:user_D') throw new Error('QuotaExceededError');
      return store(key, value);
    });
    claimSavedItems();
    localStorage.setItem.mockImplementation(store);
    expect(urls(JSON.parse(localStorage.getItem(SAVED_KEY)))).toEqual(['https://cdn.test/a.mp4']); // kept
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('pending:user_D'); // still this account's, and still owed
    h.state.user = 'user_X';
    claimSavedItems(); // another account signing in meanwhile gets nothing
    expect(localStorage.getItem('sv_saved_content:user_X')).toBeNull();
    h.state.user = 'user_D';
    claimSavedItems(); // room again: the next try moves it
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('user_D');
    expect(urls(JSON.parse(localStorage.getItem('sv_saved_content:user_D')))).toEqual(['https://cdn.test/a.mp4']);
    expect(localStorage.getItem(SAVED_KEY)).toBeNull();
  });

  it('"already saved" is per account: another account or a signed-out visitor does not see it', async () => {
    h.state.user = 'user_E';
    saveToContent({ url: 'https://cdn.test/e.mp4' });
    await settle();
    expect(isSavedToContent('https://cdn.test/e.mp4')).toBe(true);
    h.state.user = 'user_F';
    expect(isSavedToContent('https://cdn.test/e.mp4')).toBe(false);
    h.state.user = null;
    expect(isSavedToContent('https://cdn.test/e.mp4')).toBe(false);
  });

  it('an item shown before its save reached the account can still be deleted after it does', async () => {
    h.state.user = 'user_G';
    const entry = saveToContent({ url: 'https://cdn.test/g.mp4' }); // shown with its local- id
    await settle(); // the save reaches the account in the background, and the local- id is gone
    expect(h.state.rows).toHaveLength(1);
    await deleteFromContentLibrary(entry.id, entry.url); // what Content's delete button sends
    await settle();
    expect(h.state.rows).toHaveLength(0);
  });

  it('removing and then saving a link again, while the delete is still running, keeps it', async () => {
    h.state.user = 'user_H';
    saveToContent({ url: 'https://cdn.test/h.mp4' });
    await settle();
    let release;
    h.state.deleteGate = new Promise((r) => { release = r; });
    removeSavedContent('https://cdn.test/h.mp4'); // the delete starts and waits
    await settle();
    saveToContent({ url: 'https://cdn.test/h.mp4' }); // saved again before it finishes
    await settle();
    h.state.deleteGate = null;
    release();
    for (let i = 0; i < 5; i += 1) await settle();
    expect(h.state.rows.map((r) => r.url)).toEqual(['https://cdn.test/h.mp4']);
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/h.mp4']);
  });

  it('a delete slower than the Content wait still finishes before a re-save runs', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    h.state.user = 'user_I';
    saveToContent({ url: 'https://cdn.test/i.mp4' });
    await vi.advanceTimersByTimeAsync(0);
    let release;
    h.state.deleteGate = new Promise((r) => { release = r; });
    removeSavedContent('https://cdn.test/i.mp4');
    await vi.advanceTimersByTimeAsync(0); // the delete has started, and is held
    saveToContent({ url: 'https://cdn.test/i.mp4' });
    await vi.advanceTimersByTimeAsync(SYNC_WAIT_MS * 2); // well past the wait
    h.state.deleteGate = null;
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.state.rows.map((r) => r.url)).toEqual(['https://cdn.test/i.mp4']);
    vi.useRealTimers();
  });

  it('a save slower than the Content wait still finishes before a removal runs', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    h.state.user = 'user_J';
    let release;
    h.state.insertGate = new Promise((r) => { release = r; });
    saveToContent({ url: 'https://cdn.test/j.mp4' });
    await vi.advanceTimersByTimeAsync(0);
    removeSavedContent('https://cdn.test/j.mp4');
    await vi.advanceTimersByTimeAsync(SYNC_WAIT_MS * 2);
    h.state.insertGate = null;
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.state.rows).toEqual([]);
    vi.useRealTimers();
  });
});

describe('review fixes, round 4 (#524)', () => {
  const failWrites = (pred) => {
    const store = localStorage.setItem.getMockImplementation();
    localStorage.setItem.mockImplementation((key, value) => {
      if (pred(key, value)) throw new Error('QuotaExceededError');
      return store(key, value);
    });
    return () => localStorage.setItem.mockImplementation(store);
  };

  it('the claim stays with the account that signed in, even if another signs in while the Content code loads', async () => {
    saveToContent({ url: 'https://cdn.test/k.mp4' });
    h.state.user = 'user_K';
    window.Clerk = { user: { id: 'user_K' } };
    claimSavedItemsIfSignedIn(); // main.js, on user_K's sign-in
    h.state.user = 'user_L'; // user_K signs out and user_L signs in before the import finishes
    window.Clerk = { user: { id: 'user_L' } };
    for (let i = 0; i < 5; i += 1) await settle();
    expect(localStorage.getItem('sv_saved_content:user_L')).toBeNull();
    expect(urls(JSON.parse(localStorage.getItem('sv_saved_content:user_K')))).toEqual(['https://cdn.test/k.mp4']);
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('user_K');
  });

  it('a full browser that refuses both the copy and the bookkeeping still lets that account finish the claim later', () => {
    saveToContent({ url: 'https://cdn.test/m.mp4' });
    h.state.user = 'user_M';
    // Only the first write (the reservation) fits; the copy and anything after it are refused.
    let first = true;
    const restore = failWrites(() => { if (first) { first = false; return false; } return true; });
    claimSavedItems();
    restore();
    expect(urls(JSON.parse(localStorage.getItem(SAVED_KEY)))).toEqual(['https://cdn.test/m.mp4']);
    claimSavedItems(); // room again
    expect(urls(JSON.parse(localStorage.getItem('sv_saved_content:user_M')))).toEqual(['https://cdn.test/m.mp4']);
    expect(localStorage.getItem(SAVED_KEY)).toBeNull();
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('user_M');
  });

  it('a claim whose last bookkeeping write fails is finished on the next try', () => {
    saveToContent({ url: 'https://cdn.test/n.mp4' });
    h.state.user = 'user_N';
    const restore = failWrites((key, value) => key === SAVED_OWNER_KEY && value === 'user_N');
    claimSavedItems();
    restore();
    expect(urls(JSON.parse(localStorage.getItem('sv_saved_content:user_N')))).toEqual(['https://cdn.test/n.mp4']);
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('pending:user_N');
    claimSavedItems();
    expect(localStorage.getItem(SAVED_OWNER_KEY)).toBe('user_N');
  });

  it('Content lists the account\'s items even when nothing is owed and the sign-in token is not ready yet', async () => {
    h.state.user = 'user_O';
    h.state.rows.push({ id: 'o-1', uploaded_by: 'user_O', url: 'https://cdn.test/o.mp4', source: 'saved', storage_path: '', created_at: new Date().toISOString() });
    h.state.tokenReady = false;
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/o.mp4']);
  });

  it('a removal queued for one account is kept, not dropped, if another account is signed in when it runs', async () => {
    h.state.user = 'user_P';
    saveToContent({ url: 'https://cdn.test/p1.mp4' });
    await settle();
    let release;
    h.state.insertGate = new Promise((r) => { release = r; });
    saveToContent({ url: 'https://cdn.test/p2.mp4' }); // held in flight
    await settle();
    removeSavedContent('https://cdn.test/p1.mp4'); // waits behind the save
    h.state.user = 'user_Q'; // another account signs in before it runs
    h.state.insertGate = null;
    release();
    for (let i = 0; i < 5; i += 1) await settle();
    h.state.user = 'user_P';
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/p2.mp4']);
    expect(h.state.rows.map((r) => r.url)).not.toContain('https://cdn.test/p1.mp4');
  });

  it('deleting a saved row from Content and saving it again at once keeps it', async () => {
    h.state.user = 'user_R';
    saveToContent({ url: 'https://cdn.test/r.mp4' });
    await settle();
    const [row] = await listContentLibrary();
    let release;
    h.state.deleteGate = new Promise((r) => { release = r; });
    const deleting = deleteFromContentLibrary(row.id, row.url);
    for (let i = 0; i < 3; i += 1) await settle(); // the delete has started, and is held
    saveToContent({ url: 'https://cdn.test/r.mp4' }); // saved again before it finishes
    await settle();
    h.state.deleteGate = null;
    release();
    await deleting;
    for (let i = 0; i < 5; i += 1) await settle();
    expect(h.state.rows.map((r) => r.url)).toEqual(['https://cdn.test/r.mp4']);
  });

  it('a Content delete clears "already saved" for the row\'s account, not whoever signs in meanwhile', async () => {
    h.state.user = 'user_S';
    saveToContent({ url: 'https://cdn.test/s.mp4' });
    await settle();
    await listContentLibrary();
    h.state.user = 'user_T';
    saveToContent({ url: 'https://cdn.test/s.mp4' });
    await settle();
    const [row] = await listContentLibrary();
    let release;
    h.state.deleteGate = new Promise((r) => { release = r; });
    const deleting = deleteFromContentLibrary(row.id, row.url);
    for (let i = 0; i < 3; i += 1) await settle();
    h.state.user = 'user_S'; // another account signs in while the delete is held
    h.state.deleteGate = null;
    release();
    await deleting;
    expect(isSavedToContent('https://cdn.test/s.mp4')).toBe(true);
  });

  it('a removal the browser has no room to record is still sent to the account', async () => {
    h.state.user = 'user_U';
    saveToContent({ url: 'https://cdn.test/u.mp4' });
    await settle();
    const restore = failWrites((key) => key === 'sv_saved_deleted:user_U');
    removeSavedContent('https://cdn.test/u.mp4');
    restore();
    for (let i = 0; i < 5; i += 1) await settle();
    expect(h.state.rows).toEqual([]);
  });
});

describe('two browsers saving the same link at once (unique index)', () => {
  const otherBrowserSaves = (url) => () => h.state.rows.push({ id: 'row-other', created_at: new Date().toISOString(), url, source: 'saved', storage_path: '', uploaded_by: h.state.user });

  it('the second write counts as already saved: one row, nothing left waiting', async () => {
    h.state.user = 'user_U';
    h.state.beforeInsert = otherBrowserSaves('https://cdn.test/u.mp4');
    saveToContent({ url: 'https://cdn.test/u.mp4' });
    await settle(); await settle();
    expect(h.state.rows.filter((r) => r.url === 'https://cdn.test/u.mp4')).toHaveLength(1);
    expect(localStorage.getItem(`${SAVED_KEY}:user_U`)).toBeNull();
    expect(isSavedToContent('https://cdn.test/u.mp4')).toBe(true);
  });

  it('one link of a batch already saved elsewhere: the others are still saved', async () => {
    saveToContent({ url: 'https://cdn.test/v1.mp4' });
    saveToContent({ url: 'https://cdn.test/v2.mp4' });
    await settle();
    h.state.user = 'user_V';
    h.state.beforeInsert = otherBrowserSaves('https://cdn.test/v1.mp4');
    expect(urls(await listContentLibrary())).toEqual(['https://cdn.test/v1.mp4', 'https://cdn.test/v2.mp4']);
    expect(urls(h.state.rows)).toEqual(['https://cdn.test/v1.mp4', 'https://cdn.test/v2.mp4']);
    expect(localStorage.getItem(`${SAVED_KEY}:user_V`)).toBeNull();
  });
});
