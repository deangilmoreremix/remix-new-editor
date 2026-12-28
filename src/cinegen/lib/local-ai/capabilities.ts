// [remix] Port I1: what this browser can run. Pure over an injectable environment so it is unit-testable; `detectCapabilities()` probes the real one.
import type { Backend, ModelEntry } from './catalog';
import { needsShaderF16 } from './backend-rules.js';

export interface EnvProbe {
  hasWebGpu: boolean;
  /** the WebGPU adapter offers `shader-f16` (the fp16 ONNX kernels, e.g. SmolLM2's q4f16 file, need it; without it they run but return empty output). Absent in older probes. */
  hasShaderF16?: boolean;
  /** WebAssembly present */
  hasWasm: boolean;
  /** WASM SIMD validates (onnxruntime-web picks the simd build) */
  hasSimd: boolean;
  /** SharedArrayBuffer usable => requires crossOriginIsolated (COOP + COEP headers) */
  crossOriginIsolated: boolean;
  hasSharedArrayBuffer: boolean;
  hasIndexedDb: boolean;
  hasOpfs: boolean;
  hardwareConcurrency: number;
  storage?: { quota?: number; usage?: number };
}

export interface Capabilities extends EnvProbe {
  /** onnxruntime-web WASM threads: only with cross-origin isolation. This app sets no COOP/COEP, so this is normally false and inference is single-threaded. */
  wasmThreads: boolean;
  /** backends in order of preference */
  backends: Backend[];
  notes: string[];
}

// smallest module using an i32x4 SIMD op; WebAssembly.validate tells us if the engine supports SIMD
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

export async function probeEnvironment(g: typeof globalThis = globalThis): Promise<EnvProbe> {
  const nav = (g as { navigator?: Navigator & { gpu?: { requestAdapter?: () => Promise<{ features?: { has?: (f: string) => boolean } } | null> } } }).navigator;
  let hasWebGpu = false; let hasShaderF16 = false;
  try { const adapter = nav?.gpu ? await nav.gpu.requestAdapter?.() : null; hasWebGpu = !!adapter; hasShaderF16 = !!adapter?.features?.has?.('shader-f16'); } catch { hasWebGpu = false; hasShaderF16 = false; }
  const wa = (g as { WebAssembly?: typeof WebAssembly }).WebAssembly;
  let hasSimd = false;
  try { hasSimd = !!wa && wa.validate(SIMD_PROBE); } catch { hasSimd = false; }
  let storage: EnvProbe['storage'];
  try { storage = await nav?.storage?.estimate?.(); } catch { storage = undefined; }
  return {
    hasWebGpu, hasShaderF16, hasWasm: !!wa, hasSimd,
    crossOriginIsolated: !!(g as { crossOriginIsolated?: boolean }).crossOriginIsolated,
    hasSharedArrayBuffer: typeof (g as { SharedArrayBuffer?: unknown }).SharedArrayBuffer !== 'undefined',
    hasIndexedDb: typeof (g as { indexedDB?: unknown }).indexedDB !== 'undefined',
    hasOpfs: typeof nav?.storage?.getDirectory === 'function',
    hardwareConcurrency: nav?.hardwareConcurrency ?? 1,
    storage,
  };
}

export function describeCapabilities(p: EnvProbe): Capabilities {
  const wasmThreads = p.crossOriginIsolated && p.hasSharedArrayBuffer && p.hasWasm;
  const backends: Backend[] = [];
  if (p.hasWebGpu) backends.push('webgpu');
  if (p.hasWasm) backends.push('wasm');
  const notes: string[] = [];
  if (!p.hasWasm) notes.push('WebAssembly is unavailable: local AI cannot run in this browser.');
  if (!p.hasWebGpu) notes.push('No WebGPU adapter: models run on WebAssembly (CPU), which is slower but works everywhere.');
  if (p.hasWasm && !p.hasSimd) notes.push('WebAssembly SIMD is unavailable: inference will be much slower.');
  if (!wasmThreads) notes.push('Multi-threaded WebAssembly needs cross-origin isolation (COOP + COEP headers), which this app does not set. Local AI runs single-threaded on WASM; WebGPU is unaffected.');
  if (!p.hasIndexedDb) notes.push('IndexedDB is unavailable: downloaded models cannot be cached and would be re-downloaded every time.');
  return { ...p, wasmThreads, backends, notes };
}

export async function detectCapabilities(): Promise<Capabilities> { return describeCapabilities(await probeEnvironment()); }

export function pickBackend(c: Pick<Capabilities, 'backends'>, prefer?: Backend): Backend | null {
  if (prefer && c.backends.includes(prefer)) return prefer;
  return c.backends[0] ?? null;
}

/** Whether `m` on its WebGPU path needs the adapter's `shader-f16` feature (only the text model's q4f16 file does). Same rule the worker applies. */
export function modelNeedsShaderF16(m: Pick<ModelEntry, 'kind' | 'dtype'>): boolean { return m.kind === 'text' && needsShaderF16(m.dtype?.webgpu); }

/**
 * The backend the worker will really use for `m` on this device. ONE rule shared by the panel (size shown), the manager (storage check, marker) and,
 * through backend-rules.js, the worker: WebGPU only when an adapter exists AND, for fp16 models, the adapter offers `shader-f16`; otherwise WASM.
 * A model that does not need fp16 keeps WebGPU on an adapter without it. `preferred` is honoured when usable. null = nothing can run it.
 */
export function resolveBackend(m: Pick<ModelEntry, 'kind' | 'dtype'>, c: Pick<Capabilities, 'backends' | 'hasShaderF16'>, preferred?: Backend): Backend | null {
  const usable = (b: Backend) => (b === 'webgpu' ? c.backends.includes('webgpu') && (!modelNeedsShaderF16(m) || c.hasShaderF16 === true) : c.backends.includes('wasm'));
  if (preferred && usable(preferred)) return preferred;
  return (['webgpu', 'wasm'] as const).find(usable) ?? null;
}

export interface QuotaCheck { ok: boolean; needBytes: number; freeBytes: number | null; message?: string }
/** Storage-quota check before a download. Unknown quota => allowed (the browser may still refuse). Requires 10% headroom over the model size. */
export function checkQuota(needBytes: number, storage?: { quota?: number; usage?: number }): QuotaCheck {
  if (!storage || !Number.isFinite(storage.quota)) return { ok: true, needBytes, freeBytes: null };
  const free = Math.max(0, (storage.quota ?? 0) - (storage.usage ?? 0));
  const ok = free >= needBytes * 1.1;
  return { ok, needBytes, freeBytes: free, message: ok ? undefined : `Not enough browser storage: ${fmtBytes(needBytes)} needed, about ${fmtBytes(free)} free.` };
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
}
