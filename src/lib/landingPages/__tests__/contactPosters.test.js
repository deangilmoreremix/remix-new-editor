import { describe, it, expect, vi } from 'vitest';
import { setContactPosters } from '../client.js';

const fake = (failIds = []) => {
  const calls = [];
  return {
    calls,
    from: (table) => ({
      upsert: async (rows) => {
        const list = Array.isArray(rows) ? rows : [rows];
        calls.push({ table, rows: list });
        return { error: list.some((r) => failIds.includes(r.id)) ? { message: 'denied' } : null };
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
});
