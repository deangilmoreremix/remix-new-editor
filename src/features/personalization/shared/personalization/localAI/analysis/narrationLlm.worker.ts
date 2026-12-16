/**
 * The optional narration model, off the main thread (Transformers.js, WebAssembly). Downloaded once and cached by the browser;
 * only runs after the person confirmed the download. in: { id, op: 'load' | 'generate', model, dtype, messages, maxNewTokens }
 * out: { id, type: 'progress' | 'ready' | 'done' | 'error', ... }
 */
import { pipeline, env } from '@huggingface/transformers'

env.allowLocalModels = false

type Gen = (messages: unknown, o: Record<string, unknown>) => Promise<Array<{ generated_text: Array<{ content: string }> | string }>>
let pipe: Promise<Gen> | null = null

function load(id: number, model: string, dtype: string): Promise<Gen> {
  if (pipe) return pipe
  const files = new Map<string, [number, number]>()
  pipe = (pipeline('text-generation', model, {
    device: 'wasm',
    dtype: dtype as 'q4',
    progress_callback: (e: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (e.status !== 'progress' || !e.total || !e.file) return
      files.set(e.file, [e.loaded ?? 0, e.total])
      const [loaded, total] = [...files.values()].reduce((a, [l, t]) => [a[0] + l, a[1] + t], [0, 0])
      ;(self as unknown as Worker).postMessage({ id, type: 'progress', loaded, total })
    },
  }) as unknown) as Promise<Gen>
  pipe.catch(() => { pipe = null })
  return pipe
}

self.onmessage = async ({ data }: MessageEvent) => {
  const { id, op } = data ?? {}
  const post = (m: Record<string, unknown>) => (self as unknown as Worker).postMessage({ id, ...m })
  try {
    const gen = await load(id, data.model, data.dtype)
    if (op === 'load') { post({ type: 'ready' }); return }
    const out = await gen(data.messages, { max_new_tokens: data.maxNewTokens ?? 40, do_sample: false, repetition_penalty: 1.1, return_full_text: false })
    const g = out[0]?.generated_text
    post({ type: 'done', text: typeof g === 'string' ? g : g?.at(-1)?.content ?? '' })
  } catch (e) {
    post({ type: 'error', message: String((e as Error)?.message ?? e) })
  }
}
