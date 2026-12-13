import { frameOnMainThread, structureOnMainThread } from './structureFallback'
import type { FrameResult, StructureOptions, StructureResult } from './structureTypes'

const abortError = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

/** True when a module worker with WebCodecs can run here. Otherwise the <video> path is used. */
export const workerReadingAvailable = () => typeof Worker !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

function callWorker<T>(op: 'structure' | 'frame', payload: Record<string, unknown>, o: { signal?: AbortSignal; onProgress?: (stage: string, p: number) => void }): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(new URL('./structure.worker.ts', import.meta.url), { type: 'module' })
    const id = 1
    const end = () => { o.signal?.removeEventListener('abort', onAbort); worker.terminate() }
    const onAbort = () => { worker.postMessage({ id, op: 'cancel' }); end(); reject(abortError()) }
    if (o.signal?.aborted) { end(); reject(abortError()); return }
    o.signal?.addEventListener('abort', onAbort)
    worker.onmessage = (e: MessageEvent<{ type: string; stage?: string; progress?: number; result?: T; message?: string; code?: string }>) => {
      const m = e.data
      if (m.type === 'progress') o.onProgress?.(m.stage ?? '', m.progress ?? 0)
      else if (m.type === 'done') { end(); resolve(m.result as T) }
      else if (m.type === 'error') { end(); reject(Object.assign(new Error(m.message), { code: m.code })) }
    }
    worker.onerror = (e) => { end(); reject(Object.assign(new Error(e.message || 'The analysis worker failed to start.'), { code: 'worker-failed' })) }
    worker.postMessage({ id, op, ...payload })
  })
}

/** Reads the video structure in a Web Worker; falls back to the main thread only if the worker cannot decode this file. */
export async function readStructure(file: Blob, o: StructureOptions & { signal?: AbortSignal; onProgress?: (stage: string, p: number) => void; forceFallback?: boolean } = {}): Promise<StructureResult> {
  if (workerReadingAvailable() && !o.forceFallback) {
    try { return await callWorker<StructureResult>('structure', { file, options: { intervalSec: o.intervalSec, maxFrames: o.maxFrames } }, o) } catch (e) {
      const code = (e as { code?: string }).code
      if ((e as { name?: string }).name === 'AbortError' || code === 'aborted' || code === 'no-video') throw e
      // anything else (codec not decodable by WebCodecs, worker could not start): try the <video> element
    }
  }
  return structureOnMainThread(file, o)
}

/** One picture of the video at a time (used for scenes created by a manual split). */
export async function readFrame(file: Blob, atSec: number, o: { signal?: AbortSignal; forceFallback?: boolean } = {}): Promise<FrameResult> {
  if (workerReadingAvailable() && !o.forceFallback) { try { return await callWorker<FrameResult>('frame', { file, atSec }, o) } catch (e) { if ((e as { name?: string }).name === 'AbortError') throw e } }
  return frameOnMainThread(file, atSec)
}
