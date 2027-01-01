import { classifyOcrLines, linesOf } from '../../intelligence/ocrIntel'
import { describeImage, labelImages, transcribeVideo, type FrameImage } from '../engine'
import type { DescPiece, OcrPiece } from './analysisRecord'
import type { Shot } from './shots'
import type { SpokenWord } from './videoContentIndex'

const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })
type Progress = (p: number, message?: string) => void
type Keyframe = { atSec: number; blob: Blob }
const frameFor = (shot: Shot, keyframes: readonly Keyframe[]) => keyframes.find((k) => k.atSec >= shot.startSec && k.atSec <= shot.endSec)

/** On-screen text per scene, read from each scene's key frame with Tesseract (engine and English data are downloaded after consent). */
export async function readOnScreenText(shots: readonly Shot[], keyframes: readonly Keyframe[], o: { signal?: AbortSignal; onProgress?: Progress } = {}): Promise<OcrPiece[]> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1)
  const stop = () => { void worker.terminate() }
  o.signal?.addEventListener('abort', stop)
  const out: OcrPiece[] = []
  try {
    for (const [i, s] of shots.entries()) {
      if (o.signal?.aborted) throw abort()
      const k = frameFor(s, keyframes)
      if (k) {
        // Tesseract v6+ returns only plain text unless the block layout is requested.
        const { data } = await worker.recognize(k.blob, {}, { blocks: true })
        // everything read here is untrusted text: capped in length and count, shown as text only
        const bmp = await createImageBitmap(k.blob); const size = { w: bmp.width, h: bmp.height }; bmp.close()
        const lines = classifyOcrLines(linesOf(data as never), 70, size).slice(0, 8)
        for (const l of lines) out.push({ text: l.text.slice(0, 160), startSec: s.startSec, endSec: s.endSec, confidence: l.confidence / 100, ...(l.box ? { box: l.box } : {}) })
      }
      o.onProgress?.((i + 1) / shots.length, `Reading the text in scene ${i + 1} of ${shots.length}…`)
    }
  } finally {
    o.signal?.removeEventListener('abort', stop)
    void worker.terminate().catch(() => undefined)
  }
  if (o.signal?.aborted) throw abort()
  return out
}

/** The original narration with word times (Whisper, after consent). */
export async function readSpeech(url: string, o: { signal?: AbortSignal; onProgress?: Progress; language?: string } = {}): Promise<SpokenWord[]> {
  const { captions } = await transcribeVideo(url, { signal: o.signal, language: o.language, onProgress: (p) => o.onProgress?.(p.progress ?? 0, p.message) })
  return captions.filter((c) => c.text.trim()).map((c) => ({ word: c.text.trim(), startSec: c.startMs / 1000, endSec: c.endMs / 1000 }))
}

export interface Segment { kind: 'speech' | 'silence' | 'sound'; startSec: number; endSec: number }
/** Speech / silence / other-sound stretches in time order: words closer than `gapSec` form one speech stretch; the audio level supplies the silences. */
export function speechSilenceSegments(words: readonly SpokenWord[] | null, silences: ReadonlyArray<{ startSec: number; endSec: number }>, durationSec: number, gapSec = 0.7): Segment[] {
  const speech: Segment[] = []
  for (const w of words ?? []) {
    const last = speech[speech.length - 1]
    if (last && w.startSec - last.endSec <= gapSec) last.endSec = Math.max(last.endSec, w.endSec)
    else speech.push({ kind: 'speech', startSec: w.startSec, endSec: w.endSec })
  }
  const cuts = [...speech, ...silences.map((s) => ({ kind: 'silence' as const, ...s }))].sort((a, b) => a.startSec - b.startSec)
  const out: Segment[] = []
  let at = 0
  for (const c of cuts) {
    const start = Math.max(c.startSec, at)
    if (c.endSec <= start) continue
    if (start - at > 0.3) out.push({ kind: 'sound', startSec: at, endSec: start })
    out.push({ kind: c.kind, startSec: start, endSec: Math.min(c.endSec, durationSec) })
    at = Math.min(c.endSec, durationSec)
  }
  if (durationSec - at > 0.3) out.push({ kind: 'sound', startSec: at, endSec: durationSec })
  return out
}

async function toFrame(blob: Blob, maxSize: number): Promise<FrameImage> {
  const bmp = await createImageBitmap(blob)
  const r = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * r)); c.height = Math.max(1, Math.round(bmp.height * r))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
  const d = ctx.getImageData(0, 0, c.width, c.height)
  return { width: d.width, height: d.height, data: d.data }
}

/** Plain, non-business labels for CLIP. They describe what a picture looks like, never what the business is or offers. */
export const SCENE_LABELS = [
  'a person talking to the camera', 'a close-up of a face', 'a group of people', 'a product on a plain background', 'a storefront or building exterior',
  'an indoor room', 'an outdoor scene', 'a website or app screen', 'text on a plain background', 'a logo', 'food or drink', 'a vehicle', 'a landscape', 'a chart or diagram',
]

/** Optional scene descriptions. Every result is an automatic suggestion (`source` says which model). Runs in the shared local-AI worker. */
export async function readDescriptions(method: 'clip' | 'florence', shots: readonly Shot[], keyframes: readonly Keyframe[], o: { signal?: AbortSignal; onProgress?: Progress } = {}): Promise<DescPiece[]> {
  const out: DescPiece[] = []
  for (const [i, s] of shots.entries()) {
    if (o.signal?.aborted) throw abort()
    const k = frameFor(s, keyframes)
    if (k) {
      const frame = await toFrame(k.blob, method === 'clip' ? 224 : 512)
      const downloading = (p: { stage?: string }) => { if (p.stage === 'download') o.onProgress?.(i / shots.length, 'Downloading the model (one time)…') }
      if (method === 'florence') {
        const text = await describeImage(frame, { signal: o.signal, onProgress: downloading })
        if (text) out.push({ atSec: k.atSec, text: text.slice(0, 200), source: 'florence-2' })
      } else {
        const [tags] = await labelImages([frame], SCENE_LABELS, { signal: o.signal, onProgress: downloading })
        // a weak best guess is worse than no description
        if (tags?.[0] && tags[0].score >= 0.45) out.push({ atSec: k.atSec, text: tags[0].label, source: 'clip', labels: tags.map((t) => ({ label: t.label, score: Math.round(t.score * 100) / 100 })) })
      }
    }
    o.onProgress?.((i + 1) / shots.length, `Describing scene ${i + 1} of ${shots.length}…`)
  }
  return out
}
