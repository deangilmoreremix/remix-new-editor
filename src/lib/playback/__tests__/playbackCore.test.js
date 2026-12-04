import { describe, test, expect } from 'vitest';
import {
  formatTime, progressPercent, timeFromPointer, validateRange, loopSeekTarget, describeMetadata,
  aspectCss, describeMediaError, escapeAttr, isEditableTarget, loadPrefs, savePrefs, clearPrefs, sanitizePrefs, NOT_AVAILABLE,
} from '../playbackCore.js';

const memoryStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };

describe('time + progress', () => {
  test('formatTime handles minutes, hours and bad input', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.9)).toBe('1:05');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(NaN)).toBe('0:00');
    expect(formatTime(Infinity)).toBe('0:00');
    expect(formatTime(-4)).toBe('0:00');
  });
  test('progressPercent is clamped and safe with no duration', () => {
    expect(progressPercent(5, 10)).toBe(50);
    expect(progressPercent(50, 10)).toBe(100);
    expect(progressPercent(5, 0)).toBe(0);
    expect(progressPercent(5, NaN)).toBe(0);
  });
  test('timeFromPointer maps and clamps drag positions', () => {
    const rect = { left: 100, width: 200 };
    expect(timeFromPointer(200, rect, 60)).toBe(30);
    expect(timeFromPointer(50, rect, 60)).toBe(0);
    expect(timeFromPointer(999, rect, 60)).toBe(60);
    expect(timeFromPointer(200, rect, 0)).toBe(0);
  });
});

describe('Loop Section', () => {
  test('validates ordering, bounds and minimum length', () => {
    expect(validateRange(null, 5, 60).ok).toBe(false);
    expect(validateRange(10, 5, 60).ok).toBe(false);
    expect(validateRange(10, 10.05, 60).ok).toBe(false);
    expect(validateRange(10, 20, 60)).toMatchObject({ ok: true, start: 10, end: 20 });
    expect(validateRange(-5, 90, 60)).toMatchObject({ ok: true, start: 0, end: 60 });
  });
  test('loopSeekTarget wraps at the end and pulls playback into the range', () => {
    const r = validateRange(10, 20, 60);
    expect(loopSeekTarget(15, r)).toBeNull();
    expect(loopSeekTarget(20, r)).toBe(10);
    expect(loopSeekTarget(3, r)).toBe(10);
    expect(loopSeekTarget(9.9, r)).toBeNull(); // within tolerance of the start
    expect(loopSeekTarget(15, null)).toBeNull();
  });
});

describe('metadata never fabricates values', () => {
  test('unknown values are Not Available', () => {
    expect(describeMetadata({})).toEqual({ duration: NOT_AVAILABLE, resolution: NOT_AVAILABLE, frameRate: NOT_AVAILABLE });
    expect(describeMetadata({ videoWidth: 0, videoHeight: 0, duration: Infinity }).resolution).toBe(NOT_AVAILABLE);
  });
  test('real values are reported', () => {
    expect(describeMetadata({ videoWidth: 1080, videoHeight: 1920, duration: 75, frameRate: 29.97 })).toEqual({ duration: '1:15', resolution: '1080 × 1920', frameRate: '29.97 fps' });
  });
  test('aspectCss follows the real video for Auto', () => {
    expect(aspectCss('Auto', 1080, 1920)).toBe('1080 / 1920');
    expect(aspectCss('Auto', 0, 0)).toBe('16 / 9');
    expect(aspectCss('9:16')).toBe('9 / 16');
  });
});

describe('errors, escaping, shortcuts', () => {
  test('media errors are plain language', () => {
    expect(describeMediaError({ code: 4 })).toMatch(/format|supported/i);
    expect(describeMediaError(null)).toMatch(/could not be played/i);
  });
  test('escapeAttr blocks attribute injection', () => {
    expect(escapeAttr('a" onerror="x')).toBe('a&quot; onerror=&quot;x');
  });
  test('shortcuts are suppressed in text fields only', () => {
    const t = (tag, type) => { const el = document.createElement(tag); if (type) el.type = type; return el; };
    expect(isEditableTarget(t('input', 'text'))).toBe(true);
    expect(isEditableTarget(t('textarea'))).toBe(true);
    expect(isEditableTarget(t('input', 'range'))).toBe(false);
    expect(isEditableTarget(t('button'))).toBe(false);
  });
});

