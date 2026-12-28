'use client';

/**
 * SmartSales AI: speech recognition.
 *  - Primary engine: the browser's Web Speech API (free; in Chrome the audio is processed by the browser vendor's service).
 *  - Optional engine: on-device Whisper (transformers.js, Xenova/whisper-tiny.en, q8) in a Web Worker. Downloaded only after
 *    explicit consent, cached, removable. Transcribes when you press stop.
 *  - Live input level (AnalyserNode), device selection, permission handling, barge-in (cancels the customer's TTS when the user talks).
 */
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { detectBrowserCapabilities, assessCompatibility, fmtBytes, type Device } from '../../lib/smartsales/browserAI/capabilities';
import { deleteCached, isCached } from '../../lib/smartsales/browserAI/cache';
import { WHISPER_MODEL } from '../../lib/smartsales/browserAI/modelRegistry';
import { WhisperClient } from '../../lib/smartsales/browserAI/whisperClient';
import { ortWasmPaths, whisperWorkerFactory } from '../../lib/smartsales/browserAI/workers';
import { createBargeInDetector, describeMicError, isWebSpeechOutage, joinText, levelFromTimeDomain, needsTextFallback, pickRecognitionEngine, type MicPermission, type RecognitionEngine } from './local/micState';
import { initialModelState, modelReducer, type ModelStatus } from './local/voiceState';
import { useVoiceOptional } from './VoiceProvider';

type SRCtor = new () => any;
const getSR = (): SRCtor | null => (typeof window === 'undefined' ? null : ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null));

export interface WhisperControls {
  status: ModelStatus;
  progress: number;
  cached: boolean;
  /** first call asks for consent; second call while consent is pending downloads */
  download(): Promise<void>;
  confirm(): Promise<void>;
  decline(): void;
  cancel(): void;
  remove(): Promise<void>;
  sizeLabel: string;
  error: string | null;
}

export interface SpeechRecognitionApi {
  supported: boolean;
  listening: boolean;
  interim: string;
  finalText: string;
  start(): Promise<void>;
  stop(): void;
  reset(): void;
  error: string | null;
  /** non-fatal hint (nothing heard yet, switched to on-device Whisper); cleared by the next result */
  notice: string | null;
  /** live microphone volume, 0..1 */
  level: number;
  devices: MediaDeviceInfo[];
  deviceId: string | null;
  setDeviceId(id: string | null): void;
  permission: MicPermission;
  engine: RecognitionEngine;
  whisper: WhisperControls;
  /** choose Whisper (when downloaded) over Web Speech */
  setEngine(e: 'web-speech' | 'whisper'): void;
  /** ask for microphone access without starting recognition (fills in device names) */
  requestPermission(): Promise<boolean>;
  /** true while Whisper is transcribing the last recording */
  transcribing: boolean;
}

export interface UseSpeechRecognitionOptions {
  lang?: string;
  /** cancel the customer's TTS when the user starts talking (default true when a VoiceProvider is present) */
  bargeIn?: boolean;
  onBargeIn?(): void;
  /** called with each finalised utterance */
  onFinal?(text: string): void;
}

async function toMono16k(blob: Blob): Promise<Float32Array> {
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const frames = Math.ceil(decoded.duration * 16000);
    const off = new OfflineAudioContext(1, Math.max(1, frames), 16000);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0).slice();
  } finally { void ctx.close(); }
}

