import { describe, expect, it } from 'vitest';
import { applyBriefToTimeline, ctaLabelFor, rangesForInterest, trimTimelineToRanges } from '@cinegen/lib/leads/followup-brief';
import type { Timeline } from '@cinegen/types/timeline';
import type { OverlayClip } from '@cinegen/types/workspace';

const clip = (id: string, trackId: string, startTime: number, duration: number, extra: Record<string, unknown> = {}) =>
  ({ id, assetId: 'a', trackId, name: id, startTime, duration, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [], ...extra });
// one 30 s video clip with its linked audio; sections: 0-10 Intro, 10-20 Pricing, 20-30 Outro
const timeline = (): Timeline => ({
  id: 'tl', name: 'T', duration: 30, transitions: [], markers: [{ id: 'm1', time: 15, color: '#fff', label: 'in pricing' }, { id: 'm2', time: 25, color: '#fff', label: 'outro' }],
  tracks: [{ id: 'tv', kind: 'video' }, { id: 'ta', kind: 'audio' }] as never,
  clips: [clip('v', 'tv', 0, 30, { linkedClipIds: ['a'] }), clip('a', 'ta', 0, 30, { linkedClipIds: ['v'] })] as never,
});
const map = [
  { id: 's1', title: 'Intro', start: 0, end: 10, interest: 'Hello' },
  { id: 's2', title: 'Pricing', start: 10, end: 20, interest: 'Pricing' },
  { id: 's3', title: 'Outro', start: 20, end: 30, interest: 'Hello' },
];

describe('rangesForInterest', () => {
  it('reads the interest label from the { type, label } shape the Retarget mapping saves', () => {
    const map = [{ start: 1, end: 9.42, interest: { type: 'topic', label: 'Intro' } }, { start: 9.42, end: 15.42, interest: { type: 'pricing', label: 'Pricing' } }, { start: 15.42, end: 25, interest: null }];
    expect(rangesForInterest(map, 'Pricing', 30)).toEqual([{ start: 9.42, end: 15.42 }]);
    expect(rangesForInterest(map, 'pricing', 30)).toEqual([{ start: 9.42, end: 15.42 }]);
    expect(rangesForInterest(map, 'Missing', 30)).toEqual([]);
  });

  it('finds the sections for an interest regardless of case, merged and sorted', () => {
    expect(rangesForInterest(map, ' pricing ', 30)).toEqual([{ start: 10, end: 20 }]);
    expect(rangesForInterest(map, 'Hello', 30)).toEqual([{ start: 0, end: 10 }, { start: 20, end: 30 }]);
    expect(rangesForInterest([{ start: 0, end: 12, interest: 'x' }, { start: 10, end: 20, interest: 'x' }], 'x', 30)).toEqual([{ start: 0, end: 20 }]);
  });
  it('is empty when nothing matches, there is no map, or a section is inverted', () => {
    expect(rangesForInterest(map, 'Nope', 30)).toEqual([]);
    expect(rangesForInterest(undefined, 'Pricing', 30)).toEqual([]);
    expect(rangesForInterest([{ start: 9, end: 3, interest: 'Pricing' }], 'Pricing', 30)).toEqual([]);
  });
  it('clamps a map made for a longer cut', () => {
    expect(rangesForInterest([{ start: 25, end: 99, interest: 'Pricing' }], 'Pricing', 30)).toEqual([{ start: 25, end: 30 }]);
  });
});

