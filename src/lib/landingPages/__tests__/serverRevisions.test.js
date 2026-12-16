import { describe, it, expect } from 'vitest';
import { saveServerRevision, listServerRevisions, mergeRevisions, sourceLabel, MAX_REVISION_BYTES } from '../serverRevisions.js';

const stub = ({ rows = [], insertError = null, throws = false } = {}) => {
  const calls = { inserts: [], selects: [] };
  const client = {
    from: (table) => {
      if (throws) throw new Error('offline');
      return {
        insert: async (row) => { calls.inserts.push({ table, row }); return { error: insertError }; },
        select: (cols) => {
          const q = { table, cols, filters: [] };
          calls.selects.push(q);
          const chain = {
            eq: (k, v) => { q.filters.push([k, v]); return chain; },
            order: (k, o) => { q.order = [k, o]; return chain; },
            limit: async (n) => { q.limit = n; return { data: rows, error: null }; },
          };
          return chain;
        },
      };
    },
  };
  return { client, calls };
};

describe('server revisions', () => {
  it('saves a revision for the owner with a trimmed title and label', async () => {
    const { client, calls } = stub();
    expect(await saveServerRevision(client, 'page_1', 'user_1', { title: 'T'.repeat(300), config: { a: 1 } }, 'Autosaved')).toBe(true);
    const { table, row } = calls.inserts[0];
    expect(table).toBe('landing_page_revisions');
    expect(row).toMatchObject({ page_id: 'page_1', clerk_user_id: 'user_1', config: { a: 1 }, label: 'Autosaved' });
    expect(row.title).toHaveLength(200);
  });
  it('never throws or blocks: a database error, an offline client, a missing id or an oversize config just return false', async () => {
    expect(await saveServerRevision(stub({ insertError: { message: 'rls' } }).client, 'p', 'u', { title: 't', config: {} })).toBe(false);
    expect(await saveServerRevision(stub({ throws: true }).client, 'p', 'u', { title: 't', config: {} })).toBe(false);
    expect(await saveServerRevision(null, 'p', 'u', { title: 't', config: {} })).toBe(false);
    expect(await saveServerRevision(stub().client, 'p', null, { title: 't', config: {} })).toBe(false);
    const { client, calls } = stub();
    expect(await saveServerRevision(client, 'p', 'u', { title: 't', config: { b: 'x'.repeat(MAX_REVISION_BYTES) } })).toBe(false);
    expect(calls.inserts).toHaveLength(0);
  });
  it('lists newest first for the page and shapes rows like the local ones', async () => {
    const { client, calls } = stub({ rows: [{ rev: 2, title: 'B', config: { n: 2 }, label: 'Published', created_at: '2026-12-16T10:00:00Z' }, { rev: 1, title: 'A', config: null, label: 'Saved', created_at: '2026-12-16T09:00:00Z' }] });
    const list = await listServerRevisions(client, 'page_1');
    expect(calls.selects[0].filters).toEqual([['page_id', 'page_1']]);
    expect(calls.selects[0].order).toEqual(['created_at', { ascending: false }]);
    expect(list).toEqual([{ at: Date.parse('2026-12-16T10:00:00Z'), label: 'Published', title: 'B', config: { n: 2 }, rev: 2, source: 'online' }]);
  });
  it('lists nothing when offline or the table is missing', async () => {
    expect(await listServerRevisions(stub({ throws: true }).client, 'p')).toEqual([]);
    expect(await listServerRevisions(null, 'p')).toEqual([]);
    expect(await listServerRevisions({ from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: 'no table' } }) }) }) }) }) }, 'p')).toEqual([]);
  });
  it('merges both lists newest first and shows an identical version once, as online', () => {
    const local = [{ at: 30, label: 'Saved', title: 'C', config: { n: 3 } }, { at: 20, label: 'Saved', title: 'B', config: { n: 2 } }];
    const server = [{ at: 21, label: 'Saved', title: 'B', config: { n: 2 }, rev: 2 }, { at: 10, label: 'Saved', title: 'A', config: { n: 1 }, rev: 1 }];
    const merged = mergeRevisions(local, server);
    expect(merged.map((r) => [r.title, r.source])).toEqual([['C', 'device'], ['B', 'online'], ['A', 'online']]);
    expect(sourceLabel(merged[0])).toBe('this device');
    expect(sourceLabel(merged[1])).toBe('saved online');
  });
  it('works with local history only', () => {
    expect(mergeRevisions([{ at: 1, label: 'Saved', title: 'A', config: {} }], []).map((r) => r.source)).toEqual(['device']);
  });
});
