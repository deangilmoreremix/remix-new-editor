'use client';

/**
 * SmartSales AI: shared text-to-speech provider.
 *
 * Engines (all free, no credits):
 *  - Kokoro 82M (kokoro-js) in a dedicated Web Worker: WebGPU, falling back to WASM. The ~97 MB model is only downloaded
 *    after the user explicitly confirms the size, is cached in Cache Storage and reused offline, and can be removed.
 *  - The browser's speechSynthesis as the fallback and default.
 * Nothing is downloaded on mount.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { detectBrowserCapabilities, assessCompatibility, fmtBytes, type Device } from '../../lib/smartsales/browserAI/capabilities';
import { deleteCached, isCached, KOKORO_VOICES_CACHE } from '../../lib/smartsales/browserAI/cache';
import { KokoroClient } from '../../lib/smartsales/browserAI/kokoroClient';
import { KOKORO_MODEL } from '../../lib/smartsales/browserAI/modelRegistry';
import { kokoroWorkerFactory, ortWasmPaths } from '../../lib/smartsales/browserAI/workers';
import { chooseSpeechEngine, initialModelState, modelReducer, type ModelStatus } from './local/voiceState';

export interface VoiceOption {
  id: string;
  name: string;
  gender: 'male' | 'female' | 'unknown';
  lang: string;
  engine: 'kokoro' | 'browser';
  /** Kokoro voices are listed always, but only play natively once the model is ready */
  available: boolean;
}

export interface KokoroControls {
  status: ModelStatus;
  progress: number;
  cached: boolean;
  /** First call asks for consent (status becomes 'consent-needed'); a second call while consent is pending confirms and downloads. */
  download(): Promise<void>;
  /** Alias for the confirm step; also what the consent card's button calls. */
  confirm(): Promise<void>;
  /** Dismiss the consent card without downloading. */
  decline(): void;
  cancel(): void;
  remove(): Promise<void>;
  sizeLabel: string;
  error: string | null;
}

export interface VoiceApi {
  voices: VoiceOption[];
  voiceId: string | null;
  setVoiceId(id: string): void;
  rate: number; setRate(v: number): void;
  pitch: number; setPitch(v: number): void;
  volume: number; setVolume(v: number): void;
  speak(text: string, opts?: { voiceId?: string; interrupt?: boolean }): Promise<void>;
  cancel(): void;
  speaking: boolean;
  preview(id: string): Promise<void>;
  kokoro: KokoroControls;
}

/** Curated Kokoro voices (the ones prefetched with the model so they work offline). */
export const KOKORO_VOICE_OPTIONS: Omit<VoiceOption, 'available'>[] = [
  { id: 'af_heart', name: 'Heart (US)', gender: 'female', lang: 'en-US', engine: 'kokoro' },
  { id: 'af_bella', name: 'Bella (US)', gender: 'female', lang: 'en-US', engine: 'kokoro' },
  { id: 'af_nicole', name: 'Nicole (US)', gender: 'female', lang: 'en-US', engine: 'kokoro' },
  { id: 'bf_emma', name: 'Emma (UK)', gender: 'female', lang: 'en-GB', engine: 'kokoro' },
  { id: 'am_michael', name: 'Michael (US)', gender: 'male', lang: 'en-US', engine: 'kokoro' },
  { id: 'am_fenrir', name: 'Fenrir (US)', gender: 'male', lang: 'en-US', engine: 'kokoro' },
  { id: 'am_puck', name: 'Puck (US)', gender: 'male', lang: 'en-US', engine: 'kokoro' },
  { id: 'bm_george', name: 'George (UK)', gender: 'male', lang: 'en-GB', engine: 'kokoro' },
];

