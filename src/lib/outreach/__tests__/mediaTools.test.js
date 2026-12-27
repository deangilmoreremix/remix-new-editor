// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { cropBox, sharpenPixels, finishArgs, needsFinish, finishVideo, barsFromPcm, voiceoverMixArgs, voiceoversToMix } from '../mediaTools.js';
import { editProject, blankEdit } from '../editTools.js';
import { rmsWindows } from '../../editor/ml/audio.js';

describe('Video Outreach media tools', () => {
  it('crops the middle of a picture', () => {
    expect(cropBox(1600, 900, 'square')).toEqual({ x: 350, y: 0, w: 900, h: 900 });
    expect(cropBox(900, 1600, '16:9')).toEqual({ x: 0, y: 547, w: 900, h: 506 });
    expect(cropBox(10, 10, 'none')).toEqual({ x: 0, y: 0, w: 10, h: 10 });
  });

  it('sharpens edges and leaves flat areas and transparency alone', () => {
    const w = 3; const h = 3;
    const data = new Uint8ClampedArray(w * h * 4).fill(100);
    data[4 * 4] = 150; // centre pixel brighter (red)
    const img = sharpenPixels({ width: w, height: h, data }, 1);
    expect(img.data[4 * 4]).toBeGreaterThan(150);
    expect(img.data[4 * 4 + 1]).toBe(100);
    expect(img.data[4 * 4 + 3]).toBe(100);
  });

  it('FFmpeg: loudness and size presets', () => {
    expect(needsFinish({})).toBe(false);
    expect(needsFinish({ louder: true })).toBe(true);
    expect(finishArgs({ louder: true })).toEqual(['-i', 'in.mp4', '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'out.mp4']);
    expect(finishArgs({ crf: 30 })).toEqual(expect.arrayContaining(['-c:v', 'libx264', '-crf', '30', '-c:a', 'aac']));
  });

  it('runs the finishing pass on FFmpeg and hands back an MP4', async () => {
    const files = {};
    const ffmpeg = { on: vi.fn(), writeFile: vi.fn(async (n, d) => { files[n] = d; }), exec: vi.fn(async () => 0), readFile: vi.fn(async () => new Uint8Array([1, 2, 3])), terminate: vi.fn() };
    const out = await finishVideo(new Blob(['v'], { type: 'video/webm' }), { quality: 'standard', louder: true, deps: { ffmpeg } });
    expect(Object.keys(files)).toEqual(['in.webm']);
    // WebM is re-encoded to H.264 even at the standard size.
    expect(ffmpeg.exec.mock.calls[0][0]).toEqual(expect.arrayContaining(['-i', 'in.webm', '-crf', '23']));
    expect(out.type).toBe('video/mp4');
    const same = new Blob(['v'], { type: 'video/mp4' });
    expect(await finishVideo(same, { deps: { ffmpeg } })).toBe(same);
    ffmpeg.exec.mockResolvedValueOnce(1);
    await expect(finishVideo(same, { quality: 'small', deps: { ffmpeg } })).rejects.toThrow(/FFmpeg/);
  });

  it('waveform bars are scaled to the loudest part', () => {
    const pcm = new Float32Array(800);
    pcm.fill(0.5, 400);
    const bars = barsFromPcm(pcm, 100, 4, rmsWindows);
    expect(bars).toEqual([0, 0, 1, 1]);
  });
});

// ---- VO-06 repairs: voiceovers are mixed AFTER the finishing pass; FFmpeg abort branches ------------------------------------------

describe('voiceovers after the finishing pass', () => {
  const fakeFfmpeg = (over = {}) => {
    const files = {}; const calls = [];
    const ff = { on: vi.fn(), writeFile: vi.fn(async (n, d) => { files[n] = d; }), exec: vi.fn(async (a) => { calls.push(a); return 0; }), readFile: vi.fn(async () => new Uint8Array([1, 2, 3])), terminate: vi.fn(), ...over };
    return { ff, files, calls };
  };
  const FIN = { segments: [[5, 8], [0, 4]] }; // reordered parts
  it('builds a mix that delays each voiceover to its time and keeps the picture', () => {
    const a = voiceoverMixArgs({ voiceovers: [{ at: 1.5, volume: 0.5 }, { at: 4, volume: 1 }], hasAudio: true });
    expect(a.slice(0, 6)).toEqual(['-i', 'out.mp4', '-i', 'vo0.audio', '-i', 'vo1.audio']);
    const graph = a[a.indexOf('-filter_complex') + 1];
    expect(graph).toContain('[1:a]adelay=1500|1500,volume=0.5[v0]');
    expect(graph).toContain('[2:a]adelay=4000|4000,volume=1[v1]');
    expect(graph).toContain('[0:a][v0][v1]amix=inputs=3:duration=first');
    expect(a).toEqual(expect.arrayContaining(['-c:v', 'copy', '-shortest']));
  });
  it('a video with no sound of its own gets the voiceover as its only sound', () => {
    const graph = (a) => a[a.indexOf('-filter_complex') + 1];
    const a = voiceoverMixArgs({ voiceovers: [{ at: 0, volume: 1 }], hasAudio: false });
    expect(graph(a)).toContain('[v0]amix=inputs=1:duration=longest');
    expect(graph(a)).not.toContain('[0:a]');
  });
  it('drops a voiceover that would start after the finished video ends', () => {
    expect(voiceoversToMix([{ src: 'a', at: 1 }, { src: 'b', at: 9.99 }, { src: '', at: 0 }], 10)).toEqual([{ src: 'a', at: 1 }]);
    expect(voiceoversToMix([{ src: 'a', at: 99 }], 0)).toHaveLength(1); // length unknown: keep
  });
  it('is run on the FINISHED file (a second FFmpeg run after the arrangement), not before it', async () => {
    const { ff, files, calls } = fakeFfmpeg();
    const fetchBytes = vi.fn(async () => new Uint8Array([9]));
    const out = await finishVideo(new Blob(['v'], { type: 'video/mp4' }), { finish: FIN, duration: 10, hasAudio: true, voiceovers: [{ src: 'https://x/v.wav', at: 2, volume: 1 }], deps: { ffmpeg: ff, fetchBytes } });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('-filter_complex'); expect(calls[0].join(' ')).toMatch(/concat/); // the arrangement first
    expect(calls[0]).not.toContain('vo0.audio');
    expect(calls[1]).toEqual(expect.arrayContaining(['-i', 'out.mp4', '-i', 'vo0.audio']));
    expect(files['vo0.audio']).toEqual(new Uint8Array([9]));
    expect(ff.readFile).toHaveBeenCalledWith('mixed.mp4');
    expect(out.type).toBe('video/mp4');
  });
  it('a recording with no sound keeps -an in the arrangement and still gets the voiceover afterwards', async () => {
    const { ff, calls } = fakeFfmpeg();
    await finishVideo(new Blob(['v'], { type: 'video/mp4' }), { finish: FIN, duration: 10, hasAudio: false, voiceovers: [{ src: 'https://x/v.wav', at: 0, volume: 1 }], deps: { ffmpeg: ff, fetchBytes: async () => new Uint8Array([1]) } });
    expect(calls[0]).toContain('-an');
    expect(calls[1][calls[1].indexOf('-filter_complex') + 1]).toContain('amix=inputs=1');
  });
  it('a voiceover that cannot be read is skipped with a notice and the finished video is still returned', async () => {
    const { ff, calls } = fakeFfmpeg(); const notes = [];
    await finishVideo(new Blob(['v'], { type: 'video/mp4' }), { finish: FIN, duration: 10, voiceovers: [{ src: 'https://x/v.wav', at: 1 }], onNotice: (m) => notes.push(m), deps: { ffmpeg: ff, fetchBytes: async () => { throw new Error('HTTP 404'); } } });
    expect(calls).toHaveLength(1); expect(notes[0]).toMatch(/voiceover could not be added/);
    expect(ff.readFile).toHaveBeenCalledWith('out.mp4');
  });
  it('without a reorder or freeze the voiceover stays in the rendered mix (unchanged behaviour)', () => {
    const e = { ...blankEdit(), audio: { ...blankEdit().audio, voiceovers: [{ id: 'a', src: 'https://x/v.wav', at: 1, duration: 2, volume: 1 }] } };
    const main = { src: 'https://x/m.mp4', duration: 10, hasAudio: true };
    expect(editProject({ main, edit: e }).project.tracks.some((t) => t.id === 'track-voiceover')).toBe(true);
    expect(editProject({ main, edit: e, voiceovers: false }).project.tracks.some((t) => t.id === 'track-voiceover')).toBe(false);
  });
});

describe('FFmpeg abort branches', () => {
  it('Stop while FFmpeg is running is a cancel (AbortError), not "the finishing step failed", and the worker is terminated', async () => {
    const ac = new AbortController();
    const ff = { on: vi.fn(), writeFile: vi.fn(async () => {}), exec: vi.fn(() => new Promise((_, rej) => { ac.signal.addEventListener('abort', () => rej(new Error('called FFmpeg.terminate()'))); })), readFile: vi.fn(), terminate: vi.fn() };
    const p = finishVideo(new Blob(['v'], { type: 'video/mp4' }), { louder: true, signal: ac.signal, deps: { ffmpeg: ff } });
    await new Promise((r) => setTimeout(r, 5)); ac.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(ff.terminate).toHaveBeenCalled();
  });
  it('a genuine failure without Stop keeps its own message', async () => {
    const ff = { on: vi.fn(), writeFile: vi.fn(async () => {}), exec: vi.fn(async () => 1), readFile: vi.fn(), terminate: vi.fn() };
    await expect(finishVideo(new Blob(['v'], { type: 'video/mp4' }), { louder: true, deps: { ffmpeg: ff } })).rejects.toThrow(/finishing step/);
  });
  it('Stop before the voiceover mix starts stops there', async () => {
    const ac = new AbortController();
    const ff = { on: vi.fn(), writeFile: vi.fn(async () => {}), exec: vi.fn(async () => { ac.abort(); return 0; }), readFile: vi.fn(), terminate: vi.fn() };
    await expect(finishVideo(new Blob(['v'], { type: 'video/mp4' }), { finish: { segments: [[1, 3]] }, duration: 6, voiceovers: [{ src: 'https://x/a', at: 0 }], signal: ac.signal, deps: { ffmpeg: ff, fetchBytes: async () => new Uint8Array([1]) } })).rejects.toMatchObject({ name: 'AbortError' });
    expect(ff.exec).toHaveBeenCalledTimes(1);
  });
});
