/**
 * Audio to face animation (local, free): speech audio in, 52 ARKit blendshape weights out at 30 fps.
 *
 * Model: enconvo/avatar-lipsync-1-onnx (lam-int8.onnx, 146 MB, Apache-2.0; ONNX build of LAM Audio2Expression via wav2arkit_cpu). Licence and
 * NOTICE files must ship with it. Input: 2 s of 16 kHz mono (32000 samples). Output: [1, 60, 52].
 *
 * What this IS: a face-animation driver for a prepared avatar or a still photo. What it is NOT: lip sync of an existing video (it generates no pixels,
 * so it cannot re-render a real person's mouth). Those are different capabilities and are never presented as one.
 */
export const AUDIO2FACE = {
  model: 'enconvo/avatar-lipsync-1-onnx',
  file: 'lam-int8.onnx',
  url: 'https://huggingface.co/enconvo/avatar-lipsync-1-onnx/resolve/main/lam-int8.onnx',
  sizeMB: 147,
  license: { id: 'apache-2.0', verified: true, note: 'Read from the Hugging Face card; LICENSE and NOTICE must ship with the model.' },
  sampleRate: 16000,
  windowSamples: 32000,
  windowFrames: 60,
  fps: 30,
  channels: 52,
} as const

/**
 * The 52 ARKit blendshape names in ALPHABETICAL order (the order MediaPipe and LAM use). Apple's grouped order made `jawOpen` read all zeros on the real
 * model, so the order is a measured fact, not an assumption (see the audit doc).
 */
export const ARKIT_NAMES = [
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookDownLeft', 'eyeLookDownRight', 'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight',
  'eyeLookUpLeft', 'eyeLookUpRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight',
  'mouthClose', 'mouthDimpleLeft', 'mouthDimpleRight', 'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel', 'mouthLeft', 'mouthLowerDownLeft',
  'mouthLowerDownRight', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight', 'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower',
  'mouthShrugUpper', 'mouthSmileLeft', 'mouthSmileRight', 'mouthStretchLeft', 'mouthStretchRight', 'mouthUpperUpLeft', 'mouthUpperUpRight',
  'noseSneerLeft', 'noseSneerRight', 'tongueOut',
] as const

export const blendshapeIndex = (name: (typeof ARKIT_NAMES)[number]) => ARKIT_NAMES.indexOf(name)

/** Runs one 2 s window and returns the 60x52 weights. Injected, so the windowing logic is testable without the model. */
export interface WindowRunner { run(window: Float32Array): Promise<Float32Array> }

export interface FaceAnimation {
  fps: number
  frames: number
  channels: number
  /** frames x channels, row-major, clamped to [0, 1]. */
  weights: Float32Array
}

/** Linear resample to 16 kHz mono. */
export function toModelRate(samples: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === AUDIO2FACE.sampleRate) return samples
  const n = Math.max(1, Math.round((samples.length * AUDIO2FACE.sampleRate) / sampleRate))
  const out = new Float32Array(n)
  const ratio = (samples.length - 1) / Math.max(1, n - 1)
  for (let i = 0; i < n; i++) {
    const x = i * ratio, i0 = Math.floor(x), i1 = Math.min(samples.length - 1, i0 + 1), f = x - i0
    out[i] = samples[i0] * (1 - f) + samples[i1] * f
  }
  return out
}

export class AudioToFaceEngine {
  constructor(private runner: WindowRunner) {}

