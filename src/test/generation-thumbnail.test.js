// setGenerationThumbnail: add (or remove) a thumbnail on a result that is already saved.
import { describe, test, expect, beforeEach, vi } from 'vitest';

const account = vi.hoisted(() => ({ owner: null, rows: [], down: false }));
vi.mock('../lib/supabase.js', () => {
  const from = () => ({
    select: () => ({ eq: (c1, v1) => ({ eq: (c2, v2) => ({ maybeSingle: async () => (account.down
      ? { data: null, error: { message: 'down' } }
      : { data: account.rows.find((r) => r[c1] === v1 && r[c2] === v2) || null, error: null }) }) }) }),
    delete: () => ({ eq: (c1, v1) => ({ eq: async (c2, v2) => {
      account.rows = account.rows.filter((r) => !(r[c1] === v1 && r[c2] === v2));
      return { error: null };
    } }) }),
    insert: async (row) => { account.rows.push({ ...row }); return { error: null }; },
  });
  return {
    isSupabaseConfigured: vi.fn(() => true),
    getClerkUserId: vi.fn(() => account.owner),
    primeSupabaseIdentity: vi.fn(async () => null),
    supabase: { from },
  };
});
vi.mock('../lib/uploadService.js', () => ({ uploadFileToSupabase: vi.fn() }));

const VIDEO = 'https://cdn.example.com/made.mp4';
const THUMB = 'https://cdn.example.com/thumb.png';

function storage() {
  const d = {};
  return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; }, _d: d };
}

let ls;
let setGenerationThumbnail;
beforeEach(async () => {
  ls = storage();
  Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
  Object.assign(account, { owner: null, rows: [], down: false });
  ({ setGenerationThumbnail } = await import('../lib/generationHistory.js'));
});

const seedBrowser = () => ls.setItem('video_history', JSON.stringify([{ id: '1', url: VIDEO, type: 'video', thumbnail_url: VIDEO }]));
const seedAccount = () => account.rows.push({ id: 'r1', clerk_user_id: 'user_1', url: VIDEO, type: 'video', studio: 'video', thumbnail_url: VIDEO, created_at: '2026-01-01T00:00:00.000Z', prompt: '', model: '', parameters: {} });

describe('setGenerationThumbnail', () => {
  test('refuses a picture that is not a hosted https image, and changes nothing', async () => {
    seedBrowser();
    await expect(setGenerationThumbnail(VIDEO, 'data:image/png;base64,AAAA')).rejects.toThrow(/hosted \(https\)/);
    await expect(setGenerationThumbnail(VIDEO, 'http://cdn.example.com/t.png')).rejects.toThrow(/hosted \(https\)/);
    expect(JSON.parse(ls.getItem('video_history'))[0].thumbnail_url).toBe(VIDEO);
  });

  test('signed out: changes this browser only and says so', async () => {
    seedBrowser();
    const out = await setGenerationThumbnail(VIDEO, THUMB);
    expect(out).toEqual({ thumbnail_url: THUMB, account: 'unavailable' });
    expect(JSON.parse(ls.getItem('video_history'))[0].thumbnail_url).toBe(THUMB);
  });

  test('signed in: the browser copy and the account row both carry the thumbnail', async () => {
    account.owner = 'user_1';
    seedBrowser();
    seedAccount();
    const out = await setGenerationThumbnail(VIDEO, THUMB);
    expect(out).toEqual({ thumbnail_url: THUMB, account: 'updated' });
    expect(JSON.parse(ls.getItem('video_history'))[0].thumbnail_url).toBe(THUMB);
    expect(account.rows).toHaveLength(1);
    expect(account.rows[0]).toMatchObject({ id: 'r1', thumbnail_url: THUMB, created_at: '2026-01-01T00:00:00.000Z' });
  });

  test('removing it goes back to the result itself, in both places', async () => {
    account.owner = 'user_1';
    seedBrowser();
    seedAccount();
    await setGenerationThumbnail(VIDEO, THUMB);
    const out = await setGenerationThumbnail(VIDEO, null);
    expect(out.thumbnail_url).toBe(VIDEO);
    expect(JSON.parse(ls.getItem('video_history'))[0].thumbnail_url).toBe(VIDEO);
    expect(account.rows[0].thumbnail_url).toBeNull();
  });

  test('an account that cannot be reached still keeps the browser copy and reports it', async () => {
    account.owner = 'user_1';
    account.down = true;
    seedBrowser();
    const out = await setGenerationThumbnail(VIDEO, THUMB);
    expect(out).toEqual({ thumbnail_url: THUMB, account: 'failed' });
    expect(JSON.parse(ls.getItem('video_history'))[0].thumbnail_url).toBe(THUMB);
  });

  test('a result only the server lists is saved with its thumbnail, so it survives a reload', async () => {
    account.owner = 'user_1';
    const item = { id: 'srv1', url: VIDEO, type: 'video', prompt: 'beach', model: 'm', timestamp: '2026-01-02T00:00:00Z' };
    const out = await setGenerationThumbnail(VIDEO, THUMB, item);
    expect(out).toEqual({ thumbnail_url: THUMB, account: 'saved' });
    const kept = JSON.parse(ls.getItem('video_history'));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ url: VIDEO, type: 'video', prompt: 'beach', thumbnail_url: THUMB });
  });

  test('signed out, a result with no stored copy is saved here with its thumbnail', async () => {
    const item = { id: 'srv2', url: VIDEO, type: 'image', prompt: 'x' };
    const out = await setGenerationThumbnail(VIDEO, THUMB, item);
    expect(out.account).toBe('unavailable');
    expect(JSON.parse(ls.getItem('muapi_history'))[0]).toMatchObject({ url: VIDEO, thumbnail_url: THUMB });
  });

  test('clearing a thumbnail on a result with no stored copy does not invent one', async () => {
    account.owner = 'user_1';
    const out = await setGenerationThumbnail(VIDEO, null, { id: 'srv3', url: VIDEO, type: 'video' });
    expect(out.account).toBe('missing');
    expect(ls.getItem('video_history')).toBeNull();
  });

  test('an account that cannot be reached remembers the change, so a reload does not lose it', async () => {
    account.owner = 'user_1';
    account.down = true;
    seedBrowser();
    await setGenerationThumbnail(VIDEO, THUMB);
    expect(JSON.parse(ls.getItem('sv_history_thumb:user_1'))).toEqual([{ url: VIDEO, thumbnail_url: THUMB }]);
    account.down = false;
    seedAccount();
    const out = await setGenerationThumbnail(VIDEO, THUMB);
    expect(out.account).toBe('updated');
    expect(ls.getItem('sv_history_thumb:user_1')).toBeNull();
  });

  test('a result the account does not have yet is reported as such', async () => {
    account.owner = 'user_1';
    seedBrowser();
    const out = await setGenerationThumbnail(VIDEO, THUMB);
    expect(out.account).toBe('missing');
  });
});
