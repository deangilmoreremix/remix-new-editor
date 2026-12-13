// [remix] Export notifications: the real export state machine (adapters/web-api.ts) reports progress / done / failed.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const events: Array<Record<string, unknown>> = [];
vi.mock('../../lib/notifications/index.js', () => ({ notify: (e: Record<string, unknown>) => { events.push(e); return { id: 'x' }; } }));

let failFor = '';
let progressSteps: number[] = [0.25, 0.75];
vi.mock('../../lib/editor/remotion/exportClient.js', () => ({
  exportModel: vi.fn(async (model: { layers: unknown[] }, opts: { onProgress?: (p: number) => void }) => {
    for (const p of progressSteps) opts.onProgress?.(p);
    if (failFor && JSON.stringify(model.layers).includes(failFor)) throw new Error('encoder stopped');
    if (failFor === '*') throw new Error('encoder stopped');
    return new Blob(['x'.repeat(1000)], { type: 'video/mp4' });
  }),
  downloadBlob: vi.fn(),
}));
vi.mock('../../lib/contactStore.js', () => ({
  listProfiles: () => [
    { id: 'c-ann', name: 'Ann Lee', variables: { firstName: 'Ann' }, contact: { firstName: 'Ann', lastName: 'Lee' } },
    { id: 'c-raj', name: 'Raj Patel', variables: { firstName: 'Raj' }, contact: { firstName: 'Raj', lastName: 'Patel' } },
  ],
}));
vi.mock('../../lib/editor/remotion/TimelineComposition.jsx', () => ({ TimelineComposition: () => null }));
vi.mock('../../lib/supabase.js', () => ({ uploadFileToStorage: vi.fn(), getSupabaseUrl: () => '', getSupabaseAnonKey: () => '' }));

// @ts-expect-error plain JS
import '../../lib/editor/addons/overlayAddons.js';
// @ts-expect-error plain JS
import { createAddonClip } from '../../lib/editor/addons/registry.js';
import { installElectronShim } from '../adapters/electron-shim';
import { registerWebApi } from '../adapters/web-api';
import { exportNotifier } from '../lib/export/export-notify';

