// Adding a thumbnail to a result that already exists: the browser copy, the retry queue and the account row.
import { describe, it, expect, beforeEach } from 'vitest';
import { replaceThumbnailInAccount, setThumbnailInBrowser, readUnsent, queueThumbSwap, readThumbSwaps, sendPending, TABLE, HISTORY_UNSENT_PREFIX } from '../lib/accountHistory.js';

const URL_A = 'https://cdn.example.com/video-a.mp4';
const URL_B = 'https://cdn.example.com/video-b.mp4';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    dump: () => data,
  };
}

// A table that lets an owner read, insert and delete rows, and refuses updates, like the real one.
function fakeClient({ rows = [], failInsertAt = 0, failAllInserts = false, onDelete = null } = {}) {
  const table = rows.map((r) => ({ ...r }));
  const log = [];
  let inserts = 0;
  const api = {
    table,
    log,
    from(name) {
      expect(name).toBe(TABLE);
      return {
        select: () => ({
          eq: (c1, v1) => ({
            eq: (c2, v2) => ({
              maybeSingle: async () => ({ data: table.find((r) => r[c1] === v1 && r[c2] === v2) || null, error: null }),
            }),
          }),
        }),
        delete: () => ({
          eq: (c1, v1) => ({
            eq: async (c2, v2) => {
              log.push(['delete', v2]);
              if (onDelete) onDelete();
              const i = table.findIndex((r) => r[c1] === v1 && r[c2] === v2);
              if (i >= 0) table.splice(i, 1);
              return { error: null };
            },
          }),
        }),
        insert: async (row) => {
          inserts += 1;
          log.push(['insert', row.thumbnail_url]);
          if (failAllInserts || (failInsertAt && inserts === failInsertAt)) return { error: { message: 'insert refused' } };
          table.push({ ...row });
          return { error: null };
        },
        update: () => { throw new Error('the table has no update grant'); },
      };
    },
  };
  return api;
}

const row = (url, extra = {}) => ({ id: `id-${url.slice(-7)}`, clerk_user_id: 'user_1', url, thumbnail_url: url, created_at: '2026-01-01T00:00:00.000Z', studio: 'video', type: 'video', prompt: 'p', model: 'm', parameters: { a: 1 }, ...extra });

describe('setThumbnailInBrowser', () => {
  let store;
  beforeEach(() => {
    store = memoryStorage({
      video_history: JSON.stringify([{ id: '1', url: URL_A, thumbnail_url: URL_A }, { id: '2', url: URL_B, thumbnail_url: URL_B }]),
      [`${HISTORY_UNSENT_PREFIX}user_1`]: JSON.stringify([{ id: '1', url: URL_A, thumbnail_url: URL_A }]),
    });
  });

  it('changes only the chosen result, in the list and in the retry queue', () => {
    const changed = setThumbnailInBrowser(store, 'user_1', URL_A, 'https://cdn.example.com/thumb.png');
    expect(changed).toBe(2);
    const list = JSON.parse(store.getItem('video_history'));
    expect(list.find((e) => e.url === URL_A).thumbnail_url).toBe('https://cdn.example.com/thumb.png');
    expect(list.find((e) => e.url === URL_B).thumbnail_url).toBe(URL_B);
    expect(JSON.parse(store.getItem(`${HISTORY_UNSENT_PREFIX}user_1`))[0].thumbnail_url).toBe('https://cdn.example.com/thumb.png');
  });

  it('clearing goes back to the result\'s own address', () => {
    setThumbnailInBrowser(store, 'user_1', URL_A, 'https://cdn.example.com/thumb.png');
    setThumbnailInBrowser(store, 'user_1', URL_A, null);
    expect(JSON.parse(store.getItem('video_history')).find((e) => e.url === URL_A).thumbnail_url).toBe(URL_A);
  });

  it('leaves another account\'s retry queue alone', () => {
    store.setItem(`${HISTORY_UNSENT_PREFIX}user_2`, JSON.stringify([{ id: '9', url: URL_A, thumbnail_url: URL_A }]));
    setThumbnailInBrowser(store, 'user_1', URL_A, 'https://cdn.example.com/thumb.png');
    expect(JSON.parse(store.getItem(`${HISTORY_UNSENT_PREFIX}user_2`))[0].thumbnail_url).toBe(URL_A);
  });

  it('reports nothing changed for an unknown result', () => {
    expect(setThumbnailInBrowser(store, 'user_1', 'https://cdn.example.com/none.mp4', 'https://cdn.example.com/t.png')).toBe(0);
  });
});

