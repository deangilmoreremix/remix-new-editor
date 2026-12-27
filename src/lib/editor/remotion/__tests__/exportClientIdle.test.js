// @vitest-environment jsdom
// The export runner iframe: reused for back-to-back exports, released after the idle time, never while an export runs, and a cancelled
// export that the runner never answers still ends (VO-06).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { exportModel, releaseExportRunner, exportRunnerState, RUNNER_IDLE_MS, CANCEL_GRACE_MS } from '../exportClient.js';

const frame = () => document.querySelector('iframe[title="Video export"]');
const say = (data) => window.dispatchEvent(new window.MessageEvent('message', { data, source: frame().contentWindow }));
const tick = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); };

describe('export runner lifetime', () => {
  beforeEach(() => { vi.useFakeTimers(); releaseExportRunner(); document.body.innerHTML = ''; });
  afterEach(() => { vi.useRealTimers(); });

  async function startExport(options = {}) {
    const p = exportModel({ tracks: [] }, options);
    p.catch(() => {});
    await tick(); // the model is prepared, the runner frame is added
    const posts = vi.spyOn(frame().contentWindow, 'postMessage'); // before the runner says it is ready: the render is posted right after
    say({ type: 'runner-ready' });
    await tick();
    return { p, posts };
  }

  it('a running export is never interrupted by a release', async () => {
    const { p, posts } = await startExport();
    expect(exportRunnerState()).toEqual({ present: true, active: 1 });
    expect(releaseExportRunner()).toBe(false);
    await tick(RUNNER_IDLE_MS * 3);
    expect(frame()).not.toBeNull();
    const job = posts.mock.calls.find(([m]) => m.type === 'render')[0];
    say({ type: 'done', id: job.id, blob: new Blob(['x']) });
    await p;
  });

  it('a finished export keeps the runner for the idle time, then removes it; a second export in that time reuses it', async () => {
    const first = await startExport();
    const job = first.posts.mock.calls.find(([m]) => m.type === 'render')?.[0];
    expect(job).toBeTruthy();
    say({ type: 'done', id: job.id, blob: new Blob(['x']) });
    await expect(first.p).resolves.toBeInstanceOf(Blob);
    expect(exportRunnerState()).toEqual({ present: true, active: 0 });
    await tick(RUNNER_IDLE_MS - 1000);
    expect(frame()).not.toBeNull(); // still there just before the idle time
    // another export starts: reuse the same frame and cancel the pending release
    const el = frame();
    const posts2 = vi.spyOn(el.contentWindow, 'postMessage');
    const second = exportModel({ tracks: [] }, {});
    await tick();
    expect(frame()).toBe(el);
    await tick(RUNNER_IDLE_MS * 2);
    expect(frame()).toBe(el); // the second export is still running: not released
    say({ type: 'done', id: posts2.mock.calls.filter(([m]) => m.type === 'render').at(-1)[0].id, blob: new Blob(['y']) });
    await second;
  });

  it('is removed once the idle time has passed after the last export', async () => {
    const { p, posts } = await startExport();
    const job = posts.mock.calls.find(([m]) => m.type === 'render')[0];
    say({ type: 'done', id: job.id, blob: new Blob(['x']) });
    await p;
    await tick(RUNNER_IDLE_MS + 10);
    expect(frame()).toBeNull();
    expect(exportRunnerState()).toEqual({ present: false, active: 0 });
  });

  it('a cancelled export that the runner never answers still ends, and the runner then goes idle', async () => {
    const ac = new AbortController();
    const { p, posts } = await startExport({ signal: ac.signal });
    ac.abort();
    expect(posts.mock.calls.some(([m]) => m.type === 'cancel')).toBe(true);
    let settled = null; p.then(() => { settled = 'ok'; }, (e) => { settled = e; });
    await tick(CANCEL_GRACE_MS - 100);
    expect(settled).toBeNull(); // still waiting for the runner's own answer
    await tick(200);
    expect(settled).toMatchObject({ name: 'AbortError' });
    await tick(RUNNER_IDLE_MS + 10);
    expect(frame()).toBeNull();
  });

  it('a cancelled export that the runner does answer ends at once with the runner message', async () => {
    const ac = new AbortController();
    const { p, posts } = await startExport({ signal: ac.signal });
    const job = posts.mock.calls.find(([m]) => m.type === 'render')[0];
    ac.abort();
    say({ type: 'error', id: job.id, message: 'Export cancelled by the user' });
    await expect(p).rejects.toThrow(/cancelled/);
  });
});
