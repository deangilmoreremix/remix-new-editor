// staleVersion: a tab from before a deploy shows one "SmartVid was updated. Reload" banner instead of dead buttons.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { isStaleChunkError, showReloadBanner, mountStaleVersionGuard, loadWithRetry } from '../staleVersion.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('staleVersion', () => {
  it('recognises missing code-file errors from Chrome, Firefox and Safari', () => {
    expect(isStaleChunkError(new TypeError('Failed to fetch dynamically imported module: https://smartvid.app/assets/pickerModal-BX-cFTiQ.js'))).toBe(true);
    expect(isStaleChunkError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isStaleChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new Error('Network down'))).toBe(false);
    expect(isStaleChunkError(undefined)).toBe(false);
  });

  it('shows one banner whose button reloads', () => {
    const reload = vi.fn();
    const a = showReloadBanner({ reload });
    const b = showReloadBanner({ reload });
    expect(a).toBe(b);
    expect(document.querySelectorAll('[data-stale-version]').length).toBe(1);
    expect(a.textContent).toContain('SmartVid was updated');
    a.querySelector('button').click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows the banner for a stale-import rejection and ignores other rejections', () => {
    const guard = mountStaleVersionGuard({ win: window });
    const fire = (reason) => { const e = new Event('unhandledrejection'); e.reason = reason; window.dispatchEvent(e); };
    fire(new Error('Something else'));
    expect(document.querySelector('[data-stale-version]')).toBeNull();
    fire(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'));
    expect(document.querySelector('[data-stale-version]')).not.toBeNull();
    guard.stop();
  });

  it('shows the banner for a missing file or CSS in Vite\'s preload event, not for a module that throws', () => {
    const guard = mountStaleVersionGuard({ win: window });
    const fire = (payload) => { const e = new Event('vite:preloadError'); e.payload = payload; window.dispatchEvent(e); };
    fire(new TypeError('Cannot read properties of undefined (reading "x")'));   // evaluation error: a bug, not a deploy
    expect(document.querySelector('[data-stale-version]')).toBeNull();
    fire(new Error('Unable to preload CSS for /assets/old.css'));
    expect(document.querySelector('[data-stale-version]')).not.toBeNull();
    document.body.innerHTML = '';
    fire(new TypeError('Failed to fetch dynamically imported module: /assets/old.js'));
    expect(document.querySelector('[data-stale-version]')).not.toBeNull();
    guard.stop();
  });

  describe('loadWithRetry', () => {
    const chunkErr = () => new TypeError('Failed to fetch dynamically imported module: https://smartvid.app/assets/x.js');
    const wait = vi.fn(() => Promise.resolve());

    it('retries once after a missing code file and returns the second result', async () => {
      const load = vi.fn().mockRejectedValueOnce(chunkErr()).mockResolvedValueOnce('page');
      await expect(loadWithRetry(load, { wait })).resolves.toBe('page');
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('gives up after one retry and rethrows the same error', async () => {
      const err = chunkErr();
      const load = vi.fn().mockRejectedValue(err);
      await expect(loadWithRetry(load, { wait })).rejects.toBe(err);
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('does not retry an ordinary error', async () => {
      const err = new Error('boom');
      const load = vi.fn().mockRejectedValue(err);
      await expect(loadWithRetry(load, { wait })).rejects.toBe(err);
      expect(load).toHaveBeenCalledTimes(1);
    });
  });
});
