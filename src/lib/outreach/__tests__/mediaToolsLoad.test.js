// @vitest-environment jsdom
// The FFmpeg core download: a failed load terminates the worker, the blob addresses are always revoked, and Stop during the download
// stops before anything runs (VO-06).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ instances: [], loadImpl: null, urls: [] }));
vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: class {
    constructor() { this.terminate = vi.fn(); this.exec = vi.fn(async () => 0); this.writeFile = vi.fn(async () => {}); this.readFile = vi.fn(async () => new Uint8Array([1])); this.on = vi.fn(); h.instances.push(this); }
    load(...a) { return h.loadImpl(...a); }
  },
}));
vi.mock('@ffmpeg/util', () => ({ toBlobURL: async (u) => { const b = `blob:test/${h.urls.length}`; h.urls.push(b); return b; } }));
const { finishVideo } = await import('../mediaTools.js');

beforeEach(() => { h.instances.length = 0; h.urls.length = 0; h.loadImpl = async () => {}; globalThis.URL.revokeObjectURL = vi.fn(); });
const blob = () => Object.assign(new Blob(['v'], { type: 'video/mp4' }), { arrayBuffer: async () => new ArrayBuffer(1) }); // jsdom's Blob has no arrayBuffer()

describe('loading the FFmpeg core', () => {
  it('a failed load terminates the worker, says what to do, and still revokes the blob addresses', async () => {
    h.loadImpl = async () => { throw new Error('network down'); };
    await expect(finishVideo(blob(), { louder: true })).rejects.toThrow(/could not be loaded/);
    expect(h.instances[0].terminate).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it('revokes the core blob addresses after a good load', async () => {
    await finishVideo(blob(), { louder: true });
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(h.instances[0].exec).toHaveBeenCalled();
  });
  it('Stop pressed while the core downloads: nothing runs afterwards and the worker is terminated', async () => {
    const ac = new AbortController();
    h.loadImpl = async () => { ac.abort(); };
    await expect(finishVideo(blob(), { louder: true, signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(h.instances[0].exec).not.toHaveBeenCalled();
    expect(h.instances[0].terminate).toHaveBeenCalled();
  });
  it('Stop before anything starts does not even create the worker', async () => {
    const ac = new AbortController(); ac.abort();
    await expect(finishVideo(blob(), { louder: true, signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(h.instances).toHaveLength(0);
  });
});
