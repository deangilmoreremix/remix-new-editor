// accountHistory.js: the row shape sent to public.smartvideo_generations and the browser-ownership rule.
import { describe, it, expect } from 'vitest';
import { toRow, fromRow, ensureBrowserOwner, saveToAccount, sendPending, keepOwedHistory, httpsUrl, HISTORY_OWNER_KEY } from '../lib/accountHistory.js';

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

describe('toRow', () => {
  it('keeps only what the table takes, never an owner (the database sets it from the token)', () => {
    const row = toRow({ id: '1', url: 'https://cdn.test/v.mp4', type: 'video', studio: 'video', prompt: 'p', model: 'm', request_id: 'req_1', timestamp: '2026-01-02T03:04:05.000Z', clerk_user_id: 'someone_else' });
    expect(row).toEqual({ studio: 'video', type: 'video', url: 'https://cdn.test/v.mp4', thumbnail_url: null, prompt: 'p', model: 'm', parameters: { muapi_request_id: 'req_1', local_id: '1' }, created_at: '2026-01-02T03:04:05.000Z' });
  });
  it('drops entries the table would refuse: no https URL (blob:, data:, http:)', () => {
    expect(toRow({ url: 'blob:https://x/1' })).toBeNull();
    expect(toRow({ url: 'data:image/png;base64,AAA' })).toBeNull();
    expect(toRow({ url: 'http://x/a.png' })).toBeNull();
  });
  it('unknown type becomes image; oversized parameters are dropped', () => {
    const row = toRow({ url: 'https://x/a', type: 'text', parameters: { big: 'x'.repeat(70000) } });
    expect(row.type).toBe('image');
    expect(row.parameters).toEqual({});
  });
  it('parameter size is measured in bytes: multi-byte text under the character count but over the byte limit is dropped', () => {
    expect(toRow({ url: 'https://x/a', parameters: { t: '\u{1F600}'.repeat(15000) } }).parameters).toEqual({});
    expect(toRow({ url: 'https://x/a', parameters: { t: 'ok' } }).parameters).toEqual({ t: 'ok' });
  });
});

it('fromRow gives the entry shape the picker and Library read', () => {
  expect(fromRow({ id: 'r', url: 'https://x/v.mp4', type: 'video', studio: 'video', created_at: 't', parameters: null, prompt: null, model: null, thumbnail_url: null }))
    .toEqual({ id: 'r', account_row_id: 'r', url: 'https://x/v.mp4', prompt: '', model: '', studio: 'video', type: 'video', timestamp: 't', parameters: {}, thumbnail_url: 'https://x/v.mp4', source: 'cloud' });
});

it('a restored entry keeps the studio\'s own id (the provider request id Video Studio sends for Extend / 4K)', () => {
  const row = { id: 'uuid-row', url: 'https://x/v.mp4', type: 'video', ...toRow({ id: 'req_123', request_id: 'req_123', url: 'https://x/v.mp4', type: 'video' }) };
  const back = fromRow(row);
  expect(back.id).toBe('req_123');
  expect(back.request_id).toBe('req_123');
  const img = fromRow({ id: 'uuid-2', url: 'https://x/i.png', type: 'image', ...toRow({ id: '1712345', url: 'https://x/i.png' }) });
  expect(img.id).toBe('1712345');
});

describe('ensureBrowserOwner', () => {
  it('same account: nothing changes', () => {
    const s = store({ [HISTORY_OWNER_KEY]: 'A', video_history: '[1]' });
    expect(ensureBrowserOwner(s, 'A')).toBe('mine');
    expect(s.getItem('video_history')).toBe('[1]');
  });
  it('another account: the previous list is cleared and the browser is handed over', () => {
    const s = store({ [HISTORY_OWNER_KEY]: 'A', video_history: '[1]', muapi_history: '[2]' });
    expect(ensureBrowserOwner(s, 'B')).toBe('switched');
    expect(s.getItem('video_history')).toBeNull();
    expect(s.getItem('muapi_history')).toBeNull();
    expect(s.getItem(HISTORY_OWNER_KEY)).toBe('B');
  });
  it('no owner yet: the browser becomes this account\'s right away, its list marked for a one-time upload', () => {
    const s = store({ video_history: '[1]' });
    expect(ensureBrowserOwner(s, 'A')).toBe('claimed');
    expect(s.getItem(HISTORY_OWNER_KEY)).toBe('A');
    expect(s.getItem('video_history')).toBe('[1]');
    expect(s.getItem('sv_history_claim:A')).toBe('1');
  });
});

