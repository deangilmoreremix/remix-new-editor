/**
 * Tests for the unified generation-history module.
 *
 * Verifies:
 * - saveGeneration writes to the correct localStorage key based on content type
 * - saveGeneration normalizes studio types correctly
 * - saveGeneration stores request_id in the entry for webhook correlation
 * - deleteGeneration removes entries by URL from the correct localStorage key
 * - loadGenerationHistory merges the signed-in account's history with localStorage
 * - "videos you already made" follow the account (src/lib/accountHistory.js): a browser's list moves to the first
 *   account that signs in there, another account never sees it, and signed out it is hidden
 */

import { describe, test, expect, beforeEach, vi } from 'vitest';

// --- Real localStorage fake ---
function createStorage() {
  const store = {};
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key, value) {
      store[key] = String(value);
    },
    removeItem(key) {
      delete store[key];
    },
    clear() {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    _raw: store,
  };
}

let ls;

// --- Module mocks ---
// A fake account table behind the supabase client: rows per owner, filtered like the owner-only RLS.
const account = vi.hoisted(() => ({ owner: null, rows: [], fail: false, upserts: [], deletes: [] }));
vi.mock('../lib/supabase.js', () => {
  const query = () => {
    const q = { filters: {} };
    q.select = () => q;
    q.eq = (col, val) => { q.filters[col] = val; return q; };
    q.order = () => q;
    q.limit = async () => (account.fail
      ? { data: null, error: { message: 'down' } }
      : { data: account.rows.filter((r) => r.clerk_user_id === q.filters.clerk_user_id), error: null });
    q.upsert = async (rows) => { account.upserts.push(rows); if (account.fail) return { error: { message: 'down' } };
      rows.forEach((r) => { if (!account.rows.some((x) => x.clerk_user_id === account.owner && x.url === r.url)) account.rows.push({ id: `row-${account.rows.length}`, clerk_user_id: account.owner, created_at: r.created_at || new Date().toISOString(), ...r }); });
      return { error: null }; };
    q.delete = () => { const d = { filters: {} }; d.eq = (c, v) => { d.filters[c] = v; if (c === 'url') { if (account.fail) return Promise.resolve({ error: { message: 'down' } }); account.deletes.push(d.filters); account.rows = account.rows.filter((r) => !(r.clerk_user_id === d.filters.clerk_user_id && r.url === v)); return Promise.resolve({ error: null }); } return d; }; return d; };
    return q;
  };
  return {
    isSupabaseConfigured: vi.fn(() => true),
    getClerkUserId: vi.fn(() => account.owner),
    primeSupabaseIdentity: vi.fn(async () => null),
    supabase: { from: () => query() },
  };
});

const flush = () => new Promise((r) => setTimeout(r, 0));

// --- Import after mocks are set up ---
let { saveGeneration, deleteGeneration, loadGenerationHistory, readStudioHistory } = await import('../lib/generationHistory.js');

beforeEach(async () => {
  ls = createStorage();
  Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
  Object.assign(account, { owner: null, rows: [], fail: false, upserts: [], deletes: [] });

  const mod = await import('../lib/generationHistory.js');
  saveGeneration = mod.saveGeneration;
  deleteGeneration = mod.deleteGeneration;
  loadGenerationHistory = mod.loadGenerationHistory;
  readStudioHistory = mod.readStudioHistory;
});

