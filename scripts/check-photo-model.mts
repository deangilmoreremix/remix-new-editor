/**
 * Runs the REAL on-device photo model (CLIP through Transformers.js, the same loader settings the app uses) over a folder of photos and records
 * what it actually says: model, download size, start-up and per-photo time, memory, every top answer, and where it disagrees with the file name.
 *
 *   npx tsx scripts/check-photo-model.mts <photos folder> [--write]
 *
 * Expected kinds come from the file name (`kind--anything.jpg`) or, for the repository's sample set, from the table below. They are one person's
 * judgement of the picture, not ground truth, so the result is a measurement on this set and NOT a claim of accuracy on real website photos.
 * Runs in Node (onnxruntime-node), not in a browser: speed and memory here are not what a visitor's browser will see.
 */
import { readdirSync, statSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join, extname, basename, dirname, resolve } from 'node:path'
import { IMAGE_MODEL, IMAGE_PROMPTS, suggestCategoryChanges } from '../src/shared/personalization/localAI/vision/LocalImageClassifier'
import type { DiscoveredAsset } from '../src/shared/personalization/types'

const dir = process.argv[2]
if (!dir) { console.error('usage: npx tsx scripts/check-photo-model.mts <folder> [--write]'); process.exit(2) }

// What each sample photo shows, by file name (the repository's own stock photo set). Anything not listed is skipped.
const EXPECTED: Record<string, string> = {
  'perfume.jpg': 'product', 'perfume-gold.jpg': 'product', 'burger.jpg': 'product', 'pizza.jpg': 'product', 'stationery.jpg': 'product', 'heels.jpg': 'product',
  'man-portrait.jpg': 'person', 'businesswoman.jpg': 'person', 'smiling-man.jpg': 'person', 'pro-woman.jpg': 'person',
  'dental-team.jpg': 'team', 'meeting.jpg': 'team',
  'house-for-sale.jpg': 'storefront', 'mansion.jpg': 'storefront', 'cafe-window.jpg': 'storefront',
  'cafe-interior.jpg': 'office', 'boardroom.jpg': 'office', 'gym-floor.jpg': 'office', 'dental-chair.jpg': 'office', 'yoga-studio.jpg': 'office', 'living-room.jpg': 'office', 'treatment-room.jpg': 'office',
  'sports-car.jpg': 'branded_vehicle', 'luxury-car.jpg': 'branded_vehicle', 'yacht.jpg': 'branded_vehicle',
  'hair-colour.jpg': 'completed_work', 'bridal-updo.jpg': 'completed_work', 'florist-bouquet.jpg': 'completed_work', 'plated-dessert.jpg': 'completed_work', 'spa-treatment.jpg': 'completed_work',
  'mountains.jpg': 'irrelevant', 'sea-cliffs.jpg': 'irrelevant', 'beach.jpg': 'irrelevant', 'nature-walk.jpg': 'irrelevant',
}
const files: Array<{ path: string; expected: string }> = []
const walk = (d: string) => {
  for (const n of readdirSync(d).sort()) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) { if (n === 'logos') for (const l of readdirSync(p).sort().filter((x) => /\.(png|jpe?g|webp)$/i.test(x)).slice(0, 12)) files.push({ path: join(p, l), expected: 'logo' }); continue }
    if (/\.(png|jpe?g|webp)$/i.test(n) && EXPECTED[n]) files.push({ path: p, expected: EXPECTED[n] })
  }
}
walk(resolve(dir))

const mb = (b: number) => Math.round((b / 1e6) * 10) / 10
const t0 = Date.now()
const mem0 = process.memoryUsage().rss
const { pipeline, env, RawImage } = await import('@huggingface/transformers')
env.allowLocalModels = false
env.useBrowserCache = false
let downloaded = 0
const seen = new Map<string, number>()
const clf = (await pipeline('zero-shot-image-classification', IMAGE_MODEL.id, {
  dtype: 'q8',
  progress_callback: (e: { status?: string; file?: string; loaded?: number; total?: number }) => {
    if (e.status === 'progress' && e.file && typeof e.loaded === 'number') { seen.set(e.file, e.loaded); downloaded = [...seen.values()].reduce((a, b) => a + b, 0) }
  },
} as never)) as unknown as (img: unknown, labels: string[]) => Promise<Array<{ label: string; score: number }>>
const initMs = Date.now() - t0
const prompts = IMAGE_PROMPTS.map((p) => p.prompt)
const rows: Array<{ file: string; expected: string; got: string; score: number; ms: number; ok: boolean; second: { category: string; score: number } | null }> = []
for (const f of files) {
  const s = Date.now()
  const img = await RawImage.read(f.path)
  const out = [...(await clf(img, prompts))].sort((a, b) => b.score - a.score)
  const cat = (l: string) => IMAGE_PROMPTS.find((p) => p.prompt === l)?.category ?? '?'
  rows.push({ file: basename(f.path), expected: f.expected, got: cat(out[0].label), score: +out[0].score.toFixed(3), ms: Date.now() - s, ok: cat(out[0].label) === f.expected, second: out[1] ? { category: cat(out[1].label), score: +out[1].score.toFixed(3) } : null })
}
const ms = rows.map((r) => r.ms).sort((a, b) => a - b)
const byKind: Record<string, { total: number; agree: number }> = {}
for (const r of rows) { const k = (byKind[r.expected] ??= { total: 0, agree: 0 }); k.total++; if (r.ok) k.agree++ }
// What the app would actually suggest, applying its own confidence rules to photos the website's context labelled as `product`.
const assets = rows.map((r, i) => ({ id: String(i), category: 'product', confidence: 0.5, rejected: false, assignedSection: null }) as unknown as DiscoveredAsset)
const suggested = suggestCategoryChanges(assets, rows.map((r, i) => ({ assetId: String(i), category: r.got as never, score: r.score })))
const result = {
  checkedAt: new Date().toISOString(),
  runtime: `node ${process.version} + onnxruntime-node (not a browser)`,
  model: { id: IMAGE_MODEL.id, dtype: 'q8', licence: IMAGE_MODEL.license, appStatesDownloadMB: IMAGE_MODEL.sizeMB, measuredDownloadMB: mb(downloaded) },
  timing: { initAndDownloadMs: initMs, perPhotoMsMedian: ms[Math.floor(ms.length / 2)], perPhotoMsMax: ms[ms.length - 1] },
  memory: { rssBeforeMB: mb(mem0), rssAfterMB: mb(process.memoryUsage().rss), note: 'Node process memory, not browser memory.' },
  photos: rows.length,
  agreed: rows.filter((r) => r.ok).length,
  byExpectedKind: byKind,
  limitations: [
    'Expected kinds are one person\'s reading of each picture by file name; this is a measurement on a small stock-photo set, not an accuracy figure for real website photos.',
    'The prompt list has no separate kinds for services, facilities, galleries or backgrounds, so those land on the nearest kind (completed work, interior, graphic).',
    'Photos in the set are already well framed; real website photos include banners, icons and text-heavy images.',
  ],
  appWouldSuggestOnProductLabelled: suggested.length,
  misses: rows.filter((r) => !r.ok),
  all: rows,
}
console.log(JSON.stringify({ ...result, all: undefined }, null, 2))
if (process.argv.includes('--write')) {
  const out = resolve(dirname(new URL(import.meta.url).pathname), '..', 'docs', 'personalization', 'evidence', 'photo-model.json')
  mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify(result, null, 2) + '\n'); console.log('wrote', out)
}
void readFileSync
