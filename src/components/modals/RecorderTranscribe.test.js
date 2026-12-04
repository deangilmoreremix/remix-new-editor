// @vitest-environment jsdom
// The recorder's on-device "Transcribe" for a reviewed take. The speech engine is mocked: what is tested is the flow
// around it (consent decline, progress, cancel, success into the viewer, and that nothing is stored or uploaded).
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { FakeTrack, FakeStream, FakeRecorder } from '../../lib/recorder/__tests__/fakes.js';

vi.mock('../../lib/recorder/composeBoth.jsx', () => ({ composeBoth: vi.fn(async () => ({ blob: new Blob(['c'], { type: 'video/mp4' }), mimeType: 'video/mp4' })) }));
vi.mock('../../lib/recorder/convert.js', () => ({ trimTake: vi.fn(async (blob) => blob) }));
vi.mock('../../lib/recorder/levelStream.js', () => ({ levelSources: vi.fn(async (sources) => ({ sources, stops: [], leveled: 0, failed: false })) }));

const transcribeInBrowser = vi.fn();
vi.mock('../../lib/captionStudio/transcribeClient.js', () => ({ transcribeInBrowser: (...a) => transcribeInBrowser(...a) }));
const { RecorderModal } = await import('./RecorderModal.jsx');

function installMedia() {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () => Promise.resolve([]),
      getUserMedia: (c) => Promise.resolve(new FakeStream([...(c.video ? [new FakeTrack('video')] : []), ...(c.audio ? [new FakeTrack('audio')] : [])])),
    },
  });
}
// dynamic import() resolves on real event-loop turns, not microtasks
const flush = async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 15)); };
const WORDS = [
  { text: 'Hello', startMs: 0, endMs: 600 }, { text: ' there.', startMs: 600, endMs: 1400 },
  { text: ' Welcome', startMs: 2000, endMs: 2600 }, { text: ' back.', startMs: 2600, endMs: 3400 },
];

let modals = [];
const review = async () => {
  const modal = new RecorderModal({ countdown: 0 });
  modals.push(modal);
  modal.recordingType = 'camera';
  modal.open();
  await modal.startRecording();
  modal.recordingTime = 12; modal.activeMs = 12000; modal.activeSince = null;
  await modal.stopRecording();
  return modal;
};
const btn = (m, name) => m.overlay.querySelector(`[data-action="${name}"]`);
const status = (m) => m.overlay.querySelector('[data-transcribe-status]').textContent;

beforeEach(() => {
  FakeRecorder.all = []; FakeTrack.all = [];
  globalThis.MediaRecorder = FakeRecorder; globalThis.MediaStream = FakeStream;
  installMedia(); transcribeInBrowser.mockReset(); localStorage.clear();
});
afterEach(() => { modals.forEach((m) => { try { m.destroy(); } catch { /* closed */ } }); modals = []; document.body.innerHTML = ''; });

