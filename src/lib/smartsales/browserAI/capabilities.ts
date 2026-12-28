/**
 * Browser capability detection for on-device AI (LLM, Kokoro TTS, Whisper STT).
 * Pure over an injectable global so it is unit-testable; `detectBrowserCapabilities()` probes the real one.
 */
export interface QuotaCheck { ok: boolean; needBytes: number; freeBytes: number | null; message?: string }
export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
}
/** Storage-quota check before a download. Unknown quota => allowed (the browser may still refuse). Requires 10% headroom over the model size. */
export function checkQuota(needBytes: number, storage?: { quota?: number; usage?: number }): QuotaCheck {
  if (!storage || !Number.isFinite(storage.quota)) return { ok: true, needBytes, freeBytes: null };
  const free = Math.max(0, (storage.quota ?? 0) - (storage.usage ?? 0));
  const ok = free >= needBytes * 1.1;
  return { ok, needBytes, freeBytes: free, message: ok ? undefined : `Not enough browser storage: ${fmtBytes(needBytes)} needed, about ${fmtBytes(free)} free.` };
}

export type Device = 'webgpu' | 'wasm';

export interface GpuInfo {
  /** navigator.gpu exists */
  present: boolean;
  /** requestAdapter() returned an adapter */
  adapter: boolean;
  /** the adapter is a software renderer (SwiftShader, llvmpipe, WARP): technically WebGPU, but slower than the CPU WebAssembly path */
  fallback: boolean;
  /** adapter exposes the shader-f16 feature (needed for q4f16/fp16 weights) */
  fp16: boolean;
  maxBufferSize: number | null;
  maxStorageBufferBindingSize: number | null;
  description: string | null;
}

export interface BrowserCaps {
  gpu: GpuInfo;
  wasm: boolean;
  simd: boolean;
  /** SharedArrayBuffer usable (needs cross-origin isolation) => multi-threaded WASM */
  threads: boolean;
  crossOriginIsolated: boolean;
  /** navigator.deviceMemory in GB (Chromium only, capped at 8); null when the browser hides it */
  deviceMemoryGB: number | null;
  cores: number;
  storage: { quota: number; usage: number } | null;
  cacheApi: boolean;
  indexedDb: boolean;
  worker: boolean;
  speechSynthesis: boolean;
  mediaDevices: boolean;
  mediaRecorder: boolean;
}

// smallest module using an i32x4 SIMD op; WebAssembly.validate tells us whether the engine supports SIMD
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

type AnyGlobal = Record<string, any>;

export async function probeGpu(nav: AnyGlobal | undefined): Promise<GpuInfo> {
  const none: GpuInfo = { present: false, adapter: false, fallback: false, fp16: false, maxBufferSize: null, maxStorageBufferBindingSize: null, description: null };
  if (!nav?.gpu) return none;
  const info: GpuInfo = { ...none, present: true };
  try {
    const adapter = await nav.gpu.requestAdapter?.();
    if (!adapter) return info;
    info.adapter = true;
    const ai0 = adapter.info;
    // Chromium moved the flag from adapter.isFallbackAdapter to adapter.info.isFallbackAdapter; read both
    info.fallback = adapter.isFallbackAdapter === true || ai0?.isFallbackAdapter === true;
    info.fp16 = !!adapter.features?.has?.('shader-f16');
    info.maxBufferSize = Number(adapter.limits?.maxBufferSize) || null;
    info.maxStorageBufferBindingSize = Number(adapter.limits?.maxStorageBufferBindingSize) || null;
    const ai = adapter.info ?? (await adapter.requestAdapterInfo?.().catch(() => null));
    const parts = [ai?.vendor, ai?.architecture, ai?.description].filter(Boolean);
    info.description = parts.length ? parts.join(' ') : null;
  } catch {
    /* adapter request can throw on blocklisted GPUs: treated as no adapter */
  }
  return info;
}

