import { describe, it, expect } from 'vitest';
import { waitForStudio } from '../lib/waitForStudio.js';

const fast = { retryMs: 1 };

describe('waitForStudio', () => {
  it('keeps trying until the sleeping server answers', async () => {
    let calls = 0;
    expect(await waitForStudio('https://x/icon.svg', { ...fast, probe: async () => ++calls === 4 })).toBe(true);
    expect(calls).toBe(4);
  });

  it('gives up after the time limit', async () => {
    expect(await waitForStudio('https://x/icon.svg', { ...fast, timeoutMs: 20, probe: async () => false })).toBe(false);
  });

  it('stops when the page is left', async () => {
    const abort = new AbortController();
    let calls = 0;
    const probe = async () => { calls += 1; abort.abort(); return true; };
    expect(await waitForStudio('https://x/icon.svg', { ...fast, signal: abort.signal, probe })).toBe(false);
    expect(calls).toBe(1);
  });
});