describe('saveGeneration', () => {
  test('writes image generations to muapi_history localStorage key', () => {
    const entry = saveGeneration({
      studio: 'image',
      type: 'image',
      url: 'https://example.com/image.png',
      prompt: 'A beautiful sunset',
      model: 'flux-dev',
    });

    expect(entry.url).toBe('https://example.com/image.png');

    const history = JSON.parse(ls.getItem('muapi_history'));
    expect(history).toHaveLength(1);
    expect(history[0].url).toBe('https://example.com/image.png');
    expect(history[0].studio).toBe('image');
    expect(history[0].type).toBe('image');
  });

  test('writes video generations to video_history localStorage key', () => {
    saveGeneration({
      studio: 'video',
      type: 'video',
      url: 'https://example.com/video.mp4',
      prompt: 'A dancing cat',
      model: 'ltx-video',
    });

    const history = JSON.parse(ls.getItem('video_history'));
    expect(history).toHaveLength(1);
    expect(history[0].type).toBe('video');
  });

  test('normalizes studio type "template" to "image"', () => {
    const entry = saveGeneration({
      studio: 'template',
      type: 'image',
      url: 'https://example.com/img.jpg',
      prompt: 'Portrait',
      model: 'flux-schnell',
    });

    expect(entry.studio).toBe('image');
  });

  test('normalizes studio type "effects" to "effects"', () => {
    const entry = saveGeneration({
      studio: 'effects',
      type: 'video',
      url: 'https://example.com/vid.mp4',
      prompt: 'zoom effect',
      model: 'wan',
    });

    expect(entry.studio).toBe('effects');
  });

  test('stores request_id for webhook correlation', () => {
    const entry = saveGeneration({
      studio: 'image',
      type: 'image',
      url: 'https://example.com/img.jpg',
      prompt: 'Test',
      model: 'flux',
      request_id: 'req_12345',
    });

    expect(entry.request_id).toBe('req_12345');
  });

  test('skips save when url is missing', () => {
    const result = saveGeneration({
      studio: 'image',
      prompt: 'No URL',
    });

    expect(result).toBeNull();
    expect(ls.getItem('muapi_history')).toBeNull();
  });

  test('respects max history limit of 100', () => {
    for (let i = 0; i < 150; i++) {
      saveGeneration({
        studio: 'image',
        type: 'image',
        url: `https://example.com/img_${i}.png`,
        prompt: `Prompt ${i}`,
      });
    }

    const history = JSON.parse(ls.getItem('muapi_history'));
    expect(history).toHaveLength(100);
    // Most recent should be first
    expect(history[0].url).toBe('https://example.com/img_149.png');
  });

  test('preserves extra metadata fields in the entry', () => {
    const entry = saveGeneration({
      studio: 'cinema',
      type: 'image',
      url: 'https://example.com/cinema.jpg',
      prompt: 'Cinematic scene',
      model: 'flux-cinematic',
      template_id: 'template_abc',
      aspect_ratio: '21:9',
    });

    expect(entry.template_id).toBe('template_abc');
    expect(entry.aspect_ratio).toBe('21:9');
  });
});

describe('deleteGeneration', () => {
  test('removes entry by URL from image history', () => {
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/1.png', prompt: 'A' });
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/2.png', prompt: 'B' });
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/3.png', prompt: 'C' });

    deleteGeneration('https://a.com/2.png', 'image');

    const history = JSON.parse(ls.getItem('muapi_history'));
    expect(history).toHaveLength(2);
    expect(history.find(h => h.url === 'https://a.com/2.png')).toBeUndefined();
  });

  test('removes entry by URL from video history', () => {
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/v1.mp4', prompt: 'V1' });
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/v2.mp4', prompt: 'V2' });

    deleteGeneration('https://a.com/v1.mp4', 'video');

    const history = JSON.parse(ls.getItem('video_history'));
    expect(history).toHaveLength(1);
    expect(history[0].url).toBe('https://a.com/v2.mp4');
  });
});

describe('loadGenerationHistory', () => {
  test('signed out: returns entries from localStorage', async () => {
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/1.png', prompt: 'Image 1' });
    saveGeneration({ studio: 'video', type: 'video', url: 'https://b.com/1.mp4', prompt: 'Video 1' });

    const results = await loadGenerationHistory();

    expect(results).toHaveLength(2);
    expect(results.map((r) => r.type).sort()).toEqual(['image', 'video']);
    expect(account.upserts).toHaveLength(0);
  });

  test('signed in: falls back to localStorage when the account history fails', async () => {
    account.owner = 'user_A';
    account.fail = true;
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/fallback.png', prompt: 'Fallback test' });

    const results = await loadGenerationHistory();

    expect(results).toHaveLength(1);
    expect(results[0].url).toBe('https://a.com/fallback.png');
    expect(results[0].source).toBe('local');
    expect(ls.getItem('sv_history_owner')).toBe('user_A'); // the browser is A's; the upload is retried
    account.fail = false;
    await loadGenerationHistory();
    expect(account.rows.map((r) => r.url)).toEqual(['https://a.com/fallback.png']);
  });

  test('signed in: merges account and local, account first, deduplicating by URL', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    account.rows.push(
      { id: 'cloud-1', clerk_user_id: 'user_A', url: 'https://a.com/shared.png', prompt: 'Shared (cloud)', studio: 'image', type: 'image', created_at: new Date().toISOString(), parameters: {} },
      { id: 'cloud-2', clerk_user_id: 'user_A', url: 'https://c.com/cloud.png', prompt: 'Cloud only', studio: 'image', type: 'image', created_at: new Date().toISOString(), parameters: {} },
      { id: 'other', clerk_user_id: 'user_B', url: 'https://z.com/not-mine.png', prompt: 'Not mine', studio: 'image', type: 'image', created_at: new Date().toISOString(), parameters: {} },
    );
    ls.setItem('muapi_history', JSON.stringify([
      { url: 'https://a.com/shared.png', prompt: 'Shared', type: 'image' },
      { url: 'https://b.com/local.png', prompt: 'Local', type: 'image' },
    ]));

    const results = await loadGenerationHistory();

    expect(results.map((r) => r.url).sort()).toEqual(['https://a.com/shared.png', 'https://b.com/local.png', 'https://c.com/cloud.png']);
    const shared = results.find((r) => r.url === 'https://a.com/shared.png');
    expect(shared.source).toBe('cloud');
    expect(shared.prompt).toBe('Shared (cloud)');
  });

  test('sorts results by timestamp descending', async () => {
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/old.png', prompt: 'Old', timestamp: '2025-01-01T00:00:00.000Z' });
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/new.png', prompt: 'New', timestamp: '2025-06-01T00:00:00.000Z' });

    const results = await loadGenerationHistory();

    expect(results[0].prompt).toBe('New');
    expect(results[1].prompt).toBe('Old');
  });
});

