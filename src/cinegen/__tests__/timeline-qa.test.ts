import { describe, expect, it } from 'vitest';
import type { Clip, Timeline } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';
import type { OverlayClip } from '@cinegen/types/workspace';
import { overlayTexts, runTimelineQa, timelineFileUrls, type TimelineQaSource } from '@cinegen/lib/occ/timeline-qa';

const asset = (id: string, type: Asset['type'], url = `blob:${id}`): Asset => ({ id, name: id, type, url, createdAt: '2025-01-01' });
const clip = (id: string, assetId: string, o: Partial<Clip> = {}): Clip => ({ id, assetId, trackId: 't-a', name: id, startTime: 0, duration: 3, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [], ...o });
const timeline = (clips: Clip[]): Timeline => ({ id: 'tl', name: 'T', tracks: [{ id: 't-v', kind: 'video' } as never, { id: 't-a', kind: 'audio' } as never], clips, duration: 10, transitions: [], markers: [] });
const tts = (text: string, o: Record<string, unknown> = {}) => ({ text, fallback: '', personalized: false, language: 'en', ...o });
const src = (clips: Clip[], o: Partial<TimelineQaSource> = {}): TimelineQaSource => ({
  timeline: timeline(clips), assets: [asset('v', 'video'), asset('a1', 'audio'), asset('a2', 'audio')], overlays: [], resolveText: (t) => t.replace(/\{\{firstName\}\}/g, 'Sarah'), ...o,
});
const by = (cs: ReturnType<typeof runTimelineQa>, id: string) => cs.find((c) => c.id === id);
const video = clip('cv', 'v', { trackId: 't-v', duration: 10 });

describe('runTimelineQa (Timeline Studio)', () => {
  it('fills tokens from the previewed contact and fails on the ones it cannot fill', () => {
    const ov = (text: string): OverlayClip => ({ id: 'o', type: 'smart-text' as never, name: 'Lower third', start: 0, end: 5, addon: { text } });
    expect(by(runTimelineQa(src([video], { overlays: [ov('Hi {{firstName}}')] })), 'tokens')?.status).toBe('pass');
    const bad = by(runTimelineQa(src([video], { overlays: [ov('Hi {{company}}')] })), 'tokens');
    expect(bad).toMatchObject({ status: 'fail', hard: true });
    expect(bad?.detail).toMatch(/overlay "Lower third"/);
  });
  it('checks the narration of the clip, its tokens (via the fallback line) and its timing', () => {
    const c = clip('n1', 'a1', { tts: tts('Hi {{firstName}} and {{company}}', { personalized: true, fallback: 'Hi {{firstName}}' }) });
    const cs = runTimelineQa(src([video, c]));
    expect(by(cs, 'tokens')?.status).toBe('pass'); // the spoken line is the fallback, filled for this contact
    const est = clip('n2', 'a2', { startTime: 5, tts: tts('Hello', { timing: { source: 'estimated', verified: false, confidence: 0.3, words: [{ word: 'Hello', startSec: 0, endSec: 1 }] } }) });
    expect(by(runTimelineQa(src([video, est], { timingMB: 80 })), 'timing')?.action).toMatchObject({ op: 'verifyTiming', sizeMB: 80 });
  });
  it('reports overlapping narration clips and lets the editor move the later one after the first', () => {
    const a = clip('n1', 'a1', { tts: tts('One') }), b = clip('n2', 'a2', { startTime: 2, tts: tts('Two') });
    const o = by(runTimelineQa(src([video, a, b])), 'overlap');
    expect(o?.status).toBe('warn');
    expect(o?.action).toMatchObject({ op: 'moveAfter', target: 'n1,n2' });
  });
  it('reports a narration that runs past the video, and a file that cannot be read', () => {
    const late = clip('n1', 'a1', { startTime: 9, duration: 3, tts: tts('x') });
    const w = by(runTimelineQa(src([video, late])), 'window-n1');
    expect(w?.status).toBe('fail');
    expect(w?.action).toBeUndefined(); // "extend the video" is not something this editor does for the person
    const cs = runTimelineQa(src([video, clip('n1', 'a1', { tts: tts('x') })], { assetProbes: { 'blob:a1': { state: 'missing' }, 'blob:v': { state: 'missing' } } }));
    expect(by(cs, 'file-n1')).toMatchObject({ status: 'fail', hard: true });
    expect(by(cs, 'media')).toMatchObject({ status: 'fail', hard: true });
    expect(by(runTimelineQa(src([video], { assetProbes: { 'blob:v': { state: 'ok' } } })), 'media')?.status).toBe('pass');
  });
  it('flags silent narration from the decoded audio', () => {
    const c = clip('n1', 'a1', { tts: tts('x') });
    const cs = runTimelineQa(src([video, c], { assetProbes: { 'blob:a1': { state: 'ok', rms: 0, peak: 0, seconds: 3 }, 'blob:v': { state: 'ok' } } }));
    expect(by(cs, 'silent-n1')?.status).toBe('fail');
  });
  it('only offers actions this editor can perform', () => {
    const cs = runTimelineQa(src([video, clip('n1', 'a1', { startTime: 12, tts: tts('x') })]));
    for (const c of cs) if (c.action) expect(['moveAfter', 'moveToStart', 'removeTrack', 'lowerVolume', 'verifyTiming', 'speakAgain']).toContain(c.action.op);
  });
  it('lists the files to read and the texts of an overlay', () => {
    expect(timelineFileUrls(src([video, clip('n1', 'a1')]))).toEqual({ audio: ['blob:a1'], image: [], video: ['blob:v'] });
    expect(overlayTexts({ id: 'o', type: 'x' as never, name: 'N', start: 0, end: 1, props: { title: 'T' }, config: { label: 'L' } })).toEqual(['T', 'L']);
  });
});
