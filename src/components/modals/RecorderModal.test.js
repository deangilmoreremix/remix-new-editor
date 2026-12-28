// @vitest-environment jsdom
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { FakeTrack, FakeStream, FakeRecorder, blobText } from '../../lib/recorder/__tests__/fakes.js';

// Combining a Both take renders video in the browser (WebCodecs); jsdom can't, so it is faked here
// and checked for real in a browser run.
const composeBoth = vi.fn(async () => ({ blob: new Blob(['combined'], { type: 'video/mp4' }), mimeType: 'video/mp4' }));
vi.mock('../../lib/recorder/composeBoth.jsx', () => ({ composeBoth: (...a) => composeBoth(...a) }));
// Trimming re-muxes with Mediabunny (needs real media); faked here, run for real in the browser check.
const trimTake = vi.fn(async (blob, { start, end }) => new Blob([`trimmed ${start}-${end}`], { type: blob.type }));
vi.mock('../../lib/recorder/convert.js', () => ({ trimTake: (...a) => trimTake(...a) }));
// The voice leveler needs a real AudioWorklet; its own tests fake the audio graph (levelStream.test.js).
const levelSources = vi.fn(async (sources) => ({ sources, stops: [], leveled: 0, failed: false }));
vi.mock('../../lib/recorder/levelStream.js', () => ({ levelSources: (...a) => levelSources(...a) }));
const rnnoiseSources = vi.fn(async (sources) => ({ sources, stops: [], cleaned: 0, failed: false, reason: '' }));
vi.mock('../../lib/recorder/rnnoiseStream.js', () => ({ rnnoiseSources: (...a) => rnnoiseSources(...a) }));
// The modal builds gain + noise removal + leveler through liveChain.js (one audio context, which needs a real AudioWorklet): the faked single stages stand in for it.
vi.mock('../../lib/recorder/liveChain.js', async () => { const { chainFromStages } = await import('../../lib/recorder/__tests__/stageAdapter.js'); return { buildLiveChains: (...a) => chainFromStages({ rnnoiseSources, levelSources })(...a) }; });
const { RecorderModal } = await import('./RecorderModal.jsx');

let requests;
function installMedia({ micDenied = false } = {}) {
  requests = [];
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () => Promise.resolve([]),
      getDisplayMedia: (c) => { requests.push(['display', c]); return Promise.resolve(new FakeStream([new FakeTrack('video')])); },
      getUserMedia: (c) => {
        requests.push(['user', c]);
        if (c.audio && !c.video && micDenied) return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
        const tracks = [];
        if (c.video) tracks.push(new FakeTrack('video'));
        if (c.audio) tracks.push(new FakeTrack('audio'));
        return Promise.resolve(new FakeStream(tracks));
      },
    },
  });
}

function makeModal(type) {
  const onComplete = vi.fn();
  const modal = new RecorderModal({ onComplete, countdown: 0 });
  modal.recordingType = type;
  // Only the capture logic is under test, not the modal chrome.
  modal.updateBody = () => {};
  modal.setupEventListeners = () => {};
  modal.overlay = document.createElement('div');
  modal.close = () => {};
  return { modal, onComplete };
}

beforeEach(() => {
  FakeRecorder.all = [];
  FakeTrack.all = [];
  composeBoth.mockClear();
  globalThis.MediaRecorder = FakeRecorder;
  globalThis.MediaStream = FakeStream;
  installMedia();
});

