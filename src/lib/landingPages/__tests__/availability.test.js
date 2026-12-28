import { describe, it, expect } from 'vitest';
import {
  pageAvailability, validateWindow, describeAvailability, formatWhen, toLocalInput, fromLocalInput, isHttpsUrl,
} from '../availability.js';

const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime(); // Wed 16 Dec 2026, 12:00 local
const at = (days, h = 15, m = 0) => new Date(2026, 11, 16 + days, h, m, 0).toISOString();

describe('pageAvailability', () => {
  it('an unpublished page is a draft whatever its schedule says', () => {
    expect(pageAvailability({ published: false, goLiveAt: at(-1), expiresAt: at(1), now: NOW })).toBe('draft');
  });
  it('no schedule keeps a published page live (existing pages are unchanged)', () => {
    expect(pageAvailability({ published: true, now: NOW })).toBe('live');
    expect(pageAvailability({ published: true, goLiveAt: null, expiresAt: null, now: NOW })).toBe('live');
  });
  it('is scheduled before the start time', () => {
    expect(pageAvailability({ published: true, goLiveAt: at(1), now: NOW })).toBe('scheduled');
  });
  it('is live from the start time on (inclusive) and until the expiry (exclusive)', () => {
    expect(pageAvailability({ published: true, goLiveAt: new Date(NOW).toISOString(), now: NOW })).toBe('live');
    expect(pageAvailability({ published: true, goLiveAt: at(-1), expiresAt: at(1), now: NOW })).toBe('live');
    expect(pageAvailability({ published: true, expiresAt: new Date(NOW).toISOString(), now: NOW })).toBe('expired');
  });
  it('is expired after the expiry time', () => {
    expect(pageAvailability({ published: true, expiresAt: at(-1), now: NOW })).toBe('expired');
  });
  it('ignores unparsable dates instead of hiding the page', () => {
    expect(pageAvailability({ published: true, goLiveAt: 'nonsense', expiresAt: 'nope', now: NOW })).toBe('live');
  });
});

describe('validateWindow', () => {
  it('accepts an empty window, a start only, an end only and a proper window', () => {
    expect(validateWindow({})).toBeNull();
    expect(validateWindow({ goLiveAt: at(1) })).toBeNull();
    expect(validateWindow({ expiresAt: at(1) })).toBeNull();
    expect(validateWindow({ goLiveAt: at(1), expiresAt: at(2), redirectUrl: 'https://example.com/x', message: 'Gone' })).toBeNull();
  });
  it('rejects an end that is not after the start', () => {
    expect(validateWindow({ goLiveAt: at(2), expiresAt: at(1) })).toMatch(/after the go-live/);
    expect(validateWindow({ goLiveAt: at(1), expiresAt: at(1) })).toMatch(/after the go-live/);
  });
  it('rejects bad dates, non-https redirects and long messages', () => {
    expect(validateWindow({ goLiveAt: 'x' })).toMatch(/go-live/);
    expect(validateWindow({ expiresAt: 'x' })).toMatch(/expiry/);
    expect(validateWindow({ redirectUrl: 'http://example.com' })).toMatch(/https/);
    expect(validateWindow({ redirectUrl: 'javascript:alert(1)' })).toMatch(/https/);
    expect(validateWindow({ message: 'a'.repeat(501) })).toMatch(/500/);
  });
  it('isHttpsUrl', () => {
    expect(isHttpsUrl('https://a.example/p?q=1')).toBe(true);
    expect(isHttpsUrl('https://a b')).toBe(false);
    expect(isHttpsUrl('')).toBe(false);
  });
});

describe('describeAvailability and formatWhen', () => {
  it('formats a near time as weekday and clock, a far one with the date', () => {
    expect(formatWhen(at(6, 15), NOW)).toBe('Tue 3pm'); // 22 Dec is a Tuesday
    expect(formatWhen(at(0, 9, 30), NOW)).toBe('Wed 9:30am');
    expect(formatWhen(at(0, 0), NOW)).toBe('Wed 12am');
    expect(formatWhen(at(20, 12), NOW)).toBe('Tue 5 Jan 12pm');
    expect(formatWhen('junk', NOW)).toBe('');
  });
  it('says Live, Goes live, Expired and Draft', () => {
    expect(describeAvailability({ published: true, now: NOW })).toEqual({ state: 'live', text: 'Live' });
    expect(describeAvailability({ published: true, goLiveAt: at(6, 15), now: NOW })).toEqual({ state: 'scheduled', text: 'Goes live Tue 3pm' });
    expect(describeAvailability({ published: true, expiresAt: at(-1), now: NOW })).toEqual({ state: 'expired', text: 'Expired' });
    expect(describeAvailability({ published: true, expiresAt: at(2, 17), now: NOW }).text).toBe('Live until Fri 5pm');
    expect(describeAvailability({ published: false, now: NOW })).toEqual({ state: 'draft', text: 'Draft' });
    expect(describeAvailability({ published: false, goLiveAt: at(6, 15), now: NOW }).text).toBe('Draft: goes live Tue 3pm once published');
  });
});

describe('datetime-local conversion', () => {
  it('round-trips through the local time zone', () => {
    const iso = at(3, 14, 45);
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(toLocalInput(iso)).toBe('2026-12-19T14:45');
  });
  it('empty and invalid values become empty / null', () => {
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('not a date')).toBeNull();
  });
});
