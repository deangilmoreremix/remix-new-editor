import { describe, it, expect, vi } from 'vitest';
import { FINISH, normalizeFinish, finishWanted, audioWanted, finishFilters } from '../finishFilters.js';
import { needsFinish, finishVideo, cleanVideoSound } from '../mediaTools.js';
import { encodeWavBuffer } from '../voiceSample.js';

const vid = () => ({ type: 'video/mp4', arrayBuffer: async () => new ArrayBuffer(4) });
function fakeFf(calls) {
  return {
    on() {},
    terminate() {},
    files: {},
    writeFile: vi.fn(async (n, b) => { calls.push(['write', n, b.length]); }),
    readFile: vi.fn(async (n) => (n === 'sound.wav' ? new Uint8Array(encodeWavBuffer(Float32Array.from([0.1, -0.1, 0.2]), 48000)) : new Uint8Array([1, 2, 3]))),
    exec: vi.fn(async (args) => { calls.push(['exec', args]); return 0; }),
  };
}

describe('noise model setting in the finishing recipe', () => {
  it('is off by default and clamped', () => {
    expect(FINISH.rnnoise).toBe(0);
    expect(finishWanted(FINISH)).toBe(false);
    expect(normalizeFinish({ rnnoise: 5 }).rnnoise).toBe(1);
    expect(normalizeFinish({ rnnoise: -1 }).rnnoise).toBe(0);
    expect(normalizeFinish({ rnnoise: 'x' }).rnnoise).toBe(0);
    expect(normalizeFinish({ rnnoise: 0.456 }).rnnoise).toBe(0.46);
  });
  it('asks for a finishing pass when on, and adds no FFmpeg filter itself (the model is not an FFmpeg filter)', () => {
    expect(audioWanted({ rnnoise: 0.5 })).toBe(true);
    expect(needsFinish({ finish: { rnnoise: 0.5 } })).toBe(true);
    expect(finishFilters({ rnnoise: 0.5 })).toEqual({ af: [], vf: [] });
  });
});

describe('cleaning a video\'s sound inside FFmpeg', () => {
  it('extracts mono 48 kHz sound, cleans it, and puts it back without re-encoding the picture', async () => {
    const calls = []; const ff = fakeFf(calls);
    const cleanSamples = vi.fn(async (s) => s.map((v) => v * 0.1));
    const name = await cleanVideoSound(ff, 'in.mp4', 0.7, { deps: { cleanSamples } });
    expect(name).toBe('denoised.mkv');
    expect(cleanSamples).toHaveBeenCalledWith(expect.any(Float32Array), { amount: 0.7 });
    const execs = calls.filter((c) => c[0] === 'exec').map((c) => c[1]);
    expect(execs[0]).toEqual(expect.arrayContaining(['-ac', '1', '-ar', '48000']));
    expect(execs[1]).toEqual(expect.arrayContaining(['-c:v', 'copy']));
  });

  it('finishVideo runs it first and finishes from the cleaned file', async () => {
    const calls = []; const ff = fakeFf(calls);
    const cleanSamples = vi.fn(async (s) => s);
    const out = await finishVideo(vid(), { finish: { rnnoise: 0.8 }, deps: { ffmpeg: ff, cleanSamples } });
    expect(out.type).toBe('video/mp4');
    const execs = calls.filter((c) => c[0] === 'exec').map((c) => c[1]);
    expect(execs.length).toBe(3);
    expect(execs[2][execs[2].indexOf('-i') + 1]).toBe('denoised.mkv');
    // the cleaned sound is PCM inside Matroska: it must be re-encoded for the MP4, never copied
    expect(execs[2].join(' ')).toMatch(/-c:a aac/);
  });

  it('skips noise removal, says so, and still finishes when the model cannot run', async () => {
    const calls = []; const ff = fakeFf(calls); const onNotice = vi.fn();
    const cleanSamples = vi.fn(async () => { throw new Error('This browser cannot run the noise remover.'); });
    const out = await finishVideo(vid(), { finish: { rnnoise: 0.8, voice: true }, onNotice, deps: { ffmpeg: ff, cleanSamples } });
    expect(out.size).toBeGreaterThan(0);
    expect(onNotice).toHaveBeenCalledWith(expect.stringMatching(/skipped.*cannot run/));
    const last = calls.filter((c) => c[0] === 'exec').pop()[1];
    expect(last[last.indexOf('-i') + 1]).toBe('in.mp4'); // the original, untouched
    expect(last.join(' ')).toMatch(/highpass/);
  });

  it('does nothing for a video with no sound', async () => {
    const calls = []; const ff = fakeFf(calls); const cleanSamples = vi.fn();
    await finishVideo(vid(), { finish: { rnnoise: 0.8 }, hasAudio: false, deps: { ffmpeg: ff, cleanSamples } });
    expect(cleanSamples).not.toHaveBeenCalled();
  });
});
