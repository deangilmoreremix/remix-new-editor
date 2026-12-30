// Regression tests for the review findings on the VO-07 audio library (follow-up to PR 651). Each one failed on the merged code.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { musicClips, sfxTracks, audioTracks, normalizeMusic, createSpeechScan, DUCK_NEW } from '../audioMix.js';
import { editProject, normalizeEdit, blankEdit, deferredMix, voiceoversAfterFinish } from '../../editTools.js';
import { finishedToSource } from '../../finishFilters.js';
import { valueAt } from '../../../editor/remotion/keyframes.js';
import { searchAudio, resetSearchState } from '../audioSearch.js';
import { downloadAudio } from '../audioImport.js';
import { creditsFor } from '../audioLicense.js';
import { voiceoverMixArgs } from '../../mediaTools.js';
import { duckingKeyframes } from '../../../editor/agent/audioGen.js';

const src = 'https://cdn.test/a.mp3';
const main = { src: 'https://cdn.test/rec.mp4', duration: 20, width: 1280, height: 720 };
const withAudio = (audio, extra = {}) => ({ ...normalizeEdit(blankEdit()), ...extra, audio: { ...normalizeEdit(blankEdit()).audio, ...audio } });
const res = (body, { status = 200 } = {}) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
const hit = (o = {}) => ({ id: 'a1', title: 'Calm', url: 'https://cdn.test/a.mp3', creator: 'Ann', license: 'by', license_version: '4.0', source: 'jamendo', category: 'music', duration: 61500, filesize: 900000, filetype: 'mp3', foreign_landing_url: 'https://j.test/a1', mature: false, ...o });

describe('review fix 1: continuous speech through a trimmed recording keeps ducking (unit)', () => {
  it('speech 0-20 s with only 5-15 s kept still ducks the music', () => {
    const edit = withAudio({ music: { src, duration: 60 } }, { trimStart: 5, trimEnd: 15 });
    const music = editProject({ main, edit, speech: [{ startMs: 0, endMs: 20000 }] }).project.tracks.find((t) => t.name === 'Music').items[0];
    expect(music.keyframes?.volume).toBeTruthy();
    expect(valueAt(music.keyframes.volume, 5, 1)).toBeCloseTo(0.35, 5);
  });
  it('speech that straddles a cut is split, not dropped or stretched over the cut', () => {
    const edit = withAudio({ music: { src, duration: 60 } }, { cuts: [[8, 12]] });
    const music = editProject({ main, edit, speech: [{ startMs: 6000, endMs: 14000 }] }).project.tracks.find((t) => t.name === 'Music').items[0];
    expect(valueAt(music.keyframes.volume, 7, 1)).toBeCloseTo(0.35, 5); // 13 s in the recording
    expect(valueAt(music.keyframes.volume, 1, 1)).toBe(1);
  });
});