  async animate(samples: Float32Array, sampleRate: number, opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<FaceAnimation> {
    const { windowSamples: W, windowFrames: F, channels: C, fps } = AUDIO2FACE
    const audio = toModelRate(samples, sampleRate)
    const frames = Math.max(1, Math.ceil((audio.length / AUDIO2FACE.sampleRate) * fps))
    const windows = Math.max(1, Math.ceil(audio.length / W))
    const out = new Float32Array(windows * F * C)
    for (let w = 0; w < windows; w++) {
      if (opts.signal?.aborted) throw new Error('Cancelled.')
      const win = new Float32Array(W)
      win.set(audio.subarray(w * W, Math.min(audio.length, (w + 1) * W)))
      const res = await this.runner.run(win)
      if (res.length < F * C) throw new Error(`The face model returned ${res.length} values, expected ${F * C}.`)
      out.set(res.subarray(0, F * C), w * F * C)
      opts.onProgress?.(w + 1, windows)
      // let the page breathe between windows (each one is a few hundred milliseconds of CPU)
      await new Promise((r) => setTimeout(r, 0))
    }
    const weights = out.slice(0, frames * C)
    // windows are independent, so blend the two frames either side of each seam
    for (let w = 1; w < windows; w++) {
      const seam = w * F
      if (seam - 1 < 0 || seam >= frames) continue
      for (let c = 0; c < C; c++) {
        const a = weights[(seam - 1) * C + c], b = weights[seam * C + c], mid = (a + b) / 2
        weights[(seam - 1) * C + c] = (a + mid) / 2
        weights[seam * C + c] = (b + mid) / 2
      }
    }
    for (let i = 0; i < weights.length; i++) weights[i] = Math.min(1, Math.max(0, weights[i]))
    return { fps, frames, channels: C, weights }
  }
}

export const weightAt = (a: FaceAnimation, frame: number, name: (typeof ARKIT_NAMES)[number]) =>
  a.weights[Math.min(a.frames - 1, Math.max(0, frame)) * a.channels + blendshapeIndex(name)]

/** Weights at an arbitrary time in seconds (linear between frames), for rendering at the video's own frame rate. */
export function weightsAtTime(a: FaceAnimation, t: number, out: Float32Array = new Float32Array(a.channels)): Float32Array {
  const f = Math.max(0, Math.min(a.frames - 1, t * a.fps))
  const f0 = Math.floor(f), f1 = Math.min(a.frames - 1, f0 + 1), k = f - f0
  for (let c = 0; c < a.channels; c++) out[c] = a.weights[f0 * a.channels + c] * (1 - k) + a.weights[f1 * a.channels + c] * k
  return out
}

export interface ModelLoadOptions { onProgress?: (message: string, fraction: number) => void; signal?: AbortSignal; confirmDownload?: () => Promise<boolean> | boolean }

const CACHE = 'personalization-audio2face-v1'

/** Fetch the model once, show real progress, keep it in Cache Storage. Asks first; never downloads silently. */
export async function fetchModelBytes(o: ModelLoadOptions = {}): Promise<ArrayBuffer> {
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null
  const hit = await cache?.match(AUDIO2FACE.url).catch(() => undefined)
  if (hit) return hit.arrayBuffer()
  const ok = o.confirmDownload ? await o.confirmDownload() : (typeof globalThis.confirm === 'function' && globalThis.confirm(`Face animation runs in this browser and needs a one-time ${AUDIO2FACE.sizeMB} MB download (Apache-2.0 model from huggingface.co). Your audio stays on your device. Download now?`))
  if (!ok) throw Object.assign(new Error('The face model was not downloaded.'), { name: 'AbortError' })
  const res = await fetch(AUDIO2FACE.url, { signal: o.signal })
  if (!res.ok || !res.body) throw new Error(`Could not download the face model (HTTP ${res.status}).`)
  const total = Number(res.headers.get('content-length')) || AUDIO2FACE.sizeMB * 1e6
  const reader = res.body.getReader(); const chunks: Uint8Array[] = []; let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value); got += value.length
    o.onProgress?.(`Downloading face model ${Math.round((got / total) * 100)}% (${Math.round(got / 1e6)} of ${AUDIO2FACE.sizeMB} MB)`, Math.min(0.99, got / total))
  }
  const buf = new Uint8Array(got); let p = 0; for (const c of chunks) { buf.set(c, p); p += c.length }
  await cache?.put(AUDIO2FACE.url, new Response(buf.buffer.slice(0), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => undefined)
  return buf.buffer
}

/** Real runner: ONNX Runtime Web on WebAssembly (CPU, no WebGPU needed), imported on first use only. */
export async function createOrtRunner(model: ArrayBuffer): Promise<WindowRunner & { dispose(): Promise<void> }> {
  const ort = await import('onnxruntime-web')
  // @ts-ignore -- asset URL import resolved by Vite (same approach as the Beat This worker in this repo)
  const wasmUrl: string = (await import('../../../../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url')).default
  // @ts-ignore -- the .mjs loader sits next to the wasm
  const mjsUrl: string = (await import('../../../../../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url')).default
  ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl } as never
  ort.env.wasm.numThreads = 1 // no cross-origin isolation in this app, so threads would not be available anyway
  const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] })
  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]
  return {
    async run(window) {
      const out = await session.run({ [inputName]: new ort.Tensor('float32', window, [1, window.length]) })
      return Float32Array.from(out[outputName].data as Float32Array)
    },
    async dispose() { await session.release() },
  }
}
