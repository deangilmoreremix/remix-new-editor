import { describe, it, expect, vi } from 'vitest';
import { setBadge } from '../badge.js';
import { vibrate, PATTERNS } from '../vibrate.js';
import { createSound } from '../sound.js';

describe('badge', () => {
  it('sets and clears the app badge and keeps a title prefix as the fallback', () => {
    const nav = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) };
    const env = { navigator: nav, document: { title: 'Timeline' } };
    setBadge(3, env); expect(nav.setAppBadge).toHaveBeenCalledWith(3); expect(env.document.title).toBe('(3) Timeline');
    setBadge(5, env); expect(env.document.title).toBe('(5) Timeline');
    setBadge(150, env); expect(env.document.title).toBe('(99+) Timeline');
    setBadge(0, env); expect(nav.clearAppBadge).toHaveBeenCalled(); expect(env.document.title).toBe('Timeline');
  });
  it('works with no Badging API and no document, and ignores bad numbers', () => {
    expect(setBadge(2, {})).toBe(2);
    expect(setBadge(-4, { document: { title: 'x' } })).toBe(0);
    expect(setBadge('abc', {})).toBe(0);
    const bad = { navigator: { setAppBadge() { throw new Error('nope'); } }, document: { title: 'T' } };
    expect(() => setBadge(1, bad)).not.toThrow();
  });
});

describe('vibrate', () => {
  it('uses the pattern for the kind, and does nothing where unsupported', () => {
    const v = vi.fn(() => true);
    expect(vibrate('lead', { navigator: { vibrate: v } })).toBe(true);
    expect(v).toHaveBeenCalledWith(PATTERNS.lead);
    vibrate('nope', { navigator: { vibrate: v } }); expect(v).toHaveBeenLastCalledWith(PATTERNS.default);
    expect(vibrate('lead', { navigator: {} })).toBe(false);
    expect(vibrate('lead', {})).toBe(false);
    expect(vibrate('lead', { navigator: { vibrate() { throw new Error('x'); } } })).toBe(false);
  });
});

function fakeAudio(state = 'running') {
  const calls = { osc: 0, resume: 0 };
  class Ctx {
    constructor() { this.state = state; this.currentTime = 0; this.destination = {}; }
    resume() { calls.resume += 1; return Promise.resolve(); }
    createOscillator() { calls.osc += 1; return { type: '', frequency: {}, connect() {}, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  }
  return { env: { AudioContext: Ctx }, calls };
}
describe('sound', () => {
  it('plays tones at the chosen volume, and not when off, silent or at volume 0', () => {
    let prefs = { enabled: true, volume: 0.5, silent: false };
    const a = fakeAudio(); const s = createSound({ env: a.env, getPrefs: () => prefs });
    expect(s.play('lead')).toBe(true); expect(a.calls.osc).toBe(2);
    prefs = { ...prefs, silent: true }; expect(s.play('lead')).toBe(false);
    prefs = { ...prefs, silent: false, enabled: false }; expect(s.play('lead')).toBe(false);
    expect(s.play('lead', { force: true })).toBe(true); // the preview button
    prefs = { enabled: true, volume: 0, silent: false }; expect(s.play('lead')).toBe(false);
  });
  it('silent mode beats the preview button too', () => {
    const a = fakeAudio(); const s = createSound({ env: a.env, getPrefs: () => ({ enabled: true, volume: 1, silent: true }) });
    expect(s.play('error', { force: true })).toBe(false);
  });
  it('plays nothing until the browser lets audio start (autoplay policy), and unlocks on the first gesture', () => {
    const a = fakeAudio('suspended'); const s = createSound({ env: a.env });
    expect(s.play('lead')).toBe(false);
    expect(a.calls.resume).toBeGreaterThan(0);
    const listeners = {};
    const env = { ...a.env, document: { addEventListener: (e, f) => { listeners[e] = f; }, removeEventListener: vi.fn() } };
    const s2 = createSound({ env }); s2.armOnFirstGesture(); listeners.pointerdown();
    expect(env.document.removeEventListener).toHaveBeenCalled();
  });
  it('is silent (no throw) where Web Audio does not exist', () => {
    expect(createSound({ env: {} }).play('lead')).toBe(false);
  });
});