const FEMALE = /\b(female|woman|samantha|victoria|karen|moira|tessa|fiona|zira|susan|hazel|jenny|aria|sara|amelie|alice|allison|ava|kate|serena|siri|google uk english female|libby|sonia|emma)\b/i;
const MALE = /\b(male|man|daniel|alex|fred|david|mark|george|guy|ryan|james|tom|oliver|rishi|thomas|christopher|eric|google uk english male|brian|liam)\b/i;
export function guessGender(name: string): VoiceOption['gender'] {
  if (/\bfemale\b/i.test(name)) return 'female';
  if (/\bmale\b/i.test(name)) return 'male';
  if (FEMALE.test(name)) return 'female';
  if (MALE.test(name)) return 'male';
  return 'unknown';
}

const STORE_KEY = 'smartsales.voice.v1';
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function loadPrefs(): { voiceId?: string; rate?: number; pitch?: number; volume?: number } {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch { return {}; }
}

const hasSynthesis = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

const VoiceContext = createContext<VoiceApi | null>(null);

/** Resolves to the ambient provider, or null when the component is rendered without one. */
export function useVoiceOptional(): VoiceApi | null { return useContext(VoiceContext); }

export function useVoice(): VoiceApi {
  const v = useContext(VoiceContext);
  if (!v) throw new Error('useVoice must be used inside <VoiceProvider>.');
  return v;
}

