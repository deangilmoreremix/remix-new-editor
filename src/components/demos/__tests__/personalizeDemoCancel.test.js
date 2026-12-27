// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const open = vi.hoisted(() => vi.fn());
vi.mock('../../../features/personalization/mount.jsx', () => ({ openDemoPersonalization: open }));

const { personalizeDemoAsset } = await import('../personalizeDemo.js');
const asset = { slug: 'demo-1', title: 'Demo', videoSrc: '/v.mp4', posterSrc: '/p.webp', duration: 10, aspectRatio: '16:9' };

describe('personalizeDemoAsset cancellation', () => {
  beforeEach(() => open.mockClear());

  it('opens the modal and says so', async () => {
    expect(await personalizeDemoAsset(asset, { source: 'other', isCancelled: () => false })).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('does not open the modal when the caller was cancelled while it loaded', async () => {
    let cancelled = false;
    const pending = personalizeDemoAsset(asset, { source: 'other', isCancelled: () => cancelled });
    cancelled = true;
    expect(await pending).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});
