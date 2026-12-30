import { describe, it, expect } from 'vitest';
import { normalizeMusic, normalizeSfx, normalizeDuck, musicClips, sfxTracks, speechRanges, speechFromSilences, speechForDucking, audioTracks, newSfx, MAX_SFX, DUCK_NEW } from '../../../../lib/outreach/audio/audioMix.js';
import { editProject, normalizeEdit, isPersonal, blankEdit, voiceoversAfterFinish, deferredMix, hasRenderableEdits } from '../../../../lib/outreach/editTools.js';
import { timelineToComposition } from '../../../../lib/editor/remotion/timelineToComposition.js';
import { valueAt } from '../../../../lib/editor/remotion/keyframes.js';

const src = 'https://cdn.test/a.mp3';
const duckOn = { on: true, amount: 0.3 };

describe('music, effects and ducking as data (unit)', () => {
  it('keeps old music exactly as it was (no position, fades, loop or ducking added)', () => {
    const m = normalizeMusic({ src, name: 'Old', volume: 0.2, duration: 30 });
    expect(m).toMatchObject({ at: 0, trimIn: 0, fadeIn: 0, fadeOut: 0, loop: false, muted: false, volume: 0.2 });
    const clips = musicClips(m, { seconds: 20, ranges: [], duck: normalizeDuck(null) });
    expect(clips).toEqual([{ id: 'music', type: 'audio', src, start: 0, end: 20, volume: 0.2 }].map((c) => ({ ...c, trimIn: undefined })));
  });
  it('trims, positions, fades and ends the music with the file or the video, whichever is first', () => {
    const [c] = musicClips({ src, duration: 12, at: 2, trimIn: 3, fadeIn: 1, fadeOut: 2, volume: 0.4 }, { seconds: 30, duck: DUCK_NEW });
    expect(c).toMatchObject({ start: 2, end: 11, trimIn: 3, fadeIn: 1, fadeOut: 2, volume: 0.4 });
    expect(musicClips({ src, duration: 60 }, { seconds: 20, duck: DUCK_NEW })[0].end).toBe(20);
    expect(musicClips({ src, muted: true }, { seconds: 20, duck: DUCK_NEW })).toEqual([]);
    expect(musicClips({ src, at: 25 }, { seconds: 20, duck: DUCK_NEW })).toEqual([]);
  });
  it('loops a short track to the end of the video: end to end, fades only at the two outer ends, no gaps', () => {
    const clips = musicClips({ src, duration: 4, loop: true, fadeIn: 0.5, fadeOut: 1, volume: 0.3 }, { seconds: 10, duck: DUCK_NEW });
    expect(clips.map((c) => [c.start, c.end])).toEqual([[0, 4], [4, 8], [8, 10]]);
    expect(clips.map((c) => c.fadeIn ?? 0)).toEqual([0.5, 0, 0]);
    expect(clips.map((c) => c.fadeOut ?? 0)).toEqual([0, 0, 1]);
    expect(new Set(clips.map((c) => c.id)).size).toBe(3);
    // a loop does not repeat what was trimmed off
    expect(musicClips({ src, duration: 5, trimIn: 1, loop: true }, { seconds: 9, duck: DUCK_NEW }).map((c) => [c.start, c.end, c.trimIn])).toEqual([[0, 4, 1], [4, 8, 1], [8, 9, 1]]);
  });
  it('ducks: the music is at full level away from speech and at the set level inside it, with ramps', () => {
    const ranges = [[4, 6]];
    const [c] = musicClips({ src, duration: 30, volume: 0.5 }, { seconds: 10, ranges, duck: duckOn });
    const kf = c.keyframes.volume;
    expect(valueAt(kf, 1, 1)).toBe(1);
    expect(valueAt(kf, 5, 1)).toBeCloseTo(0.3, 5);
    expect(valueAt(kf, 9, 1)).toBe(1);
    expect(valueAt(kf, 3.85, 1)).toBeLessThan(1); expect(valueAt(kf, 3.85, 1)).toBeGreaterThan(0.3);
    // no speech or ducking off: no curve at all
    expect(musicClips({ src, duration: 30 }, { seconds: 10, ranges: [], duck: duckOn })[0].keyframes).toBeUndefined();
    expect(musicClips({ src, duration: 30 }, { seconds: 10, ranges, duck: { on: false, amount: 0.3 } })[0].keyframes).toBeUndefined();
  });
  it('ducking in the second repeat of a loop uses that repeat\'s own time', () => {
    const clips = musicClips({ src, duration: 4, loop: true }, { seconds: 8, ranges: [[5, 6]], duck: duckOn });
    expect(clips[0].keyframes).toBeUndefined();
    expect(valueAt(clips[1].keyframes.volume, 1.5, 1)).toBeCloseTo(0.3, 5); // 5.5 s on the video = 1.5 s into the repeat
  });
  it('finds speech: lines and voiceovers merged, clipped to the video; or whatever is not silent', () => {
    expect(speechRanges({ speech: [{ startMs: 1000, endMs: 2000 }, { startMs: 2020, endMs: 3000 }, { startMs: 9000, endMs: 12000 }], voiceovers: [{ at: 5, duration: 1 }, { at: 7, duration: 0 }], seconds: 10 }))
      .toEqual([[1, 3], [5, 6], [7, 10]]);
    expect(speechFromSilences([{ start: 0, end: 1 }, { start: 4, end: 5 }], 8)).toEqual([{ startMs: 950, endMs: 4050 }, { startMs: 4950, endMs: 8000 }]);
    expect(speechFromSilences([], 3)).toEqual([{ startMs: 0, endMs: 3000 }]);
  });
  it('speechForDucking uses the lines, else the pauses, and lets a failure through', async () => {
    const lines = [{ startMs: 0, endMs: 500 }];
    expect(await speechForDucking({ lines, wantDuck: true, detect: () => { throw new Error('no'); } })).toBe(lines);
    expect(await speechForDucking({ lines: [], wantDuck: false, detect: () => { throw new Error('no'); } })).toEqual([]);
    expect(await speechForDucking({ lines: [], wantDuck: true, duration: 4, detect: async () => [{ start: 1, end: 2 }] })).toHaveLength(2);
    await expect(speechForDucking({ lines: [], wantDuck: true, duration: 4, detect: async () => { throw new Error('decode'); } })).rejects.toThrow('decode');
  });
  it('places sound effects at their times with level and fades, and drops muted ones and ones after the end', () => {
    const t = sfxTracks([
      { id: 'a', src, at: 2, duration: 1.5, volume: 0.6, fadeOut: 0.5 }, { id: 'b', src, at: 4, muted: true }, { id: 'c', src, at: 99 }, { id: 'd', src, at: 8 },
    ], 10);
    expect(t).toHaveLength(1);
    expect(t[0].items).toEqual([
      { id: 'a', type: 'audio', src, start: 2, end: 3.5, volume: 0.6, fadeOut: 0.5 },
      { id: 'd', type: 'audio', src, start: 8, end: 10, volume: 0.8 },
    ]);
    expect(sfxTracks([], 10)).toEqual([]);
  });
  it('limits and cleans effects', () => {
    expect(normalizeSfx(Array.from({ length: 40 }, (_, i) => ({ src, at: i })))).toHaveLength(MAX_SFX);
    expect(normalizeSfx([{ src: 'http://x/a.mp3' }, { src: 'javascript:1' }, null])).toEqual([]);
    expect(newSfx({ src, at: 3 })).toMatchObject({ src, at: 3, volume: 0.8 });
  });
});

