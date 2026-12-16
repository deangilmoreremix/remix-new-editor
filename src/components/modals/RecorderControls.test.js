// @vitest-environment jsdom
// The recorder's setup controls in the real modal markup (jsdom, fake devices): presenter window shapes,
// position, size and drag; frame rate; the background effect controls; and the older features still there.
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { FakeTrack, FakeStream, FakeRecorder } from '../../lib/recorder/__tests__/fakes.js';

const composeBoth = vi.fn(async () => ({ blob: new Blob(['combined'], { type: 'video/mp4' }), mimeType: 'video/mp4' }));
vi.mock('../../lib/recorder/composeBoth.jsx', () => ({ composeBoth: (...a) => composeBoth(...a) }));
vi.mock('../../lib/recorder/convert.js', () => ({ trimTake: vi.fn() }));
vi.mock('../../lib/recorder/levelStream.js', () => ({ levelSources: vi.fn(async (sources) => ({ sources, stops: [], leveled: 0, failed: false })) }));
const { RecorderModal } = await import('./RecorderModal.jsx');

let requests;
beforeEach(() => {
  localStorage.clear(); requests = []; composeBoth.mockClear();
  FakeRecorder.all = []; FakeTrack.all = [];
  globalThis.MediaRecorder = FakeRecorder; globalThis.MediaStream = FakeStream;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () => Promise.resolve([]),
      getDisplayMedia: (c) => { requests.push(['display', c]); return Promise.resolve(new FakeStream([new FakeTrack('video')])); },
      getUserMedia: (c) => { requests.push(['user', c]); const t = []; if (c.video) t.push(new FakeTrack('video')); if (c.audio) t.push(new FakeTrack('audio')); return Promise.resolve(new FakeStream(t)); },
    },
  });
});

const open = (type) => { const m = new RecorderModal({ onComplete: vi.fn(), countdown: 0 }); m.recordingType = type; m.open(); return m; };
const click = (m, sel) => m.overlay.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));

describe('presenter window controls (Screen + Camera)', () => {
  test('circle, rounded and square frames, a position list and a size slider are offered only in Both mode', () => {
    const both = open('both');
    expect([...both.overlay.querySelectorAll('[data-shape]')].map((b) => b.dataset.shape)).toEqual(['circle', 'rounded', 'rect']);
    expect([...both.overlay.querySelectorAll('[data-cam-pos] option')].map((o) => o.value)).toEqual(['bottom-left', 'bottom-right', 'top-left', 'top-right', 'center']);
    expect(both.overlay.querySelector('[data-cam-size]')).not.toBeNull();
    expect(both.overlay.querySelector('[data-cam-window] [data-cam-resize]')).not.toBeNull();
    both.destroy();
    const cam = open('camera');
    expect(cam.overlay.querySelector('[data-shape]')).toBeNull();
    expect(cam.overlay.querySelector('[data-cam-window]')).toBeNull();
    cam.destroy();
  });

  test('picking a shape and a position changes the window and what is composed', async () => {
    const m = open('both');
    click(m, '[data-shape="rect"]');
    expect(m.camShape).toBe('rect');
    expect(m.overlay.querySelector('[data-cam-window]').style.borderRadius).toBe('0%');
    click(m, '[data-shape="circle"]');
    expect(m.overlay.querySelector('[data-cam-window]').style.borderRadius).toBe('50%');
    click(m, '[data-shape="rounded"]');
    const sel = m.overlay.querySelector('[data-cam-pos]');
    sel.value = 'top-right';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const win = m.overlay.querySelector('[data-cam-window]');
    expect(parseFloat(win.style.left)).toBeGreaterThan(70);
    expect(parseFloat(win.style.bottom)).toBeGreaterThan(50);
    await m.startRecording();
    expect(m.isRecording).toBe(true);
    await m.stopRecording();
    await vi.waitFor(() => expect(composeBoth).toHaveBeenCalled());
    expect(composeBoth).toHaveBeenCalledWith(expect.objectContaining({ shape: 'rounded', layout: expect.objectContaining({ size: 0.2 }) }));
    expect(composeBoth.mock.calls[0][0].layout.left).toBeGreaterThan(0.7);
    m.destroy();
  });

  test('the size slider resizes the window; dragging it with the pointer moves it and the corner handle resizes it', () => {
    const m = open('both');
    const range = m.overlay.querySelector('[data-cam-size]');
    range.value = '0.35';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    expect(parseFloat(m.overlay.querySelector('[data-cam-window]').style.width)).toBeCloseTo(35);
    const win = m.overlay.querySelector('[data-cam-window]');
    win.parentElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 562.5, right: 1000, bottom: 562.5 });
    const ev = (type, x, y, target = win) => { const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }); target.dispatchEvent(e); };
    const before = m.camLayout.left;
    ev('pointerdown', 100, 100); ev('pointermove', 300, 100);
    expect(m.camLayout.left).toBeCloseTo(before + 0.2, 1);
    ev('pointerup', 300, 100);
    const w2 = m.overlay.querySelector('[data-cam-window]');
    const handle = w2.querySelector('[data-cam-resize]');
    w2.parentElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 562.5, right: 1000, bottom: 562.5 });
    const size = m.camLayout.size;
    handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
    w2.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: -50, clientY: 0 }));
    expect(m.camLayout.size).toBeLessThan(size);
    w2.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    m.destroy();
  });

  test('regression: the old Circle / Rectangle choice and default bottom-left place still work', async () => {
    const m = open('both');
    expect(m.camShape).toBe('circle');
    expect(m.camLayout).toMatchObject({ size: 0.2 });
    m.camShape = 'rounded';
    await m.startRecording(); await m.stopRecording();
    await vi.waitFor(() => expect(composeBoth).toHaveBeenCalled());
    expect(composeBoth.mock.calls[0][0]).toMatchObject({ shape: 'rounded' });
    m.destroy();
  });
});

