/** OCR output handling. Text read from pictures is a SUGGESTION: prices, offers and claims always need confirmation. */
import { isPromotionalClaim } from './textIntel'

export type OcrKind = 'price' | 'phone' | 'url' | 'claim' | 'text'
export interface TextBox { x: number; y: number; w: number; h: number }
export interface OcrLine { text: string; kind: OcrKind; needsConfirm: boolean; confidence: number; /** Where the line is in the picture, as fractions 0..1 (when the picture size was known). */ box?: TextBox }

const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/
const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.[a-z]{2,}(?:\/\S*)?/i
const PRICE = /[$€£]\s?\d|\b\d+(?:[.,]\d{2})\s?(?:usd|eur|gbp)?\b.*[$€£]|\b\d+\s?(?:usd|eur|gbp)\b/i

export function classifyOcrLines(lines: { text: string; confidence?: number; bbox?: { x0: number; y0: number; x1: number; y1: number } }[], minConfidence = 55, size?: { w: number; h: number }): OcrLine[] {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return lines
    .map((l) => ({
      text: l.text.replace(/\s+/g, ' ').trim(), confidence: l.confidence ?? 0,
      box: l.bbox && size && size.w > 0 && size.h > 0 ? { x: clamp(l.bbox.x0 / size.w), y: clamp(l.bbox.y0 / size.h), w: clamp((l.bbox.x1 - l.bbox.x0) / size.w), h: clamp((l.bbox.y1 - l.bbox.y0) / size.h) } : undefined,
    }))
    .filter((l) => l.text.length >= 3 && l.confidence >= minConfidence && /[\p{L}\p{N}]/u.test(l.text))
    .map((l) => {
      const kind: OcrKind = PRICE.test(l.text) ? 'price' : PHONE.test(l.text) ? 'phone' : isPromotionalClaim(l.text) ? 'claim' : URL_RE.test(l.text) && !/\s/.test(l.text) ? 'url' : 'text'
      return { ...l, kind, needsConfirm: kind === 'price' || kind === 'claim' }
    })
}

export interface OcrResult { lines: OcrLine[] }

interface RecognizeData { blocks?: { paragraphs: { lines: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] | null }
/** Every text line of a recognition result, in reading order. */
export const linesOf = (d: RecognizeData): { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] =>
  (d.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))

/** Runs Tesseract in the browser (lazy; the engine and English data download on first use, after consent). */
export async function ocrImage(url: string, opts: { signal?: AbortSignal; onProgress?: (p: number) => void; /** The picture's pixel size, so line positions can be given as fractions. */ size?: { w: number; h: number } } = {}): Promise<OcrResult> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, { logger: (m: { status?: string; progress?: number }) => { if (m.status === 'recognizing text' && typeof m.progress === 'number') opts.onProgress?.(m.progress) } })
  const abort = () => { void worker.terminate() }
  opts.signal?.addEventListener('abort', abort)
  try {
    if (opts.signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' })
    // Tesseract v6+ returns nothing but plain text unless the block layout is asked for (verified against the real library).
    const { data } = await worker.recognize(url, {}, { blocks: true })
    if (opts.signal?.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' })
    return { lines: classifyOcrLines(linesOf(data as unknown as RecognizeData), 55, opts.size) }
  } finally {
    opts.signal?.removeEventListener('abort', abort)
    void worker.terminate().catch(() => undefined)
  }
}