describe('trimTimelineToRanges', () => {
  it('keeps one section: trims the clips, moves them to 0 and shortens the timeline', () => {
    const { timeline: t } = trimTimelineToRanges(timeline(), [], [{ start: 10, end: 20 }]);
    expect(t.duration).toBe(10);
    expect(t.clips.map((c) => [c.id, c.startTime, c.trimStart, c.trimEnd])).toEqual([['v', 0, 10, 10], ['a', 0, 10, 10]]);
    expect(t.clips[0].linkedClipIds).toEqual(['a']); // the video/audio link survives a single cut
    expect(t.markers.map((m) => [m.id, m.time])).toEqual([['m1', 5]]);
  });
  it('keeps several sections: splits the clip and closes the gap', () => {
    const { timeline: t } = trimTimelineToRanges(timeline(), [], [{ start: 0, end: 10 }, { start: 20, end: 30 }]);
    expect(t.duration).toBe(20);
    const v = t.clips.filter((c) => c.trackId === 'tv');
    expect(v.map((c) => [c.startTime, c.trimStart, c.trimEnd])).toEqual([[0, 0, 20], [10, 20, 0]]);
    expect(v[0].id).not.toBe(v[1].id);
  });
  it('respects clip speed when trimming', () => {
    const tl = { ...timeline(), clips: [clip('v', 'tv', 0, 60, { speed: 2 })] as never }; // 60 s of media at 2x = 30 s on the timeline
    const { timeline: t } = trimTimelineToRanges(tl, [], [{ start: 10, end: 20 }]);
    expect(t.clips[0]).toMatchObject({ startTime: 0, trimStart: 20, trimEnd: 20 }); // 10 s timeline = 20 s media each side
  });
  it('moves overlays with the picture, drops those outside, and leaves the list-builder gate alone', () => {
    const ov = [
      { id: 'in', type: 'overlay-text', name: 'in', start: 12, end: 18 },
      { id: 'out', type: 'overlay-text', name: 'out', start: 22, end: 28 },
      { id: 'gate', type: 'list-builder', name: 'gate', start: 0, end: 0.1 },
    ] as OverlayClip[];
    const { overlays } = trimTimelineToRanges(timeline(), ov, [{ start: 10, end: 20 }]);
    expect(overlays.map((o) => [o.id, o.start, o.end])).toEqual([['in', 2, 8], ['gate', 0, 0.1]]);
  });
});

describe('applyBriefToTimeline', () => {
  const brief = { interest: 'Pricing', suggestedMessage: 'Explain pricing.', ctaPurpose: 'request_quote' };
  it('trims to the interest, adds the call-to-action card and leaves the brief as a marker', () => {
    const r = applyBriefToTimeline(timeline(), [], brief, map);
    expect(r.trimmed).toBe(true);
    expect(r.timeline.duration).toBe(10);
    expect(r.ctaAdded).toBe(true);
    expect(r.overlays.some((o) => (o.addon as { text?: string } | undefined)?.text === 'Request a quote')).toBe(true);
    expect(r.overlays.every((o) => o.end <= 10 && o.start >= 5)).toBe(true); // the card sits in the last seconds
    expect(r.timeline.markers[0]).toMatchObject({ time: 0, label: 'Follow-up: Pricing - Explain pricing.' });
  });
  it('keeps the whole video when no section is mapped to the interest, but still adds the card and marker', () => {
    const r = applyBriefToTimeline(timeline(), [], { ...brief, interest: 'Unmapped' }, map);
    expect(r.trimmed).toBe(false);
    expect(r.timeline.duration).toBe(30);
    expect(r.timeline.clips).toHaveLength(2);
    expect(r.ctaAdded).toBe(true);
  });
  it('does not trim to almost nothing', () => {
    const r = applyBriefToTimeline(timeline(), [], brief, [{ start: 10, end: 10.4, interest: 'Pricing' }]);
    expect(r.trimmed).toBe(false);
  });
  it('adds no card for an unknown purpose', () => {
    const r = applyBriefToTimeline(timeline(), [], { interest: 'Pricing', ctaPurpose: 'who_knows' }, map);
    expect(r.ctaAdded).toBe(false);
    expect(ctaLabelFor('who_knows')).toBeNull();
  });
  it('never modifies the original timeline', () => {
    const tl = timeline();
    applyBriefToTimeline(tl, [], brief, map);
    expect(tl.duration).toBe(30);
    expect(tl.clips[0].trimStart).toBe(0);
    expect(tl.markers).toHaveLength(2);
  });
});

