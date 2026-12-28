import { describe, it, expect } from 'vitest';
import { FINISH, normalizeFinish, finishFilters, finishWanted, audioWanted, pictureWanted, arrangement, arrangementGraph, finishedDuration, finishSegments, stepTime, frameReadout, cleanFps } from '../finishFilters.js';
import { finishArgs, needsFinish } from '../mediaTools.js';
import { blankEdit, normalizeEdit, hasRenderableEdits, toOutputTime } from '../editTools.js';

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

describe('split, reorder and freeze frame', () => {
  it('has safe defaults, so old drafts keep working', () => {
    expect(FINISH.segments).toEqual([]); expect(FINISH.freeze).toBe(null);
    const old = normalizeFinish({ noise: true, speed: 1.5 });
    expect(old.segments).toEqual([]); expect(old.freeze).toBe(null);
    expect(finishWanted({})).toBe(false);
    expect(finishArgs({ louder: true })).toEqual(['-i', 'in.mp4', '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'out.mp4']);
  });
  it('cleans parts (keeps their order, drops tiny and bad ones, at most 12) and the freeze (hold 0.5 to 5)', () => {
    const f = normalizeFinish({ segments: [[3, 6], [0, 3], [1, 1.05], ['a', 2], [5, 4], 'x'], freeze: { at: 2, hold: 99 } });
    expect(f.segments).toEqual([[3, 6], [0, 3]]);
    expect(f.freeze).toEqual({ at: 2, hold: 5 });
    expect(normalizeFinish({ freeze: { at: 1, hold: 0.1 } }).freeze.hold).toBe(0.5);
    expect(normalizeFinish({ freeze: { at: 1, hold: 'x' } }).freeze.hold).toBe(1);
    expect(normalizeFinish({ freeze: { at: -1, hold: 2 } }).freeze).toBe(null);
    expect(normalizeFinish({ freeze: { hold: 2 } }).freeze).toBe(null);
    expect(normalizeFinish({ freeze: 'junk', segments: 'junk' })).toMatchObject({ freeze: null, segments: [] });
    expect(normalizeFinish({ segments: Array.from({ length: 30 }, (_, i) => [i, i + 1]) }).segments).toHaveLength(12);
  });
  it('is wanted for sound and picture, and carried by the edit', () => {
    expect(finishWanted({ segments: [[0, 2], [2, 4]] })).toBe(true);
    expect(audioWanted({ freeze: { at: 1, hold: 1 } }) && pictureWanted({ freeze: { at: 1, hold: 1 } })).toBe(true);
    const n = normalizeEdit({ ...blankEdit(), finish: { segments: [[2, 4], [0, 2]] } });
    expect(n.finish.segments).toEqual([[2, 4], [0, 2]]);
    expect(hasRenderableEdits(n, { src: 'a.mp4', duration: 4 })).toBe(true);
  });
  it('works out the pieces: parts in order, with the freeze put inside the part that holds it', () => {
    expect(arrangement({}, 6)).toEqual([]);
    expect(arrangement({ segments: [[3, 6], [0, 3]] }, 6)).toEqual([{ kind: 'clip', from: 3, to: 6 }, { kind: 'clip', from: 0, to: 3 }]);
    expect(arrangement({ freeze: { at: 2, hold: 1.5 } }, 6)).toEqual([{ kind: 'clip', from: 0, to: 2 }, { kind: 'freeze', at: 2, hold: 1.5, atEnd: false }, { kind: 'clip', from: 2, to: 6 }]);
    // the freeze follows its part when the parts are reordered; one in a deleted part is ignored
    const re = arrangement({ segments: [[3, 6], [0, 3]], freeze: { at: 1, hold: 1 } }, 6);
    expect(re.map((p) => p.kind)).toEqual(['clip', 'clip', 'freeze', 'clip']);
    expect(arrangement({ segments: [[0, 2], [4, 6]], freeze: { at: 3, hold: 1 } }, 6).some((p) => p.kind === 'freeze')).toBe(false);
    expect(arrangement({ segments: [[0, 9]] }, 6)).toEqual([{ kind: 'clip', from: 0, to: 6 }]); // capped at the video
  });
  it('computes the finished length in one place: split and reorder keep it, a freeze adds, a deleted part removes, speed divides', () => {
    expect(finishedDuration({}, 6)).toBe(6);
    expect(finishedDuration({ segments: [[3, 6], [0, 3]] }, 6)).toBe(6);
    expect(finishedDuration({ freeze: { at: 2, hold: 1.5 } }, 6)).toBe(7.5);
    expect(finishedDuration({ segments: [[0, 2], [4, 6]] }, 6)).toBe(4);
    expect(finishedDuration({ segments: [[3, 6], [0, 3]], freeze: { at: 4, hold: 2 }, speed: 2 }, 6)).toBe(4);
    expect(finishedDuration({ speed: 2 }, 6)).toBe(3);
    expect(finishedDuration({ freeze: { at: 1, hold: 1 } }, 0)).toBe(0); // length unknown
  });
  it('puts the fade out and the mute times on the finished timeline', () => {
    const { af } = finishFilters({ segments: [[3, 6], [0, 3]], freeze: { at: 4, hold: 2 }, fadeOut: 1 }, { duration: 6 });
    expect(af).toContain('afade=t=out:st=7:d=1'); // 6 s + 2 s of freeze = 8 s
  });
  it('builds trim / setpts / tpad / concat for the picture and atrim / asetpts / apad / concat for the sound', () => {
    const g = arrangementGraph({ segments: [[3, 6], [0, 3]], freeze: { at: 4, hold: 2 } }, { duration: 6 }).graph;
    expect(g).toContain('[0:v]trim=start=3:end=4,setpts=PTS-STARTPTS[v0]');
    expect(g).toContain('tpad=stop_mode=clone:stop_duration=2');
    expect(g).toContain('trim=start=4,setpts=PTS-STARTPTS,trim=end_frame=1');
    expect(g).toContain('atrim=start=3:end=4,asetpts=PTS-STARTPTS,apad=whole_dur=1,atrim=duration=1[a0]');
    expect(g).toContain('anullsrc=r=48000:cl=stereo,atrim=duration=2');
    expect(g).toMatch(/concat=n=4:v=1:a=1\[vc\]\[ac\]$/);
    expect(arrangementGraph({}, { duration: 6 })).toBe(null);
    expect(arrangementGraph({ segments: [[0, 2], [3, 5]] }, { duration: 6, hasAudio: false }).graph).toMatch(/concat=n=2:v=1:a=0\[vc\]$/);
  });
  it('goes through finishArgs: one filter graph, the other filters after it, loudness last, a re-encode', () => {
    const a = finishArgs({ louder: true, duration: 6, finish: { segments: [[3, 6], [0, 3]], speed: 2, sharpen: 0.5 } });
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain('concat=n=2:v=1:a=1[vc][ac]');
    expect(fc).toContain('[vc]setpts=PTS/2,unsharp=5:5:0.85:5:5:0[vout]');
    expect(fc).toMatch(/\[ac\]atempo=2,loudnorm=I=-16:TP=-1.5:LRA=11\[aout\]$/);
    expect(a).toEqual(expect.arrayContaining(['-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-c:a', 'aac']));
    expect(a).not.toContain('-vf'); expect(a).not.toContain('-af');
    const na = finishArgs({ duration: 6, hasAudio: false, finish: { freeze: { at: 2, hold: 1 } } });
    expect(na).not.toContain('[aout]'); expect(na).toContain('-an');
    expect(needsFinish({ finish: { freeze: { at: 2, hold: 1 } } })).toBe(true);
  });
  it('maps captions through the parts, the freeze and the speed', () => {
    const segs = [{ src: 'source', from: 0, to: 6 }];
    const fin = finishSegments(segs, { segments: [[3, 6], [0, 3]], freeze: { at: 4, hold: 2 } }, 6);
    // finished: 3-4 | freeze 2 s | 4-6 | 0-3
    expect(toOutputTime(3.5, fin, 'source')).toBe(0.5);
    expect(toOutputTime(5, fin, 'source')).toBe(4);   // 1 s clip + 2 s freeze + 1 s into 4-6
    expect(toOutputTime(1, fin, 'source')).toBe(6);   // the first part now plays last (1 + 2 + 2 + 1)
    const fast = finishSegments(segs, { speed: 2 }, 6);
    expect(toOutputTime(4, fast, 'source')).toBe(2);
    expect(finishSegments(segs, {}, 6)).toBe(segs);
  });
  it('steps one frame at the clip rate, or 30 fps, and stays inside the video', () => {
    expect(cleanFps(24)).toBe(24); expect(cleanFps(0)).toBe(30); expect(cleanFps('x')).toBe(30); expect(cleanFps(500)).toBe(30);
    expect(stepTime(1, 1, { fps: 25, duration: 6 })).toBe(1.04);
    expect(stepTime(1, -1, { fps: 25, duration: 6 })).toBe(0.96);
    expect(stepTime(1, 1, {})).toBe(1.033);
    expect(stepTime(0, -1, { fps: 30, duration: 6 })).toBe(0);
    expect(stepTime(5.99, 1, { fps: 30, duration: 6 })).toBe(5.967);
    expect(frameReadout(1.04, 25)).toBe('frame 26 \u00b7 1.04 s');
    expect(frameReadout(1, undefined)).toBe('frame 30 \u00b7 1.00 s');
  });
});