describe('videos you already made follow the account', () => {
  test('first sign-in on a browser moves its existing list into that account, once', async () => {
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/made-before.mp4', prompt: 'Before sign-in' });
    account.owner = 'user_A';

    const results = await loadGenerationHistory();

    expect(account.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://a.com/made-before.mp4']]);
    expect(ls.getItem('sv_history_owner')).toBe('user_A');
    expect(results.map((r) => r.url)).toEqual(['https://a.com/made-before.mp4']);
    await loadGenerationHistory();
    expect(account.upserts).toHaveLength(1); // not uploaded again
  });

  test('a new result is saved to the signed-in account', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/new.mp4', prompt: 'New' });
    await flush(); await flush();
    expect(account.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://a.com/new.mp4']]);
  });

  test('the same account on another browser sees its videos', async () => {
    account.owner = 'user_A';
    account.rows.push({ id: 'r1', clerk_user_id: 'user_A', url: 'https://a.com/elsewhere.mp4', prompt: 'Made on the laptop', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });

    const results = await loadGenerationHistory();

    expect(results.map((r) => r.url)).toEqual(['https://a.com/elsewhere.mp4']);
  });

  test('another account signing in on the same browser never sees the first account\'s videos', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a-private.mp4', prompt: 'A only' });
    await loadGenerationHistory();

    account.owner = 'user_B';
    const results = await loadGenerationHistory();

    expect(results).toEqual([]);
    expect(ls.getItem('video_history')).toBeNull();
    expect(ls.getItem('sv_history_owner')).toBe('user_B');
    expect(account.rows.every((r) => r.clerk_user_id === 'user_A')).toBe(true);
  });

  test('signed out after using an account: that account\'s list is not shown', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a-private.mp4', prompt: 'A only' });
    await loadGenerationHistory();

    account.owner = null;
    expect(await loadGenerationHistory()).toEqual([]);
  });

  test('signed in, the browser is claimed at the first save, even if the Library is never opened', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a1.mp4', prompt: 'A' });
    expect(ls.getItem('sv_history_owner')).toBe('user_A');
    await flush(); await flush();

    account.owner = null; // A signs out without opening a list
    expect(await loadGenerationHistory()).toEqual([]);
    account.owner = 'user_B';
    expect(await loadGenerationHistory()).toEqual([]);
    expect(account.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://a.com/a1.mp4']]);
  });

  test('a save that failed to upload is retried later, and kept for its account if another one signs in first', async () => {
    account.owner = 'user_A';
    account.fail = true;
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/offline.mp4', prompt: 'offline' });
    await flush(); await flush();
    expect(account.rows).toEqual([]);

    account.fail = false;
    account.owner = 'user_B'; // B signs in on the same browser before A's upload succeeded
    expect(await loadGenerationHistory()).toEqual([]);
    expect(account.rows).toEqual([]);

    account.owner = 'user_A'; // A comes back: the set-aside result reaches A's history
    const results = await loadGenerationHistory();
    expect(account.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://a.com/offline.mp4']]);
    expect(results.map((r) => r.url)).toEqual(['https://a.com/offline.mp4']);
  });

  test('already-uploaded entries are not sent again', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/once.mp4', prompt: 'once' });
    await flush(); await flush();
    const before = account.upserts.length;
    await loadGenerationHistory();
    await loadGenerationHistory();
    expect(account.upserts.length).toBe(before);
  });

  test('switching back: the account\'s history is put back in the browser lists the studio sidebars read', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a-video.mp4', prompt: 'A video' });
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/a-image.png', prompt: 'A image' });
    await flush(); await flush();

    account.owner = 'user_B';
    await loadGenerationHistory();
    expect(ls.getItem('video_history')).toBeNull();

    account.owner = 'user_A';
    await loadGenerationHistory();
    expect(JSON.parse(ls.getItem('video_history')).map((e) => [e.url, e.synced])).toEqual([['https://a.com/a-video.mp4', true]]);
    expect(JSON.parse(ls.getItem('muapi_history')).map((e) => e.url)).toEqual(['https://a.com/a-image.png']);
  });

  test('studio sidebars only read this person\'s list (signed out: an account\'s list is hidden; another account: cleared)', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a.mp4', prompt: 'A' });
    expect(readStudioHistory('video_history').map((e) => e.url)).toEqual(['https://a.com/a.mp4']);
    account.owner = null;
    expect(readStudioHistory('video_history')).toEqual([]);
    account.owner = 'user_B';
    expect(readStudioHistory('video_history')).toEqual([]);
    expect(ls.getItem('sv_history_owner')).toBe('user_B');
  });

  test('a result deleted on another device disappears here too; results not uploaded yet stay', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    ls.setItem('video_history', JSON.stringify([
      { url: 'https://a.com/deleted-elsewhere.mp4', type: 'video', synced: true },
      { url: 'https://a.com/kept.mp4', type: 'video', synced: true },
    ]));
    account.rows.push({ id: 'r1', clerk_user_id: 'user_A', url: 'https://a.com/kept.mp4', type: 'video', studio: 'video', created_at: new Date().toISOString(), parameters: {} });
    account.fail = true;
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/offline.mp4', prompt: 'not uploaded yet' });
    await flush(); await flush();
    account.fail = false;
    const results = await loadGenerationHistory();
    const urls = results.map((r) => r.url);
    expect(urls).not.toContain('https://a.com/deleted-elsewhere.mp4');
    expect(urls).toContain('https://a.com/kept.mp4');
    expect(urls).toContain('https://a.com/offline.mp4');
    expect(JSON.parse(ls.getItem('video_history')).map((e) => e.url)).not.toContain('https://a.com/deleted-elsewhere.mp4');
  });

  test('a delete that fails is retried, and the entry does not come back meanwhile', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    account.rows.push({ id: 'r1', clerk_user_id: 'user_A', url: 'https://a.com/del.mp4', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });
    ls.setItem('video_history', JSON.stringify([{ url: 'https://a.com/del.mp4', type: 'video', synced: true }]));
    account.fail = true;
    deleteGeneration('https://a.com/del.mp4', 'video');
    await flush(); await flush();
    expect(account.rows).toHaveLength(1); // the account delete failed

    account.fail = false;
    const results = await loadGenerationHistory();
    expect(results.map((r) => r.url)).not.toContain('https://a.com/del.mp4');
    expect(account.rows).toEqual([]); // retried and confirmed
    expect(ls.getItem('sv_history_deleted:user_A')).toBeNull();
  });

  test('an upload that lands after the delete (in flight) is deleted again, never shown, never re-uploaded', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    ls.setItem('video_history', JSON.stringify([{ url: 'https://a.com/race.mp4', type: 'video' }]));
    deleteGeneration('https://a.com/race.mp4', 'video');
    await flush(); await flush();
    // The earlier upload commits after the delete:
    account.rows.push({ id: 'late', clerk_user_id: 'user_A', url: 'https://a.com/race.mp4', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });
    expect(ls.getItem('sv_history_deleted:user_A')).toContain('race.mp4'); // still pending: not confirmed by a list yet

    const results = await loadGenerationHistory();
    expect(results.map((r) => r.url)).not.toContain('https://a.com/race.mp4');
    expect(account.rows).toEqual([]);
    expect(ls.getItem('sv_history_deleted:user_A')).toBeNull(); // the next list no longer had it: confirmed
    expect(account.upserts.flat().some((r) => r.url === 'https://a.com/race.mp4')).toBe(false);
  });

  test('delete removes the account copy too', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    account.rows.push({ id: 'r1', clerk_user_id: 'user_A', url: 'https://a.com/gone.mp4', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });
    deleteGeneration('https://a.com/gone.mp4', 'video');
    await flush(); await flush();
    expect(account.rows).toEqual([]);
  });
});
