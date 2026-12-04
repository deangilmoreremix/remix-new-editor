import { describe, test, expect } from 'vitest';
import { SHORTCUTS, filterShortcuts } from '../shortcuts.js';
import { AUDIO_PRESETS, resolveAudio, canProcessAudio, levelFromSamples } from '../audioPresets.js';
import { nearestCorner, cornerPosition, clampPosition, clampMiniWidth } from '../miniPlayer.js';
import { normalizeChapters, activeChapterIndex, previousChapterIndex, nextChapterIndex, searchChapters } from '../chapters.js';

describe('shortcut reference', () => {
  test('lists the required shortcuts and is searchable', () => {
    const all = SHORTCUTS.flatMap((s) => s.keys);
    ['Space', 'K', 'J', 'L', 'M', 'F', 'C', 'B', 'Esc', ',', '.'].forEach((k) => expect(all).toContain(k));
    expect(filterShortcuts('fullscreen').map((s) => s.keys[0])).toEqual(['F']);
    expect(filterShortcuts('  ')).toHaveLength(SHORTCUTS.length);
    expect(filterShortcuts('zzzz')).toEqual([]);
  });
});

describe('audio presets', () => {
  test('off is a transparent chain', () => {
    expect(resolveAudio('off')).toEqual({ lowShelf: 0, mid: 0, highShelf: 0, highpass: false, compressor: false, gain: 1, pan: 0 });
    expect(resolveAudio('nonsense').gain).toBe(1);
  });
  test('presets do what they say and values stay in safe ranges', () => {
    expect(resolveAudio('bass').lowShelf).toBeGreaterThan(0);
    expect(resolveAudio('voice').highpass).toBe(true);
    expect(resolveAudio('night').compressor).toBe(true);
    const r = resolveAudio('night', { balance: 9, loudness: 9 });
    expect(r.pan).toBe(1);
    expect(r.gain).toBeLessThanOrEqual(2);
    expect(Object.keys(AUDIO_PRESETS)).toHaveLength(5);
  });
  test('never reroutes cross-origin media that would go silent', () => {
    const o = 'https://app.example.com';
    expect(canProcessAudio('/a.mp4', null, o, `${o}/x`)).toBe(true);
    expect(canProcessAudio('blob:https://app.example.com/1', null, o, `${o}/x`)).toBe(true);
    expect(canProcessAudio('https://cdn.other.com/a.mp4', null, o, `${o}/x`)).toBe(false);
    expect(canProcessAudio('https://cdn.other.com/a.mp4', 'anonymous', o, `${o}/x`)).toBe(true);
  });
  test('level meter from samples', () => {
    expect(levelFromSamples(new Uint8Array([128, 128]))).toBe(0);
    expect(levelFromSamples(new Uint8Array([128, 255, 0]))).toBe(1);
    expect(levelFromSamples(null)).toBe(0);
  });
});

describe('mini-player geometry', () => {
  test('snaps to the nearest corner and stays on screen', () => {
    expect(nearestCorner(10, 10, 300, 170, 1200, 800)).toBe('tl');
    expect(nearestCorner(900, 600, 300, 170, 1200, 800)).toBe('br');
    expect(cornerPosition('br', 300, 170, 1200, 800)).toEqual({ left: 884, top: 614 });
    expect(cornerPosition('tl', 300, 170, 1200, 800)).toEqual({ left: 16, top: 16 });
    expect(clampPosition(-50, 5000, 300, 170, 1200, 800)).toEqual({ left: 0, top: 630 });
    expect(clampMiniWidth(50)).toBe(200);
    expect(clampMiniWidth(5000)).toBe(560);
    expect(clampMiniWidth(500, 360)).toBe(328);
  });
});

describe('chapters', () => {
  const ch = normalizeChapters([{ startMs: 30000, title: ' Pricing ' }, { startMs: 0, title: 'Intro' }, { startMs: 5, title: '' }, null]);
  test('normalised and sorted', () => { expect(ch.map((c) => c.title)).toEqual(['Intro', 'Pricing']); });
  test('active / previous / next', () => {
    expect(activeChapterIndex(ch, 10000)).toBe(0);
    expect(activeChapterIndex(ch, 31000)).toBe(1);
    expect(nextChapterIndex(ch, 10000)).toBe(1);
    expect(nextChapterIndex(ch, 31000)).toBe(-1);
    expect(previousChapterIndex(ch, 31000)).toBe(0); // within 3s: previous chapter
    expect(previousChapterIndex(ch, 40000)).toBe(1); // later: restart this one
  });
  test('search', () => { expect(searchChapters(ch, 'pric')).toHaveLength(1); expect(searchChapters(ch, '')).toHaveLength(2); });
});