describe('RecorderModal on the Remotion Recorder engine', () => {
  test('exposes Screen, Camera, Both and Audio modes', () => {
    const { modal } = makeModal('screen');
    const html = modal.renderBody();
    for (const label of ['Screen', 'Camera', 'Screen + Camera', 'Audio']) expect(html).toContain(`>${label}<`);
  });

  test('camera mode records one file with the microphone, from one getUserMedia call', async () => {
    const { modal, onComplete } = makeModal('camera');
    await modal.startRecording();
    expect(modal.isRecording).toBe(true);
    expect(FakeRecorder.all).toHaveLength(1);
    expect(FakeRecorder.all[0].stream.getAudioTracks()).toHaveLength(1);
    await modal.stopRecording();
    modal.useRecording();
    await vi.waitFor(() => expect(onComplete).toHaveBeenCalled());
    const result = onComplete.mock.calls[0][0];
    expect(result).toMatchObject({ type: 'camera', hasAudio: true, tracks: {} });
    expect(result.blob).toBeInstanceOf(Blob);
  });

  test('screen mode adds the microphone to the screen stream', async () => {
    const { modal } = makeModal('screen');
    await modal.startRecording();
    expect(requests.map(r => r[0])).toEqual(['display', 'user']);
    expect(FakeRecorder.all[0].stream.getVideoTracks()).toHaveLength(1);
    expect(FakeRecorder.all[0].stream.getAudioTracks()).toHaveLength(1);
  });

  test('both mode records camera and screen as separate files, then combines them', async () => {
    const { modal, onComplete } = makeModal('both');
    modal.camShape = 'rounded';
    await modal.startRecording();
    expect(FakeRecorder.all).toHaveLength(2);
    // The microphone rides on the camera take; the screen take is silent.
    expect(FakeRecorder.all[0].stream.getAudioTracks()).toHaveLength(1);
    expect(FakeRecorder.all[1].stream.getAudioTracks()).toHaveLength(0);
    await modal.stopRecording();
    expect(composeBoth).toHaveBeenCalledWith(expect.objectContaining({ shape: 'rounded', screen: expect.any(Blob), camera: expect.any(Blob) }));
    await modal.useRecording();
    const result = onComplete.mock.calls[0][0];
    expect(result.type).toBe('both');
    expect(result.blob.type).toBe('video/mp4');
    expect(Object.keys(result.tracks).sort()).toEqual(['camera', 'screen']);
  });

  test('if combining fails, the camera take (with the voice) is used and the user is told', async () => {
    composeBoth.mockRejectedValueOnce(new Error('This browser cannot combine screen and camera into one video.'));
    const { modal } = makeModal('both');
    await modal.startRecording();
    await modal.stopRecording();
    expect(modal.recordedBlob).toBe(modal.trackBlobs.camera);
    expect(modal.notice).toMatch(/cannot combine/);
  });

  test('microphone off records without audio', async () => {
    const { modal } = makeModal('camera');
    modal.micEnabled = false;
    await modal.startRecording();
    expect(modal.hasAudio).toBe(false);
  });

  test('pause and resume apply to every source', async () => {
    const { modal } = makeModal('both');
    await modal.startRecording();
    modal.pauseRecording();
    expect(FakeRecorder.all.every(r => r.state === 'paused')).toBe(true);
    modal.resumeRecording();
    expect(FakeRecorder.all.every(r => r.state === 'recording')).toBe(true);
  });

  test('a refused permission is reported and leaves nothing running', async () => {
    installMedia({ micDenied: true });
    const { modal } = makeModal('audio');
    await modal.startRecording();
    expect(modal.isRecording).toBe(false);
    expect(modal.notice).toMatch(/Permission was denied/);
  });

  test('a blocked camera says how to allow it, and the screen is kept awake only during the take', async () => {
    installMedia();
    const wake = { release: vi.fn(async () => {}) };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: vi.fn(async () => wake) } });
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async ({ name }) => ({ state: name === 'camera' ? 'denied' : 'granted', addEventListener() {}, removeEventListener() {} }) } });
    const { modal } = makeModal('camera');
    await modal.startRecording();
    expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen');
    await modal.stopRecording();
    expect(wake.release).toHaveBeenCalled();
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    const { modal: second } = makeModal('camera');
    await second.startRecording();
    expect(second.notice).toMatch(/^Camera is blocked for .*Click the camera or lock icon/);
    delete navigator.wakeLock; delete navigator.permissions;
  });

  test('closing mid-take stops every camera, screen and mic track', async () => {
    const { modal } = makeModal('both');
    await modal.startRecording();
    modal.destroy();
    expect(FakeTrack.all.length).toBeGreaterThan(0);
    expect(FakeTrack.all.filter(t => !t.stopped)).toEqual([]);
    expect(FakeRecorder.all.every(r => r.state === 'inactive')).toBe(true);
  });

  test('in the real modal, one click starts one take and the mic toggle flips once', async () => {
    const modal = new RecorderModal({ onComplete: vi.fn(), countdown: 0 });
    modal.open();
    const click = (sel) => modal.overlay.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    click('.type-btn[data-type="camera"]');
    click('[data-action="toggle-mic"]');
    expect(modal.micEnabled).toBe(false);
    click('[data-action="toggle-mic"]');
    expect(modal.micEnabled).toBe(true);
    click('[data-action="start"]');
    await vi.waitFor(() => expect(modal.isRecording).toBe(true));
    expect(FakeRecorder.all).toHaveLength(1);
    modal.destroy();
  });

  test('Delete throws the take away; Restart records again', async () => {
    const { modal, onComplete } = makeModal('camera');
    await modal.startRecording();
    await modal.discardTake();
    expect(modal.isRecording).toBe(false);
    expect(modal.recordedBlob).toBe(null);
    // The recorded camera and mic are released (the live preview comes back on its own).
    expect(FakeRecorder.all[0].stream.getTracks().every((t) => t.stopped)).toBe(true);
    await modal.startRecording();
    const before = FakeRecorder.all.length;
    await modal.discardTake({ restart: true });
    expect(modal.isRecording).toBe(true);
    expect(FakeRecorder.all.length).toBe(before + 1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  test('Spotlight times are passed to the Both combine', async () => {
    const { modal } = makeModal('both');
    await modal.startRecording();
    modal.toggleSpotlight();
    modal.toggleSpotlight();
    expect(modal.spotlights).toHaveLength(1);
    expect(modal.spotlights[0].end).toBeGreaterThanOrEqual(modal.spotlights[0].start);
    modal.toggleSpotlight(); // left on: closed at stop
    await modal.stopRecording();
    const args = composeBoth.mock.calls[0][0];
    expect(args.spotlights).toHaveLength(2);
    expect(args.spotlights[1].end).not.toBeNull();
  });

  test('the teleprompter works in Screen mode too, and can float over other windows', async () => {
    const { modal } = makeModal('screen');
    modal.prompter = { ...modal.prompter, on: true, script: 'Hi there\nThis is the demo' };
    const html = modal.renderBody();
    expect(html).toContain('data-action="toggle-prompter"');
    expect(html).toContain('data-teleprompter');
    const doc = document.implementation.createHTMLDocument('pip');
    const win = { document: doc, addEventListener: vi.fn(), close: vi.fn() };
    window.documentPictureInPicture = { requestWindow: vi.fn(async () => win) };
    try {
      modal.rerender = () => {};
      await modal.openPrompterWindow();
      expect(window.documentPictureInPicture.requestWindow).toHaveBeenCalled();
      expect(doc.querySelector('[data-teleprompter-window] .tp-line').textContent).toBe('Hi there');
      modal.closePrompterWindow();
      expect(win.close).toHaveBeenCalled();
      expect(modal.pipWin).toBeNull();
    } finally { delete window.documentPictureInPicture; }
  });
});

describe('the recorder screens: countdown, devices, audio settings, review and trim', () => {
  const click = (modal, sel) => modal.overlay.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));

  test('opens full screen, titled for the mode, with the record button in the bottom bar', () => {
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera';
    modal.open();
    expect(modal.content.classList.contains('rec-modal')).toBe(true);
    expect(modal.overlay.querySelector('.modal-title').textContent).toBe('Record your camera');
    expect(modal.overlay.querySelector('.rec-bar [data-action="start"]')).not.toBeNull();
    // Quality lives in Settings and has no "Audio Only" duplicate of the Audio tab.
    expect(modal.overlay.querySelector('.quality-btn')).toBeNull();
    click(modal, '[data-action="toggle-settings"]');
    expect([...modal.overlay.querySelectorAll('.quality-btn')].map((b) => b.dataset.quality)).toEqual(['1080p', '720p', '480p']);
    modal.destroy();
  });

  test('the settings panel has the voice clean-up switches; computer sound only for screen modes', () => {
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera';
    modal.showSettings = true;
    let html = modal.renderBody();
    for (const k of ['noiseSuppression', 'echoCancellation', 'autoGainControl']) expect(html).toContain(`data-audio-setting="${k}"`);
    expect(html).not.toContain('data-audio-setting="systemAudio"');
    expect(html).toContain('data-action="mic-test"');
    modal.recordingType = 'screen';
    html = modal.renderBody();
    expect(html).toContain('data-audio-setting="systemAudio"');
    expect(html).not.toContain('class="quality-btn');
  });

  test('turning a switch off is saved and used for the take', async () => {
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera';
    modal.showSettings = true;
    modal.open();
    const box = modal.overlay.querySelector('[data-audio-setting="noiseSuppression"]');
    box.checked = false;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(modal.audio.noiseSuppression).toBe(false);
    expect(JSON.parse(localStorage.getItem('recorder-audio-settings')).noiseSuppression).toBe(false);
    await modal.startRecording();
    const camReq = requests.find(([k, c]) => k === 'user' && c.video && c.audio);
    expect(camReq[1].audio).toMatchObject({ noiseSuppression: false, echoCancellation: true });
    modal.destroy();
    localStorage.removeItem('recorder-audio-settings');
  });

  test('the chosen camera is the one recorded', async () => {
    const { modal } = makeModal('camera');
    modal.selectedCamera = 'cam-usb';
    await modal.startRecording();
    const camReq = requests.find(([k, c]) => k === 'user' && c.video);
    expect(camReq[1].video.deviceId).toEqual({ exact: 'cam-usb' });
  });

  test('cameras and microphones are listed by name', async () => {
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([
      { kind: 'videoinput', deviceId: 'cam-a', label: 'FaceTime HD' },
      { kind: 'videoinput', deviceId: 'cam-b', label: 'Logitech C920' },
      { kind: 'audioinput', deviceId: 'mic-a', label: 'Blue Yeti' },
    ]);
    const modal = new RecorderModal({ countdown: 0 });
    await modal.loadMicDevices();
    expect(modal.cameraList.map((c) => c.label)).toEqual(['FaceTime HD', 'Logitech C920']);
    expect(modal.selectedCamera).toBe('cam-a');
    expect(modal.selectedMic).toBe('mic-a');
    modal.recordingType = 'camera';
    expect(modal.renderBody()).toContain('Logitech C920');
  });

  test('3-2-1 runs on the live picture before the take; cancelling records nothing', async () => {
    vi.useFakeTimers();
    try {
      const { modal } = makeModal('camera');
      modal.countdownSeconds = 3;
      const started = modal.startRecording();
      await vi.waitFor(() => expect(modal.phase).toBe('countdown'));
      expect(modal.renderBody()).toContain('data-countdown');
      expect(FakeRecorder.all).toHaveLength(0);
      const takeTracks = [...FakeTrack.all];
      modal.counting.cancel();
      await started;
      expect(modal.isRecording).toBe(false);
      expect(FakeRecorder.all).toHaveLength(0);
      // The take's camera and mic are released (the live preview then comes back on its own).
      expect(takeTracks.filter((t) => !t.stopped)).toEqual([]);

      const again = modal.startRecording();
      await vi.waitFor(() => expect(modal.phase).toBe('countdown'));
      await vi.advanceTimersByTimeAsync(3000);
      await again;
      expect(modal.isRecording).toBe(true);
      expect(FakeRecorder.all).toHaveLength(1);
      modal.destroy();
    } finally { vi.useRealTimers(); }
  });

  test('Space pauses and resumes, Esc stops instead of closing the recorder', async () => {
    const { modal } = makeModal('camera');
    const closed = vi.spyOn(modal, 'close');
    await modal.startRecording();
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: ' ' }));
    expect(modal.isPaused).toBe(true);
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: ' ' }));
    expect(modal.isPaused).toBe(false);
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.waitFor(() => expect(modal.recordedBlob).not.toBeNull());
    expect(closed).not.toHaveBeenCalled();
    expect(modal.phase).toBe('review');
  });

  test('after Stop the take plays big with trim handles and Retake / Download / Use this take', async () => {
    const { modal } = makeModal('camera');
    await modal.startRecording();
    modal.recordingTime = 12;
    modal.activeMs = 12000; modal.activeSince = null;
    await modal.stopRecording();
    const html = modal.renderBody();
    expect(html).toContain('data-review-host'); // the shared media viewer mounts here
    expect(html).toContain('data-trim-start');
    for (const a of ['discard', 'save', 'use-recording']) expect(html).toContain(`data-action="${a}"`);
    // The live camera preview is gone; the review replaces it (no black box above a hidden player).
    expect(html).not.toContain('class="webcam-feed"');
  });

  test('trim handles cut the take used, and keep a minimum length', async () => {
    trimTake.mockClear();
    const { modal, onComplete } = makeModal('camera');
    await modal.startRecording();
    modal.activeMs = 10000; modal.activeSince = null; modal.recordingTime = 10;
    await modal.stopRecording();
    modal.setTrim({ start: 2 });
    modal.setTrim({ end: 1 }); // cannot cross the start
    expect(modal.trim.end).toBeGreaterThan(2);
    modal.setTrim({ end: 8 });
    expect(modal.trim).toEqual({ start: 2, end: 8 });
    await modal.useRecording();
    expect(trimTake).toHaveBeenCalledWith(expect.any(Blob), expect.objectContaining({ start: 2, end: 8 }));
    const result = onComplete.mock.calls[0][0];
    expect(result.duration).toBe(6);
    expect(await blobText(result.blob)).toBe('trimmed 2-8');
  });

  test('an untouched take is used as recorded (no trimming)', async () => {
    trimTake.mockClear();
    const { modal, onComplete } = makeModal('audio');
    await modal.startRecording();
    await modal.stopRecording();
    await modal.useRecording();
    expect(trimTake).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalled();
  });

  test('Retake goes back to recording', async () => {
    const { modal } = makeModal('camera');
    await modal.startRecording();
    await modal.stopRecording();
    modal.rerender = () => {};
    modal.discardRecording();
    expect(modal.phase).toBe('setup');
    expect(modal.trim).toEqual({ start: 0, end: null });
  });
});