describe('preferences are per user and whitelisted', () => {
  test('users sharing a browser do not see each other\'s settings', () => {
    const s = memoryStorage();
    savePrefs('user_a', { volume: 30, speed: 1.5 }, s);
    savePrefs('user_b', { volume: 80 }, s);
    expect(loadPrefs('user_a', s)).toEqual({ volume: 30, speed: 1.5 });
    expect(loadPrefs('user_b', s)).toEqual({ volume: 80 });
    expect(loadPrefs(null, s)).toEqual({});
  });
  test('rejects unknown keys (no URLs/credentials) and bad values', () => {
    expect(sanitizePrefs({ volume: 500, speed: 3, src: 'https://private/x.mp4', token: 'secret', muted: 'yes' })).toEqual({ volume: 100 });
    const s = memoryStorage();
    savePrefs('u', { src: 'https://private/x.mp4', muted: true }, s);
    expect(JSON.stringify([...s._m.values()])).not.toContain('private');
  });
  test('clear removes saved preferences; broken storage never throws', () => {
    const s = memoryStorage();
    savePrefs('u', { volume: 10 }, s);
    clearPrefs('u', s);
    expect(loadPrefs('u', s)).toEqual({});
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
    expect(() => { savePrefs('u', { volume: 1 }, broken); clearPrefs('u', broken); }).not.toThrow();
    expect(loadPrefs('u', broken)).toEqual({});
  });
});

import { clampFrame, stepFrame, validateFrameRange, frameLabel } from '../playbackCore.js';
import { attachMediaSession } from '../mediaSession.js';

describe('frame helpers', () => {
  test('frames are clamped to the real composition length', () => {
    expect(clampFrame(-3, 90)).toBe(0);
    expect(clampFrame(500, 90)).toBe(89);
    expect(clampFrame(NaN, 90)).toBe(0);
    expect(stepFrame(89, 1, 90)).toBe(89);
    expect(stepFrame(0, -1, 90)).toBe(0);
    expect(stepFrame(10, 1, 90)).toBe(11);
  });
  test('frame ranges validate', () => {
    expect(validateFrameRange(10, 40, 90)).toEqual({ ok: true, inFrame: 10, outFrame: 40 });
    expect(validateFrameRange(40, 10, 90).ok).toBe(false);
    expect(validateFrameRange(10, 400, 90).outFrame).toBe(89);
    expect(frameLabel(0, 90)).toBe('Frame 1 of 90');
  });
});

describe('media session', () => {
  test('is a no-op without support, and only the newest owner clears handlers', () => {
    expect(() => attachMediaSession({})()).not.toThrow();
    const handlers = {};
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { setActionHandler: (a, f) => { handlers[a] = f; }, metadata: null } });
    const detachA = attachMediaSession({ onPlay: () => {} });
    const detachB = attachMediaSession({ onPlay: () => {} });
    detachA(); // stale owner must not clear B's handlers
    expect(handlers.play).toBeTypeOf('function');
    detachB();
    expect(handlers.play).toBeNull();
    delete navigator.mediaSession;
  });
});

import { parseTimestamp, timestampUrl } from '../playbackCore.js';
describe('timestamp links', () => {
  test('parses common forms and rejects junk', () => {
    expect(parseTimestamp('90')).toBe(90);
    expect(parseTimestamp('90s')).toBe(90);
    expect(parseTimestamp('1m30s')).toBe(90);
    expect(parseTimestamp('1:30')).toBe(90);
    expect(parseTimestamp('1:02:03')).toBe(3723);
    ['', 'abc', '-5', '99999999', null, undefined, '1:99x'].forEach((v) => expect(parseTimestamp(v)).toBeNull());
  });
  test('keeps campaign and recipient parameters', () => {
    const out = timestampUrl('https://go.example.com/watch/abc?utm_source=email&r=123', 154.9);
    const u = new URL(out);
    expect(u.searchParams.get('t')).toBe('154');
    expect(u.searchParams.get('utm_source')).toBe('email');
    expect(u.searchParams.get('r')).toBe('123');
    expect(timestampUrl('https://x.com/w?t=5', 20)).toContain('t=20');
  });
});
