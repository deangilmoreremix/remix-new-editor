// @vitest-environment jsdom
// An autoplayed muted video is not a play: nothing is recorded until the visitor interacts (Task 08 gaps).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { VideoPlayer } from '../editor/components.jsx';
import { PageContext, ViewerContext } from '../editor/context.js';
import { renderLandingPage } from '../render.js';
import { defaultConfig } from '../templates.js';
import { createPlayIntent } from '../enhance/playIntent.js';

afterEach(cleanup);
beforeEach(() => { try { globalThis.sessionStorage.clear(); } catch { /* none */ } });
const VIDEO = 'https://x.supabase.co/storage/v1/object/public/uploads/u/clip.mp4';

function wire(v, { duration = 100 } = {}) {
  let time = 0; let paused = true;
  Object.defineProperty(v, 'currentTime', { configurable: true, get: () => time, set: (x) => { time = x; } });
  Object.defineProperty(v, 'duration', { configurable: true, get: () => duration });
  Object.defineProperty(v, 'paused', { configurable: true, get: () => paused });
  Object.defineProperty(v, 'ended', { configurable: true, get: () => false });
  v.play = vi.fn(() => { paused = false; return Promise.resolve(); });
  return {
    start() { paused = false; v.dispatchEvent(new Event('play')); },
    tick(t) { time = t; v.dispatchEvent(new Event('timeupdate')); },
    walk(from, to) { for (let t = from; t <= to; t += 1) this.tick(t); },
  };
}
const rec = () => ({ onPlay: vi.fn(), onProgress: vi.fn(), onComplete: vi.fn(), onPlayerChange: vi.fn() });

describe('createPlayIntent', () => {
  it('no autoplay is never gated; autoplay is gated until the first engage', () => {
    expect(createPlayIntent({ autoplay: false }).gated()).toBe(false);
    const i = createPlayIntent({ autoplay: true });
    expect(i.gated()).toBe(true);
    expect(i.engage()).toBe(true);
    expect(i.engage()).toBe(false);
    expect(i.gated()).toBe(false);
    i.reset(); expect(i.gated()).toBe(true);
  });
});

describe('editable page player', () => {
  const mount = (viewer, handlers, preview = false) => render(<PageContext.Provider value={{ page: { id: 'p1', video_url: VIDEO }, tokens: {}, handlers, preview }}><ViewerContext.Provider value={viewer}><VideoPlayer /></ViewerContext.Provider></PageContext.Provider>);

  it('autoplay: playing and walking past milestones records nothing', () => {
    const h = rec(); const { container } = mount({ autoplay: 'yes' }, h);
    const v = container.querySelector('video'); const w = wire(v);
    act(() => w.start()); act(() => w.walk(0, 90)); act(() => { v.dispatchEvent(new Event('ended')); });
    expect(h.onPlay).not.toHaveBeenCalled(); expect(h.onProgress).not.toHaveBeenCalled(); expect(h.onComplete).not.toHaveBeenCalled(); expect(h.onPlayerChange).not.toHaveBeenCalled();
  });
  it('autoplay: the first press records the play once; milestones then follow the walked rule', () => {
    const h = rec(); const { container } = mount({ autoplay: 'yes' }, h);
    const v = container.querySelector('video'); const w = wire(v);
    act(() => w.start()); act(() => w.walk(0, 30));
    expect(h.onProgress).not.toHaveBeenCalled();
    act(() => { fireEvent.pointerDown(v); fireEvent.pointerDown(v); });
    expect(h.onPlay).toHaveBeenCalledTimes(1);
    act(() => w.walk(31, 55));
    expect(h.onProgress.mock.calls.map((c) => c[0])).toEqual(['progress_50']);   // 25% was passed before the interaction: not credited
  });
  it('autoplay: unmuting counts as interaction', () => {
    const h = rec(); const { container } = mount({ autoplay: 'yes' }, h);
    const v = container.querySelector('video'); const w = wire(v);
    act(() => w.start());
    act(() => { v.muted = false; v.volume = 1; v.dispatchEvent(new Event('volumechange')); });
    expect(h.onPlay).toHaveBeenCalledTimes(1);
  });
  it('autoplay: a key press on the player counts', () => {
    const h = rec(); const { container } = mount({ autoplay: 'yes' }, h);
    const v = container.querySelector('video'); const w = wire(v);
    act(() => w.start()); act(() => { fireEvent.keyDown(v, { key: ' ' }); });
    expect(h.onPlay).toHaveBeenCalledTimes(1);
  });
  it('no autoplay: a play records at once, as before', () => {
    const h = rec(); const { container } = mount({}, h);
    const v = container.querySelector('video'); const w = wire(v);
    act(() => w.start());
    expect(h.onPlay).toHaveBeenCalledTimes(1);
    act(() => w.walk(0, 30)); expect(h.onProgress).toHaveBeenCalled();
  });
  it('editor preview records nothing', () => {
    const h = rec(); const { container } = mount({ autoplay: 'yes' }, h, true);
    const v = container.querySelector('video'); const w = wire(v);
    act(() => w.start()); act(() => { fireEvent.pointerDown(v); });
    expect(h.onPlay).not.toHaveBeenCalled();
  });
});

describe('template player (render.js)', () => {
  const page = (cfg) => ({ id: 'abc12345', title: 'Launch', video_url: VIDEO, config: cfg });
  it('autoplay records nothing until a gesture, then the play once', () => {
    const h = rec(); const view = renderLandingPage({ page: page({ ...defaultConfig('clean'), autoplay: true }), tokens: {}, handlers: h });
    const w = wire(view.video);
    w.start(); w.walk(0, 40); view.video.dispatchEvent(new Event('ended'));
    expect(h.onPlay).not.toHaveBeenCalled(); expect(h.onProgress).not.toHaveBeenCalled(); expect(h.onComplete).not.toHaveBeenCalled();
    view.root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(h.onPlay).toHaveBeenCalledTimes(1);
    view.destroy();
  });
  it('no autoplay: unchanged', () => {
    const h = rec(); const view = renderLandingPage({ page: page(defaultConfig('clean')), tokens: {}, handlers: h });
    const w = wire(view.video); w.start();
    expect(h.onPlay).toHaveBeenCalledTimes(1);
    view.destroy();
  });
});
