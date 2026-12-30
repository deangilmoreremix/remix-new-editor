import { detectObjects, labelImages, type FrameImage } from '../engine'
import type { SceneVisual, VisualTag } from './videoContentIndex'
import type { Shot } from './shots'

/**
 * What is SHOWN in each scene: objects (a real detector, DETR on the 80 COCO classes), and product types, service settings and
 * activities (CLIP zero-shot against a fixed, plain vocabulary). Everything is a suggestion with a score and the model that made it.
 * "Product" means the kind of thing (a bottle, a watch), never a brand or what the business sells; "service" means the kind of place or
 * work that is visible, never that the business offers it. Nothing here is used as a business claim.
 */
export type TagGroup = 'object' | 'product' | 'service' | 'activity'
export interface TagPiece { atSec: number; group: TagGroup; label: string; score: number; source: 'detr' | 'clip'; count?: number }

/** Labels that only compete (so a plain pattern or a face is not forced into a product); they are never reported. */
const NEUTRAL = ['an abstract pattern or test card', 'a person looking at the camera', 'text on a plain background', 'a blurry photo']

export const PRODUCT_LABELS = [
  'a skincare bottle or cream jar', 'a perfume bottle', 'a ring or piece of jewellery', 'a wristwatch', 'a pair of shoes', 'a handbag', 'a coffee cup or coffee bag', 'a bottle of drink',
  'a smartphone', 'a laptop computer', 'a pair of headphones', 'a hair care product bottle', 'packaged food', 'a gift box or product package', 'clothing on a hanger',
]
export const SERVICE_LABELS = [
  'a gym with exercise equipment', 'a hair salon', 'a restaurant or cafe', 'a dental clinic', 'a doctor or medical office', 'a spa or massage room', 'a car repair garage',
  'a house cleaning service', 'a plumber at work', 'a real estate house exterior', 'a construction site', 'an office with computers', 'a classroom', 'a retail shop interior', 'a garden or landscaping',
]
export const ACTIVITY_LABELS = [
  'a person cooking', 'a person exercising', 'a person running', 'a person drinking coffee', 'a person using a laptop', 'a person talking on the phone', 'a person cutting hair',
  'a person driving a car', 'people eating at a table', 'a person shopping', 'a person applying skincare', 'people shaking hands', 'a person painting', 'a person lifting weights',
]
const MIN = { product: 0.4, service: 0.4, activity: 0.4 } as const
const OBJECT_MIN = 0.7

const strip = (l: string) => l.replace(/^(a|an) /, '')
const keep = (group: Exclude<TagGroup, 'object'>, atSec: number, tags: Array<{ label: string; score: number }>): TagPiece[] =>
  tags.filter((t) => !NEUTRAL.includes(t.label) && t.score >= MIN[group]).slice(0, 2).map((t) => ({ atSec, group, label: strip(t.label), score: Math.round(t.score * 100) / 100, source: 'clip' as const }))

/** Pure: collapses detections of one frame into one entry per object kind (the best score, with how many were seen). */
export function summariseDetections(atSec: number, dets: ReadonlyArray<{ label: string; score: number }>): TagPiece[] {
  const by = new Map<string, { best: number; n: number }>()
  for (const d of dets) { if (d.score < OBJECT_MIN) continue; const e = by.get(d.label); by.set(d.label, { best: Math.max(e?.best ?? 0, d.score), n: (e?.n ?? 0) + 1 }) }
  return [...by].map(([label, v]) => ({ atSec, group: 'object' as const, label, score: Math.round(v.best * 100) / 100, source: 'detr' as const, count: v.n })).sort((a, b) => b.score - a.score).slice(0, 6)
}

type Keyframe = { atSec: number; blob: Blob }
const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })
async function toFrame(blob: Blob, maxSize: number): Promise<FrameImage> {
  const bmp = await createImageBitmap(blob)
  const r = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * r)); c.height = Math.max(1, Math.round(bmp.height * r))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
  const d = ctx.getImageData(0, 0, c.width, c.height)
  return { width: d.width, height: d.height, data: d.data }
}

/** Recognises objects, product types, service settings and activities in each scene's key frame. Runs in the shared local-AI worker. */
export async function readVisualTags(shots: readonly Shot[], keyframes: readonly Keyframe[], o: { signal?: AbortSignal; onProgress?: (p: number, m?: string) => void } = {}): Promise<TagPiece[]> {
  const out: TagPiece[] = []
  for (const [i, s] of shots.entries()) {
    if (o.signal?.aborted) throw abort()
    const k = keyframes.find((x) => x.atSec >= s.startSec && x.atSec <= s.endSec)
    if (k) {
      const down = (p: { stage?: string }) => { if (p.stage === 'download') o.onProgress?.(i / shots.length, 'Downloading the models (one time)…') }
      const clipFrame = await toFrame(k.blob, 224)
      const [prod] = await labelImages([clipFrame], [...PRODUCT_LABELS, ...NEUTRAL], { signal: o.signal, onProgress: down })
      const [serv] = await labelImages([clipFrame], [...SERVICE_LABELS, ...NEUTRAL], { signal: o.signal, onProgress: down })
      const [act] = await labelImages([clipFrame], [...ACTIVITY_LABELS, ...NEUTRAL], { signal: o.signal, onProgress: down })
      out.push(...keep('product', k.atSec, prod ?? []), ...keep('service', k.atSec, serv ?? []), ...keep('activity', k.atSec, act ?? []))
      out.push(...summariseDetections(k.atSec, await detectObjects(await toFrame(k.blob, 640), { signal: o.signal, threshold: 0.6 })))
    }
    o.onProgress?.((i + 1) / shots.length, `Recognising what is shown in scene ${i + 1} of ${shots.length}…`)
  }
  return out
}

export const emptyVisual = (): SceneVisual => ({ objects: [], products: [], services: [], activities: [] })
export const asTag = (t: TagPiece): VisualTag => ({ label: t.label, score: t.score, source: t.source, ...(t.count && t.count > 1 ? { count: t.count } : {}) })
/** Groups stored pieces into the per-scene shape the index uses. */
export function visualOf(pieces: readonly TagPiece[]): SceneVisual {
  const v = emptyVisual()
  const into = { object: v.objects, product: v.products, service: v.services, activity: v.activities } as const
  for (const p of pieces) into[p.group].push(asTag(p))
  for (const g of Object.values(into)) g.sort((a, b) => b.score - a.score)
  return v
}
