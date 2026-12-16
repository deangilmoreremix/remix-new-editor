// @vitest-environment jsdom
/* global queueMicrotask */
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---- shared browser stubs --------------------------------------------------------------------------------------------
class FakeAnalyser { fftSize = 1024; connect() {} getByteTimeDomainData(a: Uint8Array) { a.fill(200); } }
class FakeAudioContext {
  state = 'running';
  createAnalyser() { return new FakeAnalyser(); }
  createMediaStreamSource() { return { connect() {} }; }
  close() { return Promise.resolve(); }
  resume() { return Promise.resolve(); }
}
class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = (t: string) => t === 'audio/webm;codecs=opus';
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public stream: unknown, o?: { mimeType?: string }) { this.mimeType = o?.mimeType ?? ''; FakeMediaRecorder.instances.push(this); }
  start() { this.state = 'recording'; this.ondataavailable?.({ data: new Blob(['abcdef'], { type: this.mimeType }) }); }
  pause() { this.state = 'paused'; }
  resume() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['ghijkl'], { type: this.mimeType }) }); queueMicrotask(() => this.onstop?.()); }
}
const track = () => ({ stop: vi.fn() });
let getUserMedia: ReturnType<typeof vi.fn>;
let tracks: ReturnType<typeof track>[];

beforeEach(() => {
  tracks = [];
  getUserMedia = vi.fn(async () => { const t = track(); tracks.push(t); return { getTracks: () => [t] }; });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'mic1', label: 'Fake mic' }], addEventListener() {}, removeEventListener() {} } });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  FakeMediaRecorder.instances = [];
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:fake/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// ---- AudioRecorder ---------------------------------------------------------------------------------------------------
import { AudioRecorder, useAudioRecorder, type RecorderPersistence } from '../../AudioRecorder';

describe('useAudioRecorder (mock MediaRecorder)', () => {
  it('start -> pause -> resume -> stop produces a recording and calls onRecorded with webm/opus', async () => {
    const onRecorded = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onRecorded }));
    expect(result.current.supported).toBe(true);
    expect(result.current.mimeType).toBe('audio/webm;codecs=opus');
    await act(async () => { await result.current.start(); });
    expect(result.current.status).toBe('recording');
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    act(() => result.current.pause());
    expect(result.current.status).toBe('paused');
    expect(FakeMediaRecorder.instances[0].state).toBe('paused');
    act(() => result.current.resume());
    expect(result.current.status).toBe('recording');
    await act(async () => { result.current.stop(); await new Promise((r) => setTimeout(r, 10)); });
    expect(result.current.status).toBe('stopped');
    expect(onRecorded).toHaveBeenCalledTimes(1);
    const rec = onRecorded.mock.calls[0][0];
    expect(rec.blob.size).toBe(12);
    expect(rec.mimeType).toBe('audio/webm;codecs=opus');
    expect(rec.durationMs).toBeGreaterThanOrEqual(0);
    expect(typeof rec.createdAt).toBe('number');
    expect(result.current.recordings).toHaveLength(1);
    expect(tracks[0].stop).toHaveBeenCalled(); // microphone released
  });

  it('constraint toggles are passed to getUserMedia and locked while recording is the UI concern', async () => {
    const { result } = renderHook(() => useAudioRecorder());
    act(() => { result.current.setConstraint('noiseSuppression', false); result.current.setConstraint('echoCancellation', false); });
    await act(async () => { await result.current.start(); });
    expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  });

  it('delete revokes the object URL and calls persistence.remove; unmount revokes the rest', async () => {
    const persistence: RecorderPersistence = { save: vi.fn(async () => 'id-1'), list: vi.fn(async () => []), remove: vi.fn(async () => {}), load: vi.fn(async () => null) };
    const { result, unmount } = renderHook(() => useAudioRecorder({ persistence }));
    await act(async () => { await result.current.start(); });
    await act(async () => { result.current.stop(); await new Promise((r) => setTimeout(r, 10)); });
    expect(persistence.save).toHaveBeenCalled();
    const id = result.current.recordings[0].id;
    expect(id).toBe('id-1');
    await act(async () => { await result.current.remove(id); });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake/1');
    expect(persistence.remove).toHaveBeenCalledWith('id-1');
    expect(result.current.recordings).toHaveLength(0);
    await act(async () => { await result.current.start(); });
    await act(async () => { result.current.stop(); await new Promise((r) => setTimeout(r, 10)); });
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake/2');
  });

  it('loads persisted recordings lazily (list on mount, blob only when played)', async () => {
    const persistence: RecorderPersistence = {
      save: vi.fn(), list: vi.fn(async () => [{ id: 'old', durationMs: 4000, mimeType: 'audio/webm', createdAt: 1 }]),
      remove: vi.fn(), load: vi.fn(async () => new Blob(['x'], { type: 'audio/webm' })),
    };
    const { result } = renderHook(() => useAudioRecorder({ persistence }));
    await waitFor(() => expect(result.current.recordings).toHaveLength(1));
    expect(persistence.load).not.toHaveBeenCalled();
    let url: string | null = null;
    await act(async () => { url = await result.current.getUrl('old'); });
    expect(url).toBe('blob:fake/1');
    expect(persistence.load).toHaveBeenCalledWith('old');
  });

  it('permission denied surfaces an error state and releases nothing it did not open', async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    const { result } = renderHook(() => useAudioRecorder());
    await act(async () => { await result.current.start(); });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toMatch(/blocked/);
    expect(FakeMediaRecorder.instances).toHaveLength(0);
  });

  it('UI: record/pause/resume/stop buttons drive the recorder and the list offers download + delete', async () => {
    render(<AudioRecorder />);
    fireEvent.click(screen.getByText('Record'));
    await screen.findByText('Pause');
    fireEvent.click(screen.getByText('Pause'));
    fireEvent.click(await screen.findByText('Resume'));
    await act(async () => { fireEvent.click(screen.getByText('Stop')); await new Promise((r) => setTimeout(r, 10)); });
    expect(await screen.findAllByTestId('recording-item')).toHaveLength(1);
    expect(screen.getByTestId('rec-audio').getAttribute('src')).toBe('blob:fake/1');
    expect(screen.getByText('Download')).toBeTruthy();
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(() => expect(screen.queryAllByTestId('recording-item')).toHaveLength(0));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake/1');
  });
});

