import { describe, it, expect, vi } from 'vitest';
import { withPrivateData } from '../server/privateData.js';
import { getOwnedPage } from '../server/pages.js';

const dbWith = (page, priv, { privError = null, privThrows = false } = {}) => ({
  from: (t) => {
    if (t === 'landing_page_private') {
      if (privThrows) throw new Error('boom');
      const q = { select: () => q, eq: () => q, in: async () => ({ data: priv, error: privError }) };
      return q;
    }
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: page, error: null }) };
    return q;
  },
});
const page = { id: 'pageAAAA01', config: { title: 'x' } };

describe('server withPrivateData (works before and after the private-profile migration)', () => {
  it('puts the stored profile and imports back for the owner', async () => {
    const db = dbWith(page, [{ page_id: 'pageAAAA01', data: { businessProfile: { name: 'Acme' }, imports: { a: 1 }, other: 'x' } }]);
    const out = await getOwnedPage(db, 'u1', 'pageAAAA01');
    expect(out.config).toEqual({ title: 'x', businessProfile: { name: 'Acme' }, imports: { a: 1 } });
  });
  it('keys already in config win (rows from before the migration)', async () => {
    const db = dbWith({ id: 'pageAAAA01', config: { businessProfile: { name: 'Old' } } }, [{ page_id: 'pageAAAA01', data: { businessProfile: { name: 'New' } } }]);
    expect((await getOwnedPage(db, 'u1', 'pageAAAA01')).config.businessProfile.name).toBe('Old');
  });
  it('a missing table, an error or a throw never fails the read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const opts of [{ privError: { message: 'no table' } }, { privThrows: true }]) {
      expect(await withPrivateData(dbWith(page, null, opts), 'u1', page)).toBe(page);
    }
    warn.mockRestore();
  });
});
