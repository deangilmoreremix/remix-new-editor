/**
 * A bounded batch runner for generating many thumbnails: at most `concurrency` jobs at a time (so the browser never
 * holds hundreds of canvases or video elements), cancellable, failures isolated and retryable, progress reported,
 * and resumable by skipping contacts already done.
 */
export type JobStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled'
export interface BatchItem<T> { key: string; input: T }
export interface BatchResult<R> { key: string; status: JobStatus; result?: R; error?: string }
export interface BatchOptions<T, R> {
  items: BatchItem<T>[]
  run: (input: T, ctx: { signal: AbortSignal; key: string }) => Promise<R>
  concurrency?: number
  signal?: AbortSignal
  /** Keys finished in an earlier run (resume): they are reported as done and not run again. */
  skip?: Record<string, R>
  onProgress?: (done: number, total: number, last: BatchResult<R>) => void
}

export async function runBatch<T, R>(o: BatchOptions<T, R>): Promise<BatchResult<R>[]> {
  const conc = Math.max(1, Math.min(o.concurrency ?? 2, 4))
  const results: BatchResult<R>[] = o.items.map((it) => (o.skip && it.key in o.skip ? { key: it.key, status: 'done', result: o.skip[it.key] } : { key: it.key, status: 'pending' }))
  let finished = results.filter((r) => r.status === 'done').length
  let next = 0
  const total = o.items.length
  const worker = async () => {
    for (;;) {
      const i = next++
      if (i >= total) return
      if (results[i].status === 'done') continue
      if (o.signal?.aborted) { results[i] = { key: results[i].key, status: 'cancelled' }; continue }
      results[i] = { key: results[i].key, status: 'running' }
      try {
        const result = await o.run(o.items[i].input, { signal: o.signal ?? new AbortController().signal, key: results[i].key })
        results[i] = { key: results[i].key, status: 'done', result }
      } catch (e) {
        results[i] = o.signal?.aborted || (e as Error)?.name === 'AbortError' ? { key: results[i].key, status: 'cancelled' } : { key: results[i].key, status: 'failed', error: (e as Error)?.message || 'Failed' }
      }
      finished++
      o.onProgress?.(finished, total, results[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(conc, Math.max(1, total)) }, worker))
  return results
}

/** Items that failed or were cancelled: pass these back in to retry. */
export const retryable = <T>(items: BatchItem<T>[], results: BatchResult<unknown>[]): BatchItem<T>[] => {
  const bad = new Set(results.filter((r) => r.status === 'failed' || r.status === 'cancelled').map((r) => r.key))
  return items.filter((i) => bad.has(i.key))
}
