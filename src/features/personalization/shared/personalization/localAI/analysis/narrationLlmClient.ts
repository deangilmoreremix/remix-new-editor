import { NARRATION_MODEL, type ChatMessage, type GenerateFn } from './narrationLlm'

export interface NarrationLlmSession { generate: GenerateFn; dispose: () => void }

/**
 * Starts the worker and loads the model. Call ONLY after the person confirmed the download (see `confirmNarrationModel`).
 * `onProgress` gets bytes downloaded so far and in total. Rejects if the model cannot be loaded (the caller keeps the template).
 */
export function startNarrationLlm(o: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal } = {}): Promise<NarrationLlmSession> {
  const worker = new Worker(new URL('./narrationLlm.worker.js', import.meta.url), { type: 'module' })
  let seq = 0
  const pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>()
  let progress: ((l: number, t: number) => void) | undefined = o.onProgress
  worker.onmessage = ({ data }: MessageEvent) => {
    if (data.type === 'progress') { progress?.(data.loaded, data.total); return }
    const p = pending.get(data.id)
    if (!p) return
    pending.delete(data.id)
    if (data.type === 'error') p.reject(new Error(data.message)); else p.resolve(data)
  }
  worker.onerror = (e) => { const err = new Error(`The model could not start: ${e.message || [e.filename, e.lineno].filter(Boolean).join(':') || 'worker error'}`); pending.forEach((p) => p.reject(err)); pending.clear() }
  const call = (msg: Record<string, unknown>) => new Promise<Record<string, unknown>>((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); worker.postMessage({ id, model: NARRATION_MODEL.id, dtype: NARRATION_MODEL.dtype, ...msg }) })
  const dispose = () => { worker.terminate(); pending.forEach((p) => p.reject(new Error('Stopped.'))); pending.clear() }
  o.signal?.addEventListener('abort', dispose, { once: true })
  return call({ op: 'load' }).then(() => {
    progress = undefined
    return { dispose, generate: async (messages: ChatMessage[], opts: { maxNewTokens: number }) => String((await call({ op: 'generate', messages, maxNewTokens: opts.maxNewTokens })).text ?? '') }
  }, (e) => { dispose(); throw e })
}

/** The one question before anything is downloaded: what it is, how big, what it is for, and that the template stays if declined. */
export const narrationModelPrompt = () => `To write the narration lines in natural wording, a small language model (${NARRATION_MODEL.label}, about ${NARRATION_MODEL.sizeMB} MB) is downloaded once to this browser and runs on this device. Nothing about your video is sent anywhere. It only rewrites the facts read from each scene; every line is checked against those facts and is a suggestion you approve. If you cancel, the standard template lines stay. Download it?`
