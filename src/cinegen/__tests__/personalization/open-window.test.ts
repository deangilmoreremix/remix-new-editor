// [remix] The new editor shares overlays with the Personalize window through the same bridge as the classic editor.
import { describe, it, expect } from 'vitest';
import { overlaysFromLayers, initialLayers, isBridged, firstVideoUrl } from '@cinegen/lib/personalization/open-window';
import { normalizeOverlays } from '@cinegen/lib/overlays/overlays';

const settings = { fps: 30, durationInFrames: 300, width: 1920, height: 1080 };
const layers = [
  { id: 'l1', kind: 'logo', x: 0.8, y: 0.15, scale: 0.2, startFrame: 0, visible: true, opacity: 1 },
  { id: 'l2', kind: 'headline', x: 0.5, y: 0.8, scale: 0.08, startFrame: 30, endFrame: 150, visible: true, opacity: 1 },
  { id: 'l3', kind: 'design', designId: 'animated-headline', x: 0.5, y: 0.5, scale: 0.6, startFrame: 0, visible: true, opacity: 1, text: 'Hot water today' },
  { id: 'l4', kind: 'endCard', x: 0.5, y: 0.5, scale: 1, startFrame: 240, visible: true, opacity: 1 },
];

describe('overlaysFromLayers', () => {
  it('turns bridgeable layers into tagged overlays that run to the video end when the layer ran to the preview end', () => {
    const made = overlaysFromLayers(layers, settings, 42);
    expect(made.map((o) => o.type)).toEqual(['overlay-personalized-image', 'overlay-text', 'overlay-design']);
    expect(made.every(isBridged)).toBe(true);
    expect(made[0]).toMatchObject({ start: 0, end: 42 });
    expect(made[1]).toMatchObject({ start: 1, end: 5 });
    expect((made[0].addon as { src: string }).src).toBe('{{logoUrl}}');
    expect((made[2].addon as { designId: string }).designId).toBe('animated-headline');
  });
  it('keeps the design overlays when the project is loaded (normalizeOverlays)', () => {
    const made = overlaysFromLayers(layers, settings, 42);
    expect(normalizeOverlays(made)).toHaveLength(3);
  });
  it('reopens the window on the saved layers with the overlay edits applied, and hides a deleted overlay\'s layer', () => {
    const made = overlaysFromLayers(layers, settings, 42);
    const moved = made.map((o) => (o.name === 'Headline' ? { ...o, start: 2 } : o)).filter((o) => o.name !== 'Logo');
    const back = initialLayers(moved, { layers, settings }) as Array<{ id: string; startFrame?: number; visible?: boolean }>;
    expect(back.find((l) => l.id === 'l2')?.startFrame).toBe(60);
    expect(back.find((l) => l.id === 'l1')?.visible).toBe(false);
    expect(initialLayers(made, null)).toBeUndefined();
  });
});

describe('firstVideoUrl', () => {
  const tl = { id: 't', name: 'T', duration: 10, transitions: [], markers: [], tracks: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }], clips: [{ id: 'c1', trackId: 'v1', assetId: 'x', startTime: 0 }, { id: 'c2', trackId: 'a1', assetId: 'y', startTime: 0 }] } as never;
  it('returns the first base video the window can load, else empty', () => {
    expect(firstVideoUrl(tl, [{ id: 'x', type: 'video', url: 'blob:abc' } as never])).toBe('blob:abc');
    expect(firstVideoUrl(tl, [{ id: 'x', type: 'video', url: '/Users/me/a.mp4' } as never])).toBe('');
    expect(firstVideoUrl(undefined, [])).toBe('');
  });
});

import { applyLayers, applyRecommended, loadSaved } from '@cinegen/lib/personalization/open-window';

describe('applyLayers / applyRecommended', () => {
  it('replaces the bridged overlays in one step, and remembers the layers', () => {
    localStorage.clear();
    const made = overlaysFromLayers(layers, settings, 42);
    const other = { id: 'mine', type: 'overlay-text', name: 'Mine', start: 0, end: 3 };
    const calls: Array<{ type: string; overlays?: unknown[] }> = [];
    applyLayers({ getState: () => ({ assets: [], overlays: [...made, other as never] }), dispatch: (a) => calls.push(a as never), projectId: 'p1' }, layers, settings);
    expect(calls).toHaveLength(1);
    expect(calls[0].type).toBe('REPLACE_BRIDGED_OVERLAYS');
    expect(calls[0].overlays).toHaveLength(3);
    expect(loadSaved('p1')?.layers).toHaveLength(4);
  });
  it('explains itself when there is nothing to move', async () => {
    localStorage.clear();
    const ctx = { getState: () => ({ assets: [], overlays: [] }), dispatch: () => {}, projectId: 'p2' };
    expect(await applyRecommended(ctx, null)).toMatch(/contact/);
    expect(await applyRecommended(ctx, { id: 'a' })).toMatch(/Personalize window/);
  });
});

import { workspaceReducer, createInitialWorkspaceState } from '@cinegen/lib/mcp/workspace-state';

describe('REPLACE_BRIDGED_OVERLAYS', () => {
  it('swaps only the window\'s overlays and keeps the user\'s own', () => {
    const mine = { id: 'mine', type: 'overlay-text', name: 'Mine', start: 0, end: 3 };
    const old = overlaysFromLayers(layers, settings, 42);
    const start = { ...createInitialWorkspaceState(), overlays: [mine, ...old] } as never;
    const fresh = overlaysFromLayers(layers.slice(0, 2), settings, 42);
    const next = workspaceReducer(start, { type: 'REPLACE_BRIDGED_OVERLAYS', overlays: fresh });
    expect(next.overlays.map((o) => o.id)).toEqual(['mine', ...fresh.map((o) => o.id)]);
  });
});
