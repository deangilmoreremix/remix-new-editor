/**
 * Page side of the render worker: draws a design on an OffscreenCanvas in a Web Worker when this browser can, and on the
 * page when it cannot. Both paths run the same renderer, so the picture is the same either way.
 *
 * The worker is used only when everything the design needs is available inside a worker: the pictures (copied in as
 * ImageBitmaps) and its fonts (the template fonts it loads itself, and fonts every computer has). A design that uses an
 * uploaded brand font, whose face only exists on the page, is drawn on the page.
 */
import { exportProject, type ExportOptions, type ExportResult } from '../exportImage'
import { DEFAULT_FONTS, type DesignProject } from '../model'
import type { DrawableImage, RenderAssets } from '../render'
import { TEMPLATE_FONTS } from './templateFonts'

export type RenderPath = 'worker' | 'page'
export type WorkerExport = ExportResult & { path: RenderPath }

const familyOf = (f: string) => f.split(',')[0].replace(/["']/g, '').trim().toLowerCase()
// Inter is the page's own web font. The worker registers the repo's self-hosted Inter (see templateFonts.ts), but a design set in it goes to
// the worker only when the page has Inter loaded as well (`interOk`), so the page and the worker draw the same typeface.
const KNOWN = new Set<string>([...Object.values(TEMPLATE_FONTS).map((f) => f.family), ...DEFAULT_FONTS.map(familyOf).filter((f) => f !== 'inter'), 'sans-serif', 'serif', 'monospace', 'system-ui'].map((f) => f.toLowerCase()))

/** True when this browser can render in a worker: Web Workers, OffscreenCanvas 2D and ImageBitmap. */
export function workerRenderSupported(): boolean {
  return typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function'
}

/** True when every font the design uses is one the worker has (template fonts or fonts every computer has). */
export function workerCanDraw(p: DesignProject, interOk = false): boolean {
  return p.layers.every((l) => l.kind !== 'text' || KNOWN.has(familyOf(l.fontFamily)) || (interOk && familyOf(l.fontFamily) === 'inter'))
}

const usesInter = (p: DesignProject) => p.layers.some((l) => l.kind === 'text' && familyOf(l.fontFamily) === 'inter')

/** True when this page has Inter defined and loaded (every weight a design uses), so the worker's Inter is the same typeface. */
export async function pageHasInter(): Promise<boolean> {
  if (typeof document === 'undefined' || !document.fonts) return false
  let defined = false
  document.fonts.forEach((f) => { if (f.family.replace(/["']/g, '') === 'Inter') defined = true })
  if (!defined) return false
  try {
    await Promise.all(['400', '600', '700', '800', '900'].map((w) => document.fonts.load(`${w} 16px Inter`)))
    return ['400', '700', '900'].every((w) => document.fonts.check(`${w} 16px Inter`))
  } catch { return false }
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, { resolve: (v: ExportResult) => void; reject: (e: Error) => void }>()

function stopWorker(reason: string) {
  try { worker?.terminate() } catch { /* already stopped */ }
  worker = null
  for (const [, p] of pending) p.reject(new Error(reason))
  pending.clear()
}

function getWorker(): Worker {
  if (worker) return worker
  const w = new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module' })
  w.onmessage = ({ data }: MessageEvent<{ id: number; ok: boolean; out?: ExportResult; message?: string }>) => {
    const p = pending.get(data.id)
    if (!p) return
    pending.delete(data.id)
    if (data.ok && data.out) p.resolve(data.out)
    else p.reject(new Error(data.message || 'The thumbnail could not be made.'))
  }
  w.onerror = () => stopWorker('The render worker stopped.')
  worker = w
  return w
}

const abortError = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

/** Only the pictures the design uses, each as an ImageBitmap the worker can own. */
async function bitmapsFor(p: DesignProject, assets: RenderAssets): Promise<{ bitmaps: RenderAssets; transfer: ImageBitmap[] }> {
  const keys = new Set<string>()
  if (p.background.mode === 'image' && p.background.imageSrc) keys.add(p.background.imageSrc)
  for (const l of p.layers) if (l.kind === 'image' && l.src) keys.add(l.src)
  const bitmaps: RenderAssets = {}
  const transfer: ImageBitmap[] = []
  for (const k of keys) {
    const img = assets[k]
    if (!img) continue
    const bm = await createImageBitmap(img as ImageBitmapSource)
    bitmaps[k] = bm as unknown as DrawableImage
    transfer.push(bm)
  }
  return { bitmaps, transfer }
}

/** Draws and encodes in the worker. Rejects when the worker cannot be used. */
export async function exportProjectInWorker(p: DesignProject, assets: RenderAssets, opts: ExportOptions, signal?: AbortSignal): Promise<ExportResult> {
  if (!workerRenderSupported()) throw new Error('Rendering in a worker is not supported in this browser.')
  if (signal?.aborted) throw abortError()
  const { bitmaps, transfer } = await bitmapsFor(p, assets)
  const w = getWorker()
  const id = nextId++
  return new Promise<ExportResult>((resolve, reject) => {
    const onAbort = () => { stopWorker('Cancelled'); reject(abortError()) }
    signal?.addEventListener('abort', onAbort, { once: true })
    pending.set(id, {
      resolve: (v) => { signal?.removeEventListener('abort', onAbort); resolve(v) },
      reject: (e) => { signal?.removeEventListener('abort', onAbort); reject(e) },
    })
    try { w.postMessage({ id, project: p, assets: bitmaps, opts }, transfer) } catch (err) { pending.delete(id); transfer.forEach((b) => b.close()); reject(err as Error) }
  })
}

/**
 * The export to use for many thumbnails: in the worker when it can draw this design, otherwise on the page. Reports which.
 * A worker that fails (a strict content policy, no OffscreenCanvas text) is dropped for this run and the page draws instead.
 */
export async function exportProjectPreferWorker(p: DesignProject, assets: RenderAssets, opts: ExportOptions, signal?: AbortSignal): Promise<WorkerExport> {
  if (workerRenderSupported() && workerCanDraw(p, usesInter(p) && (await pageHasInter()))) {
    try { return { ...(await exportProjectInWorker(p, assets, opts, signal)), path: 'worker' } } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err
      stopWorker('The render worker was not usable.')
    }
  }
  return { ...(await exportProject(p, assets, opts)), path: 'page' }
}