describe('floating recording controls', () => {
  const click = (modal, sel) => modal.overlay.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const pipWindow = () => {
    const doc = document.implementation.createHTMLDocument('pip');
    const listeners = {};
    return { document: doc, closed: false, close() { this.closed = true; listeners.pagehide?.(); }, addEventListener: (k, f) => { listeners[k] = f; } };
  };
  const withPip = (win) => { window.documentPictureInPicture = { requestWindow: vi.fn(async () => win) }; };

  test('is offered only while recording, and only where the browser can float a window', async () => {
    delete window.documentPictureInPicture;
    const plain = new RecorderModal({ countdown: 0 });
    plain.recordingType = 'camera'; plain.isRecording = true;
    expect(plain.renderBody()).not.toContain('data-action="monitor"');
    withPip(pipWindow());
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera'; modal.isRecording = true;
    expect(modal.renderBody()).toContain('data-action="monitor"');
    modal.isRecording = false;
    expect(modal.renderBody()).not.toContain('data-action="monitor"');
    delete window.documentPictureInPicture;
  });

  test('opens a window with the time and level, Stop there stops the take, and the window closes with it', async () => {
    const win = pipWindow(); withPip(win);
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera';
    modal.open();
    await modal.startRecording();
    click(modal, '[data-action="monitor"]');
    await vi.waitFor(() => expect(win.document.querySelector('[data-recording-monitor]')).not.toBeNull());
    modal.recordingTime = 7;
    modal.paintMeter(0.4, 0.4, false);
    expect(win.document.querySelector('[data-monitor-time]').textContent).toBe('0:07');
    expect(win.document.querySelector('[data-monitor-level]').style.width).toBe('40%');
    win.document.querySelector('[data-monitor-pause]').click();
    expect(modal.isPaused).toBe(true);
    expect(win.document.querySelector('[data-monitor-state]').textContent).toBe('Paused');
    win.document.querySelector('[data-monitor-pause]').click();
    expect(modal.isPaused).toBe(false);
    win.document.querySelector('[data-monitor-stop]').click();
    await vi.waitFor(() => expect(win.closed).toBe(true));
    expect(modal.monitorWin).toBeNull();
    modal.destroy();
    delete window.documentPictureInPicture;
  });

  test('deleting or restarting the take closes the floating controls (their Stop would have nothing to stop)', async () => {
    for (const restart of [false, true]) {
      const win = pipWindow(); withPip(win);
      const modal = new RecorderModal({ countdown: 0 });
      modal.recordingType = 'camera';
      modal.open();
      await modal.startRecording();
      await modal.toggleMonitorWindow();
      expect(modal.monitorWin).toBe(win);
      await modal.discardTake({ restart });
      expect(win.closed).toBe(true);
      expect(modal.monitorWin).toBeNull();
      modal.destroy();
    }
    delete window.documentPictureInPicture;
  });

  test('opening it closes the floating script (only one floating window per tab)', async () => {
    const script = pipWindow(); const controls = pipWindow();
    withPip(script);
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera';
    modal.open();
    await modal.startRecording();
    await modal.openPrompterWindow();
    expect(modal.pipWin).toBe(script);
    withPip(controls);
    await modal.toggleMonitorWindow();
    expect(script.closed).toBe(true);
    expect(modal.pipWin).toBeNull();
    expect(modal.monitorWin).toBe(controls);
    modal.destroy();
    delete window.documentPictureInPicture;
  });
});

