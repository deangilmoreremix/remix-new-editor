/**
 * Optional on-device check of what each found photo shows (CLIP through Transformers.js, in the browser). Free per use; the pictures never
 * leave the device. It only SUGGESTS a different kind for a photo the website's page context labelled differently: nothing changes until the
 * person presses a button, and a first use asks before downloading the model.
 */
import type { DiscoveredAsset, DiscoveredAssetCategory } from '../../types'

export const IMAGE_MODEL = { id: 'Xenova/clip-vit-base-patch32', sizeMB: 156, license: 'OpenAI CLIP (MIT licence)' } as const

/** What each plain-language prompt means. The model scores the picture against every prompt and the best one wins. */
export const IMAGE_PROMPTS: ReadonlyArray<{ prompt: string; category: DiscoveredAssetCategory }> = [
  { prompt: 'a company logo on a plain background', category: 'logo' },
  { prompt: 'a photo of a product for sale', category: 'product' },
  { prompt: 'a portrait photo of one person', category: 'person' },
  { prompt: 'a group photo of a team of people', category: 'team' },
  { prompt: 'a photo of the outside of a shop or building', category: 'storefront' },
  { prompt: 'a photo of the inside of an office, room or restaurant', category: 'office' },
  { prompt: 'a photo of a company vehicle or van', category: 'branded_vehicle' },
  { prompt: 'a photo of finished work or a completed project', category: 'completed_work' },
  { prompt: 'a small icon, banner, button or decorative graphic', category: 'irrelevant' },
]

export type ImageClassifyFn = (imageUrl: string, prompts: readonly string[]) => Promise<Array<{ label: string; score: number }>>
export interface ImageClassifierLoader { load(onProgress?: (message: string, fraction?: number) => void): Promise<ImageClassifyFn> }

export interface ImageGuess { assetId: string; category: DiscoveredAssetCategory; score: number }
export interface ClassifyResult { guesses: ImageGuess[]; unreadable: number }

export class ImageClassifierError extends Error {
  constructor(public code: 'declined' | 'cancelled', message: string) { super(message); this.name = 'ImageClassifierError' }
}

const MAX_PHOTOS = 40

export class LocalImageClassifier {
  private run: Promise<ImageClassifyFn> | null = null
  constructor(private loader: ImageClassifierLoader, private confirmDownload: () => Promise<boolean> = async () => true) {}

  async classify(assets: readonly DiscoveredAsset[], opts: { signal?: AbortSignal; onProgress?: (message: string, fraction?: number) => void } = {}): Promise<ClassifyResult> {
    if (!this.run) {
      if (!(await this.confirmDownload())) throw new ImageClassifierError('declined', `The photo check model (${IMAGE_MODEL.sizeMB} MB) was not downloaded.`)
      this.run = this.loader.load(opts.onProgress)
      this.run.catch(() => { this.run = null }) // a failed load can be tried again
    }
    const fn = await this.run
    const todo = assets.filter((a) => !a.rejected && (a.editedDataUrl || a.previewUrl)).slice(0, MAX_PHOTOS)
    const prompts = IMAGE_PROMPTS.map((p) => p.prompt)
    const guesses: ImageGuess[] = []
    let unreadable = 0
    for (const [i, a] of todo.entries()) {
      if (opts.signal?.aborted) throw new ImageClassifierError('cancelled', 'Cancelled.')
      opts.onProgress?.(`Checking photo ${i + 1} of ${todo.length}…`, i / todo.length)
      try {
        const scores = await fn((a.editedDataUrl || a.previewUrl) as string, prompts)
        const best = [...scores].sort((x, y) => y.score - x.score)[0]
        const category = IMAGE_PROMPTS.find((p) => p.prompt === best?.label)?.category
        if (best && category && Number.isFinite(best.score)) guesses.push({ assetId: a.id, category, score: best.score })
        else unreadable++
      } catch {
        unreadable++ // a picture the browser cannot read (for example one the site does not share) is skipped, never guessed
      }
    }
    return { guesses, unreadable }
  }
}

export interface CategorySuggestion { assetId: string; from: DiscoveredAssetCategory; to: DiscoveredAssetCategory; score: number }

/**
 * Only differences worth showing: the model must be fairly sure, and fairly sure of a photo the website's own context already labelled
 * with high confidence only when it is clearly sure. A photo already in a video slot is left alone, and a photo is never moved to a kind it has.
 */
export function suggestCategoryChanges(assets: readonly DiscoveredAsset[], guesses: readonly ImageGuess[]): CategorySuggestion[] {
  const byId = new Map(assets.map((a) => [a.id, a]))
  const out: CategorySuggestion[] = []
  for (const g of guesses) {
    const a = byId.get(g.assetId)
    if (!a || a.rejected || a.assignedSection || g.category === a.category) continue
    const needed = (a.confidence ?? 0) >= 0.85 ? 0.8 : 0.6
    if (g.score < needed) continue
    out.push({ assetId: a.id, from: a.category, to: g.category, score: g.score })
  }
  return out.sort((x, y) => y.score - x.score)
}

/** The real loader: Transformers.js, imported on first use only, WASM (works without WebGPU). */
export const transformersImageLoader: ImageClassifierLoader = {
  async load(onProgress) {
    const { pipeline, env } = await import('@huggingface/transformers')
    env.allowLocalModels = false
    env.useBrowserCache = true
    const files = new Map<string, number>()
    const clf = await pipeline('zero-shot-image-classification', IMAGE_MODEL.id, {
      dtype: 'q8', device: 'wasm',
      progress_callback: (e: { status?: string; file?: string; loaded?: number }) => {
        if (e.status !== 'progress' || !e.file || typeof e.loaded !== 'number') return
        files.set(e.file, e.loaded)
        const got = [...files.values()].reduce((a, b) => a + b, 0)
        onProgress?.(`Downloading the photo check (${Math.round(got / 1e6)} of about ${IMAGE_MODEL.sizeMB} MB)`, Math.min(0.99, got / (IMAGE_MODEL.sizeMB * 1e6)))
      },
    } as never)
    return async (url, prompts) => {
      const out = await (clf as unknown as (u: string, l: readonly string[]) => Promise<Array<{ label: string; score: number }>>)(url, prompts)
      return Array.isArray(out) ? out : []
    }
  },
}

export const defaultConfirmImageModel = async (): Promise<boolean> =>
  typeof globalThis.confirm === 'function'
    ? globalThis.confirm(`Checking photos runs in this browser and needs a one-time ${IMAGE_MODEL.sizeMB} MB download (${IMAGE_MODEL.license}). Your photos stay on this device. Download it now?`)
    : false
