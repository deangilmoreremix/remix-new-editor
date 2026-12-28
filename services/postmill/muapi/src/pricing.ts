/**
 * Cost ESTIMATES, only from prices that already exist in the repo. A model without a price here is `unknown`; a price is never
 * guessed, interpolated or defaulted.
 *
 * Sources (identical in both repos, drift-tested in test/pricing.test.ts):
 *   - generation: `src/lib/muapi/frameModels.js` `costUsd`, documented there as "MuAPI's listed per-run price".
 *     It is one number per run: it does NOT scale with duration or resolution here, so treat it as indicative for the model's
 *     default settings. Models with a resolution-specific id (e.g. `seedance-2.5-first-last-frame-480p`) are priced separately.
 *   - publish: `socialPayloads` `PLATFORM_SPECS[*].costUsd`, documented as "approximate MuAPI price per publish".
 * Estimates are not invoices; the authoritative charge is MuAPI's.
 */

export const GENERATION_PRICE_USD: Readonly<Record<string, number>> = Object.freeze({
  // FIRST_LAST_FRAME_MODELS
  'vidu-q2-turbo-start-end-video': 0.06,
  'vidu-q2-pro-start-end-video': 0.13,
  'vidu-q3-turbo-first-last-frames': 0.3,
  'minimax-hailuo-02-standard-i2v': 0.15,
  'seedance-2.5-first-last-frame-480p': 0.85,
  'seedance-2.5-first-last-frame': 1.7,
  // VIDEO_EXTEND_MODELS
  'ltx-2.3-video-extend': 0.104,
  'wan2.7-video-extend': 0.1,
  'seedance-2.5-video-extend-480p': 0.85,
  'seedance-2.5-video-extend': 1.7,
  // IMAGE_TO_VIDEO_MODELS
  'seedance-lite-i2v': 0.1,
  'wan2.7-image-to-video': 0.1,
  'kling-v2.1-standard-i2v': 0.225,
  'seedance-v1.5-pro-i2v-fast': 0.26,
  'veo3.1-lite-image-to-video': 0.3,
  // MUSIC_MODELS / LAYER_MODELS / WATERMARK_MODELS
  'suno-create-music': 0.09,
  'bytedance-seedream-5.0-pro-layer': 0.045,
  'seedream-5.0-flash-layerize': 0.459,
  'video-watermark-remover': 0.065,
  'seedance-2.0-watermark-remover': 0.025,
})

export const PUBLISH_PRICE_USD: Readonly<Record<string, number>> = Object.freeze({
  youtube: 0.01,
  instagram: 0.02,
  tiktok: 0.02,
  facebook: 0.02,
  linkedin: 0.02,
  pinterest: 0.02,
  threads: 0.02,
  x: 0.02,
})

export type RequestCostEstimate =
  | { status: 'listed'; usd: number; basis: string }
  | { status: 'unknown'; reason: string }

export function estimateModelCost(modelId: string): RequestCostEstimate {
  const usd = Object.prototype.hasOwnProperty.call(GENERATION_PRICE_USD, modelId) ? GENERATION_PRICE_USD[modelId] : undefined
  if (usd === undefined) return { status: 'unknown', reason: `No price for ${modelId} exists in this repo, so none is assumed.` }
  return { status: 'listed', usd, basis: 'MuAPI listed per-run price from src/lib/muapi/frameModels.js; may differ with duration or resolution.' }
}

export type CostEstimate =
  | { status: 'known'; totalUsd: number; perJob: Array<{ model: string; usd: number }> }
  | { status: 'unknown'; reason: string; unknownModels: string[]; knownSubtotalUsd: number }

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** Sum of per-run prices for the models. `unknown` as soon as one model has no price (the known part is reported, never used as a total). */
export function estimateJobsCost(models: string[]): CostEstimate {
  const perJob: Array<{ model: string; usd: number }> = []
  const unknownModels: string[] = []
  let sub = 0
  for (const model of models) {
    const e = estimateModelCost(model)
    if (e.status === 'listed') {
      perJob.push({ model, usd: e.usd })
      sub += e.usd
    } else if (!unknownModels.includes(model)) unknownModels.push(model)
  }
  if (unknownModels.length) {
    return { status: 'unknown', reason: `No price exists in this repo for: ${unknownModels.join(', ')}.`, unknownModels, knownSubtotalUsd: round6(sub) }
  }
  return { status: 'known', totalUsd: round6(sub), perJob }
}

export function estimatePublishCostUsd(platforms: string[]): number | 'unknown' {
  let sum = 0
  for (const p of platforms) {
    const v = Object.prototype.hasOwnProperty.call(PUBLISH_PRICE_USD, p) ? PUBLISH_PRICE_USD[p] : undefined
    if (v === undefined) return 'unknown'
    sum += v
  }
  return round6(sum)
}