describe('replaceThumbnailInAccount', () => {
  it('writes the row back with the new thumbnail and keeps everything else', async () => {
    const client = fakeClient({ rows: [row(URL_A), row(URL_B)] });
    expect(await replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', memoryStorage())).toBe('updated');
    const a = client.table.find((r) => r.url === URL_A);
    expect(a).toMatchObject({ id: `id-${URL_A.slice(-7)}`, thumbnail_url: 'https://cdn.example.com/thumb.png', created_at: '2026-01-01T00:00:00.000Z', parameters: { a: 1 }, prompt: 'p' });
    expect(client.table.find((r) => r.url === URL_B).thumbnail_url).toBe(URL_B);
    expect(client.table).toHaveLength(2);
  });

  it('never touches another owner\'s row with the same address', async () => {
    const client = fakeClient({ rows: [row(URL_A), row(URL_A, { clerk_user_id: 'user_2', id: 'other' })] });
    await replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', memoryStorage());
    expect(client.table.find((r) => r.clerk_user_id === 'user_2').thumbnail_url).toBe(URL_A);
  });

  it('restores the original row when the write-back is refused', async () => {
    const client = fakeClient({ rows: [row(URL_A)], failInsertAt: 1 });
    await expect(replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', memoryStorage())).rejects.toThrow('insert refused');
    expect(client.table).toHaveLength(1);
    expect(client.table[0].thumbnail_url).toBe(URL_A);
  });

  it('keeps a safety copy of the new row before it deletes, and drops it once the account has the row', async () => {
    const store = memoryStorage();
    let during = null;
    const client = fakeClient({ rows: [row(URL_A)], onDelete: () => { during = readUnsent(store, 'user_1'); } });
    expect(await replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', store)).toBe('updated');
    expect(during).toHaveLength(1);
    expect(during[0]).toMatchObject({ url: URL_A, thumbnail_url: 'https://cdn.example.com/thumb.png' });
    expect(readUnsent(store, 'user_1')).toEqual([]);
  });

  it('does not delete anything when the safety copy cannot be kept', async () => {
    const client = fakeClient({ rows: [row(URL_A)] });
    await expect(replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', null)).rejects.toThrow(/nothing was changed/);
    expect(client.log).toEqual([]);
    expect(client.table).toHaveLength(1);
    const full = { ...memoryStorage(), setItem: () => { throw new Error('quota'); } };
    await expect(replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', full)).rejects.toThrow(/nothing was changed/);
    expect(client.log).toEqual([]);
  });

  it('when the connection drops after the delete, the result stays queued with the new thumbnail', async () => {
    const store = memoryStorage();
    const client = fakeClient({ rows: [row(URL_A)], failAllInserts: true });
    expect(await replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', store)).toBe('queued');
    expect(client.table).toHaveLength(0);
    const queued = readUnsent(store, 'user_1');
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ url: URL_A, thumbnail_url: 'https://cdn.example.com/thumb.png' });
  });

  it('a refused write-back that is restored leaves nothing queued', async () => {
    const store = memoryStorage();
    const client = fakeClient({ rows: [row(URL_A)], failInsertAt: 1 });
    await expect(replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', store)).rejects.toThrow('insert refused');
    expect(readUnsent(store, 'user_1')).toEqual([]);
  });

  it('says missing when the account has no row yet', async () => {
    const client = fakeClient({ rows: [] });
    expect(await replaceThumbnailInAccount(client, 'user_1', URL_A, 'https://cdn.example.com/thumb.png', memoryStorage())).toBe('missing');
    expect(client.log).toEqual([]);
  });

  it('a non-https thumbnail is stored as none, so the row falls back to the result itself', async () => {
    const client = fakeClient({ rows: [row(URL_A)] });
    await replaceThumbnailInAccount(client, 'user_1', URL_A, 'data:image/png;base64,AAAA', memoryStorage());
    expect(client.table[0].thumbnail_url).toBeNull();
  });
});

describe('thumbnail changes the account has not taken yet', () => {
  it('are remembered per owner, one per result, and cleared by a successful retry', async () => {
    const store = memoryStorage();
    expect(queueThumbSwap(store, 'user_1', URL_A, 'https://cdn.example.com/one.png')).toBe(true);
    expect(queueThumbSwap(store, 'user_1', URL_A, 'https://cdn.example.com/two.png')).toBe(true);
    expect(readThumbSwaps(store, 'user_1')).toEqual([{ url: URL_A, thumbnail_url: 'https://cdn.example.com/two.png' }]);
    expect(readThumbSwaps(store, 'user_2')).toEqual([]);
    const client = fakeClient({ rows: [row(URL_A)] });
    expect(await sendPending(client, store, 'user_1')).toBe(true);
    expect(client.table[0].thumbnail_url).toBe('https://cdn.example.com/two.png');
    expect(readThumbSwaps(store, 'user_1')).toEqual([]);
  });

  it('stay queued while the account still cannot be reached', async () => {
    const store = memoryStorage();
    queueThumbSwap(store, 'user_1', URL_A, 'https://cdn.example.com/one.png');
    const down = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'down' } }) }) }) }) }) };
    expect(await sendPending(down, store, 'user_1')).toBe(false);
    expect(readThumbSwaps(store, 'user_1')).toHaveLength(1);
  });

  it('a removal (null) is remembered too, and puts the result back to its own picture', async () => {
    const store = memoryStorage();
    queueThumbSwap(store, 'user_1', URL_A, null);
    const client = fakeClient({ rows: [row(URL_A, { thumbnail_url: 'https://cdn.example.com/old.png' })] });
    await sendPending(client, store, 'user_1');
    expect(client.table[0].thumbnail_url).toBeNull();
  });
});
