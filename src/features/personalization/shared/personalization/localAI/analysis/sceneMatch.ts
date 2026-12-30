import { scoreImagesAgainstText, type FrameImage } from '../engine'
import type { Shot } from './shots'

/**
 * Which scene's PICTURE fits a line of text best (CLIP image-text similarity, on this device). The result is a ranking with a plain
 * relevance score per scene; it is advice for choosing a scene, never a claim about the business.
 */
export interface SceneMatch { sceneIndex: number; startSec: number; endSec: number; cosine: number; /** 0..1, how well the picture fits the line */ relevance: number; band: 'strong' | 'possible' | 'weak'; rank: number }

/** CLIP cosine similarity between a photo and a matching sentence is typically 0.25 to 0.35, an unrelated one 0.10 to 0.18. */
export const COSINE_FLOOR = 0.15
export const COSINE_STRONG = 0.27
export const COSINE_POSSIBLE = 0.22
export const relevanceOf = (cos: number) => Math.min(1, Math.max(0, (cos - COSINE_FLOOR) / (0.33 - COSINE_FLOOR)))
export const bandOf = (cos: number): SceneMatch['band'] => (cos >= COSINE_STRONG ? 'strong' : cos >= COSINE_POSSIBLE ? 'possible' : 'weak')

/** Pure: turns one similarity per scene into a ranked list (rank 1 = best fit). */
export function rankScenes(shots: ReadonlyArray<Pick<Shot, 'index' | 'startSec' | 'endSec'>>, cosines: readonly number[]): SceneMatch[] {
  const rows = shots.map((s, i) => ({ sceneIndex: s.index, startSec: s.startSec, endSec: s.endSec, cosine: Math.round((cosines[i] ?? 0) * 1000) / 1000 }))
  const order = [...rows].sort((a, b) => b.cosine - a.cosine)
  return rows.map((r) => ({ ...r, relevance: Math.round(relevanceOf(r.cosine) * 100) / 100, band: bandOf(r.cosine), rank: order.indexOf(order.find((o) => o.sceneIndex === r.sceneIndex)!) + 1 }))
}

type Keyframe = { atSec: number; blob: Blob }
export async function toFrame(blob: Blob): Promise<FrameImage> {
  const bmp = await createImageBitmap(blob)
  const r = Math.min(1, 224 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * r)); c.height = Math.max(1, Math.round(bmp.height * r))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
  const d = ctx.getImageData(0, 0, c.width, c.height)
  return { width: d.width, height: d.height, data: d.data }
}

export async function matchScenesToText(text: string, shots: readonly Shot[], keyframes: readonly Keyframe[], o: { signal?: AbortSignal; onProgress?: (p: number, m?: string) => void } = {}): Promise<SceneMatch[]> {
  const line = text.replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!line) return []
  const frames: FrameImage[] = []
  for (const s of shots) {
    const k = keyframes.find((x) => x.atSec >= s.startSec && x.atSec <= s.endSec)
    frames.push(k ? await toFrame(k.blob) : { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255]) })
  }
  const cos = await scoreImagesAgainstText(frames, line, { signal: o.signal, onProgress: (p) => { if (p.stage === 'download') o.onProgress?.(0, 'Downloading the model (one time)…') } })
  return rankScenes(shots, cos)
}
