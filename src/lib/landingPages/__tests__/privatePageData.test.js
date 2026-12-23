import { describe, it, expect } from 'vitest';
import { withPrivateData } from '../client.js';

const fakeClient = (rows, error = null) => ({
  from: (t) => ({ select: () => ({ in: async (_c, ids) => (t === 'landing_page_private' ? { data: rows.filter((r) => ids.includes(r.page_id)), error } : { data: [], error: null }) }) }),
});

describe('withPrivateData (owner reads put the private keys back into config)', () => {
  const pages = [{ id: 'pageA00001', config: { title: 'A' } }, { id: 'pageB00001', config: { title: 'B' } }];

  it('merges businessProfile and imports for the pages that have them, leaves others untouched', async () => {
    const c = fakeClient([{ page_id: 'pageA00001', data: { businessProfile: { name: 'Acme' }, imports: { a: 1 } } }]);
    const out = await withPrivateData(c, pages);
    expect(out[0].config).toEqual({ title: 'A', businessProfile: { name: 'Acme' }, imports: { a: 1 } });
    expect(out[1]).toBe(pages[1]);
  });

  it('merges into a single row', async () => {
    const c = fakeClient([{ page_id: 'pageA00001', data: { businessProfile: { name: 'Acme' } } }]);
    expect((await withPrivateData(c, pages[0])).config.businessProfile.name).toBe('Acme');
  });

  it('ignores keys that are not private and never copies other contacts\' pages', async () => {
    const c = fakeClient([{ page_id: 'pageA00001', data: { businessProfile: { n: 1 }, somethingElse: 'x' } }, { page_id: 'zzzzzzzzzz', data: { businessProfile: { n: 9 } } }]);
    const out = await withPrivateData(c, pages);
    expect(out[0].config.somethingElse).toBeUndefined();
    expect(out[1].config.businessProfile).toBeUndefined();
  });

  it('returns the rows unchanged when the table is missing (migration not applied) or empty', async () => {
    expect(await withPrivateData(fakeClient([], { message: 'relation does not exist' }), pages)).toBe(pages);
    expect(await withPrivateData(fakeClient([]), pages)).toBe(pages);
  });
});
