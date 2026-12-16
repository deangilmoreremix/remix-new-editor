import { describe, it, expect } from 'vitest';
import { storageVerdict, checkStorage } from '../storagePreflight.js';
const MB = 1024 * 1024;
describe('storage preflight', () => {
  it('blocks a download that cannot fit and says how much is free', () => {
    const v = storageVerdict(480, { quota: 600 * MB, usage: 300 * MB });
    expect(v.ok).toBe(false); expect(v.freeMB).toBe(300); expect(v.message).toMatch(/480 MB.*300 MB/);
  });
  it('allows a download with headroom', () => { expect(storageVerdict(80, { quota: 1000 * MB, usage: 0 }).ok).toBe(true); });
  it('does not block when the browser cannot say', async () => {
    expect((await checkStorage(500, {})).ok).toBe(true);
    expect((await checkStorage(500, { storage: { estimate: async () => { throw new Error('x'); } } })).known).toBe(false);
  });
});