describe('Transcribe on this device', () => {
  test('is offered for a video take, and its Retake / Download / Use controls are untouched', async () => {
    const m = await review();
    expect(btn(m, 'transcribe')).not.toBeNull();
    expect(btn(m, 'transcribe').textContent).toBe('Transcribe on this device');
    expect(btn(m, 'transcribe-cancel').hidden).toBe(true);
    for (const a of ['discard', 'save', 'use-recording']) expect(btn(m, a), a).not.toBeNull();
    expect(m.overlay.querySelector('[data-trim-start]')).not.toBeNull();
  });

  test('is not offered for an audio-only take', async () => {
    const m = new RecorderModal({ countdown: 0 });
    modals.push(m);
    m.recordingType = 'audio'; m.open();
    await m.startRecording();
    m.recordingTime = 12; m.activeMs = 12000; m.activeSince = null;
    await m.stopRecording();
    expect(btn(m, 'transcribe')).toBeNull();
  });

  test('success: shows progress, then the viewer gets a searchable transcript, and the take keeps its place', async () => {
    let finish;
    transcribeInBrowser.mockImplementation((src, { onProgress }) => new Promise((resolve) => {
      onProgress({ stage: 'download', progress: 0.5 });
      finish = () => resolve({ captions: WORDS, text: 'Hello there. Welcome back.' });
    }));
    const m = await review();
    btn(m, 'transcribe').click();
    await flush();
    expect(status(m)).toBe('Downloading the speech model… 50%');
    expect(btn(m, 'transcribe').disabled).toBe(true);
    expect(btn(m, 'transcribe-cancel').hidden).toBe(false);
    expect(transcribeInBrowser.mock.calls[0][0]).toMatch(/^blob:/); // the take itself, on this device
    finish();
    await flush(); await flush();
    expect(status(m)).toMatch(/^Transcript ready: 2 lines/);
    expect(btn(m, 'transcribe').textContent).toBe('Transcribe again');
    const tool = m.overlay.querySelector('.rec-review-host [data-panel="contents"]');
    expect(tool).not.toBeNull();
    tool.click();
    const lines = [...m.overlay.querySelectorAll('.pm-transcript li')].map((li) => li.textContent);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Hello there.');
    // the trim controls still drive the (new) review video
    const video = m.overlay.querySelector('video.recorded-playback');
    expect(video.classList.contains('media-el')).toBe(true);
    const trim = m.overlay.querySelector('[data-trim-start]');
    trim.value = '2'; trim.dispatchEvent(new Event('input', { bubbles: true }));
    expect(video.currentTime).toBe(2);
  });

  test('declining the model download says so and changes nothing else', async () => {
    transcribeInBrowser.mockRejectedValue(Object.assign(new Error('Model download declined'), { name: 'AbortError' }));
    const m = await review();
    btn(m, 'transcribe').click();
    await flush(); await flush();
    expect(status(m)).toMatch(/model was not downloaded/i);
    expect(btn(m, 'transcribe').disabled).toBe(false);
    expect(m.overlay.querySelector('.rec-review-host [data-panel="contents"]')).toBeNull();
  });

  test('Stop cancels the run; a stopped run never lands a transcript afterwards', async () => {
    let signal;
    let late;
    transcribeInBrowser.mockImplementation((src, opts) => new Promise((resolve, reject) => {
      signal = opts.signal;
      late = () => resolve({ captions: WORDS });
      signal.addEventListener('abort', () => reject(Object.assign(new Error('Transcription cancelled'), { name: 'AbortError' })));
    }));
    const m = await review();
    btn(m, 'transcribe').click();
    await flush();
    btn(m, 'transcribe-cancel').click();
    await flush(); await flush();
    expect(signal.aborted).toBe(true);
    expect(status(m)).toBe('Stopped.');
    late();
    await flush(); await flush();
    expect(m.reviewTranscript).toBeNull();
    expect(m.overlay.querySelector('.rec-review-host [data-panel="contents"]')).toBeNull();
  });

  test('a take with no speech or no audio says so plainly', async () => {
    transcribeInBrowser.mockResolvedValueOnce({ captions: [], text: '' });
    const m = await review();
    btn(m, 'transcribe').click();
    await flush(); await flush();
    expect(status(m)).toBe('No speech was found in this take.');
    transcribeInBrowser.mockRejectedValueOnce(new Error('The clip has no audio to transcribe'));
    btn(m, 'transcribe').click();
    await flush(); await flush();
    expect(status(m)).toBe('This take has no audio to transcribe.');
    transcribeInBrowser.mockRejectedValueOnce(new Error('worker blew up: internal detail'));
    btn(m, 'transcribe').click();
    await flush(); await flush();
    expect(status(m)).toBe("Couldn't transcribe this take on this device.");
    expect(status(m)).not.toContain('internal detail');
  });

  test('retaking or closing drops the transcript and stops a running transcription', async () => {
    let signal;
    transcribeInBrowser.mockImplementation((src, opts) => new Promise(() => { signal = opts.signal; }));
    const m = await review();
    btn(m, 'transcribe').click();
    await flush();
    m.discardRecording();
    expect(signal.aborted).toBe(true);
    expect(m.reviewTranscript).toBeNull();
    expect(m.transcribeAbort).toBeNull();
    const again = await review();
    btn(again, 'transcribe').click();
    await flush();
    again.destroy();
    expect(again.transcribeAbort).toBeNull();
  });

  test('nothing is saved or uploaded: no storage writes, no network', async () => {
    transcribeInBrowser.mockResolvedValue({ captions: WORDS, text: 'x' });
    const fetchSpy = vi.fn();
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy;
    const before = JSON.stringify(Object.entries({ ...localStorage }));
    try {
      const m = await review();
      btn(m, 'transcribe').click();
      await flush(); await flush();
      expect(m.reviewTranscript.lines).toHaveLength(2);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(localStorage.getItem('sv.playback.marks.v1:anon')).toBeNull(); // a take is never remembered
      expect(JSON.stringify(m.reviewTranscript)).not.toMatch(/blob:/); // and no URL is kept in the transcript
      expect(JSON.stringify(Object.entries({ ...localStorage }))).toBe(before);
    } finally { globalThis.fetch = realFetch; }
  });
});
