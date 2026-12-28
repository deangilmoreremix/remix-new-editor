import { describe, it, expect, vi } from 'vitest';
import { MuapiClient } from '../lib/muapi.js';
import { normalizeSeedanceLiteDuration } from '../lib/animate.js';

// seedance-lite-i2v rejects anything but 5 or 10 seconds (HTTP 422, verified against the live API).
describe('seedance-lite-i2v duration', () => {
  it('snaps any studio duration to 5 or 10', () => {
    expect([3, 4, 5, 7, 8, 10, 12, undefined, 'x'].map(normalizeSeedanceLiteDuration)).toEqual([5, 5, 5, 5, 10, 10, 10, 5, 5]);
  });
  it.each([[3, 5], [5, 5], [8, 10], [12, 10]])('videoI2V with %s s sends %s s', async (asked, sent) => {
    const c = new MuapiClient();
    c._runPrediction = vi.fn(async () => ({ outputs: ['https://cdn.test/v.mp4'] }));
    await c.videoI2V('p', 'https://img/a.png', { duration: asked, resolution: '480p' });
    expect(c._runPrediction).toHaveBeenCalledWith('seedance-lite-i2v', expect.objectContaining({ duration: sent }), undefined);
  });
});
