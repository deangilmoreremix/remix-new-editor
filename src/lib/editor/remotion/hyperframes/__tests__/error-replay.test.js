// A listener that subscribes a moment AFTER a block reported (the host subscribes in a passive effect, the block reports in a
// layout effect) must still see that report, but not one from long ago.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { onHyperframesError, reportForTest, takeHyperframesErrors } from '../BlockClip.jsx';

afterEach(() => { vi.useRealTimers(); takeHyperframesErrors(); });

describe('onHyperframesError replay', () => {
  it('replays a fresh report to a late subscriber', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    reportForTest('mount', 'lower-third-bild', new Error('boom'));
    const fn = vi.fn();
    const off = onHyperframesError(fn);
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'mount', name: 'lower-third-bild', message: 'boom', fatal: true }));
    off();
  });

  it('does not replay a report older than the replay window', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    reportForTest('mount', 'old-one', new Error('stale'));
    vi.advanceTimersByTime(2000);
    const fn = vi.fn();
    const off = onHyperframesError(fn);
    expect(fn).not.toHaveBeenCalled();
    off();
  });

  it('a throwing listener does not break rendering or other listeners', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = onHyperframesError(() => { throw new Error('listener bug'); });
    const good = vi.fn();
    const off = onHyperframesError(good);
    expect(() => reportForTest('script', 'x', new Error('y'))).not.toThrow();
    expect(good).toHaveBeenCalled();
    bad(); off();
  });
});