type Api = { export: { start: (p: unknown) => Promise<{ id: string }>; poll: (id: string) => Promise<Record<string, unknown>> } };
const api = () => (window as unknown as { electronAPI: Api }).electronAPI;
const text = createAddonClip('overlay-text', { startSec: 0, timelineSeconds: 3 }) as Record<string, unknown>;
text.addon = { ...(text.addon as object), text: 'Hello {{firstName}}' };
const base = {
  preset: 'draft', fps: 30, totalDuration: 3, title: 'Spring promo', projectId: 'proj-1', qa: false,
  clips: [{ id: 'c1', inputPath: 'https://x.test/a.mp4', startTime: 0, duration: 3, trimStart: 0, speed: 1, volume: 1, type: 'video' }],
  overlays: [{ ...text, id: 'ov1', type: 'overlay-text', start: 0, end: 3 }],
};
async function run(extra: Record<string, unknown> = {}) {
  const { id } = await api().export.start({ ...base, ...extra });
  let job: Record<string, unknown> = {};
  await vi.waitFor(async () => { job = await api().export.poll(id); expect(['complete', 'failed']).toContain(job.status); }, { timeout: 5000 });
  return { job, id };
}
beforeEach(() => { (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:test'; events.length = 0; failFor = ''; progressSteps = [0.25, 0.75]; installElectronShim(); registerWebApi(); });

describe('timeline export notifications', () => {
  it('a finished export reports progress, then one "Export ready" that links to the project (never to the blob)', async () => {
    const { id } = await run();
    const prog = events.filter((e) => e.type === 'studio.export.progress'); const done = events.filter((e) => e.type === 'studio.export.completed');
    expect(prog.map((e) => e.progress)).toEqual([0.25, 0.75]);
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ title: 'Export ready', category: 'video_production', url: '/timeline?project=proj-1&storage=db', route: '/timeline', awayOnly: true, dedupe: `cinegen.export:${id}`, progress: 1, message: 'Your export finished and was downloaded.' });
    expect(JSON.stringify(events)).not.toContain('blob:');
  });
  it('a failed export is recorded once as high priority and closes the progress toast', async () => {
    failFor = '*';
    const { id } = await run();
    const failed = events.filter((e) => e.type === 'studio.export.failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ title: 'Export failed', priority: 'high', message: 'The export did not finish.', replaces: `cinegen.export:${id}`, dedupe: `cinegen.export:${id}:failed` });
    expect(events.some((e) => e.type === 'studio.export.completed')).toBe(false);
  });
  it('a batch with a failed contact says so; the other videos still count', async () => {
    failFor = 'Hello Raj';
    const { job } = await run({ contactIds: ['c-ann', 'c-raj'] });
    expect(job).toMatchObject({ status: 'complete', done: 1, total: 2 });
    const done = events.find((e) => e.type === 'studio.export.completed');
    expect(done).toMatchObject({ title: 'Export finished with errors', priority: 'high', message: '1 of 2 videos were made and downloaded; 1 failed.' });
  });
  it('a clean batch reports all videos', async () => {
    await run({ contactIds: ['c-ann', 'c-raj'] });
    expect(events.find((e) => e.type === 'studio.export.completed')).toMatchObject({ title: 'Export ready', priority: 'normal', message: '2 of 2 videos were made and downloaded.' });
  });
  it('a notification problem never breaks the export', async () => {
    events.length = 0;
    const throwing = exportNotifier('j', { notify: () => { throw new Error('boom'); } });
    expect(() => { throwing.progress(10); throwing.complete({}); throwing.fail(new Error('x')); }).not.toThrow();
    const { job } = await run(); expect(job.status).toBe('complete');
  });
});

describe('exportNotifier', () => {
  it('links to the project when known and to the editor when not; clips long error text; HyperFrames failures are recorded silently', () => {
    const sent: Array<Record<string, unknown>> = []; const n = (e: Record<string, unknown>) => { sent.push(e); };
    exportNotifier('a', { notify: n }).complete({}); exportNotifier('b', { projectId: 'p q', notify: n }).complete({});
    exportNotifier('c', { notify: n }).fail(new Error('x'.repeat(400)), { silent: true });
    expect(sent[0].url).toBe('/timeline'); expect(sent[1].url).toBe('/timeline?project=p%20q&storage=db');
    expect((sent[2].message as string).length).toBeLessThanOrEqual(140); expect(sent[2].silent).toBe(true);
  });
  it('a failure without a notification message never shows the error text; one that carries it uses it', () => {
    const sent: Array<Record<string, unknown>> = [];
    exportNotifier('a', { notify: (e) => { sent.push(e); } }).fail(Object.assign(new Error('Ann Smith Dental: render crashed'), { notifyMessage: 'No video could be made.' }));
    expect(sent[0].message).toBe('No video could be made.');
  });
  it('error text, even with a website address in it, is not forwarded', () => {
    const sent: Array<Record<string, unknown>> = [];
    exportNotifier('a', { notify: (e) => { sent.push(e); } }).fail(new Error('Could not fetch prospect.py/about'));
    expect(sent[0].message).toBe('The export did not finish.');
  });
  it('a failure before any job exists (showHere) is shown even on the timeline; others stay away-only', () => {
    const sent: Array<Record<string, unknown>> = []; const x = exportNotifier('s', { notify: (e) => { sent.push(e); } });
    x.fail(new Error('a'), { showHere: true }); x.fail(new Error('b'));
    expect(sent.map((e) => e.awayOnly)).toEqual([false, true]);
  });
  it('running progress never claims 100 percent (only the final event does) and tolerates odd values', () => {
    const sent: Array<Record<string, unknown>> = []; const x = exportNotifier('a', { notify: (e) => { sent.push(e); } });
    x.progress(100); x.progress(-5); x.progress(NaN); x.progress(50, 'Video 1 of 2 · Ann');
    expect(sent.map((e) => e.progress)).toEqual([0.99, 0, 0, 0.5]); expect(sent[3].message).toBe('Video 1 of 2 · Ann');
  });
});
