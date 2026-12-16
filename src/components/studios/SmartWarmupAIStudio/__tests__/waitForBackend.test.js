import { describe, expect, it, vi } from 'vitest';
import { hasHostSession, waitForBackend } from '../SmartWarmupAIStudio.js';

const ok = (body = '') => ({ ok: true, text: async () => body });
const down = (status = 404) => ({ ok: false, status, text: async () => '' });
const liveConfig = ok('window.__WARMBLY_ENV__ = { DEMO: "0", HOST_SESSION: "1" };');
const noSleep = () => Promise.resolve();
const SIGNED_IN = { signedIn: true };

describe('waitForBackend', () => {
  it('does nothing on the demo build (no live config)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(down());
    const onWaiting = vi.fn();
    await expect(waitForBackend({ onWaiting, fetchImpl, sleep: noSleep, ...SIGNED_IN })).resolves.toBe(false);
    expect(onWaiting).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1); // only the config probe, never the backend
  });

  it('tells a demo build apart from a probe that failed', async () => {
    const onDemoBuild = vi.fn();
    await waitForBackend({ onDemoBuild, fetchImpl: vi.fn().mockResolvedValue(down()), sleep: noSleep, ...SIGNED_IN });
    expect(onDemoBuild).toHaveBeenCalledTimes(1);
    const unreached = vi.fn();
    await waitForBackend({ onDemoBuild: unreached, fetchImpl: vi.fn().mockRejectedValue(new Error('offline')), sleep: noSleep, ...SIGNED_IN });
    // A server error on the config is a failed probe too, so the caller can try again, not a demo build.
    await waitForBackend({ onDemoBuild: unreached, fetchImpl: vi.fn().mockResolvedValue(down(503)), sleep: noSleep, ...SIGNED_IN });
    // No SmartVideo session: live-config.js serves the demo, so there is nothing to probe, but that is not a demo build either.
    await expect(waitForBackend({ onDemoBuild: unreached, fetchImpl: vi.fn().mockResolvedValue(down()), sleep: noSleep, signedIn: false })).resolves.toBe(false);
    expect(unreached).not.toHaveBeenCalled();
  });

  it('treats the shipped live config (demo without a session or with ?swai_demo=1) as live', async () => {
    const { readFileSync } = await import('node:fs');
    const shipped = readFileSync(`${process.cwd()}/apps/smartwarmupai-brand/live-config.js`, 'utf8');
    const fetchImpl = vi.fn().mockResolvedValueOnce(ok(shipped)).mockResolvedValueOnce(ok());
    const onWaiting = vi.fn();
    await expect(waitForBackend({ onWaiting, fetchImpl, sleep: noSleep, ...SIGNED_IN })).resolves.toBe(true);
    expect(onWaiting).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the config keeps demo on', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok('window.__WARMBLY_ENV__ = { DEMO: "1" };'));
    const onWaiting = vi.fn();
    await waitForBackend({ onWaiting, fetchImpl, sleep: noSleep, ...SIGNED_IN });
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it('says it is starting, then waits until the backend answers', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(liveConfig)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(down())
      .mockResolvedValueOnce(ok());
    const onWaiting = vi.fn();
    const sleep = vi.fn(noSleep);
    await expect(waitForBackend({ onWaiting, fetchImpl, sleep, ...SIGNED_IN })).resolves.toBe(true);
    expect(onWaiting).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[1][0]).toBe('/smartwarmupai-api/health');
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('gives up after the limit and says so (false)', async () => {
    const fetchImpl = vi.fn().mockImplementation(async (url) => (String(url).endsWith('config.js') ? liveConfig : down()));
    await expect(waitForBackend({ signedIn: true, fetchImpl, maxMs: 30, stepMs: 10, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) })).resolves.toBe(false);
  });

  it('does not let a request that never answers outlive the limit', async () => {
    // Like a hung proxy: only an abort ends it.
    const hang = (url, { signal } = {}) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const fetchImpl = vi.fn().mockImplementation((url, opts) => (String(url).endsWith('config.js') ? Promise.resolve(liveConfig) : hang(url, opts)));
    const started = Date.now();
    await waitForBackend({ signedIn: true, fetchImpl, maxMs: 60, stepMs: 10, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('does not let a stalled config probe keep the dashboard from loading', async () => {
    // A fetch that never answers and ignores abort, like a stuck connection.
    const fetchImpl = vi.fn().mockReturnValue(new Promise(() => {}));
    const started = Date.now();
    await waitForBackend({ signedIn: true, fetchImpl, maxMs: 40, sleep: noSleep });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not let a config body that never finishes keep the dashboard from loading', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, text: () => new Promise(() => {}) });
    const onWaiting = vi.fn();
    const started = Date.now();
    await waitForBackend({ signedIn: true, onWaiting, fetchImpl, maxMs: 40, sleep: noSleep });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it('bounds a health request that ignores its abort signal', async () => {
    const fetchImpl = vi.fn().mockImplementation((url) => (String(url).endsWith('config.js') ? Promise.resolve(liveConfig) : new Promise(() => {})));
    const started = Date.now();
    await waitForBackend({ signedIn: true, fetchImpl, maxMs: 60, stepMs: 10, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('never waits for a visitor without a SmartVideo session: the dashboard runs on demo data', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(liveConfig);
    const onWaiting = vi.fn();
    await expect(waitForBackend({ onWaiting, fetchImpl, signedIn: false, sleep: noSleep })).resolves.toBe(false);
    expect(onWaiting).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('hasHostSession', () => {
  it('is true only for a signed-in Clerk cookie', () => {
    expect(hasHostSession('')).toBe(false);
    expect(hasHostSession('a=1; __client_uat=0')).toBe(false);
    expect(hasHostSession('__client_uat_Ab12=0; __client_uat=0')).toBe(false);
    expect(hasHostSession('__client_uat=1733000000')).toBe(true);
    expect(hasHostSession('x=1; __client_uat_Ab12=1733000000; __client_uat=0')).toBe(true);
    expect(hasHostSession('not__client_uat=1733000000')).toBe(false);
  });
});
