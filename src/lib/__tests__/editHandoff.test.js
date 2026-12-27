// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EDIT_GROUPS, openVideoInEditor, takeEditVideo } from '../editHandoff.js';

const item = { url: 'https://cdn.example.com/a.mp4', prompt: 'First clip' };

describe('editHandoff', () => {
  // The shared test setup stubs sessionStorage with no-ops; the hand-off needs a real store.
  beforeEach(() => {
    const store = new Map();
    vi.stubGlobal('sessionStorage', {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    });
  });

  it('hands the video to the chosen editor once', () => {
    const navigate = vi.fn();
    openVideoInEditor('lipsync', item, navigate);
    expect(navigate).toHaveBeenCalledWith('lipsync');
    expect(takeEditVideo('video')).toBeNull();
    expect(takeEditVideo('lipsync')).toMatchObject({ url: item.url, name: 'First clip' });
    expect(takeEditVideo('lipsync')).toBeNull();
  });

  it('uses the Workbench hand-off for the Workbench', () => {
    const navigate = vi.fn();
    openVideoInEditor('workbench', item, navigate);
    expect(navigate).toHaveBeenCalledWith('workbench');
    expect(sessionStorage.getItem('smartvid_workbench_handoff')).toContain(item.url);
  });

  it('offers the six editors', () => {
    expect(EDIT_GROUPS.flatMap((g) => g.editors.map((e) => e.id))).toEqual(['timeline', 'workbench', 'smartchat', 'video', 'lipsync', 'videotools']);
  });
});
