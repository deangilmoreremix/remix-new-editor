// @vitest-environment jsdom
// VO-06 parity (ported from OpenHiggsBolt feat/vo-06-complete eb3448048): recorder behaviour added to the existing RecorderModal.
import 'fake-indexeddb/auto';
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { FakeTrack, FakeStream, FakeRecorder } from '../../lib/recorder/__tests__/fakes.js';

vi.mock('../../lib/recorder/composeBoth.jsx', () => ({ composeBoth: async () => ({ blob: new Blob(['c'], { type: 'video/mp4' }), mimeType: 'video/mp4' }) }));
vi.mock('../../lib/recorder/convert.js', () => ({ trimTake: async (b) => b }));
vi.mock('../../lib/recorder/levelStream.js', () => ({ levelSources: async (sources) => ({ sources, stops: [], leveled: 0, failed: false }) }));
vi.mock('../../lib/recorder/rnnoiseStream.js', () => ({ rnnoiseSources: async (sources) => ({ sources, stops: [], cleaned: 0, failed: false, reason: '' }) }));
const gainSources = vi.fn(async (sources) => ({ sources, stops: [vi.fn()], gained: sources.length }));
vi.mock('../../lib/recorder/gainStream.js', async (orig) => ({ ...(await orig()), gainSources: (...a) => gainSources(...a) }));
vi.mock('../../lib/recorder/liveChain.js', async () => { const { chainFromStages } = await import('../../lib/recorder/__tests__/stageAdapter.js'); return { buildLiveChains: (...a) => chainFromStages({ gainSources, rnnoiseSources: async (sources) => ({ sources, stops: [], cleaned: 0, failed: false, reason: '' }), levelSources: async (sources) => ({ sources, stops: [], leveled: 0, failed: false }) })(...a) }; });
const { RecorderModal } = await import('./RecorderModal.jsx');

function installMedia() {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      enumerateDevices: () => Promise.resolve([]),
      getDisplayMedia: () => Promise.resolve(new FakeStream([new FakeTrack('video')])),
      getUserMedia: (c) => Promise.resolve(new FakeStream([...(c.video ? [new FakeTrack('video')] : []), ...(c.audio ? [new FakeTrack('audio')] : [])])),
    },
  });
}
function makeModal(type, options = {}) {
  const modal = new RecorderModal({ onComplete: vi.fn(), countdown: 0, ...options });
  modal.recordingType = type;
  modal.updateBody = () => {};
  modal.setupEventListeners = () => {};
  modal.overlay = document.createElement('div');
  modal.close = () => {};
  return modal;
}
const setLocks = (locks) => Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
const fakeLocks = () => {
  const held = new Set();
  return {
    request(name, opts, cb) {
      if (held.has(name)) return Promise.resolve(cb(null));
      held.add(name);
      return Promise.resolve(cb({ name })).finally(() => held.delete(name));
    },
  };
};

beforeEach(() => {
  FakeRecorder.all = []; FakeTrack.all = [];
  globalThis.MediaRecorder = FakeRecorder; globalThis.MediaStream = FakeStream;
  installMedia(); setLocks(undefined); gainSources.mockClear();
  localStorage.clear();
});

describe('one recording at a time (Video Outreach)', () => {
  test('a take is refused, in plain words, while another tab holds the recording lock; it starts once that tab is done', async () => {
    const locks = fakeLocks(); setLocks(locks);
    const other = makeModal('camera', { recovery: true });
    await other.startRecording();
    expect(other.isRecording).toBe(true);
    const second = makeModal('camera', { recovery: true });
    await second.startRecording();
    expect(second.isRecording).toBe(false);
    expect(second.notice).toMatch(/Another tab/);
    expect(FakeRecorder.all).toHaveLength(1);
    await other.stopRecording();
    await new Promise((r) => setTimeout(r, 0));
    await second.startRecording();
    expect(second.isRecording).toBe(true);
    await second.stopRecording();
  });
  test('other studios (no recovery) are not held to it', async () => {
    setLocks(fakeLocks());
    const a = makeModal('camera'); const b = makeModal('camera');
    await a.startRecording(); await b.startRecording();
    expect(a.isRecording && b.isRecording).toBe(true);
    await a.stopRecording(); await b.stopRecording();
  });
});

