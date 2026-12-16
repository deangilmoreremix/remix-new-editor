// @vitest-environment jsdom
// [remix] Publishing a timeline with nothing in it is refused with a plain message, before any upload or database write.
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const ws = vi.hoisted(() => ({ active: 't', other: { id: 'u', duration: 0, tracks: [{ id: 'tv', kind: 'video' }], clips: [] as unknown[] }, none: false, tl: { id: 't', duration: 0, tracks: [{ id: 'tv', kind: 'video' }], clips: [] as unknown[] }, assets: [] as unknown[], overlays: [] as unknown[] }));
const net = vi.hoisted(() => ({
  publishVideo: vi.fn(async (_c: unknown, p: { id: string }) => ({ id: p.id, title: 'T', published: true, view_count: 0 })),
  uploadLocalMedia: vi.fn(async () => {}),
  getClient: vi.fn(async () => ({ who: 'guest' })),
}));
vi.mock('@cinegen/components/workspace/workspace-shell', () => ({
  useWorkspace: () => ({ state: { timelines: ws.none ? [] : [ws.tl, ws.other], activeTimelineId: ws.active, assets: ws.assets, overlays: ws.overlays }, projectId: 'p1' }),
}));
vi.mock('../../lib/guestIdentity.js', () => ({ getGuestOwnerClient: net.getClient, hasGuestIdentity: vi.fn(() => false), claimGuestContent: vi.fn() }));
vi.mock('../../lib/hybrid-supabase.js', () => ({ supabase: {}, uploadFileToStorage: vi.fn() }));
vi.mock('../../lib/supabase.js', () => ({ getSupabaseAccessToken: vi.fn(), getTokenExchangeFailure: vi.fn(), primeSupabaseIdentity: vi.fn() }));
vi.mock('../../lib/editor/publish/publishClient.js', () => ({
  getMyVideo: vi.fn(async () => null),
  uploadLocalMedia: net.uploadLocalMedia,
  preparePublishProject: (built: unknown) => built,
  makeSlug: () => 'newslug1234',
  publishVideo: net.publishVideo,
}));
vi.mock('@cinegen/lib/leads/project-link', () => ({ linkedProjectId: vi.fn(), rowName: vi.fn(), ensureProjectRow: vi.fn(), readInterestMap: vi.fn() }));
vi.mock('@cinegen/lib/leads/thumbnail', () => ({ captureRowThumbnail: vi.fn() }));

import { usePublished } from '../components/leads/use-publish';
import { buildPublishState, publishHasContent } from '@cinegen/lib/leads/publish-state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const clip = { id: 'c1', trackId: 'tv', assetId: 'a1', startTime: 0, trimStart: 0, speed: 1, volume: 1, duration: 3, trimEnd: 0 };
const asset = { id: 'a1', type: 'video', url: 'https://cdn.test/a.mp4' };

beforeEach(() => { ws.active = 't'; ws.none = false; localStorage.clear(); ws.tl.clips = []; ws.assets = []; ws.overlays = []; net.publishVideo.mockClear(); net.uploadLocalMedia.mockClear(); net.getClient.mockReset(); net.getClient.mockImplementation(async () => ({ who: 'guest' })); });
afterEach(() => cleanup());

describe('publishHasContent', () => {
  it('is false for an empty timeline and true once a clip with media, an overlay or a list-builder wall exists', () => {
    const build = () => buildPublishState(ws.tl as never, ws.assets as never, ws.overlays as never, 'T');
    expect(publishHasContent(build())).toBe(false);
    ws.tl.clips = [clip]; // a clip whose media is missing still plays nothing
    expect(publishHasContent(build())).toBe(false);
    ws.assets = [asset];
    expect(publishHasContent(build())).toBe(true);
    ws.tl.clips = []; ws.assets = [];
    ws.overlays = [{ id: 'o1', type: 'cta', start: 0, end: 3, config: {} }];
    expect(publishHasContent(build())).toBe(true);
    ws.overlays = [{ id: 'o2', type: 'list-builder', start: 0, end: 3, config: {} }];
    expect(publishHasContent(build())).toBe(true);
  });
});

describe('Publish video on an empty timeline', () => {
  it('gives the plain message even when the sign-in service is down', async () => {
    net.getClient.mockRejectedValue(new Error('429 too many requests'));
    const { result } = renderHook(() => usePublished());
    await act(async () => { expect(await result.current.publish('Empty')).toBe(false); });
    expect(result.current.error).toBe('Add a clip to the timeline before publishing.');
    expect(net.getClient).not.toHaveBeenCalled();
  });

  it('shows the same plain message when the project has no timeline at all', async () => {
    ws.none = true;
    const { result } = renderHook(() => usePublished());
    await act(async () => { expect(await result.current.publish('None')).toBe(false); });
    expect(result.current.error).toBe('Add a clip to the timeline before publishing.');
    expect(net.uploadLocalMedia).not.toHaveBeenCalled();
    expect(net.publishVideo).not.toHaveBeenCalled();
  });
  it('shows "Add a clip" and writes nothing', async () => {
    const { result } = renderHook(() => usePublished());
    await act(async () => { expect(await result.current.publish('Empty')).toBe(false); });
    expect(result.current.error).toBe('Add a clip to the timeline before publishing.');
    expect(net.uploadLocalMedia).not.toHaveBeenCalled();
    expect(net.publishVideo).not.toHaveBeenCalled();
    expect(result.current.info).toBeNull();
  });

  it('still publishes a timeline that has a clip', async () => {
    ws.tl.clips = [clip]; ws.assets = [asset];
    const { result } = renderHook(() => usePublished());
    await act(async () => { expect(await result.current.publish('Real')).toBe(true); });
    expect(result.current.error).toBe('');
    expect(net.publishVideo).toHaveBeenCalledTimes(1);
    expect(result.current.info).toMatchObject({ published: true });
  });
});

describe('Publish finishing after you switched timelines', () => {
  it('does not show the first timeline\'s link on the second', async () => {
    ws.tl.clips = [clip]; ws.assets = [asset];
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    net.publishVideo.mockImplementationOnce(async (_c: unknown, p: { id: string }) => { await gate; return { id: p.id, title: 'T', published: true, view_count: 0 }; });
    const { result, rerender } = renderHook(() => usePublished());
    let done: Promise<boolean> = Promise.resolve(false);
    await act(async () => { done = result.current.publish('First'); });     // held open at the upload
    ws.active = 'u'; rerender();                                            // the user moves to the other timeline
    await act(async () => { release(); await done; });
    expect(result.current.info).toBeNull();                                 // the other timeline shows nothing published
    ws.active = 't'; rerender();
    expect(JSON.parse(localStorage.getItem('remix.cinegen.published.v1') || '{}')['p1:t']).toBeTruthy();   // the first one is still recorded as published
  });
});
