/**
 * Runs the caption translation line by line with the same translator Smart Speech uses (browser translator when it already has the pair, else a small
 * OPUS-MT pair model, else M2M100), with names, numbers, links and brand words protected. Every line reports progress, a model download is asked first,
 * and a line that stalls (no progress event for `stallMs`) is stopped with a message instead of waiting for ever. Pure of React so it can be tested.
 */
export interface RunStatus { stage: string; provider?: string; progress?: number; message?: string }
export interface TranslateLineFn {
  (i: { text: string; from: string; to: string; terms?: string[]; signal?: AbortSignal; confirmDownload?: (d: { sizeMB: number; provider: string; label: string }) => Promise<boolean>; onStatus?: (s: RunStatus) => void }): Promise<{ text: string; engine: string; warnings?: string[] }>
}
export interface CaptionTranslateResult { texts: string[]; engines: string[]; kept: number; warnings: string[] }

export class CaptionTranslateStalled extends Error { constructor(public stallMs: number) { super(`The translation made no progress for ${Math.round(stallMs / 1000)} seconds and was stopped. Nothing was changed. Try again, or pick another language.`) } }

export async function translateCaptionLines(texts: string[], from: string, to: string, o: {
  translate: TranslateLineFn
  terms?: string[]
  signal?: AbortSignal
  confirmDownload?: (d: { sizeMB: number; provider: string; label: string }) => Promise<boolean>
  onLine?: (done: number, total: number) => void
  onStatus?: (s: RunStatus, line: number, total: number) => void
  stallMs?: number
}): Promise<CaptionTranslateResult> {
  const stallMs = o.stallMs ?? 120_000
  const out: string[] = []
  const engines = new Set<string>()
  const warnings = new Set<string>()
  let kept = 0
  for (let i = 0; i < texts.length; i++) {
    if (o.signal?.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' })
    o.onLine?.(i, texts.length)
    const src = texts[i]!
    if (!/[\p{L}\p{N}]/u.test(src)) { out.push(src); continue }
    const ctl = new AbortController()
    const onAbort = () => ctl.abort()
    o.signal?.addEventListener('abort', onAbort, { once: true })
    let last = Date.now(); let stalled = false
    const timer = setInterval(() => { if (Date.now() - last > stallMs) { stalled = true; ctl.abort() } }, 1000)
    try {
      const r = await o.translate({
        text: src, from, to, terms: o.terms, signal: ctl.signal, confirmDownload: o.confirmDownload,
        onStatus: (s) => { last = Date.now(); o.onStatus?.(s, i, texts.length) },
      })
      out.push(r.text); engines.add(r.engine); (r.warnings ?? []).forEach((w) => warnings.add(w))
    } catch (err) {
      if (stalled) throw new CaptionTranslateStalled(stallMs)
      if ((err as Error)?.name === 'AbortError') throw err
      // a line the translator refused (a protected word would have been damaged) stays as written; the person is told, nothing is spoken or drawn wrongly
      if (/rejected/i.test((err as Error)?.message ?? '')) { kept++; out.push(src); warnings.add('A line was left as written because its translation would have damaged a name, number or link.') } else throw err
    } finally { clearInterval(timer); o.signal?.removeEventListener('abort', onAbort) }
  }
  o.onLine?.(texts.length, texts.length)
  return { texts: out, engines: [...engines], kept, warnings: [...warnings] }
}
