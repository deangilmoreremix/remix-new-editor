import { describe, test, expect } from 'vitest';
import {
  parseSubtitles, cueAt, cleanCueText, normalizeCaptionStyle, captionCss, trackLabel,
  loadCaptionPrefs, saveCaptionPrefs, clearCaptionPrefs, CAPTION_DEFAULTS,
} from '../captions.js';
import { createTapDetector, zoneFor } from '../gestures.js';

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello <i>there</i>

2
00:00:04,000 --> 00:00:06,000
Second
line`;
const VTT = `WEBVTT

NOTE a comment

intro
00:01.000 --> 00:02.500 align:start
Hi &amp; welcome

01:00:00.000 --> 01:00:02.000
Late cue`;

describe('subtitle parsing', () => {
  test('SRT with styling tags and multi-line cues', () => {
    const { cues, skipped } = parseSubtitles(SRT);
    expect(cues).toEqual([{ start: 1, end: 3.5, text: 'Hello there' }, { start: 4, end: 6, text: 'Second\nline' }]);
    expect(skipped).toBe(0);
  });
  test('WebVTT: header, notes, cue ids, short timestamps, settings, hours, entities', () => {
    const { cues } = parseSubtitles(VTT);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 1, end: 2.5, text: 'Hi & welcome' });
    expect(cues[1].start).toBe(3600);
  });
  test('handles CRLF, BOM, bad cues and garbage without throwing', () => {
    const { cues, skipped } = parseSubtitles(`\uFEFF${SRT.replace(/\n/g, '\r\n')}\r\n\r\n3\r\n00:00:09,000 --> 00:00:08,000\r\nbackwards\r\n\r\nnonsense`);
    expect(cues).toHaveLength(2);
    expect(skipped).toBe(2);
    expect(parseSubtitles(null).cues).toEqual([]);
    expect(parseSubtitles('<script>alert(1)</script>').cues).toEqual([]);
  });
  test('markup is stripped so text is safe to show', () => {
    expect(cleanCueText('<b>hi</b><script>x</script> {\\an8}there')).toBe('hix there');
  });
});

describe('cue lookup', () => {
  const { cues } = parseSubtitles(SRT);
  test('finds the active cue, gaps and boundaries', () => {
    expect(cueAt(cues, 0.5)).toBeNull();
    expect(cueAt(cues, 1)?.text).toBe('Hello there');
    expect(cueAt(cues, 3.5)).toBeNull();
    expect(cueAt(cues, 5)?.text).toBe('Second\nline');
    expect(cueAt(cues, 99)).toBeNull();
    expect(cueAt([], 1)).toBeNull();
  });
});

describe('caption appearance', () => {
  test('values are clamped and unknown choices fall back', () => {
    expect(normalizeCaptionStyle({ size: 9999, color: 'javascript:1', background: 'x', bgOpacity: -4, position: 'middle' }))
      .toEqual({ size: 220, color: 'white', background: 'dark', bgOpacity: 0, highContrast: false, position: 'bottom' });
    expect(normalizeCaptionStyle({})).toEqual(CAPTION_DEFAULTS);
  });
  test('high contrast forces readable yellow on opaque black', () => {
    const css = captionCss({ highContrast: true, color: 'cyan', background: 'none' });
    expect(css['--pm-cap-bg']).toBe('rgba(0,0,0,1)');
    expect(css['--pm-cap-color']).toBe('#ffe14d');
  });
  test('"no background" adds an outline so text stays legible', () => {
    expect(captionCss({ background: 'none' })['--pm-cap-shadow']).not.toBe('none');
  });
  test('light background switches to dark text', () => {
    expect(captionCss({ background: 'light' })['--pm-cap-color']).toBe('#111');
  });
  test('prefs are per user and resettable', () => {
    const m = new Map();
    const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
    saveCaptionPrefs('a', { style: { size: 150 }, enabled: false, lang: 'es' }, s);
    expect(loadCaptionPrefs('a', s)).toMatchObject({ enabled: false, lang: 'es', style: { size: 150 } });
    expect(loadCaptionPrefs('b', s).enabled).toBe(true);
    clearCaptionPrefs('a', s);
    expect(loadCaptionPrefs('a', s).style.size).toBe(100);
  });
  test('track labels come from the language in the file name', () => {
    expect(trackLabel('movie.en.srt')).toBe('en');
    expect(trackLabel('Keynote.vtt')).toBe('Keynote');
  });
});

describe('tap detector', () => {
  const rect = { left: 0, width: 300 };
  const run = () => { let t = 1000; const d = createTapDetector({ now: () => t }); return { d, adv: (ms) => { t += ms; } }; };
  const tap = ({ d, adv }, x, hold = 50, dx = 0) => { d.pointerDown({ clientX: x, clientY: 0 }, rect); adv(hold); return d.pointerUp({ clientX: x + dx, clientY: 0 }); };

  test('zones are thirds', () => { expect(zoneFor(10, 0, 300)).toBe('left'); expect(zoneFor(150, 0, 300)).toBe('center'); expect(zoneFor(290, 0, 300)).toBe('right'); });
  test('double-tap on the same side is a double; first tap is a tap', () => {
    const r = run();
    expect(tap(r, 20)).toEqual({ type: 'tap', zone: 'left' });
    r.adv(120);
    expect(tap(r, 25)).toEqual({ type: 'double', zone: 'left' });
  });
  test('slow second tap, or other side, is not a double', () => {
    const r = run(); tap(r, 20); r.adv(500);
    expect(tap(r, 20).type).toBe('tap');
    const r2 = run(); tap(r2, 20); r2.adv(100);
    expect(tap(r2, 280)).toEqual({ type: 'tap', zone: 'right' });
  });
  test('drags, long presses and two-finger gestures are not taps', () => {
    const r = run();
    expect(tap(r, 20, 50, 40)).toBeNull();
    expect(tap(r, 20, 800)).toBeNull();
    r.d.pointerDown({ clientX: 10, clientY: 0 }, rect); r.d.pointerDown({ clientX: 200, clientY: 0 }, rect);
    expect(r.d.pointerUp({ clientX: 10, clientY: 0 })).toBeNull();
  });
  test('a third tap starts over rather than chaining', () => {
    const r = run(); tap(r, 20); r.adv(100); tap(r, 20); r.adv(100);
    expect(tap(r, 20).type).toBe('tap');
  });
});
