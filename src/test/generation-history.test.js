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
      if (rows.some((r) => r.clerk_user_id && r.clerk_user_id !== account.owner)) return { error: { message: 'row-level security' } };
      rows.forEach((r) => { if (!account.rows.some((x) => x.clerk_user_id === account.owner && x.url === r.url)) account.rows.push({ id: `row-${account.rows.length}`, created_at: new Date().toISOString(), ...r, clerk_user_id: account.owner }); });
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

vi.mock('../lib/uploadService.js', () => ({
  uploadFileToSupabase: vi.fn(async () => ({ url: 'https://cdn.test/uploaded.webm' })),
}));

const flush = () => new Promise((r) => setTimeout(r, 0));

// --- Import after mocks are set up ---
let { saveGeneration, deleteGeneration, loadGenerationHistory, readStudioHistory, refillStudioHistory, registerGenerationBlob } = await import('../lib/generationHistory.js');

beforeEach(async () => {
  ls = createStorage();
  Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
  Object.assign(account, { owner: null, rows: [], fail: false, upserts: [], deletes: [] });

  const mod = await import('../lib/generationHistory.js');
  saveGeneration = mod.saveGeneration;
  deleteGeneration = mod.deleteGeneration;
  loadGenerationHistory = mod.loadGenerationHistory;
  readStudioHistory = mod.readStudioHistory;
  refillStudioHistory = mod.refillStudioHistory;
  registerGenerationBlob = mod.registerGenerationBlob;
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

  test('keeps the studio id of a studio that has no mapping, so it is not filed as "image"', () => {
    const entry = saveGeneration({
      studio: 'LipSync',
      type: 'video',
      url: 'https://example.com/lip.mp4',
      prompt: 'talking photo',
      model: 'sync',
    });

    expect(entry.studio).toBe('lipsync');
    expect(entry.type).toBe('video');
  });

  test('a missing or unusable studio name is filed as "image"', () => {
    const bad = saveGeneration({ studio: 'not a studio!', url: 'https://example.com/a.png' });
    const none = saveGeneration({ url: 'https://example.com/b.png' });

    expect(bad.studio).toBe('image');
    expect(none.studio).toBe('image');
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

describe('saveGeneration de-duplication', () => {
  test('keeps one entry when two layers report the same URL', async () => {
    account.owner = 'user_A';
    const first = saveGeneration({ studio: 'edit', type: 'video', url: 'https://example.com/same.mp4', prompt: 'a' });
    const second = saveGeneration({ studio: 'video', type: 'video', url: 'https://example.com/same.mp4', prompt: 'a' });

    expect(second.id).toBe(first.id);
    expect(JSON.parse(ls.getItem('video_history'))).toHaveLength(1);
    // Only the first report goes to the account's history.
    await flush(); await flush();
    expect(account.upserts).toHaveLength(1);
  });

  test('different URLs are both kept', () => {
    saveGeneration({ studio: 'video', type: 'video', url: 'https://example.com/a.mp4' });
    saveGeneration({ studio: 'video', type: 'video', url: 'https://example.com/b.mp4' });
    expect(JSON.parse(ls.getItem('video_history'))).toHaveLength(2);
  });
});

describe('registerGenerationBlob', () => {
  test('uploads a rendered Blob and saves the durable URL', async () => {
    const entry = await registerGenerationBlob('caption-studio', 'video', new Blob(['x'], { type: 'video/webm' }), { prompt: 'captioned' });
    expect(entry.url).toBe('https://cdn.test/uploaded.webm');
    expect(JSON.parse(ls.getItem('video_history'))[0].url).toBe('https://cdn.test/uploaded.webm');
  });

  test('skips empty or non-Blob input without throwing', async () => {
    expect(await registerGenerationBlob('x', 'video', null)).toBeNull();
    expect(await registerGenerationBlob('x', 'video', { size: 5 })).toBeNull();
    expect(await registerGenerationBlob('x', 'video', new Blob([]))).toBeNull();
    expect(ls.getItem('video_history')).toBeNull();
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
  test('signed out: returns this browser\'s list', async () => {
    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/1.png', prompt: 'Image 1' });
    saveGeneration({ studio: 'video', type: 'video', url: 'https://b.com/1.mp4', prompt: 'Video 1' });

    const results = await loadGenerationHistory();

    expect(results.map((r) => r.type).sort()).toEqual(['image', 'video']);
    expect(account.upserts).toHaveLength(0);
  });

  test('signed in: the account\'s history is the list; if the account can\'t be reached, this browser\'s copy is used', async () => {
    account.owner = 'user_A';
    account.rows.push({ id: 'c1', clerk_user_id: 'user_A', url: 'https://c.com/cloud.png', prompt: 'Cloud', studio: 'image', type: 'image', created_at: '2026-01-02T00:00:00.000Z', parameters: {} });
    expect((await loadGenerationHistory()).map((r) => r.url)).toEqual(['https://c.com/cloud.png']);

    saveGeneration({ studio: 'image', type: 'image', url: 'https://a.com/local.png', prompt: 'Local' });
    await flush(); await flush();
    account.fail = true;
    expect((await loadGenerationHistory()).map((r) => r.url)).toEqual(['https://a.com/local.png']);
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

  test('a first-sign-in upload that fails is retried, and the browser\'s copy is shown meanwhile', async () => {
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/old.mp4', prompt: 'old' });
    account.owner = 'user_A';
    account.fail = true;
    await loadGenerationHistory();
    account.fail = false;
    expect((await loadGenerationHistory()).map((r) => r.url)).toEqual(['https://a.com/old.mp4']);
    expect(account.rows.map((r) => r.url)).toEqual(['https://a.com/old.mp4']);
  });

  test('a new result is saved to the signed-in account', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/new.mp4', prompt: 'New' });
    await flush(); await flush();
    expect(account.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://a.com/new.mp4']]);
  });

  test('a result whose upload failed is retried on the next load and shown meanwhile', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    account.fail = true;
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/offline.mp4', prompt: 'offline' });
    await flush(); await flush();
    expect(account.rows).toEqual([]);

    account.fail = false;
    expect((await loadGenerationHistory()).map((r) => r.url)).toEqual(['https://a.com/offline.mp4']);
    expect(account.rows.map((r) => r.url)).toEqual(['https://a.com/offline.mp4']);
    expect(ls.getItem('sv_history_unsent:user_A')).toBeNull();
  });

  test('the same account on another browser sees its videos', async () => {
    account.owner = 'user_A';
    account.rows.push({ id: 'r1', clerk_user_id: 'user_A', url: 'https://a.com/elsewhere.mp4', prompt: 'Made on the laptop', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });

    expect((await loadGenerationHistory()).map((r) => r.url)).toEqual(['https://a.com/elsewhere.mp4']);
  });

  test('another account signing in on the same browser never sees the first account\'s videos', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a-private.mp4', prompt: 'A only' });
    await flush(); await flush();

    account.owner = 'user_B';
    expect(await loadGenerationHistory()).toEqual([]);
    expect(readStudioHistory('video_history')).toEqual([]);
    expect(ls.getItem('sv_history_owner')).toBe('user_B');
    expect(account.rows.every((r) => r.clerk_user_id === 'user_A')).toBe(true);
  });

  test('signed out after using an account: that account\'s list is not shown, and signed-out results stay separate', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/a-private.mp4', prompt: 'A only' });
    await flush(); await flush();

    account.owner = null;
    expect(await loadGenerationHistory()).toEqual([]);
    expect(readStudioHistory('video_history')).toEqual([]);
    saveGeneration({ studio: 'video', type: 'video', url: 'https://a.com/guest.mp4', prompt: 'signed out' });
    expect((await loadGenerationHistory()).map((r) => r.url)).toEqual(['https://a.com/guest.mp4']);
    expect(account.rows.map((r) => r.url)).toEqual(['https://a.com/a-private.mp4']);
  });

  test('signed in: results the account can\'t store (blob:/data: links) still show, from this browser', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    ls.setItem('muapi_history', JSON.stringify([{ url: 'data:image/png;base64,AAA', type: 'image' }, { url: 'https://a.com/up.png', type: 'image' }]));
    account.rows.push({ id: 'u', clerk_user_id: 'user_A', url: 'https://a.com/up.png', studio: 'image', type: 'image', created_at: new Date().toISOString(), parameters: {} });
    expect((await loadGenerationHistory()).map((r) => r.url).sort()).toEqual(['data:image/png;base64,AAA', 'https://a.com/up.png']);
  });

  test('a load that finishes after the account changed returns nothing (never a mix of two accounts)', async () => {
    account.owner = 'user_A';
    account.rows.push({ id: 'a', clerk_user_id: 'user_A', url: 'https://a.com/a.mp4', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });
    const pending = loadGenerationHistory();
    account.owner = 'user_B';
    expect(await pending).toEqual([]);
  });

  test('delete removes the account copy and any queued upload of it', async () => {
    account.owner = 'user_A';
    ls.setItem('sv_history_owner', 'user_A');
    account.rows.push({ id: 'r1', clerk_user_id: 'user_A', url: 'https://a.com/gone.mp4', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: {} });
    ls.setItem('sv_history_unsent:user_A', JSON.stringify([{ url: 'https://a.com/gone.mp4', type: 'video' }]));
    deleteGeneration('https://a.com/gone.mp4', 'video');
    await flush(); await flush();
    expect(account.rows).toEqual([]);
    expect(ls.getItem('sv_history_unsent:user_A')).toBeNull();
    expect(await loadGenerationHistory()).toEqual([]);
  });

  test('refillStudioHistory gives a studio its kind of the account\'s results (with the fields Video Studio reads)', async () => {
    account.owner = 'user_A';
    account.rows.push(
      { id: 'v', clerk_user_id: 'user_A', url: 'https://a.com/v.mp4', studio: 'video', type: 'video', created_at: new Date().toISOString(), parameters: { aspect_ratio: '16:9', duration: 5, muapi_request_id: 'req_9' } },
      { id: 'i', clerk_user_id: 'user_A', url: 'https://a.com/i.png', studio: 'image', type: 'image', created_at: new Date().toISOString(), parameters: {} },
    );
    const videos = await refillStudioHistory('video_history');
    expect(videos).toMatchObject([{ url: 'https://a.com/v.mp4', id: 'req_9', aspect_ratio: '16:9', duration: 5 }]);
    expect((await refillStudioHistory('muapi_history')).map((r) => r.url)).toEqual(['https://a.com/i.png']);
    account.owner = null;
    expect(await refillStudioHistory('video_history')).toBeNull();
  });
});

describe('nothing owed to the account is lost when the page closes or the person signs out', () => {
  test('a new result is in the retry queue before its upload starts, and leaves it once the upload succeeded', async () => {
    account.owner = 'user_A';
    saveGeneration({ studio: 'video', type: 'video', url: 'https://cdn.test/new.mp4' });
    expect(JSON.parse(ls.getItem('sv_history_unsent:user_A')).map((e) => e.url)).toEqual(['https://cdn.test/new.mp4']);
    await flush(); await flush();
    expect(ls.getItem('sv_history_unsent:user_A')).toBeNull();
  });
  test('a failed upload stays queued', async () => {
    account.owner = 'user_A';
    account.fail = true;
    saveGeneration({ studio: 'video', type: 'video', url: 'https://cdn.test/new.mp4' });
    await flush(); await flush();
    expect(JSON.parse(ls.getItem('sv_history_unsent:user_A')).map((e) => e.url)).toEqual(['https://cdn.test/new.mp4']);
  });
  test('signing out with a first-sign-in upload still pending: the copy moves to that account\'s queue before it is released', () => {
    ls.setItem('sv_history_owner', 'user_A');
    ls.setItem('sv_history_claim:user_A', '1');
    ls.setItem('video_history', JSON.stringify([{ url: 'https://cdn.test/old.mp4' }]));
    account.owner = null;
    saveGeneration({ studio: 'video', type: 'video', url: 'https://cdn.test/anon.mp4' });
    expect(JSON.parse(ls.getItem('sv_history_unsent:user_A')).map((e) => e.url)).toEqual(['https://cdn.test/old.mp4']);
    expect(ls.getItem('sv_history_claim:user_A')).toBeNull();
    expect(JSON.parse(ls.getItem('video_history')).map((e) => e.url)).toEqual(['https://cdn.test/anon.mp4']);
  });
});

test('offline, results still waiting to upload are shown even when the browser lists were cleared', async () => {
  account.owner = 'user_A';
  ls.setItem('sv_history_owner', 'user_A');
  ls.setItem('sv_history_unsent:user_A', JSON.stringify([{ url: 'https://cdn.test/q.mp4', type: 'video' }]));
  account.fail = true;
  const list = await loadGenerationHistory();
  expect(list.map((e) => e.url)).toEqual(['https://cdn.test/q.mp4']);
});
