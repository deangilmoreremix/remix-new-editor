import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GENERATION_PRICE_USD, PUBLISH_PRICE_USD, estimateJobsCost, estimateModelCost, estimatePublishCostUsd } from '../src/pricing'
import { PLATFORM_CAPABILITIES } from '../src/publish/capabilities'
import { MODELS, REPO_ROOT, hostPublishModules, importFile } from './helpers'

describe('estimates only use prices present in the repo', () => {
  it('lists a price for priced models and says unknown otherwise (never a guess)', () => {
    expect(estimateModelCost(MODELS.i2vPriced)).toMatchObject({ status: 'listed', usd: 0.3 })
    const unknown = estimateModelCost(MODELS.t2vEnum)
    expect(unknown.status).toBe('unknown')
    expect(estimateModelCost('totally-made-up').status).toBe('unknown')
    expect(estimateModelCost('__proto__').status).toBe('unknown')
    expect(estimateModelCost('constructor').status).toBe('unknown')
  })
  it('sums known prices, and is unknown as soon as one model has none', () => {
    expect(estimateJobsCost([MODELS.i2vPriced, MODELS.i2vPriced2])).toEqual({
      status: 'known',
      totalUsd: 0.4,
      perJob: [
        { model: MODELS.i2vPriced, usd: 0.3 },
        { model: MODELS.i2vPriced2, usd: 0.1 },
      ],
    })
    const mixed = estimateJobsCost([MODELS.i2vPriced, MODELS.t2vEnum])
    expect(mixed.status).toBe('unknown')
    if (mixed.status === 'unknown') {
      expect(mixed.unknownModels).toEqual([MODELS.t2vEnum])
      expect(mixed.knownSubtotalUsd).toBe(0.3)
    }
    expect(estimateJobsCost([]).status).toBe('known')
  })
  it('prices publishes from the platform table, unknown for unknown platforms', () => {
    expect(estimatePublishCostUsd(['youtube', 'instagram'])).toBe(0.03)
    expect(estimatePublishCostUsd(['youtube', 'myspace'])).toBe('unknown')
  })
})

describe('drift against the host repo (prices are copied, not invented)', () => {
  const frameModels = join(REPO_ROOT, 'src/lib/muapi/frameModels.js')
  it.skipIf(!existsSync(frameModels))('every generation price equals frameModels.js costUsd, and every costUsd is carried', async () => {
    const m = await importFile(frameModels)
    const all: Record<string, number> = {}
    for (const t of [m.FIRST_LAST_FRAME_MODELS, m.VIDEO_EXTEND_MODELS, m.IMAGE_TO_VIDEO_MODELS, m.MUSIC_MODELS, m.LAYER_MODELS, m.WATERMARK_MODELS]) {
      for (const [id, info] of Object.entries<{ costUsd: number }>(t)) all[id] = info.costUsd
    }
    expect(GENERATION_PRICE_USD).toEqual(all)
  })
  const host = hostPublishModules()
  it.skipIf(!host)('publish prices and platform limits equal the host PLATFORM_SPECS', async () => {
    const { PLATFORM_SPECS } = await importFile(host!.payloads)
    expect(Object.keys(PLATFORM_CAPABILITIES).sort()).toEqual(Object.keys(PLATFORM_SPECS).sort())
    for (const [id, spec] of Object.entries<any>(PLATFORM_SPECS)) {
      const c = PLATFORM_CAPABILITIES[id as keyof typeof PLATFORM_CAPABILITIES]
      expect(PUBLISH_PRICE_USD[id]).toBe(spec.costUsd)
      expect(c.media).toEqual(spec.media)
      expect(c.titleMax).toBe(spec.titleMax)
      expect(c.captionMax).toBe(spec.captionMax)
      expect(c.confidence).toBe(spec.confidence)
      expect(c.endpoint).toBe(spec.endpoint)
    }
  })
})