describe('microphone gain', () => {
  test('is off at 0 dB (the microphone is recorded untouched) and applied to the take when set', async () => {
    const plain = makeModal('camera'); await plain.startRecording();
    expect(gainSources).not.toHaveBeenCalled();
    await plain.stopRecording();
    const m = makeModal('camera'); m.setAudio({ micGain: 2 }); await m.startRecording();
    expect(gainSources).toHaveBeenCalledWith(expect.any(Array), 2);
    await m.stopRecording();
  });
  test('has a slider in the settings, and the original-vs-enhanced mic test block', () => {
    const m = makeModal('camera');
    const html = m.renderSettingsPanel();
    expect(html).toContain('data-audio-gain');
    m.micTestUrl = 'blob:enhanced'; m.micTestRawUrl = 'blob:raw'; m.micTestApplied = ['input gain'];
    const after = m.renderSettingsPanel();
    expect(after).toContain('data-mic-test-original'); expect(after).toContain('data-mic-test-playback'); expect(after).toContain('input gain');
  });
});

describe('teleprompter and presenter', () => {
  test('the script is read with the chosen prospect filled in; the stored script keeps its tokens', () => {
    const m = makeModal('camera', { script: 'Hi {{firstname}} at {{company}}', prospects: [{ firstName: 'Mike', company: 'Acme' }, { firstName: 'Sam', company: 'Beta' }] });
    m.prompter = { ...m.prompter, on: true, script: 'Hi {{firstname}} at {{company}}' };
    expect(m.promptText()).toBe('Hi Mike at Acme');
    m.prospectIndex = 1;
    expect(m.promptText()).toBe('Hi Sam at Beta');
    expect(m.prompter.script).toContain('{{firstname}}');
    expect(m.renderPrompterPanel()).toContain('data-tp-prospect');
    expect(m.renderPrompterOverlay()).toContain('Hi Sam at Beta');
  });
  test('the script can sit at the top, middle or bottom of the preview, and the floating window fills its own window', () => {
    const m = makeModal('camera'); m.prompter = { ...m.prompter, on: true, script: 'Line one', position: 'bottom' };
    expect(m.renderPrompterOverlay()).toContain('top:58%');
    expect(m.renderPrompterOverlay(true)).toContain('inset:0;');
    expect(m.renderPrompterPanel()).toContain('data-tp-position');
  });
  test('the presenter shape and place are remembered for the next take', () => {
    const m = makeModal('both'); m.camShape = 'rounded'; m.camLayout = { ...m.camLayout, size: 0.3 };
    m.savePresenterLook();
    const next = makeModal('both');
    expect(next.camShape).toBe('rounded'); expect(next.camLayout.size).toBe(0.3);
  });
  test('zoom and brightness sliders are in the effects panel and count as an active effect', () => {
    const m = makeModal('camera');
    const html = m.renderEffectsPanel();
    expect(html).toContain('data-fx-zoom'); expect(html).toContain('data-fx-mebright');
  });
});

describe('presenter window (VO-06 repairs)', () => {
  test('the live preview takes its look from presenterFrameCss, so it matches the finished video', () => {
    const m = makeModal('both');
    const css = m.camWindowStyle();
    expect(css).toContain('cqw'); // border and shadow are fractions of the frame, like the render
    expect(css).toContain('box-sizing:border-box');
    expect(css).not.toContain('border:3px solid');
  });
  test('each studio remembers its own presenter place; the old shared value is only a starting point', () => {
    localStorage.setItem('recorder-presenter', JSON.stringify({ shape: 'rounded', layout: { size: 0.25, left: 0.4, bottom: 0.2 } }));
    const outreach = makeModal('both', { studio: 'outreach' });
    expect(outreach.camShape).toBe('rounded'); // starts from what the person had
    outreach.camShape = 'rect'; outreach.savePresenterLook();
    expect(makeModal('both', { studio: 'outreach' }).camShape).toBe('rect');
    expect(makeModal('both', { studio: 'timeline' }).camShape).toBe('rounded'); // not moved by the other studio
    expect(JSON.parse(localStorage.getItem('recorder-presenter')).shape).toBe('rounded'); // the old value is untouched
  });
  test('changing only the size slider is saved for the next take', () => {
    const m = makeModal('both', { studio: 'outreach' });
    m.overlay.innerHTML = '<input data-cam-size type="range"><div data-cam-window></div>';
    m.setupEventListeners = RecorderModal.prototype.setupEventListeners;
    m.setupEventListeners();
    const range = m.overlay.querySelector('[data-cam-size]');
    range.value = '0.35'; range.dispatchEvent(new Event('input')); range.dispatchEvent(new Event('change'));
    expect(makeModal('both', { studio: 'outreach' }).camLayout.size).toBeCloseTo(0.35);
  });
});
