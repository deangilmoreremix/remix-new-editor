import { describe, it, expect, vi } from 'vitest';
import { setContactPosters } from '../client.js';

// ids written by the "other page" between the lookup and the write: the insert must leave them alone
const fake = (failIds = [], existing = [], lookupError = null, claimedMeanwhile = []) => {
  const calls = [];
  const updates = [];
  return {
    calls,
    updates,
    from: (table) => ({
      select: () => ({ in: async (_c, ids) => (lookupError ? { data: null, error: lookupError } : { data: existing.filter((r) => ids.includes(r.id)), error: null }) }),
      upsert: (rows, opts) => {
        const list = Array.isArray(rows) ? rows : [rows];
        calls.push({ table, rows: list, opts });
        const bad = list.some((r) => failIds.includes(r.id));
        const inserted = opts?.ignoreDuplicates ? list.filter((r) => !claimedMeanwhile.includes(r.id)) : list;
        const res = { data: bad ? null : inserted.map((r) => ({ id: r.id })), error: bad ? { message: 'denied' } : null };
        return { select: async () => res };
      },
      update: (values) => {
        const q = { id: null, page: null };
        const chain = { eq: (col, v) => { q[col === 'id' ? 'id' : 'page'] = v; return chain; }, select: async () => {
          updates.push({ values, ...q });
          const row = existing.find((r) => r.id === q.id && r.page_id === q.page);
          return { data: row ? [{ id: row.id }] : [], error: null };
        } };
        return chain;
      },
    }),
  };
};

describe('setContactPosters', () => {
  it('stores only the picture, keyed by the contact id, https only', async () => {
    const client = fake();
    const r = await setContactPosters(client, 'page1', [
      { id: 'abc12345', image: 'https://cdn.example.com/t/one.jpg', firstname: 'Mike', email: 'm@x.com' },
      { id: 'bad id!', image: 'https://cdn.example.com/t/two.jpg' },
      { id: 'def67890', image: 'http://cdn.example.com/insecure.jpg' },
      { id: 'ghi11111', image: '' },
    ]);
    expect(r).toEqual({ saved: 1, skipped: 3 });
    expect(client.calls[0].table).toBe('landing_page_contacts');
    expect(client.calls[0].rows).toEqual([{ id: 'abc12345', page_id: 'page1', fields: { image: 'https://cdn.example.com/t/one.jpg' } }]);
  });
  it('skips a row that cannot be saved and keeps the rest', async () => {
    const client = fake(['badbad11']);
    const r = await setContactPosters(client, 'p', [
      { id: 'goodgood1', image: 'https://cdn.example.com/a.jpg' },
      { id: 'badbad11', image: 'https://cdn.example.com/b.jpg' },
    ]);
    expect(r).toEqual({ saved: 1, skipped: 1 });
  });
  it('does nothing for an empty list', async () => {
    const client = fake();
    expect(await setContactPosters(client, 'p', [])).toEqual({ saved: 0, skipped: 0 });
    expect(client.calls).toHaveLength(0);
  });
  it('never overwrites a contact that belongs to another page, and says it was skipped', async () => {
    const client = fake([], [{ id: 'other123', page_id: 'someone-elses', fields: { firstname: 'Dana' } }]);
    const r = await setContactPosters(client, 'mine', [
      { id: 'other123', image: 'https://cdn.example.com/x.jpg' },
      { id: 'fresh123', image: 'https://cdn.example.com/y.jpg' },
    ]);
    expect(r).toEqual({ saved: 1, skipped: 1 });
    expect(client.calls.flatMap((c) => c.rows).map((x) => x.id)).toEqual(['fresh123']);
    expect(client.updates).toHaveLength(0);
  });
  it('a row another page claims after the lookup is not overwritten and is counted as skipped', async () => {
    const client = fake([], [], null, ['racey123']);
    const r = await setContactPosters(client, 'mine', [
      { id: 'racey123', image: 'https://cdn.example.com/x.jpg' },
      { id: 'fresh123', image: 'https://cdn.example.com/y.jpg' },
    ]);
    expect(r).toEqual({ saved: 1, skipped: 1 });
    expect(client.calls[0].opts).toMatchObject({ ignoreDuplicates: true });
  });
  it('keeps the other fields of a row already on this page, changing only the picture', async () => {
    const client = fake([], [{ id: 'mine1234', page_id: 'mine', fields: { firstname: 'Mike', image: 'https://cdn.example.com/old.jpg' } }]);
    const r = await setContactPosters(client, 'mine', [{ id: 'mine1234', image: 'https://cdn.example.com/new.jpg' }]);
    expect(r).toEqual({ saved: 1, skipped: 0 });
    expect(client.calls).toHaveLength(0); // no upsert at all for an existing row
    expect(client.updates).toEqual([{ values: { fields: { firstname: 'Mike', image: 'https://cdn.example.com/new.jpg' } }, id: 'mine1234', page: 'mine' }]);
  });
  it('writes nothing when it cannot tell whose the ids are', async () => {
    const client = fake([], [], { message: 'down' });
    const r = await setContactPosters(client, 'mine', [{ id: 'fresh123', image: 'https://cdn.example.com/y.jpg' }]);
    expect(r).toEqual({ saved: 0, skipped: 1 }); expect(client.calls).toHaveLength(0);
  });
})
