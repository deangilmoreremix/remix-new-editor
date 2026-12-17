// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMediaBrowser } from '@cinegen/components/edit/use-media-browser';
import { openverseToStockItem } from '@cinegen/components/edit/stock-media-popup';
import { normalizeOpenverseResults } from '../../../features/personalization/shared/personalization/openverseMedia';
import images from '../../../features/personalization/shared/personalization/__tests__/fixtures/openverse-images-commercial.real.json';

vi.mock('../../../lib/editor/ai/timelineMuapi.js', () => ({ runTimelineMuapi: vi.fn() }));

const timeline = { id: 't', tracks: [{ id: 'v1', name: 'V1', kind: 'video', locked: false, color: '#fff', muted: false, solo: false, visible: true, volume: 1 }], clips: [], duration: 0 } as never;

beforeEach(() => {
  (window as unknown as { electronAPI: unknown }).electronAPI = { media: { persistGeneratedAsset: vi.fn().mockResolvedValue({ path: 'https://storage.test/a.jpg', downloaded: true }), queueProcessing: vi.fn().mockResolvedValue(undefined) } };
});

describe('Openverse provenance on the timeline path', () => {
  it('saves the typed provenance (with an import time) in the asset metadata', async () => {
    const [o] = normalizeOpenverseResults('images', images);
    const dispatch = vi.fn();
    const { result } = renderHook(() => useMediaBrowser({ timeline, currentTime: 0, projectId: 'p', dispatch }));
    await act(async () => { await result.current.handleAddStock(openverseToStockItem(o), 'images'); });
    const asset = dispatch.mock.calls.map((c) => c[0]).find((a) => a.type === 'ADD_ASSET').asset;
    const p = asset.metadata.provenance;
    expect(p).toMatchObject({ assetId: o.id, creator: o.credit, license: expect.any(String) });
    expect(p.provider).toMatch(/^openverse:/);
    expect(Date.parse(p.importedAt)).not.toBeNaN();
    // A duplicated asset spreads its metadata, so provenance travels with it.
    expect({ ...asset, id: 'copy' }.metadata.provenance).toEqual(p);
  });
});