describe('the audio recipe in the edit (unit)', () => {
  const main = { src: 'https://cdn.test/rec.mp4', duration: 20, width: 1280, height: 720 };
  const withAudio = (audio, extra = {}) => ({ ...normalizeEdit(blankEdit()), ...extra, audio: { ...normalizeEdit(blankEdit()).audio, ...audio } });
  const tracksOf = (edit, opts = {}) => editProject({ main, edit, ...opts }).project.tracks;

  it('a new recipe ducks by default; one saved before ducking existed keeps its music as it was', () => {
    expect(blankEdit().audio.duck).toEqual({ on: true, amount: 0.35 });
    expect(normalizeEdit({ audio: { music: { src, volume: 0.15 } } }).audio.duck.on).toBe(false);
    expect(normalizeEdit({}).audio.duck.on).toBe(true);
    expect(normalizeEdit({ audio: { music: { src }, duck: { on: true, amount: 0.2 } } }).audio.duck).toEqual({ on: true, amount: 0.2 });
  });
  it('a recipe with only the defaults keeps the audio of a blank edit, so the quick cuts-only path (OutreachStudio onlyCuts) still applies', () => {
    const b = blankEdit();
    expect(JSON.stringify(normalizeEdit({}).audio)).toBe(JSON.stringify(b.audio));
    expect(JSON.stringify(normalizeEdit(b).audio)).toBe(JSON.stringify(b.audio));
    expect(JSON.stringify(normalizeEdit({ audio: { sfx: [{ src }] } }).audio)).not.toBe(JSON.stringify(b.audio));
  });
  it('music and effects are tracks of the editor project, music ducks where the recording speaks', () => {
    const edit = withAudio({ music: { src, duration: 60, volume: 0.4, license: { kind: 'generated' } }, sfx: [{ id: 's1', src, at: 5, duration: 1 }] });
    const speech = [{ startMs: 8000, endMs: 12000 }];
    const tracks = tracksOf(edit, { speech });
    expect(tracks.map((t) => t.name)).toEqual(['Video', 'Music', 'Sound effects']);
    const music = tracks.find((t) => t.name === 'Music').items[0];
    expect(valueAt(music.keyframes.volume, 10, 1)).toBeCloseTo(0.35, 5);
    expect(valueAt(music.keyframes.volume, 2, 1)).toBe(1);
    expect(tracks.find((t) => t.name === 'Sound effects').items[0]).toMatchObject({ start: 5, end: 6 });
  });
  it('speech comes from the caption lines when no separate speech is given, mapped through cuts', () => {
    const edit = withAudio({ music: { src, duration: 60 } }, { cuts: [[0, 5]] });
    const lines = [{ startMs: 6000, endMs: 8000, text: 'hi' }];
    const music = tracksOf(edit, { lines }).find((t) => t.name === 'Music').items[0];
    expect(valueAt(music.keyframes.volume, 2, 1)).toBeCloseTo(0.35, 5); // 7 s in the recording = 2 s after the cut
  });
  it('the timeline renderer receives the fades, trim, ducking curve and every loop repeat', () => {
    const edit = withAudio({ music: { src, duration: 4, loop: true, fadeIn: 0.5, fadeOut: 1, volume: 0.3 }, sfx: [{ id: 's', src, at: 1, duration: 0.5, fadeOut: 0.2 }] });
    const model = timelineToComposition(editProject({ main, edit, speech: [{ startMs: 1000, endMs: 3000 }] }).project, { quality: '720p', aspect: '16:9', fps: 30 });
    const audio = model.audio;
    expect(audio.filter((a) => a.src === src && a.volume === 0.3)).toHaveLength(5);
    expect(audio[0]).toMatchObject({ kind: 'audio', fadeIn: 0.5 });
    expect(audio[0].keyframes.volume.some((k) => k.v < 1)).toBe(true);
    expect(audio.find((a) => a.id === 's')).toMatchObject({ from: 30, fadeOut: 0.2 });
  });
  it('effects are mixed after the finishing pass when it rearranges the video, like voiceovers; music stays in the render', () => {
    const edit = withAudio({ music: { src, duration: 60 }, sfx: [{ id: 's', src, at: 5, duration: 1, volume: 0.7 }] }, { finish: { segments: [[0, 2], [4, 6]] } });
    expect(voiceoversAfterFinish(edit)).toBe(true);
    expect(voiceoversAfterFinish({ ...edit, finish: {} })).toBe(false);
    const names = tracksOf(edit, { voiceovers: false }).map((t) => t.name);
    expect(names).toContain('Music'); expect(names).not.toContain('Sound effects');
    expect(deferredMix(edit)).toEqual([{ src, name: 'Sound effect', at: 5, volume: 0.7, duration: 1, trimIn: 0, playFor: 1, fadeIn: 0, fadeOut: 0 }]); // review fix: trim and fades are carried too
  });
  it('is saved with the draft and comes back the same: music, licence, effects and ducking', () => {
    const lic = { kind: 'cc', code: 'by', version: '4.0', label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', title: 'T', creator: 'C', attributionRequired: true, attribution: 'T by C' };
    const edit = withAudio({ music: { src, name: 'T', volume: 0.3, duration: 30, at: 1, trimIn: 2, fadeIn: 1, fadeOut: 2, loop: true, license: lic }, sfx: [{ id: 's', src, at: 3, license: lic }], duck: { on: true, amount: 0.25 } });
    const back = normalizeEdit(JSON.parse(JSON.stringify(edit)));
    expect(back.audio).toEqual(normalizeEdit(edit).audio);
    expect(normalizeEdit(back).audio).toEqual(back.audio); // saving and opening again changes nothing
    expect(back.audio.music.license).toMatchObject({ creator: 'C', label: 'CC BY 4.0', modification: 'Trimmed, faded, looped, mixed with other audio' });
    expect(hasRenderableEdits({ ...blankEdit(), audio: { sfx: [{ src }] } }, main)).toBe(true);
  });
  it('audioTracks gives nothing for no audio', () => {
    expect(audioTracks(normalizeEdit(blankEdit()), { seconds: 10 })).toEqual([]);
  });
});
