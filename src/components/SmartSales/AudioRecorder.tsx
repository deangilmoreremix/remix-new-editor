'use client';

/**
 * SmartSales AI: microphone recorder (MediaRecorder). Works fully offline: nothing is uploaded.
 * start / stop / pause / resume, live level meter, noise-suppression / echo-cancel / AGC toggles, playback, download, delete,
 * and a microphone + speaker test. Object URLs are revoked on delete and unmount.
 */
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { describeMicError, levelFromTimeDomain } from './local/micState';
import { extensionFor, fmtDuration, initialRecorderState, pickMimeType, recorderReducer, type RecorderStatus } from './local/recorderState';

export interface RecordingPayload { blob: Blob; durationMs: number; mimeType: string; createdAt: number }
export interface Rec { id: string; durationMs: number; mimeType: string; createdAt: number; size?: number }
export interface RecorderPersistence {
  save(r: RecordingPayload): Promise<string>;
  list(): Promise<Rec[]>;
  remove(id: string): Promise<void>;
  load(id: string): Promise<Blob | null | undefined>;
}
export interface RecorderConstraints { echoCancellation: boolean; noiseSuppression: boolean; autoGainControl: boolean }
export interface RecordingItem extends Rec { blob: Blob | null; url: string | null }

export interface UseAudioRecorder {
  status: RecorderStatus;
  error: string | null;
  /** non-fatal: the microphone disappeared mid-recording and what was captured so far was kept */
  notice: string | null;
  durationMs: number;
  level: number;
  constraints: RecorderConstraints;
  setConstraint(k: keyof RecorderConstraints, v: boolean): void;
  start(): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
  recordings: RecordingItem[];
  /** loads the blob (from persistence if needed) and returns an object URL for an <audio> element */
  getUrl(id: string): Promise<string | null>;
  download(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  mimeType: string;
  micTest: { active: boolean; start(): Promise<void>; stop(): void };
  testSpeaker(): Promise<void>;
  supported: boolean;
}

const AC = () => (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;

export function useAudioRecorder(opts: { onRecorded?: (r: RecordingPayload) => void; persistence?: RecorderPersistence } = {}): UseAudioRecorder {
  const [state, dispatch] = useReducer(recorderReducer, initialRecorderState);
  const [durationMs, setDurationMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [constraints, setConstraints] = useState<RecorderConstraints>({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [micTesting, setMicTesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const stopRef = useRef<() => void>(() => undefined);

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const ctxRef = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const clock = useRef({ startedAt: 0, accumulated: 0, running: false });
  const optsRef = useRef(opts); optsRef.current = opts;
  const urls = useRef(new Set<string>());
  const recordingsRef = useRef<RecordingItem[]>([]); recordingsRef.current = recordings;
  const supported = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const mimeType = typeof MediaRecorder !== 'undefined' ? pickMimeType((t) => MediaRecorder.isTypeSupported?.(t)) : '';

  const nowMs = () => clock.current.accumulated + (clock.current.running ? performance.now() - clock.current.startedAt : 0);

  const releaseAudio = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLevel(0);
  }, []);

  const openStream = useCallback(async () => {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { ...constraints } });
    stream.current = s;
    // interruption: the device was unplugged, its permission revoked, or another app took it
    s.getAudioTracks?.().forEach((t) => t.addEventListener('ended', () => {
      if (stream.current !== s) return;
      if (recorder.current && recorder.current.state !== 'inactive') { setNotice('The microphone was disconnected. The recording was stopped and what was captured so far was kept.'); stopRef.current(); }
      else { releaseAudio(); setMicTesting(false); dispatch({ type: 'fail', message: 'The microphone was disconnected.' }); }
    }));
    const ctx = new (AC())();
    ctxRef.current = ctx;
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    ctx.createMediaStreamSource(s).connect(an);
    const buf = new Uint8Array(an.fftSize);
    timer.current = setInterval(() => {
      an.getByteTimeDomainData(buf);
      setLevel(levelFromTimeDomain(buf));
      if (clock.current.running) setDurationMs(Math.round(nowMs()));
    }, 50);
    return s;
  }, [constraints, releaseAudio]);

  // restore persisted recordings (metadata only; blobs load on demand)
  useEffect(() => {
    let dead = false;
    void opts.persistence?.list().then((l) => { if (!dead) setRecordings((cur) => [...cur, ...l.filter((r) => !cur.some((c) => c.id === r.id)).map((r) => ({ ...r, blob: null, url: null }))]); }).catch(() => undefined);
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.persistence]);

  const start = useCallback(async () => {
    if (state.status === 'recording' || state.status === 'paused' || state.status === 'requesting') return;
    dispatch({ type: 'request' });
    setNotice(null);
    if (!supported) { dispatch({ type: 'fail', message: 'Recording is not supported in this browser.' }); return; }
    try {
      const s = await openStream();
      const rec = new MediaRecorder(s, mimeType ? { mimeType } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.current.push(e.data); };
      rec.onerror = () => dispatch({ type: 'fail', message: 'The recorder stopped unexpectedly.' });
      rec.onstop = async () => {
        clock.current.running = false;
        const duration = Math.round(nowMs());
        const type = rec.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunks.current, { type });
        releaseAudio();
        setDurationMs(duration);
        if (blob.size === 0) { dispatch({ type: 'fail', message: 'Nothing was recorded.' }); return; }
        const payload: RecordingPayload = { blob, durationMs: duration, mimeType: type, createdAt: Date.now() };
        let id = `rec-${payload.createdAt}`;
        try { if (optsRef.current.persistence) id = await optsRef.current.persistence.save(payload); } catch { /* keep in memory */ }
        const url = URL.createObjectURL(blob);
        urls.current.add(url);
        setRecordings((cur) => [{ id, durationMs: duration, mimeType: type, createdAt: payload.createdAt, size: blob.size, blob, url }, ...cur.filter((c) => c.id !== id)]);
        dispatch({ type: 'finished' });
        optsRef.current.onRecorded?.(payload);
      };
      recorder.current = rec;
      clock.current = { startedAt: performance.now(), accumulated: 0, running: true };
      setDurationMs(0);
      rec.start(250);
      dispatch({ type: 'granted' });
    } catch (e) {
      releaseAudio();
      dispatch({ type: 'fail', message: describeMicError(e).message });
    }
  }, [state.status, supported, openStream, mimeType, releaseAudio]);

  const stop = useCallback(() => {
    const rec = recorder.current;
    if (!rec || rec.state === 'inactive') return;
    recorder.current = null;
    dispatch({ type: 'stop' });
    try { rec.stop(); } catch { releaseAudio(); }
  }, [releaseAudio]);

  stopRef.current = stop;

  const pause = useCallback(() => {
    const rec = recorder.current;
    if (!rec || rec.state !== 'recording') return;
    rec.pause();
    clock.current = { ...clock.current, accumulated: nowMs(), running: false };
    dispatch({ type: 'pause' });
  }, []);

  const resume = useCallback(() => {
    const rec = recorder.current;
    if (!rec || rec.state !== 'paused') return;
    rec.resume();
    clock.current = { ...clock.current, startedAt: performance.now(), running: true };
    dispatch({ type: 'resume' });
  }, []);

  const getUrl = useCallback(async (id: string) => {
    const item = recordingsRef.current.find((r) => r.id === id);
    if (!item) return null;
    if (item.url) return item.url;
    const blob = item.blob ?? (await opts.persistence?.load(id)) ?? null;
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    setRecordings((cur) => cur.map((r) => (r.id === id ? { ...r, blob, url } : r)));
    return url;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.persistence]);

  const download = useCallback(async (id: string) => {
    const url = await getUrl(id);
    const item = recordingsRef.current.find((r) => r.id === id);
    if (!url || !item) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartsales-recording-${new Date(item.createdAt).toISOString().replace(/[:.]/g, '-')}.${extensionFor(item.mimeType)}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [getUrl]);

  const remove = useCallback(async (id: string) => {
    const item = recordingsRef.current.find((r) => r.id === id);
    if (item?.url) { URL.revokeObjectURL(item.url); urls.current.delete(item.url); }
    setRecordings((cur) => cur.filter((r) => r.id !== id));
    try { await opts.persistence?.remove(id); } catch { /* already gone */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.persistence]);

  const micTest = {
    active: micTesting,
    async start() {
      if (stream.current || !supported) return;
      try { await openStream(); setMicTesting(true); } catch (e) { releaseAudio(); dispatch({ type: 'fail', message: describeMicError(e).message }); }
    },
    stop() { if (!recorder.current) releaseAudio(); setMicTesting(false); },
  };

  const testSpeaker = useCallback(async () => {
    const ctx = new (AC())();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 440;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    await new Promise((r) => setTimeout(r, 450));
    osc.stop();
    void ctx.close();
  }, []);

  useEffect(() => () => {
    try { if (recorder.current && recorder.current.state !== 'inactive') { recorder.current.onstop = null; recorder.current.stop(); } } catch { /* */ }
    releaseAudio();
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current.clear();
  }, [releaseAudio]);

  return {
    status: state.status, error: state.error, notice, durationMs, level, constraints,
    setConstraint: (k, v) => setConstraints((c) => ({ ...c, [k]: v })),
    start, stop, pause, resume, recordings, getUrl, download, remove, mimeType, micTest, testSpeaker, supported,
  };
}

export function AudioRecorder(props: { onRecorded?: (r: RecordingPayload) => void; persistence?: RecorderPersistence }) {
  const r = useAudioRecorder(props);
  const [playing, setPlaying] = useState<Record<string, string>>({});
  const active = r.status === 'recording' || r.status === 'paused';

  const toggle = (k: keyof RecorderConstraints, label: string) => (
    <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={r.constraints[k]} disabled={active} onChange={(e) => r.setConstraint(k, e.target.checked)} />{label}</label>
  );
  const play = async (id: string) => { const u = await r.getUrl(id); if (u) setPlaying((p) => ({ ...p, [id]: u })); };

  if (!r.supported) return <p role="alert" className="text-sm">Recording is not supported in this browser. You can still practice by typing.</p>;
  return (
    <section aria-label="Audio recorder" className="space-y-3 rounded-lg border border-ss-line p-4" data-testid="audio-recorder">
      <div className="flex flex-wrap items-center gap-2">
        {!active && <button type="button" className="rounded bg-ss-bad px-3 py-1 text-sm text-white" onClick={() => void r.start()} disabled={r.status === 'requesting'}>Record</button>}
        {r.status === 'recording' && <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={r.pause}>Pause</button>}
        {r.status === 'paused' && <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={r.resume}>Resume</button>}
        {active && <button type="button" className="rounded bg-ss-action px-3 py-1 text-sm font-semibold text-white disabled:opacity-40" onClick={r.stop}>Stop</button>}
        <span className="tabular-nums text-sm" data-testid="rec-time">{fmtDuration(r.durationMs)}</span>
        <span className="text-xs opacity-60" data-testid="rec-status">{r.status}</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded bg-ss-sunken" role="meter" aria-label="Recording level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.level * 100)} data-testid="rec-level">
          <div className="h-full bg-ss-good" style={{ width: `${Math.round(r.level * 100)}%` }} />
        </div>
        <span className="w-10 text-right text-xs tabular-nums">{Math.round(r.level * 100)}%</span>
      </div>
      <div className="flex flex-wrap gap-4">{toggle('noiseSuppression', 'Noise suppression')}{toggle('echoCancellation', 'Echo cancellation')}{toggle('autoGainControl', 'Auto gain')}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={() => void (r.micTest.active ? r.micTest.stop() : r.micTest.start())} disabled={active}>{r.micTest.active ? 'Stop mic test' : 'Test microphone'}</button>
        <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={() => void r.testSpeaker()}>Test speaker</button>
        <span className="text-xs opacity-60 self-center">Recordings stay on this device. No network needed.</span>
      </div>
      {r.error && <p role="alert" className="text-sm text-ss-bad">{r.error}</p>}
      {r.notice && <p role="status" className="text-sm text-ss-warn" data-testid="rec-notice">{r.notice}</p>}
      <ul className="space-y-2" aria-label="Recordings">
        {r.recordings.map((rec) => (
          <li key={rec.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="recording-item">
            <span>{new Date(rec.createdAt).toLocaleTimeString()} ({fmtDuration(rec.durationMs)}{rec.size ? `, ${Math.max(1, Math.round(rec.size / 1024))} KB` : ''})</span>
            {(rec.url ?? playing[rec.id]) ? <audio controls src={(rec.url ?? playing[rec.id]) as string} data-testid="rec-audio" /> : <button type="button" className="rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-0.5" onClick={() => void play(rec.id)}>Play</button>}
            <button type="button" className="rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-0.5" onClick={() => void r.download(rec.id)}>Download</button>
            <button type="button" className="rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-0.5" onClick={() => void r.remove(rec.id)}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default AudioRecorder;