// ---- Microphone permission denied -> text fallback --------------------------------------------------------------------
import { MicrophoneControls } from '../../SpeechRecognition';

describe('MicrophoneControls', () => {
  it('permission denied switches to the text input fallback, which still delivers the answer', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('nope'), { name: 'NotAllowedError' }));
    vi.stubGlobal('webkitSpeechRecognition', class { start() {} stop() {} abort() {} });
    const onTranscript = vi.fn();
    render(<MicrophoneControls onTranscript={onTranscript} showWhisper={false} />);
    expect(screen.queryByTestId('text-fallback')).toBeNull();
    fireEvent.click(await screen.findByText('Start talking'));
    const box = await screen.findByLabelText('Type your answer');
    expect(screen.getByRole('alert').textContent).toMatch(/blocked/);
    fireEvent.change(box, { target: { value: 'We can start with a pilot.' } });
    fireEvent.click(screen.getByText('Send answer'));
    expect(onTranscript).toHaveBeenCalledWith('We can start with a pilot.');
  });

  it('no microphone API at all: text fallback is shown immediately', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    render(<MicrophoneControls showWhisper={false} />);
    expect(await screen.findByTestId('text-fallback')).toBeTruthy();
  });

  it('granted: shows the live level meter driven by the analyser and releases the mic on stop', async () => {
    vi.stubGlobal('webkitSpeechRecognition', class { start() {} stop() {} abort() {} });
    render(<MicrophoneControls showWhisper={false} />);
    fireEvent.click(await screen.findByText('Start talking'));
    await waitFor(() => expect(Number(screen.getByTestId('mic-level').getAttribute('aria-valuenow'))).toBeGreaterThan(20));
    fireEvent.click(await screen.findByText('Stop / mute'));
    await waitFor(() => expect(tracks[0].stop).toHaveBeenCalled());
  });
});

// ---- VoiceProvider ---------------------------------------------------------------------------------------------------
const kokoroLoad = vi.fn(async (_d: string, o: { consented: boolean; cached: boolean; onProgress?: (f: number) => void }) => { o.onProgress?.(0.5); return { device: 'wasm', loadMs: 1, bytesDownloaded: 1 }; });
const cancelLoad = vi.fn();
const cachedState = { value: false };
vi.mock('../../../../lib/smartsales/browserAI/kokoroClient', () => ({
  KokoroClient: class { ready: unknown = null; load = async (d: string, o: any) => { const r = await kokoroLoad(d, o); this.ready = r; return r; }; cancelLoad = cancelLoad; dispose() {} speak = vi.fn(); },
}));
vi.mock('../../../../lib/smartsales/browserAI/cache', async (orig) => ({ ...(await orig<object>()), isCached: vi.fn(async () => cachedState.value), deleteCached: vi.fn(async () => 1) }));
vi.mock('../../../../lib/smartsales/browserAI/capabilities', async (orig) => ({
  ...(await orig<object>()),
  detectBrowserCapabilities: async () => ({ gpu: { present: false, adapter: false, fp16: false }, wasm: true, simd: true, threads: false, deviceMemoryGB: 8, cores: 8, storage: { quota: 1e10, usage: 0 }, cacheApi: true, indexedDb: true, worker: true }),
}));
import { useVoice, VoiceProvider, VoiceSettings } from '../../VoiceProvider';
import { deleteCached } from '../../../../lib/smartsales/browserAI/cache';

