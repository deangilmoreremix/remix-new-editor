// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeMicError, isWebSpeechOutage } from '../micState';
import { useSpeechRecognition } from '../../SpeechRecognition';
import { useAudioRecorder } from '../../AudioRecorder';

class FakeAnalyser { fftSize = 1024; connect() {} getByteTimeDomainData(a: Uint8Array) { a.fill(128); } }
class FakeAudioContext { state = 'running'; createAnalyser() { return new FakeAnalyser(); } createMediaStreamSource() { return { connect() {} }; } close() { return Promise.resolve(); } resume() { return Promise.resolve(); } }
class FakeMediaRecorder {
  static isTypeSupported = () => true;
  state: 'inactive' | 'recording' | 'paused' = 'inactive'; mimeType = 'audio/webm'; ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror = null;
  constructor(public stream: unknown) {}
  start() { this.state = 'recording'; this.ondataavailable?.({ data: new Blob(['abcdef']) }); }
  pause() { this.state = 'paused'; } resume() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; queueMicrotask(() => this.onstop?.()); }
}
type Handler = () => void;
const makeTrack = () => { const l: Handler[] = []; return { stopped: false, stop() { this.stopped = true; }, addEventListener: (_: string, f: Handler) => l.push(f), end() { l.forEach((f) => f()); } }; };
let tracks: ReturnType<typeof makeTrack>[];

/** Stand-in recogniser: after start() it emits `mode` as an error event (or a final result for 'result'). */
function installSpeech(mode: string) {
  const state = { starts: 0 };
  class FakeSR {
    onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; alive = false;
    continuous = false; interimResults = false; lang = '';
    start() {
      state.starts++; this.alive = true;
      setTimeout(() => {
        if (!this.alive) return;
        if (mode === 'result') { const r = [{ transcript: 'we can start small' }] as unknown as { isFinal: boolean }[]; (r as any).isFinal = true; this.onresult?.({ resultIndex: 0, results: [r] }); return; }
        this.onerror?.({ error: mode }); this.alive = false; this.onend?.();
      }, 5);
    }
    stop() { this.alive = false; setTimeout(() => this.onend?.(), 1); }
    abort() { this.alive = false; }
  }
  (window as any).SpeechRecognition = FakeSR;
  return state;
}

beforeEach(() => {
  tracks = [];
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => { const t = makeTrack(); tracks.push(t); return { getTracks: () => [t], getAudioTracks: () => [t] }; }), enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {} } });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as any).SpeechRecognition; delete (window as any).webkitSpeechRecognition; });

describe('micState', () => {
  it('maps every Web Speech / getUserMedia error code to a readable message', () => {
    expect(describeMicError({ error: 'no-speech' }).message).toMatch(/No speech was detected/);
    expect(describeMicError({ error: 'audio-capture' }).message).toMatch(/No microphone was found/);
    expect(describeMicError({ error: 'network' }).message).toMatch(/Whisper/);
    expect(describeMicError({ error: 'service-not-allowed' }).permission).toBe('denied');
    expect(describeMicError({ name: 'NotAllowedError' }).permission).toBe('denied');
    expect(describeMicError({ name: 'NotReadableError' }).message).toMatch(/busy/);
  });
  it('only network / speech-service / language failures count as a recogniser outage', () => {
    expect(['network', 'service-not-allowed', 'language-not-supported'].every(isWebSpeechOutage)).toBe(true);
    expect(['no-speech', 'aborted', 'not-allowed', 'audio-capture'].some(isWebSpeechOutage)).toBe(false);
  });
});

describe('useSpeechRecognition error handling', () => {
  it('no SpeechRecognition API: engine none (typed answers + Whisper are the way forward)', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    expect(result.current.engine).toBe('none');
    expect(result.current.supported).toBe(false);
  });

  it('no-speech: a hint first, then after three silent rounds it stops with a message and releases the microphone (no endless restart)', async () => {
    const sr = installSpeech('no-speech');
    const { result } = renderHook(() => useSpeechRecognition());
    await act(async () => { await result.current.start(); });
    await waitFor(() => expect(result.current.notice).toMatch(/did not hear anything/), { timeout: 2000 });
    await waitFor(() => expect(result.current.error).toMatch(/No speech was detected/), { timeout: 2000 });
    expect(result.current.listening).toBe(false);
    expect(sr.starts).toBe(3);
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });

  it('network error: message names the network and Whisper, stops once, releases the microphone', async () => {
    const sr = installSpeech('network');
    const { result } = renderHook(() => useSpeechRecognition());
    await act(async () => { await result.current.start(); });
    await waitFor(() => expect(result.current.error).toMatch(/network connection/), { timeout: 2000 });
    expect(result.current.listening).toBe(false);
    expect(sr.starts).toBe(1);
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });

  it('not-allowed from the recogniser marks the permission denied', async () => {
    installSpeech('not-allowed');
    const { result } = renderHook(() => useSpeechRecognition());
    await act(async () => { await result.current.start(); });
    await waitFor(() => expect(result.current.permission).toBe('denied'), { timeout: 2000 });
    expect(result.current.error).toMatch(/blocked/);
  });

  it('a result clears the hint and delivers the final text', async () => {
    installSpeech('result');
    const onFinal = vi.fn();
    const { result } = renderHook(() => useSpeechRecognition({ onFinal }));
    await act(async () => { await result.current.start(); });
    await waitFor(() => expect(onFinal).toHaveBeenCalledWith('we can start small'), { timeout: 2000 });
    expect(result.current.notice).toBeNull();
    act(() => result.current.stop());
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });
});

describe('useAudioRecorder interruption', () => {
  it('microphone disconnected mid-recording: recording stops, the take is kept, a notice explains', async () => {
    const onRecorded = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onRecorded }));
    await act(async () => { await result.current.start(); });
    expect(result.current.status).toBe('recording');
    await act(async () => { tracks[0].end(); await Promise.resolve(); });
    await waitFor(() => expect(result.current.status).toBe('stopped'));
    expect(result.current.notice).toMatch(/microphone was disconnected/);
    expect(result.current.recordings).toHaveLength(1);
    expect(onRecorded).toHaveBeenCalledTimes(1);
    // a new take clears the notice
    await act(async () => { await result.current.start(); });
    expect(result.current.notice).toBeNull();
  });

  it('microphone disconnected during a mic test: the meter closes and an error is shown', async () => {
    const { result } = renderHook(() => useAudioRecorder());
    await act(async () => { await result.current.micTest.start(); });
    expect(result.current.micTest.active).toBe(true);
    await act(async () => { tracks[0].end(); });
    expect(result.current.micTest.active).toBe(false);
    expect(result.current.error).toMatch(/disconnected/);
  });
});
