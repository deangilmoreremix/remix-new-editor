// accountHistory.js: the row shape sent to public.smartvideo_generations and the browser-ownership rule.
import { describe, it, expect } from 'vitest';
import { toRow, fromRow, ensureBrowserOwner, saveToAccount, syncBrowserHistory, setAsideUnsynced, HISTORY_OWNER_KEY } from '../lib/accountHistory.js';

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
  it('no owner yet: the browser becomes this account\'s right away, keeping its list for upload', () => {
    const s = store({ video_history: '[1]' });
    expect(ensureBrowserOwner(s, 'A')).toBe('claimed');
    expect(s.getItem(HISTORY_OWNER_KEY)).toBe('A');
    expect(s.getItem('video_history')).toBe('[1]');
  });
  it('another account: the previous account\'s results not uploaded yet are set aside for it', () => {
    const s = store({ [HISTORY_OWNER_KEY]: 'A', video_history: JSON.stringify([{ url: 'https://x/up.mp4', synced: true }, { url: 'https://x/not-yet.mp4' }]) });
    ensureBrowserOwner(s, 'B');
    expect(JSON.parse(s.getItem('sv_history_pending:A'))).toEqual([{ url: 'https://x/not-yet.mp4', type: 'video' }]);
  });
});

it('saveToAccount sends the caller as owner on every row, once per URL', async () => {
  let sent;
  const client = { from: () => ({ upsert: async (rows, opts) => { sent = { rows, opts }; return { error: null }; } }) };
  expect(await saveToAccount(client, [{ url: 'https://x/a.mp4' }, { url: 'https://x/a.mp4' }, { url: 'blob:x' }], 'user_A')).toBe(true);
  expect(sent.rows.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://x/a.mp4']]);
  expect(sent.opts).toEqual({ onConflict: 'clerk_user_id,url', ignoreDuplicates: true });
});

it('setAsideUnsynced keeps the owner\'s not-yet-uploaded results in its set-aside list before storage is wiped', () => {
  const s = store({ [HISTORY_OWNER_KEY]: 'A', muapi_history: JSON.stringify([{ url: 'https://x/a.png' }, { url: 'https://x/b.png', synced: true }]) });
  expect(setAsideUnsynced(s)).toBe(1);
  expect(JSON.parse(s.getItem('sv_history_pending:A'))).toEqual([{ url: 'https://x/a.png', type: 'image' }]);
  expect(setAsideUnsynced(store({ muapi_history: '[{"url":"https://x/c.png"}]' }))).toBe(0); // unowned: nothing to set aside
});

it('syncBrowserHistory sends the new entry even when browser storage is unusable', async () => {
  let sent;
  const client = { from: () => ({ upsert: async (rows) => { sent = rows; return { error: null }; } }) };
  expect(await syncBrowserHistory(client, null, 'user_A', [{ url: 'https://x/new.mp4', type: 'video' }])).toBe(1);
  expect(sent.map((r) => [r.clerk_user_id, r.url])).toEqual([['user_A', 'https://x/new.mp4']]);
});

it('switching accounts with storage nearly full still keeps the previous account\'s unsynced results', () => {
  // A fake with a byte quota: the set-aside copy only fits once the original lists are removed.
  const m = new Map();
  const size = () => [...m.entries()].reduce((n, [k, v]) => n + k.length + v.length, 0);
  const s = { getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k),
    setItem: (k, v) => { const prev = m.get(k); m.set(k, String(v)); if (size() > 400) { if (prev === undefined) m.delete(k); else m.set(k, prev); throw new Error('QuotaExceededError'); } } };
  s.setItem(HISTORY_OWNER_KEY, 'A');
  s.setItem('video_history', JSON.stringify([{ url: 'https://x/a-unsynced-result-with-a-long-name-1.mp4' }, { url: 'https://x/a-unsynced-result-with-a-long-name-2.mp4' }]));
  s.setItem('muapi_history', JSON.stringify([{ url: 'https://x/a-unsynced-image-with-a-long-name.png' }]));
  ensureBrowserOwner(s, 'B');
  expect(JSON.parse(s.getItem('sv_history_pending:A')).map((e) => e.url)).toHaveLength(3);
  expect(s.getItem('video_history')).toBeNull();
  expect(s.getItem(HISTORY_OWNER_KEY)).toBe('B');
});

it('entries without a type are uploaded as what their list holds (VideoStudio rewrites video_history without types)', async () => {
  let sent;
  const client = { from: () => ({ upsert: async (rows) => { sent = rows; return { error: null }; } }) };
  const s = store({ [HISTORY_OWNER_KEY]: 'A',
    video_history: JSON.stringify([{ url: 'https://x/v.mp4' }, { url: 'https://x/a.mp3', type: 'audio' }]),
    muapi_history: JSON.stringify([{ url: 'https://x/i.png' }]) });
  await syncBrowserHistory(client, s, 'A');
  expect(Object.fromEntries(sent.map((r) => [r.url, r.type]))).toEqual({ 'https://x/v.mp4': 'video', 'https://x/a.mp3': 'audio', 'https://x/i.png': 'image' });
});
