import { describe, it, expect } from 'vitest';
import { FINISH, normalizeFinish, finishFilters, finishWanted, audioWanted, pictureWanted } from '../finishFilters.js';
import { finishArgs, needsFinish } from '../mediaTools.js';
import { blankEdit, normalizeEdit, hasRenderableEdits } from '../editTools.js';

describe('finishFilters', () => {
  it('does nothing by default', () => {
    expect(finishWanted(FINISH)).toBe(false);
    expect(finishWanted(undefined)).toBe(false);
    expect(finishFilters(FINISH, { duration: 10 })).toEqual({ af: [], vf: [] });
  });
  it('cleans odd saved values', () => {
    const f = normalizeFinish({ fadeIn: 99, fadeOut: -3, sharpen: 4, shadows: 'x', mute: [[5, 4], [1, 2], ['a', 3], [3, 3.05], [9, 12]], noise: 1 });
    expect(f.fadeIn).toBe(10); expect(f.fadeOut).toBe(0); expect(f.sharpen).toBe(1); expect(f.shadows).toBe(0);
    expect(f.mute).toEqual([[1, 2], [9, 12]]); // backwards, non-numeric and under-0.1 s sections are dropped
    expect(f.noise).toBe(true);
    expect(normalizeFinish({ mute: Array.from({ length: 40 }, (_, i) => [i, i + 1]) }).mute).toHaveLength(12);
  });
  it('builds sound filters in a sensible order, mutes by time, and fades out from the end', () => {
    const { af } = finishFilters({ voice: true, noise: true, compress: true, mute: [[2, 4]], fadeIn: 1, fadeOut: 2 }, { duration: 10 });
    expect(af[0]).toBe('highpass=f=80');
    expect(af.findIndex((x) => x.startsWith('afftdn'))).toBeLessThan(af.findIndex((x) => x.startsWith('acompressor')));
    expect(af).toContain("volume=enable='between(t,2,4)':volume=0");
    expect(af).toContain('afade=t=in:st=0:d=1');
    expect(af[af.length - 1]).toBe('afade=t=out:st=8:d=2');
  });
  it('skips a fade out when the length is unknown, and caps it at the video length', () => {
    expect(finishFilters({ fadeOut: 2 }, { duration: 0 }).af).toEqual([]);
    expect(finishFilters({ fadeOut: 8 }, { duration: 3 }).af).toEqual(['afade=t=out:st=0:d=3']);
  });
  it('builds picture filters', () => {
    const { vf } = finishFilters({ steady: true, smooth: true, autoLight: true, shadows: 1, highlights: -1, sharpen: 1 });
    expect(vf[0]).toBe('deshake');
    expect(vf).toContain('hqdn3d=3:2:4:3');
    expect(vf.some((x) => x.startsWith('normalize='))).toBe(true);
    expect(vf).toContain("curves=all='0/0 0.25/0.37 0.75/0.63 1/1'");
    expect(vf[vf.length - 1]).toBe('unsharp=5:5:1.5:5:5:0');
    expect(audioWanted({ steady: true })).toBe(false);
    expect(pictureWanted({ steady: true })).toBe(true);
  });
});

describe('finishing in the FFmpeg arguments and the edit', () => {
  it('leaves the old arguments exactly as they were when nothing is asked for', () => {
    expect(finishArgs({ louder: true })).toEqual(['-i', 'in.mp4', '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'out.mp4']);
    expect(needsFinish({})).toBe(false);
    expect(needsFinish({ finish: FINISH })).toBe(false);
  });
  it('sound-only finishing keeps the picture as is; loudness runs last', () => {
    const a = finishArgs({ louder: true, finish: { noise: true, fadeIn: 1 }, duration: 8 });
    expect(a).toContain('copy');
    expect(a[a.indexOf('-af') + 1]).toBe('afftdn=nr=14:nf=-40:tn=1,afade=t=in:st=0:d=1,loudnorm=I=-16:TP=-1.5:LRA=11');
  });
  it('a picture filter forces a re-encode even with no quality preset', () => {
    const a = finishArgs({ finish: { sharpen: 0.5 } });
    expect(a).toEqual(expect.arrayContaining(['-vf', 'unsharp=5:5:0.85:5:5:0', '-c:v', 'libx264', '-crf', '23', '-c:a', 'aac']));
    expect(needsFinish({ finish: { sharpen: 0.5 } })).toBe(true);
  });
  it('the edit carries it, cleans it, and counts as something to render', () => {
    const e = blankEdit();
    expect(e.finish).toEqual(FINISH);
    const main = { src: 'a.mp4', duration: 10 };
    expect(hasRenderableEdits(e, main)).toBe(false);
    const n = normalizeEdit({ ...e, finish: { fadeIn: 2, mute: [[1, 2]] } });
    expect(n.finish.fadeIn).toBe(2);
    expect(hasRenderableEdits(n, main)).toBe(true);
    expect(normalizeEdit({ ...e, finish: 'junk' }).finish).toEqual(normalizeFinish({}));
  });
});

describe('speed, bass and treble', () => {
  it('keeps speed inside 0.5 to 2 and treats 1 as no change', () => {
    expect(normalizeFinish({ speed: 9 }).speed).toBe(2);
    expect(normalizeFinish({ speed: 0.1 }).speed).toBe(0.5);
    expect(normalizeFinish({ speed: 'x' }).speed).toBe(1);
    expect(finishWanted({ speed: 1 })).toBe(false);
    expect(finishWanted({ speed: 1.5 })).toBe(true);
    expect(audioWanted({ speed: 1.5 }) && pictureWanted({ speed: 1.5 })).toBe(true);
  });

  it('speeds the sound and the picture together, and runs speed first', () => {
    const { af, vf } = finishFilters({ speed: 1.5, fadeOut: 2, mute: [[1, 2]] }, { duration: 30 });
    expect(af[0]).toBe('atempo=1.5');
    expect(vf[0]).toBe('setpts=PTS/1.5');
    // the finished video is 30 / 1.5 = 20 s long, so a 2 s fade starts at 18 s
    expect(af.some((x) => x === 'afade=t=out:st=18:d=2')).toBe(true);
    expect(af.indexOf("volume=enable='between(t,1,2)':volume=0")).toBeGreaterThan(0);
  });

  it('adds bass and treble as shelf filters scaled to about 8 dB', () => {
    const { af } = finishFilters({ bass: 0.5, treble: -1 });
    expect(af).toContain('bass=g=4:f=120');
    expect(af).toContain('treble=g=-8:f=5000');
    expect(finishFilters({ bass: 0, treble: 0 }).af).toEqual([]);
  });

  it('puts the speed change into the FFmpeg arguments', () => {
    const args = finishArgs({ finish: { speed: 2 }, duration: 10 }).join(' ');
    expect(args).toContain('atempo=2');
    expect(args).toContain('setpts=PTS/2');
    expect(args).toContain('libx264');
  });
});