describe('review fix 2: a repeated search while loading does not join an aborted request (unit)', () => {
  beforeEach(() => resetSearchState());
  it('starts a fresh request when the shared one was aborted by its last caller', async () => {
    let calls = 0;
    const fetchImpl = vi.fn((url, { signal }) => new Promise((resolve, reject) => {
      calls += 1; const n = calls;
      signal.addEventListener('abort', () => reject(Object.assign(new Error('x'), { name: 'AbortError' })), { once: true });
      if (n > 1) setTimeout(() => resolve(res({ results: [hit()], page_count: 1 })), 5);
    }));
    const a = new AbortController();
    const first = searchAudio('openverse', { query: 'piano', signal: a.signal }, { fetchImpl }); first.catch(() => {});
    await Promise.resolve();
    a.abort();
    const out = await searchAudio('openverse', { query: 'piano' }, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(out.items).toHaveLength(1);
  });
});

describe('review fix 3: ducking under deferred voiceovers is placed on the pre-finish timeline (unit)', () => {
  it('maps finished-timeline ranges back through speed and re-ordered parts', () => {
    // two parts kept in reverse order, at 2x: finished 0-2 = source 10-14, finished 2-4 = source 0-4
    const finish = { segments: [[10, 14], [0, 4]], speed: 2 };
    expect(finishedToSource([[0.5, 1.5]], finish, 20)).toEqual([[11, 13]]);
    expect(finishedToSource([[1, 3]], finish, 20)).toEqual([[12, 14], [0, 2]]);
  });
  it('a deferred voiceover at 5-7 s of the finished video ducks the music at 10-14 s before finishing (2x speed)', () => {
    const edit = withAudio({ music: { src, duration: 60 }, voiceovers: [{ id: 'v', src, at: 5, duration: 2, volume: 1 }] }, { finish: { segments: [[0, 20]], speed: 2 } });
    const music = editProject({ main, edit, voiceovers: false }).project.tracks.find((t) => t.name === 'Music').items[0];
    expect(valueAt(music.keyframes.volume, 12, 1)).toBeCloseTo(0.35, 5);
    expect(valueAt(music.keyframes.volume, 6, 1)).toBe(1);
  });
});

describe('review fix 4: a failed silence scan is not remembered as "no speech" (unit)', () => {
  it('does not cache a failure, reports it, and retries next time', async () => {
    const detect = vi.fn().mockRejectedValueOnce(new Error('decode')).mockResolvedValue([{ start: 0, end: 2 }]);
    const scan = createSpeechScan({ detect });
    const failed = await scan.get({ src: 'x', duration: 10, lines: [], wantDuck: true });
    expect(failed).toMatchObject({ failed: true, speech: [] });
    const ok = await scan.get({ src: 'x', duration: 10, lines: [], wantDuck: true });
    expect(ok.failed).toBe(false);
    expect(ok.speech.length).toBeGreaterThan(0);
    expect(detect).toHaveBeenCalledTimes(2);
    await scan.get({ src: 'x', duration: 10, lines: [], wantDuck: true });
    expect(detect).toHaveBeenCalledTimes(2); // a success is kept
  });
  it('one caller aborting does not poison the shared scan for the next caller', async () => {
    let n = 0;
    const detect = vi.fn(async () => { n += 1; return [{ start: 0, end: 1 }]; });
    const scan = createSpeechScan({ detect });
    const ac = new AbortController(); ac.abort();
    const r = await scan.get({ src: 'x', duration: 10, lines: [], wantDuck: true, signal: ac.signal });
    expect(r.aborted).toBe(true);
    const ok = await scan.get({ src: 'x', duration: 10, lines: [], wantDuck: true });
    expect(ok.failed).toBe(false);
  });
});

describe('review fix 5: deferred effects keep their trim and fades (unit)', () => {
  const edit = withAudio({ sfx: [{ id: 's', src, at: 5, duration: 3, trimIn: 1, fadeIn: 0.2, fadeOut: 0.4, volume: 0.7 }] }, { finish: { segments: [[0, 10]], speed: 1, freeze: { at: 3, hold: 1 } } });
  it('deferredMix carries trimIn, fades and the length to play', () => {
    expect(voiceoversAfterFinish(edit)).toBe(true);
    expect(deferredMix(edit)[0]).toMatchObject({ at: 5, volume: 0.7, trimIn: 1, fadeIn: 0.2, fadeOut: 0.4, playFor: 2 });
  });
  it('the mixing arguments apply them', () => {
    const args = voiceoverMixArgs({ voiceovers: deferredMix(edit), hasAudio: true });
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain('atrim=start=1:duration=2');
    expect(graph).toContain('afade=t=in:st=0:d=0.2');
    expect(graph).toContain('afade=t=out:st=1.6:d=0.4');
  });
  it('a voiceover with none of these is mixed exactly as before', () => {
    const args = voiceoverMixArgs({ voiceovers: [{ at: 2, volume: 0.5 }], hasAudio: true });
    expect(args[args.indexOf('-filter_complex') + 1]).toContain('[1:a]adelay=2000|2000,volume=0.5[v0]');
  });
});

describe('review fix 6: hidden counts licence exclusions only, and accumulates across pages (unit)', () => {
  beforeEach(() => resetSearchState());
  it('counts only licence rejections; length rejections are not "hidden by licence"', async () => {
    const f = vi.fn(async () => res({ results: [hit({ id: 'ok', duration: 10000 }), hit({ id: 'long', duration: 400000 }), hit({ id: 'nc', license: 'by-nc' })], page_count: 1 }));
    const out = await searchAudio('openverse', { tab: 'music', query: 'x', length: 'short' }, { fetchImpl: f });
    expect(out.items.map((i) => i.id)).toEqual(['openverse-ok']);
    expect(out.hidden).toBe(1);
    expect(out.tooLong).toBe(1);
  });
  it('a result in a format the studio cannot decode is not counted as licence-hidden', async () => {
    const f = vi.fn(async () => res({ results: [hit({ id: 'mid', filetype: 'mid' })], page_count: 1 }));
    const out = await searchAudio('openverse', { tab: 'music', query: 'x' }, { fetchImpl: f });
    expect(out.items).toEqual([]);
    expect(out.hidden).toBe(0);
  });
});

describe('review fix 9: unknown or exhausted audio (unit)', () => {
  it('an effect of unknown length does not become a bed to the end of the video', () => {
    const [t] = sfxTracks([{ id: 's', src, at: 2 }], 60);
    expect(t.items[0].end).toBeLessThanOrEqual(2 + 30);
  });
  it('an effect trimmed past the end of its file, or music trimmed past its end, produces no clip', () => {
    expect(sfxTracks([{ id: 's', src, at: 2, duration: 3, trimIn: 5 }], 60)).toEqual([]);
    expect(musicClips({ src, duration: 10, trimIn: 12 }, { seconds: 30, duck: DUCK_NEW })).toEqual([]);
    expect(normalizeMusic({ src, duration: 10, trimIn: 12 }).trimIn).toBeLessThanOrEqual(10);
  });
});

describe('review fix 11: the non-streaming download is capped before it is buffered (unit)', () => {
  it('refuses when Content-Length is over the cap, and caps a body that has no reader', async () => {
    const bodyless = (len, bytes) => ({ ok: true, status: 200, headers: { get: (k) => ({ 'content-type': 'audio/mpeg', 'content-length': len }[k.toLowerCase()] ?? null) }, body: null, arrayBuffer: vi.fn(async () => bytes.buffer), blob: vi.fn(async () => new Blob([bytes])) });
    const big = bodyless('900', new Uint8Array(900));
    await expect(downloadAudio('https://cdn.test/a.mp3', { fetchImpl: async () => big, maxBytes: 500 })).rejects.toMatchObject({ code: 'too-large' });
    expect(big.arrayBuffer).not.toHaveBeenCalled();
    const unknown = bodyless(null, new Uint8Array(900));
    await expect(downloadAudio('https://cdn.test/a.mp3', { fetchImpl: async () => unknown, maxBytes: 500 })).rejects.toMatchObject({ code: 'too-large' });
    expect(unknown.arrayBuffer).not.toHaveBeenCalled();
  });
});

describe('review fixes 12: smaller items (unit)', () => {
  it('two different assets with the same title, creator and licence both get a credit', () => {
    const lic = (url) => ({ kind: 'cc', title: 'Whoosh', creator: 'Ann', code: 'by', version: '4.0', label: 'CC BY 4.0', sourceUrl: url, attribution: '“Whoosh” by Ann, CC BY 4.0', attributionRequired: true });
    const e = { audio: { music: { src, license: lic('https://s.test/1') }, sfx: [{ src, license: lic('https://s.test/2') }, { src, license: lic('https://s.test/2') }] } };
    expect(creditsFor(e)).toHaveLength(2);
  });
  it('a looped track with speech across the join keeps the ducked level at the join', () => {
    const kf = duckingKeyframes(0, 4, [[1, 7]], { duck: 0.35, ramp: 0.3, fadeIn: 0, fadeOut: 0, startLevel: 'speech', endLevel: 'speech' });
    expect(valueAt(kf, 4, 1)).toBeCloseTo(0.35, 5);
    expect(valueAt(kf, 0, 1)).toBe(1);
  });
  it('a one-second loop fills a five-minute video', () => {
    expect(musicClips({ src, duration: 1, loop: true }, { seconds: 300, duck: DUCK_NEW }).at(-1).end).toBe(300);
  });
});
