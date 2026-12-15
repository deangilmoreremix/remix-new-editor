// @vitest-environment jsdom
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { FakeTrack, FakeStream, FakeRecorder } from '../../lib/recorder/__tests__/fakes.js';

vi.mock('../../lib/recorder/composeBoth.jsx', () => ({ composeBoth: vi.fn() }));
vi.mock('../../lib/recorder/convert.js', () => ({ trimTake: vi.fn() }));
vi.mock('../../lib/recorder/levelStream.js', () => ({ levelSources: vi.fn(async (sources) => ({ sources, stops: [], leveled: 0, failed: false })) }));
// The models are not downloaded in a test: the loader is replaced, and the question is answered by the test.
vi.mock('../../lib/outreach/vision/loader.js', () => ({ vision: { run: vi.fn(async () => ({ faces: [], hands: [] })) } }));
let answer = true;
const askConfirm = vi.fn(async () => answer);
vi.mock('../outreach/AskDialog.js', () => ({ askConfirm: (...a) => askConfirm(...a) }));
const { RecorderModal } = await import('./RecorderModal.jsx');

function makeModal(type = 'camera', opts = {}) {
  const modal = new RecorderModal({ onComplete: vi.fn(), countdown: 0, ...opts });
  modal.recordingType = type;
  modal.updateBody = () => {}; modal.setupEventListeners = () => {};
  modal.overlay = document.createElement('div'); modal.close = () => {};
  modal.rerender = vi.fn();
  return modal;
}

beforeEach(() => {
  localStorage.clear(); answer = true; askConfirm.mockClear();
  globalThis.MediaRecorder = FakeRecorder; globalThis.MediaStream = FakeStream;
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: () => Promise.resolve([]), getUserMedia: () => Promise.resolve(new FakeStream([new FakeTrack('video'), new FakeTrack('audio')])) } });
});

describe('Recorder presenter help (optional)', () => {
  test('is off by default, offered only with a camera, and shows no strip', () => {
    const cam = makeModal('camera');
    const html = cam.renderSettingsPanel();
    expect(html).toContain('data-assist="coach"'); expect(html).toContain('data-assist="gestures"');
    expect(html).not.toMatch(/data-assist="coach"[^>]*checked/); expect(html).not.toMatch(/data-assist="gestures"[^>]*checked/);
    expect(html).not.toContain('data-gesture-map-box');
    expect(cam.renderLiveStrip()).toBe('');
    expect(makeModal('screen').renderSettingsPanel()).not.toContain('data-assist');
    expect(makeModal('audio').renderSettingsPanel()).not.toContain('data-assist');
  });

  test('turning gestures on asks first, remembers a yes, and shows the mapping for every gesture', async () => {
    const m = makeModal();
    await m.setAssist('gestures', true);
    expect(askConfirm).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(askConfirm.mock.calls[0][0].details)).toMatch(/could not be verified/);
    expect(m.gesture.on).toBe(true);
    expect(JSON.parse(localStorage.getItem('outreach-gesture-controls')).on).toBe(true);
    expect(localStorage.getItem('outreach-vision-consent:gesture')).toBe('1');
    const html = m.renderSettingsPanel();
    expect((html.match(/data-gesture-map="/g) || []).length).toBe(7);
    expect(html).toMatch(/Hold a gesture/);
    m.assist?.stop();
  });

  test('a "not now" leaves it off and says why', async () => {
    answer = false;
    const m = makeModal();
    await m.setAssist('coach', true);
    expect(m.coachOn).toBe(false); expect(localStorage.getItem('recorder-live-coach')).toBeNull();
    expect(m.renderSettingsPanel()).toMatch(/Not switched on: the model was not downloaded/);
  });

  test('coaching is remembered and asks only once per model', async () => {
    const m = makeModal();
    await m.setAssist('coach', true);
    expect(m.coachOn).toBe(true); expect(localStorage.getItem('recorder-live-coach')).toBe('1');
    await m.setAssist('coach', false); await m.setAssist('coach', true);
    expect(askConfirm).toHaveBeenCalledTimes(1);
    m.assist?.stop();
  });

  test('changing what a gesture does is saved and unknown actions are refused', () => {
    const m = makeModal();
    m.setGestureMap('ILoveYou', 'nextLine');
    expect(m.gesture.map.ILoveYou).toBe('nextLine');
    expect(JSON.parse(localStorage.getItem('outreach-gesture-controls')).map.ILoveYou).toBe('nextLine');
    m.setGestureMap('ILoveYou', 'launch-rockets');
    expect(m.gesture.map.ILoveYou).toBe('nextLine');
    m.setGestureMap('Wave', 'stop');
    expect(m.gesture.map.Wave).toBeUndefined();
  });

  test('hints and the hold bar are drawn in the strip', () => {
    const m = makeModal();
    m.coachOn = true; m.gesture = { ...m.gesture, on: true };
    m.hints = [{ id: 'gone', text: 'Your face is out of the picture.' }];
    m.gestureProgress = { gesture: 'Closed_Fist', action: 'stop', fraction: 0.5 };
    const html = m.renderLiveStrip();
    expect(html).toContain('role="status"'); expect(html).toContain('Your face is out of the picture.');
    expect(html).toContain('Closed fist'); expect(html).toContain('Stop the recording'); expect(html).toContain('width:50%');
  });

  test('marks keep their place after a trim and drop out when trimmed away', () => {
    const m = makeModal();
    m.marks = [{ t: 5, kind: 'good' }, { t: 20, kind: 'edit' }, { t: 58, kind: 'good' }];
    expect(m.takeMarks()).toEqual([{ kind: 'good', t: 5 }, { kind: 'edit', t: 20 }, { kind: 'good', t: 58 }]);
    m.trim = { start: 10, end: 40 };
    m.trimmedSeconds = () => 30;
    expect(m.takeMarks()).toEqual([{ kind: 'edit', t: 10 }]);
  });

  test('the "move the teleprompter on" gesture jumps to the next line', () => {
    const m = makeModal('camera', { script: 'one two three four\nfive six seven eight\nnine ten eleven twelve' });
    m.prompter = { ...m.prompter, wpm: 60, on: true };
    m.paintPrompter = vi.fn();
    const seen = [];
    m.prompterClock.onFrame((ms) => seen.push(ms));
    m.prompterClock.seek(1500); // inside the first line
    m.advanceTeleprompter();
    expect(m.prompterClock.elapsed()).toBe(4000); // 4 words at 60 a minute
    m.advanceTeleprompter();
    expect(m.prompterClock.elapsed()).toBe(8000);
  });

  test('a remembered coaching choice starts when the type changes from screen to camera', async () => {
    const m = makeModal('screen');
    m.coachOn = true; // remembered from an earlier recording
    await m.syncAssist();
    expect(m.assist).toBeFalsy(); // a screen-only recording has no camera to read
    m.setRecordingType('camera');
    await new Promise((r) => setTimeout(r, 20));
    expect(m.assist).toBeTruthy();
    m.setRecordingType('screen');
    expect(m.hints).toEqual([]);
    m.assist?.stop();
  });
});
