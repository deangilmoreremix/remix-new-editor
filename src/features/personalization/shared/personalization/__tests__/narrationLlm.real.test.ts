// @vitest-environment node
/**
 * Real model run (not part of the normal suite): SS_REAL_LLM=1 downloads SmolLM2-360M-Instruct (q4) and writes scene lines for
 * three different videos, through the same prompt builder, checker and fallback the app uses. Measures download, load and per-line time.
 *   SS_REAL_LLM=1 SS_HF_CACHE=/path npx vitest run <this file>
 */
import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import { buildVideoContentIndex } from '../localAI/analysis/videoContentIndex'
import { llmNarrationForScenes, NARRATION_MODEL, type GenerateFn } from '../localAI/analysis/narrationLlm'

const run = process.env.SS_REAL_LLM === '1'
const idx = (n: number, ocr: Array<{ text: string; startSec: number; endSec: number }>, descriptions: Record<number, { text: string; source: 'florence-2' }> = {}) => buildVideoContentIndex({
  sourceKey: `k${n}`, durationSec: 15, width: 640, height: 360, hasAudio: false,
  shots: [0, 1, 2].map((i) => ({ index: i, startSec: i * 5, endSec: i * 5 + 5, keyFrameSec: i * 5 + 2, confidence: 1 })),
  ocr: ocr.map((o) => ({ ...o, confidence: 95 })), descriptions,
})
const CASES = [
  { name: 'dental', facts: { businessName: 'Acme Dental', location: 'Austin' },
    index: idx(1, [{ text: 'Family Dental Care', startSec: 0, endSec: 5 }, { text: 'Gentle cleanings and whitening', startSec: 5, endSec: 10 }, { text: 'Book your visit today', startSec: 10, endSec: 15 }], { 0: { text: 'a dentist smiling at a patient', source: 'florence-2' } }) },
  { name: 'bakery', facts: { businessName: 'Sunrise Bakery', location: 'Portland' },
    index: idx(2, [{ text: 'Fresh bread every morning', startSec: 0, endSec: 5 }, { text: 'Custom wedding cakes', startSec: 5, endSec: 10 }], { 2: { text: 'a baker placing loaves on a wooden rack', source: 'florence-2' } }) },
  { name: 'plumber', facts: { businessName: 'Bright Plumbing', location: 'Denver' },
    index: idx(3, [{ text: 'Emergency repairs, day or night', startSec: 0, endSec: 5 }, { text: 'Licensed and insured', startSec: 5, endSec: 10 }, { text: 'Call us now', startSec: 10, endSec: 15 }]) },
]

describe.skipIf(!run)('real narration model', () => {
  it('loads SmolLM2 and writes grounded lines for three different videos', async () => {
    vi.unstubAllGlobals(); vi.restoreAllMocks()
    const { pipeline, env } = await import('@huggingface/transformers')
    if (process.env.SS_HF_CACHE) env.cacheDir = process.env.SS_HF_CACHE
    const t0 = Date.now()
    const pipe = (await pipeline('text-generation', NARRATION_MODEL.id, { dtype: 'q4' as const })) as unknown as (m: unknown, o: Record<string, unknown>) => Promise<Array<{ generated_text: Array<{ content: string }> }>>
    const loadSeconds = (Date.now() - t0) / 1000
    const generate: GenerateFn = async (messages, o) => {
      const out = await pipe(messages, { max_new_tokens: o.maxNewTokens, do_sample: false, repetition_penalty: 1.1, return_full_text: false })
      return out[0]?.generated_text?.at(-1)?.content ?? ''
    }
    const results = []
    for (const c of CASES) {
      const scenes = await llmNarrationForScenes(c.index, c.facts, generate)
      results.push({ case: c.name, scenes: scenes.map((s) => ({ scene: s.sceneIndex, writtenBy: s.writtenBy, text: s.text, template: s.templateText, rejected: s.rejected ?? null, modelSeconds: s.modelSeconds ?? null })) })
    }
    const all = results.flatMap((r) => r.scenes)
    const timed = all.filter((s) => s.modelSeconds != null)
    const summary = {
      model: NARRATION_MODEL.id, dtype: 'q4', runtime: 'onnxruntime-node (CPU) via Transformers.js', loadSeconds, rssMB: Math.round(process.memoryUsage().rss / 1048576),
      lines: all.length, writtenByModel: all.filter((s) => s.writtenBy === 'model').length, rejected: all.filter((s) => s.rejected).length,
      secondsPerLine: timed.length ? timed.reduce((a, s) => a + (s.modelSeconds ?? 0), 0) / timed.length : null, results,
    }
    fs.writeFileSync(process.env.SS_LLM_OUT ?? 'docs/evidence/smart-speech/llm-narration/real-run.json', JSON.stringify(summary, null, 2))
    expect(all.length).toBeGreaterThan(0)
  }, 900000)
})
