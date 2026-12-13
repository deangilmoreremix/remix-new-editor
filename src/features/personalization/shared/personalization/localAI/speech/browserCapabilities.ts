/** Detects what this browser can run, so the registry only offers engines that will work here. Every probe is safe to call in tests (no globals assumed). */
export interface BrowserCapabilities {
  webgpu: boolean
  wasm: boolean
  wasmSimd: boolean
  sharedArrayBuffer: boolean
  worker: boolean
  audioEncoder: boolean
  videoEncoder: boolean
  offlineAudioContext: boolean
  opfs: boolean
  /** Bytes still available to this origin, or null when the browser does not say. */
  storageQuotaFree: number | null
  deviceMemoryGB: number | null
}

// Smallest valid wasm module using a v128 instruction; compiles only where SIMD is supported.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])

export async function detectCapabilities(g: typeof globalThis = globalThis): Promise<BrowserCapabilities> {
  const nav = (g as { navigator?: Navigator & { gpu?: { requestAdapter(): Promise<unknown> }; deviceMemory?: number } }).navigator
  let webgpu = false
  try { webgpu = !!nav?.gpu && !!(await nav.gpu.requestAdapter()) } catch { webgpu = false }
  const wasm = typeof (g as { WebAssembly?: unknown }).WebAssembly === 'object'
  let wasmSimd = false
  try { wasmSimd = wasm && (g as typeof globalThis).WebAssembly.validate(SIMD_PROBE) } catch { wasmSimd = false }
  let free: number | null = null
  try { const e = await nav?.storage?.estimate?.(); if (e?.quota != null && e.usage != null) free = Math.max(0, e.quota - e.usage) } catch { free = null }
  return {
    webgpu, wasm, wasmSimd,
    sharedArrayBuffer: typeof (g as { SharedArrayBuffer?: unknown }).SharedArrayBuffer === 'function' && (g as { crossOriginIsolated?: boolean }).crossOriginIsolated !== false,
    worker: typeof (g as { Worker?: unknown }).Worker === 'function',
    audioEncoder: typeof (g as { AudioEncoder?: unknown }).AudioEncoder === 'function',
    videoEncoder: typeof (g as { VideoEncoder?: unknown }).VideoEncoder === 'function',
    offlineAudioContext: typeof (g as { OfflineAudioContext?: unknown }).OfflineAudioContext === 'function',
    opfs: typeof nav?.storage?.getDirectory === 'function',
    storageQuotaFree: free,
    deviceMemoryGB: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
  }
}

/** Below this the registry avoids running two large models at once and prefers the compact quantization. */
export const LOW_MEMORY_GB = 4
export const isLowMemory = (c: Pick<BrowserCapabilities, 'deviceMemoryGB'>) => c.deviceMemoryGB != null && c.deviceMemoryGB <= LOW_MEMORY_GB