describe('review hardening', () => {
  it('drops keyframes that belonged to the removed tail of a cut clip', () => {
    const kf = (time: number) => ({ time, property: 'opacity' as const, value: 1 });
    const tl = { ...timeline(), clips: [clip('v', 'tv', 0, 30, { keyframes: [kf(2), kf(12), kf(25)] })] as never };
    const { timeline: t } = trimTimelineToRanges(tl, [], [{ start: 10, end: 20 }]);
    expect(t.clips[0].keyframes.map((k) => k.time)).toEqual([2]); // 12 - 10; 2 is before the cut and 25 is after it
  });
  it('clears captions, animation and effect keys on clips that are cut or moved', () => {
    const tl = { ...timeline(), clips: [clip('v', 'tv', 0, 30, { captions: { words: [1] }, anim: { x: 1 }, fx: [{ id: 'f', props: {}, keys: { a: [] } }] })] as never };
    const { timeline: t } = trimTimelineToRanges(tl, [], [{ start: 10, end: 20 }]);
    expect(t.clips[0].captions).toBeUndefined();
    expect(t.clips[0].anim).toBeUndefined();
    expect(t.clips[0].fx?.[0].keys).toBeUndefined();
    expect(t.clips[0].fx?.[0].props).toEqual({});
  });
  it('keeps the untouched clip as it was when nothing is cut or moved', () => {
    const tl = { ...timeline(), clips: [clip('v', 'tv', 0, 30, { captions: { words: [1] } })] as never };
    const { timeline: t } = trimTimelineToRanges(tl, [], [{ start: 0, end: 30 }]);
    expect(t.clips[0].captions).toEqual({ words: [1] });
  });
  it('returns the plain copy instead of an empty timeline when a clip is malformed', () => {
    const tl = { ...timeline(), clips: [clip('v', 'tv', Number.NaN, 30)] as never };
    const r = applyBriefToTimeline(tl, [], brief(), map);
    expect(r.trimmed).toBe(false);
    expect(r.timeline).toBe(tl);
    expect(r.ctaAdded).toBe(false);
  });
  it('never throws on saved state it cannot read', () => {
    expect(() => applyBriefToTimeline(timeline(), 'oops' as never, brief(), map)).not.toThrow();
    expect(() => applyBriefToTimeline({ ...timeline(), clips: [null] as never }, [], brief(), map)).not.toThrow();
  });
  it('leaves shared overlays alone, and adds no card, when the project has other timelines', () => {
    const shared = [{ id: 'o', type: 'overlay-text', name: 'o', start: 22, end: 28 }] as OverlayClip[];
    const r = applyBriefToTimeline(timeline(), shared, brief(), map, { ownsOverlays: false });
    expect(r.trimmed).toBe(true);
    expect(r.overlays).toBe(shared);
    expect(r.ctaAdded).toBe(false);
  });
  it('replaces an earlier card and marker instead of stacking them', () => {
    const first = applyBriefToTimeline(timeline(), [], brief(), map);
    const again = applyBriefToTimeline(first.timeline, first.overlays, brief(), []);
    expect(again.overlays.filter((o) => o.name === 'Follow-up call to action')).toHaveLength(1);
    expect(again.timeline.markers.filter((m) => m.id.startsWith('brief-'))).toHaveLength(1);
  });
});
describe('round 2 review', () => {
  it('clears transform keys/path and fades on a cut clip, keeping the static position', () => {
    const tl = { ...timeline(), clips: [clip('v', 'tv', 0, 30, { fadeIn: 1, fadeOut: 1, transform: { x: 5, y: 0, scale: 1, rotation: 0, keys: [{ t: 1 }], path: [{ t: 1 }] } })] as never };
    const { timeline: t } = trimTimelineToRanges(tl, [], [{ start: 10, end: 20 }]);
    expect(t.clips[0].fadeIn).toBeUndefined();
    expect(t.clips[0].fadeOut).toBeUndefined();
    expect(t.clips[0].transform).toMatchObject({ x: 5, scale: 1 });
    expect((t.clips[0].transform as { keys?: unknown }).keys).toBeUndefined();
    expect((t.clips[0].transform as { path?: unknown }).path).toBeUndefined();
  });
  it('treats a missing speed and trims as 1 and 0 instead of dropping the brief', () => {
    const bare = { id: 'v', assetId: 'a', trackId: 'tv', name: 'v', startTime: 0, duration: 30 };
    const tl = { ...timeline(), clips: [bare] as never };
    const r = applyBriefToTimeline(tl, [], brief(), map);
    expect(r.trimmed).toBe(true);
    expect(r.ctaAdded).toBe(true);
    expect(r.timeline.clips[0]).toMatchObject({ startTime: 0, trimStart: 10, trimEnd: 10, speed: 1 });
  });
  it('still bails on a present-but-broken speed', () => {
    const tl = { ...timeline(), clips: [clip('v', 'tv', 0, 30, { speed: Number.NaN })] as never };
    expect(applyBriefToTimeline(tl, [], brief(), map).trimmed).toBe(false);
  });
});
function brief() { return { interest: 'Pricing', suggestedMessage: 'Explain pricing.', ctaPurpose: 'request_quote' }; }