export function VoiceProvider({ children }: { children?: React.ReactNode }) {
  const prefs = useRef(typeof window !== 'undefined' ? loadPrefs() : {}).current;
  const [rate, setRateState] = useState(clamp(prefs.rate ?? 1, 0.5, 2));
  const [pitch, setPitchState] = useState(clamp(prefs.pitch ?? 1, 0.5, 2));
  const [volume, setVolumeState] = useState(clamp(prefs.volume ?? 1, 0, 1));
  const [voiceId, setVoiceIdState] = useState<string | null>(prefs.voiceId ?? null);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [kstate, dispatch] = useReducer(modelReducer, initialModelState);

  const clientRef = useRef<KokoroClient | null>(null);
  const deviceRef = useRef<Device>('wasm');
  const loadPromise = useRef<Promise<void> | null>(null);
  const epoch = useRef(0);
  const audioCtx = useRef<AudioContext | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const stopCurrent = useRef<(() => void) | null>(null);
  const live = useRef({ rate, pitch, volume });
  live.current = { rate, pitch, volume };

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ voiceId, rate, pitch, volume })); } catch { /* private mode */ }
  }, [voiceId, rate, pitch, volume]);

  // probe support + cache (read-only, no download)
  useEffect(() => {
    let dead = false;
    (async () => {
      const caps = await detectBrowserCapabilities();
      const report = assessCompatibility(caps);
      deviceRef.current = report.device ?? 'wasm';
      const supported = report.verdict !== 'unsupported' && caps.cacheApi;
      const cached = supported ? await isCached(KOKORO_MODEL.cacheFragments) : false;
      if (!dead) dispatch({ type: 'probe', supported, cached });
    })();
    return () => { dead = true; };
  }, []);

  // browser voices arrive asynchronously
  useEffect(() => {
    if (!hasSynthesis()) return;
    const synth = window.speechSynthesis;
    const read = () => setBrowserVoices(synth.getVoices());
    read();
    synth.addEventListener?.('voiceschanged', read);
    return () => synth.removeEventListener?.('voiceschanged', read);
  }, []);

  const kokoroReady = kstate.status === 'ready';
  const voices = useMemo<VoiceOption[]>(() => {
    const k = KOKORO_VOICE_OPTIONS.map((v) => ({ ...v, available: kokoroReady }));
    const b = browserVoices
      .filter((v) => /^en/i.test(v.lang))
      .map<VoiceOption>((v) => ({ id: `browser:${v.voiceURI || v.name}`, name: v.name, gender: guessGender(v.name), lang: v.lang, engine: 'browser', available: true }));
    return [...k, ...b];
  }, [browserVoices, kokoroReady]);

  const stop = useCallback(() => {
    epoch.current++;
    try { source.current?.stop(); } catch { /* already stopped */ }
    source.current = null;
    if (hasSynthesis()) window.speechSynthesis.cancel();
    stopCurrent.current?.();
    stopCurrent.current = null;
    setSpeaking(false);
  }, []);

  const ensureClient = () => (clientRef.current ??= new KokoroClient(kokoroWorkerFactory, ortWasmPaths('kokoro')));

  /** Loads the worker model. `consented` must be true unless the weights are cached. Never called from mount. */
  const loadKokoro = useCallback(async (consented: boolean) => {
    if (loadPromise.current) return loadPromise.current;
    const run = (async () => {
      const client = ensureClient();
      const cached = await isCached(KOKORO_MODEL.cacheFragments);
      try {
        await client.load(deviceRef.current, { cached, consented, onProgress: (f) => dispatch({ type: 'progress', fraction: f }) });
        dispatch({ type: 'ready' });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (e instanceof Error && e.name === 'CancelledError') dispatch({ type: 'cancel' });
        else dispatch({ type: 'fail', message: msg });
        throw e;
      }
    })();
    loadPromise.current = run.finally(() => { loadPromise.current = null; });
    return loadPromise.current;
  }, []);

  const download = useCallback(async () => {
    if (kstate.status === 'consent-needed') {
      dispatch({ type: 'confirm' });
      await loadKokoro(true).catch(() => undefined);
      return;
    }
    if (kstate.status === 'ready' || kstate.status === 'downloading' || kstate.status === 'unsupported') return;
    dispatch({ type: 'request-download' });
    // a cached model needs no consent: load straight from storage
    if (kstate.cached) await loadKokoro(false).catch(() => undefined);
  }, [kstate.status, kstate.cached, loadKokoro]);

  const confirm = useCallback(async () => {
    if (kstate.status !== 'consent-needed') return;
    dispatch({ type: 'confirm' });
    await loadKokoro(true).catch(() => undefined);
  }, [kstate.status, loadKokoro]);

  const cancelDownload = useCallback(() => { clientRef.current?.cancelLoad(); dispatch({ type: 'cancel' }); }, []);

  const remove = useCallback(async () => {
    stop();
    clientRef.current?.dispose();
    clientRef.current = null;
    await deleteCached(KOKORO_MODEL.repoFragment);
    await deleteCached('', KOKORO_VOICES_CACHE);
    dispatch({ type: 'removed' });
  }, [stop]);

  useEffect(() => () => { clientRef.current?.dispose(); try { source.current?.stop(); } catch { /* */ } }, []);

  const playKokoro = useCallback(async (text: string, voice: string, myEpoch: number) => {
    const client = ensureClient();
    if (!client.ready) await loadKokoro(false); // only reached when cached/ready: never triggers a download
    const ctx = (audioCtx.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)());
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*\s*/g) ?? [text];
    for (const sentence of sentences) {
      if (epoch.current !== myEpoch) return;
      const a = await client.speak(sentence.trim(), voice, live.current.rate);
      if (epoch.current !== myEpoch) return; // cancelled / interrupted while generating
      const buf = ctx.createBuffer(1, a.samples.length, a.sampleRate);
      buf.copyToChannel(a.samples as Float32Array<ArrayBuffer>, 0);
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = live.current.volume;
      src.buffer = buf;
      src.connect(gain).connect(ctx.destination);
      source.current = src;
      await new Promise<void>((resolve) => { stopCurrent.current = resolve; src.onended = () => resolve(); src.start(); });
    }
  }, [loadKokoro]);

  const playBrowser = useCallback((text: string, voice: VoiceOption | undefined, myEpoch: number) => new Promise<void>((resolve) => {
    if (!hasSynthesis()) { resolve(); return; }
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    const want = voice?.engine === 'browser' ? voice : undefined;
    const sys = synth.getVoices();
    // a Kokoro voice that cannot play yet maps to a browser voice of the same gender
    const pick = want ? sys.find((v) => `browser:${v.voiceURI || v.name}` === want.id)
      : sys.find((v) => /^en/i.test(v.lang) && guessGender(v.name) === (voice?.gender ?? 'unknown'));
    if (pick) { u.voice = pick; u.lang = pick.lang; } else u.lang = 'en-US';
    u.rate = live.current.rate; u.pitch = live.current.pitch; u.volume = live.current.volume;
    stopCurrent.current = resolve;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    if (epoch.current !== myEpoch) { resolve(); return; }
    synth.speak(u);
  }), []);

  const speak = useCallback(async (text: string, opts?: { voiceId?: string; interrupt?: boolean }) => {
    const clean = text.trim();
    if (!clean) return;
    if (opts?.interrupt !== false) stop();
    const myEpoch = ++epoch.current;
    const id = opts?.voiceId ?? voiceId ?? KOKORO_VOICE_OPTIONS[0].id;
    const v = voices.find((x) => x.id === id) ?? voices.find((x) => x.engine === 'browser');
    const engine = chooseSpeechEngine({ voiceEngine: v?.engine, kokoroReady: kokoroReady || !!clientRef.current?.ready, hasSynthesis: hasSynthesis() });
    setSpeaking(true);
    try {
      if (engine === 'kokoro' && v) await playKokoro(clean, v.id, myEpoch);
      else if (engine === 'browser') await playBrowser(clean, v, myEpoch);
    } catch {
      // Kokoro failed mid-way: finish with the browser voice rather than going silent
      if (epoch.current === myEpoch && hasSynthesis()) await playBrowser(clean, v, myEpoch);
    } finally {
      if (epoch.current === myEpoch) setSpeaking(false);
    }
  }, [voiceId, voices, kokoroReady, stop, playKokoro, playBrowser]);

  const preview = useCallback((id: string) => speak('Hello, thanks for taking my call. Do you have a minute to talk?', { voiceId: id, interrupt: true }), [speak]);

  const api = useMemo<VoiceApi>(() => ({
    voices, voiceId, setVoiceId: setVoiceIdState,
    rate, setRate: (v) => setRateState(clamp(v, 0.5, 2)),
    pitch, setPitch: (v) => setPitchState(clamp(v, 0.5, 2)),
    volume, setVolume: (v) => setVolumeState(clamp(v, 0, 1)),
    speak, cancel: stop, speaking, preview,
    kokoro: {
      status: kstate.status, progress: kstate.progress, cached: kstate.cached, error: kstate.error,
      download, confirm, decline: () => dispatch({ type: 'decline' }), cancel: cancelDownload, remove,
      sizeLabel: fmtBytes(KOKORO_MODEL.bytes),
    },
  }), [voices, voiceId, rate, pitch, volume, speak, stop, speaking, preview, kstate, download, confirm, cancelDownload, remove]);

  return <VoiceContext.Provider value={api}>{children}</VoiceContext.Provider>;
}