export async function probeBrowserCaps(g: AnyGlobal = globalThis as AnyGlobal): Promise<BrowserCaps> {
  const nav = g.navigator as AnyGlobal | undefined;
  const wa = g.WebAssembly as typeof WebAssembly | undefined;
  let simd = false;
  try { simd = !!wa && wa.validate(SIMD_PROBE); } catch { simd = false; }
  let storage: BrowserCaps['storage'] = null;
  try {
    const e = await nav?.storage?.estimate?.();
    if (e && Number.isFinite(e.quota)) storage = { quota: e.quota, usage: e.usage ?? 0 };
  } catch { storage = null; }
  const crossOriginIsolated = !!g.crossOriginIsolated;
  return {
    gpu: await probeGpu(nav),
    wasm: !!wa,
    simd,
    threads: crossOriginIsolated && typeof g.SharedArrayBuffer !== 'undefined',
    crossOriginIsolated,
    deviceMemoryGB: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
    cores: typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 1,
    storage,
    cacheApi: typeof g.caches?.open === 'function',
    indexedDb: typeof g.indexedDB !== 'undefined',
    worker: typeof g.Worker !== 'undefined',
    speechSynthesis: typeof g.speechSynthesis !== 'undefined',
    mediaDevices: typeof nav?.mediaDevices?.getUserMedia === 'function',
    mediaRecorder: typeof g.MediaRecorder !== 'undefined',
  };
}

export const detectBrowserCapabilities = () => probeBrowserCaps();

export type Verdict = 'supported' | 'slow' | 'unsupported';
export interface CompatibilityReport {
  verdict: Verdict;
  /** device the models should load on; null when nothing can run */
  device: Device | null;
  /** one-line summary shown to the user */
  headline: string;
  /** human reasons, most important first */
  reasons: string[];
}

/** Minimum device memory (GB) for running even the smallest LLM comfortably; below it we use scripted replies. */
export const MIN_LLM_MEMORY_GB = 2;

export function assessCompatibility(c: BrowserCaps): CompatibilityReport {
  const reasons: string[] = [];
  if (!c.worker) reasons.push('Web Workers are unavailable, so models cannot run off the main thread.');
  if (!c.wasm) reasons.push('WebAssembly is unavailable in this browser.');
  if (c.wasm && !c.simd) reasons.push('WebAssembly SIMD is missing: on-device models would be unusably slow.');
  if (c.deviceMemoryGB !== null && c.deviceMemoryGB < MIN_LLM_MEMORY_GB) reasons.push(`This device reports only ${c.deviceMemoryGB} GB of memory (need at least ${MIN_LLM_MEMORY_GB} GB).`);
  if (!c.cacheApi && !c.indexedDb) reasons.push('Browser storage is unavailable, so a downloaded model could not be kept for next time.');
  if (reasons.length) {
    return { verdict: 'unsupported', device: null, headline: 'On-device AI is not supported here. Practice uses built-in scripted replies instead.', reasons };
  }
  // a software adapter (headless Chromium, no GPU driver) would run the model slower than WebAssembly on the CPU: decline it
  const gpuOk = c.gpu.adapter && !c.gpu.fallback;
  const notes: string[] = [];
  if (c.gpu.adapter && c.gpu.fallback) {
    notes.push(`WebGPU only offers a software renderer${c.gpu.description ? ` (${c.gpu.description})` : ''}, which is slower than the CPU path, so it is not used.`);
  } else if (gpuOk) {
    notes.push(`WebGPU is available${c.gpu.description ? ` (${c.gpu.description})` : ''}${c.gpu.fp16 ? ' with 16-bit float support' : ' without 16-bit float support, so larger 4-bit weights are used'}.`);
  } else {
    notes.push(c.gpu.present ? 'WebGPU exists but no GPU adapter is available (blocklisted or headless).' : 'No WebGPU: models run on the CPU through WebAssembly.');
  }
  notes.push(c.threads ? 'Multi-threaded WebAssembly is available.' : 'Single-threaded WebAssembly (the page is not cross-origin isolated).');
  notes.push(c.deviceMemoryGB !== null ? `Device memory: ${c.deviceMemoryGB} GB, ${c.cores} CPU threads.` : `${c.cores} CPU threads (device memory is hidden by this browser).`);
  if (c.storage) notes.push(`Browser storage: about ${fmtBytes(Math.max(0, c.storage.quota - c.storage.usage))} free.`);
  if (gpuOk) return { verdict: 'supported', device: 'webgpu', headline: 'Your device can run the AI customer locally.', reasons: notes };
  const slow = c.cores < 4 || (c.deviceMemoryGB !== null && c.deviceMemoryGB < 4);
  return {
    verdict: 'slow',
    device: 'wasm',
    headline: slow ? 'It will run, but slowly on this device. The smallest model is recommended.' : 'It will run on the CPU: replies take a few seconds each.',
    reasons: notes,
  };
}

/** Storage-quota gate before a download (adds 10% headroom). */
export function storageCheck(needBytes: number, c: Pick<BrowserCaps, 'storage'>): QuotaCheck {
  return checkQuota(needBytes, c.storage ? { quota: c.storage.quota, usage: c.storage.usage } : undefined);
}

