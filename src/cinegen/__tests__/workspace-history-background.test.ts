// [remix] A background asset update (media backfill pruning a stale job) is not an undo step: it must not clear Redo or re-push the undone state.
import { describe, it, expect } from 'vitest';
import { createInitialWorkspaceState } from '@cinegen/lib/mcp/workspace-state';
import { historyReducer, isBackgroundAssetUpdate, type HistoryState } from '@cinegen/components/workspace/workspace-history';

const asset = { id: 'a1', name: 'clip.mp4', type: 'video', url: 'blob:x', duration: 3, createdAt: '2020-01-01T00:00:00Z', metadata: { processingJobs: ['compute_waveform'] } } as never;
const prune = { type: 'UPDATE_ASSET' as const, asset: { id: 'a1', metadata: { processingJobs: [] as string[] } } as never };

describe('background asset updates and history', () => {
  it('classifies only derived-media patches as background', () => {
    expect(isBackgroundAssetUpdate(prune)).toBe(true);
    expect(isBackgroundAssetUpdate({ type: 'UPDATE_ASSET', asset: { id: 'a1', name: 'renamed' } as never })).toBe(false);
    expect(isBackgroundAssetUpdate({ type: 'UPDATE_ASSET', asset: { id: 'a1', metadata: { pendingExtend: true } } as never })).toBe(false);
  });
  it('undo then a backfill update keeps Redo and does not re-push', () => {
    let h: HistoryState = { current: createInitialWorkspaceState(), past: [], future: [], lastPushTime: 0, lastPushType: null };
    h = historyReducer(h, { type: 'ADD_ASSET', asset });
    h = historyReducer(h, { type: 'ADD_ASSET', asset: { ...(asset as object), id: 'a2' } as never });
    h = historyReducer(h, prune); // backfill right after the add: not a step
    expect(h.past).toHaveLength(2);
    h = historyReducer(h, { type: 'UNDO' });
    expect(h.current.assets.map((a) => a.id)).toEqual(['a1']);
    h = historyReducer(h, prune); // backfill runs again on the restored state
    expect(h.future).toHaveLength(1); // Redo still available
    expect(h.past).toHaveLength(1); // and Undo goes one more step back, not in a loop
    h = historyReducer(h, { type: 'REDO' });
    expect(h.current.assets.map((a) => a.id)).toEqual(['a1', 'a2']);
  });
  it('a person renaming an asset is still an undo step', () => {
    let h: HistoryState = { current: createInitialWorkspaceState(), past: [], future: [], lastPushTime: 0, lastPushType: null };
    h = historyReducer(h, { type: 'ADD_ASSET', asset });
    h = historyReducer(h, { type: 'UPDATE_ASSET', asset: { id: 'a1', name: 'renamed' } as never });
    expect(h.past).toHaveLength(2);
  });
});