/** Settings panel: voice (male/female), speed / pitch / volume, previews, and the Kokoro download with explicit consent. */
export function VoiceSettings() {
  const v = useVoice();
  const k = v.kokoro;
  const group = (g: VoiceOption['gender'], label: string) => {
    const list = v.voices.filter((x) => x.gender === g && (x.engine === 'browser' || true));
    if (!list.length) return null;
    return (
      <fieldset className="space-y-1" key={g}>
        <legend className="text-sm font-medium">{label}</legend>
        {list.map((o) => (
          <div key={o.id} className="flex items-center gap-2 text-sm">
            <label className="flex flex-1 items-center gap-2">
              <input type="radio" name="smartsales-voice" checked={v.voiceId === o.id} onChange={() => v.setVoiceId(o.id)} />
              <span>{o.name}</span>
              <span className="text-xs opacity-60">{o.engine === 'kokoro' ? (o.available ? 'natural' : 'natural (download to use)') : 'browser'}</span>
            </label>
            <button type="button" className="rounded border border-ss-line2 bg-ss-sunken text-ss-ink [color-scheme:dark] px-2 py-0.5 text-xs" onClick={() => void v.preview(o.id)} aria-label={`Preview ${o.name}`}>Preview</button>
          </div>
        ))}
      </fieldset>
    );
  };
  const slider = (id: string, label: string, val: number, min: number, max: number, step: number, set: (n: number) => void) => (
    <label className="flex items-center gap-3 text-sm" htmlFor={id}>
      <span className="w-16">{label}</span>
      <input id={id} type="range" min={min} max={max} step={step} value={val} onChange={(e) => set(Number(e.target.value))} className="flex-1" />
      <span className="w-10 text-right tabular-nums">{val.toFixed(2)}</span>
    </label>
  );
  return (
    <section aria-label="Voice settings" className="space-y-4 rounded-lg border border-ss-line p-4">
      <h3 className="text-base font-semibold">Customer voice</h3>
      <div className="grid gap-4 sm:grid-cols-2">{group('female', 'Female voices')}{group('male', 'Male voices')}</div>
      {v.voices.some((x) => x.gender === 'unknown') && <div>{group('unknown', 'Other browser voices')}</div>}
      <div className="space-y-2">
        {slider('ss-rate', 'Speed', v.rate, 0.5, 2, 0.05, v.setRate)}
        {slider('ss-pitch', 'Pitch', v.pitch, 0.5, 2, 0.05, v.setPitch)}
        {slider('ss-volume', 'Volume', v.volume, 0, 1, 0.05, v.setVolume)}
        <p className="text-xs opacity-60">Pitch applies to browser voices; natural (Kokoro) voices change speed and volume only.</p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={() => void v.speak('This is how your customer will sound.')} disabled={v.speaking}>Test voice</button>
        <button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1 text-sm" onClick={v.cancel} disabled={!v.speaking}>Stop</button>
      </div>
      <div className="space-y-2 rounded bg-ss-sunken p-3 text-sm" data-testid="kokoro-panel">
        <div className="font-medium">Natural voices (Kokoro, runs on this device)</div>
        {k.status === 'unsupported' && <p>Not supported on this device. Browser voices are used.</p>}
        {k.status === 'idle' && !k.cached && (<><p>Optional {k.sizeLabel} download. Free, private, works offline afterwards.</p><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void k.download()}>Download natural voices</button></>)}
        {k.status === 'idle' && k.cached && (<><p>Downloaded and stored on this device.</p><div className="flex gap-2"><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void k.download()}>Load</button><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void k.remove()}>Remove download</button></div></>)}
        {k.status === 'consent-needed' && (
          <div role="alertdialog" aria-label="Confirm download" className="space-y-2">
            <p>Download Kokoro natural voices ({k.sizeLabel}) from Hugging Face to this browser? It is stored on this device and used offline afterwards. No AI credits are used.</p>
            <div className="flex gap-2"><button type="button" className="rounded bg-ss-action px-3 py-1 font-semibold text-white disabled:opacity-40" onClick={() => void k.confirm()}>Download {k.sizeLabel}</button><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={k.decline}>Not now</button></div>
          </div>
        )}
        {k.status === 'downloading' && (<div className="space-y-1"><progress className="w-full" value={Math.round(k.progress * 100)} max={100} aria-label="Download progress" /><div className="flex items-center justify-between"><span>{Math.round(k.progress * 100)}%</span><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={k.cancel}>Cancel</button></div></div>)}
        {k.status === 'ready' && (<div className="flex items-center justify-between"><span>Ready (stored on this device).</span><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void k.remove()}>Remove download</button></div>)}
        {k.status === 'error' && (<div className="space-y-1"><p role="alert">Natural voices failed: {k.error}. Browser voices are still available.</p><button type="button" className="rounded border border-ss-line2 text-ss-ink hover:bg-ss-sunken disabled:opacity-40 px-3 py-1" onClick={() => void k.download()}>Try again</button></div>)}
      </div>
    </section>
  );
}

export default VoiceProvider;
