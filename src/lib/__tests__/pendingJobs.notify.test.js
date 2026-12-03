import { describe, it, expect, beforeEach, vi } from 'vitest';

const notify = vi.hoisted(() => vi.fn());
vi.mock('../notifications/index.js', () => ({ notify }));

import { resumePendingJobs, savePendingJob, getPendingJobs } from '../pendingJobs.js';

beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; notify.mockReset(); });

const job = (over = {}) => ({ requestId: 'req-old', studioType: 'video', historyMeta: {}, maxAttempts: 10, interval: 1000, submittedAt: Date.now() - 3000, ...over });

describe('recovered generations are recorded in the notification center', () => {
  it('a job that finished while the person was away is recorded once, under the same key a live job uses', async () => {
    savePendingJob(job());
    const onResult = vi.fn();
    await resumePendingJobs('video', { poll: vi.fn().mockResolvedValue({ outputs: ['https://cdn/v.mp4'] }), onResult });
    expect(onResult).toHaveBeenCalledTimes(1);                                   // the studio still gets its result
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toMatchObject({ type: 'studio.video.completed', dedupe: 'job:req-old', awayOnly: true, route: '/video' });
  });
  it('a recovered job that failed is now recorded (it used to vanish silently), and is still cleared', async () => {
    savePendingJob(job({ requestId: 'req-bad', studioType: 'image' }));
    await resumePendingJobs('image', { poll: vi.fn().mockRejectedValue(new Error('Generation failed: nsfw')), onResult: vi.fn() });
    expect(notify.mock.calls[0][0]).toMatchObject({ type: 'studio.image.failed', dedupe: 'job:req-bad:failed' });
    expect(getPendingJobs('image')).toHaveLength(0);
  });
  it('a result callback that throws is not reported as a failed generation', async () => {
    savePendingJob(job({ requestId: 'cb' }));
    await resumePendingJobs('video', { poll: vi.fn().mockResolvedValue({ url: 'https://cdn/v.mp4' }), onResult: () => { throw new Error('ui broke'); } });
    expect(notify.mock.calls.some((c) => /failed/.test(c[0].type))).toBe(false);
    expect(getPendingJobs('video')).toHaveLength(0); // and the job is still cleared
  });
  it('a cancelled recovery, an expired job and a studio we do not announce record nothing', async () => {
    savePendingJob(job({ requestId: 'c1' }));
    await resumePendingJobs('video', { poll: vi.fn().mockRejectedValue(new Error('Request cancelled')), onResult: vi.fn() });
    savePendingJob(job({ requestId: 'old', studioType: 'audio', submittedAt: Date.now() - 2 * 3600 * 1000 }));
    await resumePendingJobs('audio', { poll: vi.fn(), onResult: vi.fn() });
    savePendingJob(job({ requestId: 'chat1', studioType: 'chat' }));
    await resumePendingJobs('chat', { poll: vi.fn().mockResolvedValue({ url: 'https://x/y' }), onResult: vi.fn() });
    expect(notify).not.toHaveBeenCalled();
  });
  it('a notification that throws never breaks recovery', async () => {
    notify.mockImplementation(() => { throw new Error('boom'); });
    savePendingJob(job({ requestId: 'ok' }));
    const onResult = vi.fn();
    await expect(resumePendingJobs('video', { poll: vi.fn().mockResolvedValue({ url: 'https://cdn/v.mp4' }), onResult })).resolves.toEqual(['https://cdn/v.mp4']);
    expect(onResult).toHaveBeenCalled(); expect(getPendingJobs('video')).toHaveLength(0);
  });
});