it('saveToAccount sends the caller as owner on every row, once per URL, with created_at always set', async () => {
  let sent;
  const client = { from: () => ({ upsert: async (rows, opts) => { sent = { rows, opts }; return { error: null }; } }) };
  expect(await saveToAccount(client, [{ url: 'https://x/a.mp4' }, { url: 'https://x/a.mp4' }, { url: 'blob:x' }], 'user_A')).toBe(true);
  expect(sent.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://x/a.mp4']]);
  expect(typeof sent.rows[0].created_at).toBe('string');
  expect(sent.opts).toEqual({ onConflict: 'clerk_user_id,url', ignoreDuplicates: true });
});

it('an https link written in capitals is stored in the form the table accepts', () => {
  expect(httpsUrl('HTTPS://cdn.test/a.mp4')).toBe('https://cdn.test/a.mp4');
  expect(toRow({ url: 'Https://cdn.test/a.mp4' }).url).toBe('https://cdn.test/a.mp4');
});

it('entries without a type are uploaded as what their list holds (Video Studio rewrites video_history without types)', async () => {
  let sent;
  const client = { from: () => ({ upsert: async (rows) => { sent = rows; return { error: null }; } }) };
  const s = store({ [HISTORY_OWNER_KEY]: 'A', 'sv_history_claim:A': '1',
    video_history: JSON.stringify([{ url: 'https://x/v.mp4' }, { url: 'https://x/a.mp3', type: 'audio' }]),
    muapi_history: JSON.stringify([{ url: 'https://x/i.png' }]) });
  expect(await sendPending(client, s, 'A')).toBe(true);
  expect(Object.fromEntries(sent.map((r) => [r.url, r.type]))).toEqual({ 'https://x/v.mp4': 'video', 'https://x/a.mp3': 'audio', 'https://x/i.png': 'image' });
  expect(s.getItem('sv_history_claim:A')).toBeNull();
});

it('keepOwedHistory: before a session reset, a browser copy not uploaded yet moves to its account\'s retry queue', () => {
  const s = store({ [HISTORY_OWNER_KEY]: 'A', 'sv_history_claim:A': '1', muapi_history: JSON.stringify([{ url: 'https://x/i.png' }]) });
  keepOwedHistory(s);
  expect(JSON.parse(s.getItem('sv_history_unsent:A'))).toEqual([{ url: 'https://x/i.png', type: 'image' }]);
  const done = store({ [HISTORY_OWNER_KEY]: 'A', muapi_history: JSON.stringify([{ url: 'https://x/i.png' }]) });
  keepOwedHistory(done);
  expect(done.getItem('sv_history_unsent:A')).toBeNull();
});

describe('review follow-ups: nothing owed is lost on a switch, one bad row never blocks the rest', () => {
  it('switching accounts while A\'s first-sign-in upload is pending moves A\'s copy to A\'s retry queue; B never sees it', () => {
    const s = store({ [HISTORY_OWNER_KEY]: 'A', 'sv_history_claim:A': '1', video_history: JSON.stringify([{ url: 'https://x/a.mp4' }]) });
    expect(ensureBrowserOwner(s, 'B')).toBe('switched');
    expect(s.getItem('video_history')).toBeNull();
    expect(s.getItem('sv_history_claim:A')).toBeNull();
    expect(JSON.parse(s.getItem('sv_history_unsent:A')).map((e) => e.url)).toEqual(['https://x/a.mp4']);
    expect(s.getItem('sv_history_unsent:B')).toBeNull();
  });
  it('if that queue write fails (storage full), A\'s copy is still cleared for B, and A\'s claim stays pending', () => {
    const s = store({ [HISTORY_OWNER_KEY]: 'A', 'sv_history_claim:A': '1', video_history: JSON.stringify([{ url: 'https://x/a.mp4' }]) });
    const set = s.setItem;
    s.setItem = (k, v) => { if (k.startsWith('sv_history_unsent:')) throw new Error('quota'); return set(k, v); };
    ensureBrowserOwner(s, 'B');
    expect(s.getItem('video_history')).toBeNull();
    expect(s.getItem('sv_history_claim:A')).toBe('1');
    expect(keepOwedHistory(s)).toBe(false);
  });
  it('NUL characters (refused by Postgres) are removed from text and parameters', () => {
    const row = toRow({ url: 'https://x/a', prompt: 'a\u0000b', model: 'm\u0000', parameters: { t: 'c\u0000d' } });
    expect(row.prompt).toBe('ab');
    expect(row.model).toBe('m');
    expect(row.parameters).toEqual({ t: 'cd' });
  });
  const client = (reject) => {
    const saved = [];
    let calls = 0;
    return { saved, calls: () => calls, from: () => ({ upsert: async (rows) => {
      calls += 1;
      const bad = rows.find(reject);
      if (bad) return { error: { code: '23514', message: 'check violation' } };
      saved.push(...rows.map((r) => r.url));
      return { error: null };
    } }) };
  };
  it('a row the database refuses is isolated: the others still save, and nothing is left to retry', async () => {
    const c = client((r) => r.url === 'https://x/bad');
    const ok = await saveToAccount(c, [{ url: 'https://x/1' }, { url: 'https://x/bad' }, { url: 'https://x/2' }], 'A');
    expect(ok).toBe(true);
    expect(c.saved).toEqual(['https://x/1', 'https://x/2']);
  });
  it('a connection or server error is not split into single rows: it is retried later as a whole', async () => {
    let calls = 0;
    const c = { from: () => ({ upsert: async () => { calls += 1; return { error: { code: '', message: 'Failed to fetch' } }; } }) };
    expect(await saveToAccount(c, [{ url: 'https://x/1' }, { url: 'https://x/2' }], 'A')).toBe(false);
    expect(calls).toBe(1);
  });
});