export function useSpeechRecognition(opts: UseSpeechRecognitionOptions = {}): SpeechRecognitionApi {
  const lang = opts.lang ?? 'en-US';
  const voice = useVoiceOptional();
  const bargeInEnabled = opts.bargeIn ?? !!voice;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [finalText, setFinalText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceIdState] = useState<string | null>(null);
  const [permission, setPermission] = useState<MicPermission>('prompt');
  const [preferWhisper, setPreferWhisper] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [wstate, wdispatch] = useReducer(modelReducer, initialModelState);

  const hasMic = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const webSpeech = !!getSR();
  const whisperReady = wstate.status === 'ready';
  const engine = pickRecognitionEngine({ webSpeech, whisperReady, preferWhisper, hasMic });

  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const meterTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recognition = useRef<any>(null);
  const wantListening = useRef(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const whisperClient = useRef<WhisperClient | null>(null);
  const deviceRef = useRef<Device>('wasm');
  const loading = useRef<Promise<void> | null>(null);
  const optsRef = useRef(opts); optsRef.current = opts;
  const voiceRef = useRef(voice); voiceRef.current = voice;
  const detector = useRef(createBargeInDetector());
  const silentRounds = useRef(0);
  const whisperReadyRef = useRef(false); whisperReadyRef.current = whisperReady;

  // permission state (read-only, never prompts)
  useEffect(() => {
    if (!hasMic) { setPermission('unsupported'); return; }
    let status: PermissionStatus | null = null;
    const onChange = () => status && setPermission(status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt');
    (navigator.permissions?.query({ name: 'microphone' as PermissionName }) ?? Promise.reject()).then((s) => { status = s; onChange(); s.addEventListener('change', onChange); }).catch(() => undefined);
    return () => status?.removeEventListener('change', onChange);
  }, [hasMic]);

  const refreshDevices = useCallback(async () => {
    try { setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput')); } catch { setDevices([]); }
  }, []);
  useEffect(() => {
    if (!hasMic) return;
    void refreshDevices();
    navigator.mediaDevices.addEventListener?.('devicechange', refreshDevices);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', refreshDevices);
  }, [hasMic, refreshDevices]);

  // whisper cache probe (no download)
  useEffect(() => {
    let dead = false;
    (async () => {
      const caps = await detectBrowserCapabilities();
      const report = assessCompatibility(caps);
      deviceRef.current = report.device ?? 'wasm';
      const supported = report.verdict !== 'unsupported' && caps.cacheApi;
      const cached = supported ? await isCached(WHISPER_MODEL.cacheFragments) : false;
      if (!dead) wdispatch({ type: 'probe', supported, cached });
    })();
    return () => { dead = true; };
  }, []);

  const closeMeter = useCallback(() => {
    if (meterTimer.current) clearInterval(meterTimer.current);
    meterTimer.current = null;
    void audioCtx.current?.close().catch(() => undefined);
    audioCtx.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLevel(0);
  }, []);

  const openStream = useCallback(async (): Promise<boolean> => {
    if (stream.current) return true;
    if (!hasMic) { setPermission('unsupported'); setError('This browser cannot access a microphone. Type your answer instead.'); return false; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) },
      });
      stream.current = s;
      setPermission('granted');
      setError(null);
      void refreshDevices(); // labels become available after permission
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioCtx.current = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.fftSize);
      detector.current = createBargeInDetector();
      meterTimer.current = setInterval(() => {
        an.getByteTimeDomainData(buf);
        const l = levelFromTimeDomain(buf);
        setLevel(l);
        const v = voiceRef.current;
        if (bargeInEnabled && v && detector.current(l, v.speaking)) { v.cancel(); optsRef.current.onBargeIn?.(); }
      }, 50);
      return true;
    } catch (e) {
      const info = describeMicError(e);
      if (info.permission) setPermission(info.permission);
      setError(info.message);
      return false;
    }
  }, [deviceId, hasMic, refreshDevices, bargeInEnabled]);

  const requestPermission = useCallback(async () => {
    const ok = await openStream();
    if (ok && !wantListening.current) closeMeter();
    return ok;
  }, [openStream, closeMeter]);

  const startWebSpeech = useCallback(() => {
    const SR = getSR();
    if (!SR) return;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang;
    rec.onresult = (ev: any) => {
      let live = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        silentRounds.current = 0;
        setNotice(null);
        if (r.isFinal) {
          const t = String(r[0].transcript).trim();
          if (t) { setFinalText((p) => joinText(p, t)); optsRef.current.onFinal?.(t); }
        } else live += r[0].transcript;
      }
      setInterim(live.trim());
      // speech recognised while the customer is talking = the user interrupted
      const v = voiceRef.current;
      if (bargeInEnabled && v?.speaking && live.trim().length > 2) { v.cancel(); optsRef.current.onBargeIn?.(); }
    };
    rec.onerror = (ev: any) => {
      if (ev.error === 'aborted') return;
      if (ev.error === 'no-speech') {
        // Chrome ends a silent session with no-speech and onend restarts it; tell the user, and stop after three silent rounds instead of looping forever
        silentRounds.current += 1;
        if (silentRounds.current < 3) { setNotice('We did not hear anything yet. Speak closer to the microphone, or type your answer.'); return; }
        silentRounds.current = 0;
        wantListening.current = false; setListening(false); closeMeter();
        setError(describeMicError(ev).message);
        return;
      }
      if (isWebSpeechOutage(ev.error) && whisperReadyRef.current) {
        // the browser's recogniser is unavailable but the on-device model is loaded: use it, free and offline
        wantListening.current = false; setListening(false); closeMeter();
        setPreferWhisper(true);
        setError(null);
        setNotice('Browser speech recognition is not available right now, so on-device Whisper will be used. Press Start talking again.');
        return;
      }
      const info = describeMicError(ev);
      if (info.permission) setPermission(info.permission);
      setError(info.message);
      wantListening.current = false;
      setListening(false);
      closeMeter(); // a fatal recognition error must not leave the microphone open
    };
    rec.onend = () => {
      // Chrome ends continuous sessions after silence: restart while the user still wants to listen
      if (wantListening.current) { try { rec.start(); } catch { setListening(false); wantListening.current = false; } } else setListening(false);
    };
    recognition.current = rec;
    rec.start();
  }, [lang, bargeInEnabled, closeMeter]);

  const start = useCallback(async () => {
    if (wantListening.current) return;
    setError(null);
    silentRounds.current = 0;
    setNotice(null);
    if (engine === 'none') { setError('Speech recognition is not available in this browser. Type your answer, or download the on-device Whisper model.'); return; }
    if (!(await openStream())) return;
    wantListening.current = true;
    setListening(true);
    setInterim('');
    if (engine === 'web-speech') { try { startWebSpeech(); } catch (e) { const info = describeMicError(e); setError(info.message); wantListening.current = false; setListening(false); } }
    else if (stream.current) {
      chunks.current = [];
      const rec = new MediaRecorder(stream.current);
      rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      rec.start(250);
      recorder.current = rec;
    }
  }, [engine, openStream, startWebSpeech]);

  const stop = useCallback(() => {
    const wasWhisper = !!recorder.current;
    wantListening.current = false;
    try { recognition.current?.stop(); } catch { /* not started */ }
    recognition.current = null;
    setListening(false);
    setInterim('');
    if (wasWhisper) {
      const rec = recorder.current!;
      recorder.current = null;
      rec.onstop = async () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
        closeMeter();
        if (!blob.size || !whisperClient.current?.ready) return;
        setTranscribing(true);
        try {
          const pcm = await toMono16k(blob);
          const { text } = await whisperClient.current.transcribe(pcm, 'en');
          if (text) { setFinalText((p) => joinText(p, text)); optsRef.current.onFinal?.(text); }
        } catch (e) { setError(`On-device transcription failed: ${e instanceof Error ? e.message : String(e)}`); }
        finally { setTranscribing(false); }
      };
      try { rec.stop(); } catch { closeMeter(); }
    } else closeMeter();
  }, [closeMeter]);

  const reset = useCallback(() => { setInterim(''); setFinalText(''); setError(null); setNotice(null); }, []);

  const setDeviceId = useCallback((id: string | null) => {
    setDeviceIdState(id);
    if (stream.current) { // switch the live input
      const was = wantListening.current;
      stop();
      if (was) setTimeout(() => void start(), 0);
    }
  }, [start, stop]);

  // ---- Whisper model lifecycle (consent -> download -> cached -> removable) ----
  const loadWhisper = useCallback(async (consented: boolean) => {
    if (loading.current) return loading.current;
    const run = (async () => {
      const client = (whisperClient.current ??= new WhisperClient(whisperWorkerFactory, ortWasmPaths()));
      const cached = await isCached(WHISPER_MODEL.cacheFragments);
      try {
        await client.load(deviceRef.current, { cached, consented, onProgress: (f) => wdispatch({ type: 'progress', fraction: f }) });
        wdispatch({ type: 'ready' });
      } catch (e) {
        if (e instanceof Error && e.name === 'CancelledError') wdispatch({ type: 'cancel' });
        else wdispatch({ type: 'fail', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    loading.current = run.finally(() => { loading.current = null; });
    return loading.current;
  }, []);

  const whisper = useMemo<WhisperControls>(() => ({
    status: wstate.status, progress: wstate.progress, cached: wstate.cached, error: wstate.error, sizeLabel: fmtBytes(WHISPER_MODEL.bytes),
    async download() {
      if (wstate.status === 'consent-needed') { wdispatch({ type: 'confirm' }); await loadWhisper(true); return; }
      if (wstate.status === 'ready' || wstate.status === 'downloading' || wstate.status === 'unsupported') return;
      wdispatch({ type: 'request-download' });
      if (wstate.cached) await loadWhisper(false);
    },
    async confirm() { if (wstate.status !== 'consent-needed') return; wdispatch({ type: 'confirm' }); await loadWhisper(true); },
    decline() { wdispatch({ type: 'decline' }); },
    cancel() { whisperClient.current?.cancelLoad(); wdispatch({ type: 'cancel' }); },
    async remove() {
      whisperClient.current?.dispose(); whisperClient.current = null;
      await deleteCached(WHISPER_MODEL.repoFragment);
      setPreferWhisper(false);
      wdispatch({ type: 'removed' });
    },
  }), [wstate, loadWhisper]);

  useEffect(() => () => {
    wantListening.current = false;
    try { recognition.current?.abort?.(); } catch { /* */ }
    try { if (recorder.current?.state !== 'inactive') recorder.current?.stop(); } catch { /* */ }
    closeMeter();
    whisperClient.current?.dispose();
  }, [closeMeter]);

  return {
    supported: engine !== 'none', listening, interim, finalText, start, stop, reset, error, notice, level, devices, deviceId, setDeviceId,
    permission, engine, whisper, setEngine: (e) => setPreferWhisper(e === 'whisper'), requestPermission, transcribing,
  };
}

/** Microphone UI: permission handling, device select, live volume meter, start/stop, and a text-input fallback. */
export function MicrophoneControls(props: { recognition?: SpeechRecognitionApi; lang?: string; onTranscript?(text: string): void; showWhisper?: boolean }) {
  const own = useSpeechRecognition({ lang: props.lang, onFinal: props.onTranscript });
  const r = props.recognition ?? own;
  const [typed, setTyped] = useState('');
  const textMode = needsTextFallback({ permission: r.permission, supported: r.supported });
  // any failure to get the microphone (blocked, busy, unsupported prompt) also offers typing, so a call never gets stuck
  const showTyped = textMode || !!r.error;
  const w = r.whisper;
  const submit = (e: React.FormEvent) => { e.preventDefault(); const t = typed.trim(); if (t) { props.onTranscript?.(t); setTyped(''); } };

  return (
    <section aria-label="Microphone" className="space-y-3 rounded-lg border border-ss-line p-4" data-testid="mic-controls" data-permission={r.permission} data-engine={r.engine}>
      {!textMode && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded bg-ss-action px-3 py-1 text-sm font-semibold text-white disabled:opacity-40" onClick={() => void (r.listening ? r.stop() : r.start())} aria-pressed={r.listening}>
              {r.listening ? 'Stop / mute' : 'Start talking'}
            </button>
            {r.permission !== 'granted' && <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={() => void r.requestPermission()}>Allow microphone</button>}
            <label className="flex items-center gap-2 text-sm">
              <span>Microphone</span>
              <select aria-label="Microphone device" className="rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1" value={r.deviceId ?? ''} onChange={(e) => r.setDeviceId(e.target.value || null)}>
                <option value="">Default</option>
                {r.devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
              </select>
            </label>
            <span className="text-xs opacity-60">Engine: {r.engine === 'web-speech' ? 'browser speech recognition' : r.engine === 'whisper' ? 'on-device Whisper' : 'none'}</span>
          </div>
          <div className="flex items-center gap-2" aria-label="Input volume">
            <div className="h-2 flex-1 overflow-hidden rounded bg-ss-sunken" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.level * 100)} data-testid="mic-level">
              <div className="h-full bg-ss-good transition-[width] duration-75" style={{ width: `${Math.round(r.level * 100)}%` }} />
            </div>
            <span className="w-10 text-right text-xs tabular-nums">{Math.round(r.level * 100)}%</span>
          </div>
          <div className="min-h-6 text-sm" aria-live="polite">
            {r.finalText}{r.interim && <span className="opacity-60"> {r.interim}</span>}
            {r.transcribing && <span className="opacity-60"> Transcribing on this device...</span>}
          </div>
        </>
      )}
      {showTyped && (
        <form onSubmit={submit} className="space-y-2" data-testid="text-fallback">
          <p className="text-sm">{r.permission === 'denied' ? 'Microphone access is blocked, so type your answer instead.' : textMode ? 'Voice input is not available here, so type your answer instead.' : 'The microphone could not be used, so you can type your answer instead.'}</p>
          <div className="flex gap-2">
            <input aria-label="Type your answer" className="flex-1 rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-1" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button type="submit" className="rounded bg-ss-action px-3 py-1 text-sm font-semibold text-white disabled:opacity-40">Send answer</button>
          </div>
        </form>
      )}
      {r.error && <p role="alert" className="text-sm text-ss-bad">{r.error}</p>}
      {r.notice && !r.error && <p role="status" className="text-sm text-ss-warn" data-testid="mic-notice">{r.notice}</p>}
      {props.showWhisper !== false && w.status !== 'unsupported' && (
        <div className="rounded bg-ss-sunken p-3 text-sm" data-testid="whisper-panel">
          <div className="font-medium">On-device speech recognition (Whisper, optional)</div>
          {w.status === 'idle' && !w.cached && (<><p>Works without a network and keeps audio on this device. {w.sizeLabel} download.</p><button type="button" className="mt-1 rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void w.download()}>Download</button></>)}
          {w.status === 'idle' && w.cached && (<div className="flex gap-2"><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void w.download()}>Load</button><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void w.remove()}>Remove download</button></div>)}
          {w.status === 'consent-needed' && (<div role="alertdialog" aria-label="Confirm download"><p>Download Whisper tiny ({w.sizeLabel}) from Hugging Face to this browser? It is stored on this device. No AI credits are used.</p><div className="mt-1 flex gap-2"><button type="button" className="rounded bg-ss-action px-3 py-1 font-semibold text-white disabled:opacity-40" onClick={() => void w.confirm()}>Download {w.sizeLabel}</button><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={w.decline}>Not now</button></div></div>)}
          {w.status === 'downloading' && (<div className="space-y-1"><progress className="w-full" value={Math.round(w.progress * 100)} max={100} aria-label="Whisper download progress" /><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={w.cancel}>Cancel ({Math.round(w.progress * 100)}%)</button></div>)}
          {w.status === 'ready' && (<div className="flex items-center gap-3"><label className="flex items-center gap-1"><input type="checkbox" checked={r.engine === 'whisper'} onChange={(e) => r.setEngine(e.target.checked ? 'whisper' : 'web-speech')} /> Use Whisper instead of browser recognition</label><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void w.remove()}>Remove download</button></div>)}
          {w.status === 'error' && <p role="alert">Whisper failed: {w.error}</p>}
        </div>
      )}
    </section>
  );
}

export default useSpeechRecognition;