describe('VoiceProvider (Kokoro state machine, mocked worker client)', () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => <VoiceProvider>{children}</VoiceProvider>;
  beforeEach(() => { kokoroLoad.mockClear(); cancelLoad.mockClear(); cachedState.value = false; });

  it('never downloads on mount; download() asks for consent first and only the second call downloads', async () => {
    const { result } = renderHook(() => useVoice(), { wrapper });
    await waitFor(() => expect(result.current.kokoro.status).toBe('idle'));
    expect(kokoroLoad).not.toHaveBeenCalled();
    await act(async () => { await result.current.kokoro.download(); });
    expect(result.current.kokoro.status).toBe('consent-needed');
    expect(kokoroLoad).not.toHaveBeenCalled();
    await act(async () => { await result.current.kokoro.download(); });
    expect(kokoroLoad).toHaveBeenCalledTimes(1);
    expect(kokoroLoad.mock.calls[0][1]).toMatchObject({ consented: true });
    expect(result.current.kokoro.status).toBe('ready');
    expect(result.current.kokoro.cached).toBe(true);
    expect(result.current.voices.find((v) => v.id === 'af_heart')?.available).toBe(true);
  });

  it('declining the consent dialog downloads nothing', async () => {
    const { result } = renderHook(() => useVoice(), { wrapper });
    await waitFor(() => expect(result.current.kokoro.status).toBe('idle'));
    await act(async () => { await result.current.kokoro.download(); });
    act(() => result.current.kokoro.decline());
    expect(result.current.kokoro.status).toBe('idle');
    expect(kokoroLoad).not.toHaveBeenCalled();
  });

  it('an already cached model loads straight from storage (consent not needed)', async () => {
    cachedState.value = true;
    const { result } = renderHook(() => useVoice(), { wrapper });
    await waitFor(() => expect(result.current.kokoro.cached).toBe(true));
    await act(async () => { await result.current.kokoro.download(); });
    expect(kokoroLoad).toHaveBeenCalledTimes(1);
    expect(kokoroLoad.mock.calls[0][1]).toMatchObject({ cached: true, consented: false });
    expect(result.current.kokoro.status).toBe('ready');
  });

  it('remove() deletes the cache entries and returns to idle/not cached', async () => {
    cachedState.value = true;
    const { result } = renderHook(() => useVoice(), { wrapper });
    await waitFor(() => expect(result.current.kokoro.cached).toBe(true));
    await act(async () => { await result.current.kokoro.remove(); });
    expect(deleteCached).toHaveBeenCalled();
    expect(result.current.kokoro).toMatchObject({ status: 'idle', cached: false });
  });

  it('settings are clamped and exposed; useVoice outside a provider throws', async () => {
    const { result } = renderHook(() => useVoice(), { wrapper });
    await waitFor(() => expect(result.current.kokoro.status).toBe('idle'));
    act(() => { result.current.setRate(9); result.current.setVolume(-1); result.current.setPitch(0.1); });
    expect(result.current.rate).toBe(2);
    expect(result.current.volume).toBe(0);
    expect(result.current.pitch).toBe(0.5);
    expect(() => renderHook(() => useVoice())).toThrow(/VoiceProvider/);
  });

  it('VoiceSettings shows the explicit consent card with the size before any download', async () => {
    render(<VoiceProvider><VoiceSettings /></VoiceProvider>);
    fireEvent.click(await screen.findByText('Download natural voices'));
    const dlg = await screen.findByRole('alertdialog');
    expect(dlg.textContent).toMatch(/Download Kokoro natural voices \(\d+ MB\)/);
    expect(kokoroLoad).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(/^Download \d+ MB$/));
    await waitFor(() => expect(kokoroLoad).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Ready \(stored on this device\)/)).toBeTruthy();
  });
});
