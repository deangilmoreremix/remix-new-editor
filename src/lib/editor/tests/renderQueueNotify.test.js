import { describe, it, expect, beforeEach, vi } from 'vitest';

const notify = vi.hoisted(() => vi.fn(() => ({ id: 'x' })));
vi.mock('../../notifications/index.js', () => ({ notify }));

import { enqueueRender, listRenderQueue, clearRenderQueue, processNextJob, setRenderExecutor, stopProcessor, renderQueueEvent } from '../renderQueueStore.js';

const settle = () => new Promise((r) => setTimeout(r, 30));
beforeEach(() => { clearRenderQueue(); stopProcessor(); setRenderExecutor(null); notify.mockClear(); });

describe('render queue notifications', () => {
  it('a finished render reports progress, then one "Render ready" under the job key', async () => {
    setRenderExecutor(async (_job, onProgress) => { onProgress(40); onProgress(90); return { url: 'blob:out', mime: 'video/webm', ext: 'webm' }; });
    const job = enqueueRender({ videoUrl: 'blob:in', title: 'Spring promo' });
    processNextJob(); await settle();
    const calls = notify.mock.calls.map((c) => c[0]);
    expect(calls.filter((e) => e.type === 'studio.render.progress').map((e) => e.progress)).toEqual([0.4, 0.9]);
    const done = calls.filter((e) => e.type === 'studio.render.completed');
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ title: 'Render ready', message: 'Your video render finished.', category: 'video_production', url: '/render', route: '/render', awayOnly: true, progress: 1, dedupe: `render.queue:${job.id}`, resourceId: job.id });
    expect(listRenderQueue()[0].status).toBe('completed');
  });
  it('a failed render is reported as high priority and closes its progress toast', async () => {
    setRenderExecutor(async () => { throw new Error('encoder crashed'); });
    const job = enqueueRender({ videoUrl: 'blob:in', label: 'Promo' });
    processNextJob(); await settle();
    const failed = notify.mock.calls.map((c) => c[0]).find((e) => e.type === 'studio.render.failed');
    expect(failed).toMatchObject({ title: 'Render failed', message: 'Your video render did not finish.', priority: 'high', replaces: `render.queue:${job.id}`, dedupe: `render.queue:${job.id}:failed` });
    expect(notify.mock.calls.some((c) => c[0].type === 'studio.render.completed')).toBe(false);
  });
  it('no renderer available is a real failure and is reported, never a fake success', async () => {
    enqueueRender({ videoUrl: 'blob:in', label: 'No renderer' });
    processNextJob(); await settle();
    expect(notify.mock.calls.map((c) => c[0].type)).toEqual(['studio.render.failed']);
    expect(notify.mock.calls[0][0].message).toBe('Your video render did not finish.');
  });
  it('a renderer that returns no output is a failure, not a completion', async () => {
    setRenderExecutor(async () => ({}));
    enqueueRender({ videoUrl: 'blob:in', label: 'Empty' });
    processNextJob(); await settle();
    const types = notify.mock.calls.map((c) => c[0].type);
    expect(types).toContain('studio.render.failed'); expect(types).not.toContain('studio.render.completed');
  });
  it('a notification problem never breaks the queue', async () => {
    notify.mockImplementation(() => { throw new Error('boom'); });
    setRenderExecutor(async (_j, onProgress) => { onProgress(50); return { url: 'blob:out' }; });
    enqueueRender({ videoUrl: 'blob:in', label: 'Safe' });
    processNextJob(); await settle();
    expect(listRenderQueue()[0].status).toBe('completed');
    expect(renderQueueEvent('completed', { id: 'z' })).toBeNull(); notify.mockImplementation(() => ({ id: 'x' }));
  });
  it('long error text is clipped', () => {
    renderQueueEvent('failed', { id: 'j', title: 'T'.repeat(300) }, 'prospect.py/about ' + 'E'.repeat(500));
    const e = notify.mock.calls[0][0]; expect(e.message).toBe('Your video render did not finish.'); expect(JSON.stringify(e)).not.toMatch(/EEEE|prospect/);
  });
  it('the job title is the prompt: it never reaches any notification', () => {
    for (const kind of ['progress', 'completed', 'failed']) renderQueueEvent(kind, { id: 'p', title: 'Make a spot for Acme Dental', label: 'Acme Dental' }, 'boom');
    for (const [e] of notify.mock.calls) expect(JSON.stringify(e)).not.toMatch(/Acme|spot/i);
  });
});
