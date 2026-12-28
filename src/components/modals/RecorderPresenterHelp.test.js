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

describe('Recorder eye-contact coach (VO-08)', () => {
  const face = (o) => ({ pts: o });
  test('is OFF by default and offered only with a camera; no strip and no model until switched on', () => {
    const cam = makeModal('camera');
    expect(cam.gaze.on).toBe(false);
    const html = cam.renderSettingsPanel();
    expect(html).toContain('data-assist="gaze"'); expect(html).not.toMatch(/data-assist="gaze"[^>]*checked/);
    expect(html).not.toContain('data-gaze-controls');
    expect(cam.renderLiveStrip()).toBe('');
    expect(makeModal('screen').renderSettingsPanel()).not.toContain('data-assist="gaze"');
    expect(html).toMatch(/does not change your video/);
  });
  test('switching it on asks to download the one face model, remembers the choice, and shows sensitivity and calibration', async () => {
    const m = makeModal();
    await m.setAssist('gaze', true);
    expect(askConfirm).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('outreach-gaze-coach')).toBe('1');
    expect(m.gazeCoach).toBeTruthy();
    const html = m.renderSettingsPanel();
    expect(html).toContain('data-gaze-sensitivity'); expect(html).toContain('data-gaze-calibrate'); expect(html).not.toContain('data-gaze-reset');
    expect(m.renderLiveStrip()).toContain('data-gaze-chip');
    m.setGazeSensitivity('strict');
    expect(localStorage.getItem('outreach-gaze-sensitivity')).toBe('strict');
    m.assist?.stop();
  });
  test('a "not now" leaves it off', async () => {
    answer = false;
    const m = makeModal();
    await m.setAssist('gaze', true);
    expect(m.gaze.on).toBe(false); expect(localStorage.getItem('outreach-gaze-coach')).toBeNull(); expect(m.gazeCoach).toBeFalsy();
  });
  test('the chip shows the state with an "estimated" label, and the lens marker is DOM only (a strip over the preview, never a canvas or stream)', () => {
    const m = makeModal(); m.gaze = { ...m.gaze, on: true };
    m.gazeView = { state: 'reading', marker: { x: 0.2, y: 0.6 }, warning: { text: 'You are reading. Move the script closer.' }, calibration: null };
    const html = m.renderLiveStrip();
    expect(html).toContain('data-gaze-state="reading"'); expect(html).toContain('Reading'); expect(html).toContain('(estimated)');
    expect(html).toContain('data-gaze-lens'); expect(html).toContain('You are reading');
    expect(html).toContain('pointer-events:none'); // the strip never catches clicks meant for the recorder
    expect(html).not.toMatch(/<canvas|<video/);
  });
  test('while reading, one-click teleprompter changes appear and apply to the existing settings', () => {
    const m = makeModal(); m.gaze = { ...m.gaze, on: true };
    m.prompter = { ...m.prompter, on: true, script: 'Line one', position: 'bottom', fontSize: 28 };
    m.rerender = vi.fn();
    m.gazeView = { state: 'reading', marker: null, warning: null, calibration: null };
    const html = m.renderLiveStrip();
    expect(html).toContain('data-gaze-apply="position-top"'); expect(html).toContain('data-gaze-apply="width-narrow"'); expect(html).toContain('data-gaze-apply="font-smaller"');
    m.applyGazeAdvice('position-top'); m.applyGazeAdvice('width-narrow'); m.applyGazeAdvice('font-smaller');
    expect(m.prompter.position).toBe('top'); expect(m.prompter.width).toBe('narrow'); expect(m.prompter.fontSize).toBe(24);
    expect(JSON.parse(localStorage.getItem('recorder-teleprompter')).width).toBe('narrow');
    expect(m.renderPrompterOverlay()).toContain('left:28%');
    m.gazeView = { state: 'looking', marker: null, warning: null, calibration: null };
    expect(m.gazeAdvice()).toEqual([]); // nothing to suggest once it is fine and the script is at the top
  });
  test('calibration: only before recording, stores the result, and reset clears it', () => {
    const m = makeModal(); m.gaze = { ...m.gaze, on: true }; m.gazeCoach = { startCalibration: vi.fn(), setCalibration: vi.fn(), setSensitivity: vi.fn() }; m.rerender = vi.fn();
    m.isRecording = true; m.startGazeCalibration();
    expect(m.gazeCoach.startCalibration).not.toHaveBeenCalled(); expect(m.gazeNote).toMatch(/before you start/);
    m.isRecording = false; m.startGazeCalibration();
    expect(m.gazeCoach.startCalibration).toHaveBeenCalled();
    m.finishCalibration({ ok: true, offset: { gaze: 0.05, turn: 0, down: 0.1 }, spread: { gaze: 0.01, turn: 0.01, down: 0.01 }, widen: { gaze: 1, turn: 1, down: 1 }, n: 20 });
    expect(JSON.parse(localStorage.getItem('outreach-gaze-calibration')).offset.down).toBe(0.1);
    expect(m.renderSettingsPanel()).toContain('data-gaze-reset');
    m.resetGazeCalibration();
    expect(localStorage.getItem('outreach-gaze-calibration')).toBeNull();
    m.finishCalibration({ ok: false, message: 'Keep still.' });
    expect(m.gazeNote).toBe('Keep still.');
  });
  test('closing the modal stops the coach and frees the face task', async () => {
    const m = makeModal(); m.gaze = { ...m.gaze, on: true };
    const reset = vi.fn(); m.gazeCoach = { reset };
    m.destroy?.();
    expect(reset).toHaveBeenCalled(); expect(m.gazeCoach).toBeNull();
  });
  void face;
});