describe('Even out my voice', () => {
  beforeEach(() => { levelSources.mockClear(); localStorage.removeItem('recorder-audio-settings'); });

  test('is a switch in the settings, off by default, and a take does not touch the leveler while it is off', async () => {
    const { modal } = makeModal('camera');
    modal.showSettings = true;
    expect(modal.renderBody()).toContain('data-audio-setting="voiceLeveler"');
    expect(modal.audio.voiceLeveler).toBe(false);
    await modal.startRecording();
    expect(levelSources).not.toHaveBeenCalled();
    await modal.stopRecording();
  });

  test('when on, the microphone goes through the leveler and the leveler is stopped with the take', async () => {
    const stop = vi.fn();
    levelSources.mockImplementationOnce(async (sources) => ({ sources, stops: [stop], leveled: 1, failed: false }));
    const { modal } = makeModal('camera');
    modal.audio = { ...modal.audio, voiceLeveler: true };
    await modal.startRecording();
    expect(levelSources).toHaveBeenCalledTimes(1);
    expect(modal.notice).toBe('');
    await modal.stopRecording();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  test('when it cannot run, the take still records and says so', async () => {
    levelSources.mockImplementationOnce(async (sources) => ({ sources, stops: [], leveled: 0, failed: true }));
    const { modal } = makeModal('camera');
    modal.audio = { ...modal.audio, voiceLeveler: true };
    await modal.startRecording();
    expect(modal.isRecording).toBe(true);
    expect(modal.notice).toMatch(/not available in this browser/);
    await modal.stopRecording();
  });

  test('with the microphone off there is nothing to level', async () => {
    const { modal } = makeModal('screen');
    modal.audio = { ...modal.audio, voiceLeveler: true };
    modal.micEnabled = false;
    await modal.startRecording();
    expect(levelSources).not.toHaveBeenCalled();
    await modal.stopRecording();
  });

  test('if the leveling step fails for any reason, the take still records with the normal sound', async () => {
    levelSources.mockRejectedValueOnce(new Error('module would not load'));
    const { modal } = makeModal('camera');
    modal.audio = { ...modal.audio, voiceLeveler: true };
    await modal.startRecording();
    expect(modal.isRecording).toBe(true);
    expect(modal.notice).toMatch(/not available right now/);
    expect(modal.liveStreams.length).toBeGreaterThan(0);
    await modal.stopRecording();
  });

  test('closing the window while the leveler is starting releases the microphone and starts nothing', async () => {
    const stop = vi.fn();
    const { modal } = makeModal('camera');
    modal.audio = { ...modal.audio, voiceLeveler: true };
    levelSources.mockImplementationOnce(async (sources) => { modal.destroy(); return { sources, stops: [stop], leveled: 1, failed: false }; });
    await modal.startRecording();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(modal.isRecording).toBe(false);
    expect(modal.session).toBeFalsy();
    expect(FakeRecorder.all).toHaveLength(0);
    expect(FakeTrack.all.every((t) => t.stopped)).toBe(true); // nothing is left running
  });

  test('if the original microphone ends (unplugged), a leveled take stops instead of recording silence', async () => {
    const { modal } = makeModal('camera');
    modal.audio = { ...modal.audio, voiceLeveler: true };
    const originalMic = new FakeTrack('audio');
    levelSources.mockImplementationOnce(async (sources) => ({
      sources: sources.map((s) => { const out = new FakeStream([...s.stream.getVideoTracks(), new FakeTrack('audio')]); out.sourceTracks = [originalMic]; return { ...s, stream: out }; }),
      stops: [], leveled: 1, failed: false,
    }));
    await modal.startRecording();
    expect(modal.isRecording).toBe(true);
    const stopping = vi.spyOn(modal, 'stopRecording');
    originalMic.end();
    expect(stopping).toHaveBeenCalledTimes(1);
    await modal.stopRecording();
  });
});

describe('recording review uses the shared media viewer', () => {
  const click = (modal, sel) => modal.overlay.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const review = async () => {
    const modal = new RecorderModal({ countdown: 0 });
    modal.recordingType = 'camera';
    modal.open();
    await modal.startRecording();
    modal.recordingTime = 12; modal.activeMs = 12000; modal.activeSince = null;
    await modal.stopRecording();
    return modal;
  };

  test('the take plays in the shared viewer, and the trim controls drive that same video', async () => {
    const modal = await review();
    const video = modal.overlay.querySelector('video.recorded-playback');
    expect(video).not.toBeNull();
    expect(video.classList.contains('media-el')).toBe(true); // it is the shared viewer's element
    expect(modal.overlay.querySelector('.rec-review-host [data-panel="picture"]')).not.toBeNull();
    const trimStart = modal.overlay.querySelector('[data-trim-start]');
    trimStart.value = '3'; trimStart.dispatchEvent(new Event('input', { bubbles: true }));
    expect(modal.trim.start).toBe(3);
    expect(video.currentTime).toBe(3); // seek() reached the viewer's element
    modal.destroy();
  });

  test('Retake / Download / Use this take are still there', async () => {
    const modal = await review();
    for (const a of ['discard', 'save', 'use-recording']) expect(modal.overlay.querySelector(`[data-action="${a}"]`)).not.toBeNull();
    modal.destroy();
  });

  test('redrawing the review never leaves two viewers or a leaked mini player behind', async () => {
    const modal = await review();
    modal.rerender(); modal.rerender();
    expect(modal.overlay.querySelectorAll('video.media-el')).toHaveLength(1);
    modal.overlay.querySelector('[data-action="mini"]').click();
    modal.rerender(); // a redraw while minimized must not strand the floating box
    expect(document.querySelectorAll('.pm-mini').length).toBeLessThanOrEqual(1);
    modal.destroy();
    expect(document.querySelector('.pm-mini')).toBeNull();
  });

  test('a fresh recording stores nothing: no resume point, no bookmarks', async () => {
    localStorage.clear();
    const modal = await review();
    const viewer = modal.reviewViewer;
    expect(viewer.remember).toBe(false);
    const video = modal.overlay.querySelector('video.recorded-playback');
    Object.defineProperty(video, 'duration', { value: 100, configurable: true });
    video.dispatchEvent(new Event('loadedmetadata'));
    video.currentTime = 50; video.dispatchEvent(new Event('timeupdate'));
    viewer.onNav('add-bookmark');
    modal.destroy();
    expect(localStorage.getItem('sv.playback.marks.v1:anon')).toBeNull();
  });

  test('closing the recorder releases the review viewer', async () => {
    const modal = await review();
    const viewer = modal.reviewViewer;
    modal.destroy();
    expect(modal.reviewViewer).toBeNull();
    expect(viewer.overlay).toBeNull();
  });
});

describe('Remove background noise (model)', () => {
  beforeEach(() => { rnnoiseSources.mockClear(); localStorage.removeItem('recorder-audio-settings'); });

  test('is a switch, off by default, with a size note, and a take does not touch it while off', async () => {
    const { modal } = makeModal('camera');
    modal.showSettings = true;
    const html = modal.renderBody();
    expect(html).toContain('data-audio-setting="rnnoise"');
    expect(html).toMatch(/149 KB/);
    expect(html).not.toContain('data-audio-amount');
    expect(modal.audio.rnnoise).toBe(false);
    await modal.startRecording();
    expect(rnnoiseSources).not.toHaveBeenCalled();
    await modal.stopRecording();
  });

  test('when on it shows a strength slider, and the microphone goes through it before the leveler; it is stopped with the take', async () => {
    const stop = vi.fn();
    rnnoiseSources.mockImplementationOnce(async (sources) => ({ sources, stops: [stop], cleaned: 1, failed: false, reason: '' }));
    const { modal } = makeModal('camera');
    modal.showSettings = true;
    modal.audio = { ...modal.audio, rnnoise: true, rnnoiseAmount: 0.5 };
    expect(modal.renderBody()).toContain('data-audio-amount="rnnoiseAmount"');
    await modal.startRecording();
    expect(rnnoiseSources).toHaveBeenCalledTimes(1);
    expect(rnnoiseSources.mock.calls[0][1]).toMatchObject({ amount: 0.5 });
    await modal.stopRecording();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  test('when it cannot run (or throws) the take still records with the normal sound and says so', async () => {
    rnnoiseSources.mockImplementationOnce(async (sources) => ({ sources, stops: [], cleaned: 0, failed: true, reason: 'this browser cannot run it' }));
    const a = makeModal('camera');
    a.modal.audio = { ...a.modal.audio, rnnoise: true };
    await a.modal.startRecording();
    expect(a.modal.isRecording).toBe(true);
    expect(a.modal.notice).toMatch(/Background noise removal is not available \(this browser cannot run it\)/);
    await a.modal.stopRecording();
    rnnoiseSources.mockRejectedValueOnce(new Error('module would not load'));
    const b = makeModal('camera');
    b.modal.audio = { ...b.modal.audio, rnnoise: true };
    await b.modal.startRecording();
    expect(b.modal.isRecording).toBe(true);
    expect(b.modal.notice).toMatch(/not available right now/);
    await b.modal.stopRecording();
  });
});