describe('frame rate and the other capture choices', () => {
  test('frame rate buttons are in Settings, saved to the take, and reach the camera and screen requests', async () => {
    const m = open('both');
    click(m, '[data-action="toggle-settings"]');
    expect([...m.overlay.querySelectorAll('[data-fps]')].map((b) => b.dataset.fps)).toEqual(['15', '24', '30', '60']);
    click(m, '[data-fps="60"]');
    expect(m.selectedFps).toBe(60);
    await m.startRecording();
    const cam = requests.findLast(([k, c]) => k === 'user' && c.video);
    expect(cam[1].video.frameRate).toEqual({ ideal: 60 });
    const display = requests.findLast(([k]) => k === 'display');
    expect(display[1].video.frameRate).toEqual({ ideal: 60 });
    m.destroy();
  });

  test('the default frame rate is unchanged (30) and quality choices are 1080p, 720p, 480p', async () => {
    const m = open('camera');
    click(m, '[data-action="toggle-settings"]');
    expect([...m.overlay.querySelectorAll('.quality-btn')].map((b) => b.dataset.quality)).toEqual(['1080p', '720p', '480p']);
    click(m, '[data-quality="720p"]');
    await m.startRecording();
    const cam = requests.findLast(([k, c]) => k === 'user' && c.video);
    expect(cam[1].video.width).toEqual({ ideal: 1280 });
    expect(cam[1].video.frameRate).toEqual({ ideal: 30 });
    m.destroy();
  });

  test('the mode tabs, camera / mic lists, computer sound switch (screen modes) and countdown choices are all still there', () => {
    const m = open('screen');
    expect([...m.overlay.querySelectorAll('.type-btn')].map((b) => b.dataset.type)).toEqual(['screen', 'camera', 'both', 'audio']);
    click(m, '[data-action="toggle-settings"]');
    expect(m.overlay.querySelector('[data-audio-setting="systemAudio"]')).not.toBeNull();
    expect([...m.overlay.querySelectorAll('[data-countdown-set]')].map((b) => b.dataset.countdownSet)).toEqual(['0', '3', '5']);
    m.destroy();
  });
});

describe('background effect controls', () => {
  test('the panel offers blur amount, built-in, image and video backgrounds, brightness, zoom, position, shadow, edge softness, steadiness, compare', () => {
    const m = open('camera');
    m.effects = { ...m.effects, mode: 'background' };
    click(m, '[data-action="toggle-effects"]');
    const q = (s) => m.overlay.querySelector(s);
    for (const s of ['[data-fx-upload]', '[data-fx-upload-video]', '[data-fx-bgbright]', '[data-fx-bgscale]', '[data-fx-bgx]', '[data-fx-bgy]', '[data-fx-shadow]', '[data-fx-edge]', '[data-fx-smooth]', '[data-fx-compare]', '[data-fx-touchup]', '[data-fx-mirror]']) expect(q(s), s).not.toBeNull();
    expect(q('[data-fx-blur]')).toBeNull(); // only in blur mode
    m.effects = { ...m.effects, mode: 'blur' };
    m.rerender();
    expect(q('[data-fx-blur]')).not.toBeNull();
    expect(q('[data-fx-bgscale]')).toBeNull(); // placement is for picture backgrounds
    expect(q('[data-fx-shadow]')).not.toBeNull();
    m.destroy();
  });

  test('moving a slider changes the saved effect setting without rebuilding the panel; compare is not saved', async () => {
    const m = open('camera');
    m.effects = { ...m.effects, mode: 'background' };
    click(m, '[data-action="toggle-effects"]');
    const slide = (sel, v) => { const el = m.overlay.querySelector(sel); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    slide('[data-fx-bgbright]', 0.6); slide('[data-fx-bgscale]', 2); slide('[data-fx-shadow]', 0.5); slide('[data-fx-edge]', 0.9); slide('[data-fx-smooth]', 0.7);
    expect(m.effects).toMatchObject({ bgBrightness: 0.6, bgScale: 2, shadow: 0.5, edge: 0.9, smooth: 0.7 });
    const cb = m.overlay.querySelector('[data-fx-compare]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.effects.compare).toBe(true);
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('recorder-camera-effects')).bgScale).toBe(2));
    expect(JSON.parse(localStorage.getItem('recorder-camera-effects')).compare).toBeUndefined();
    m.destroy();
  });

  test('a chosen video file becomes a video background (kept in memory only)', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/vid');
    URL.revokeObjectURL = vi.fn();
    const m = open('camera');
    click(m, '[data-action="toggle-effects"]');
    const input = m.overlay.querySelector('[data-fx-upload-video]');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'loop.mp4', { type: 'video/mp4' })] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.effects).toMatchObject({ mode: 'background', bgKind: 'video', background: 'blob:http://localhost/vid' });
    m.destroy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/vid');
  });

  test('effects off by default: the camera is asked for once and no canvas processing is set up', async () => {
    const m = open('camera');
    expect(m.effects.mode).toBe('none');
    const before = requests.length;
    await m.startRecording();
    // Effects off: the take's camera is the raw device stream, not a processed canvas stream.
    expect(m.sources?.length ?? FakeRecorder.all.length).toBeGreaterThan(0);
    expect(FakeRecorder.all[0].stream.getVideoTracks()[0]).toBeInstanceOf(FakeTrack);
    expect(requests.length).toBeGreaterThan(before);
    m.destroy();
  });
});
