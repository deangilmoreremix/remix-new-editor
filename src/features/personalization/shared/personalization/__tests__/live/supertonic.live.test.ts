// @vitest-environment node
/**
 * LIVE test: runs the real Supertonic 3 models (onnxruntime-node, CPU) and writes WAV files. Skipped unless SPEECH_LIVE_DIR points at a
 * folder holding the pinned model files (see providers/supertonicCore.ts). Not a mock: it generates audio and checks it is real speech-length audio.
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createSupertonic, SUPERTONIC_FILES, type SupertonicLang } from '../../localAI/speech/providers/supertonicCore'
import { encodeWav } from '../../../../../../cinegen/lib/local-ai/wav'

const DIR = process.env.SPEECH_LIVE_DIR
const OUT = process.env.SPEECH_LIVE_OUT || DIR
const SAMPLES = Object.entries(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../../../../scripts/speech-live/samples-31.json'), 'utf8'))) as Array<[SupertonicLang, string]>
const VOICE = process.env.SPEECH_LIVE_VOICE || 'F1'

describe.skipIf(!DIR)('Supertonic 3 live (CPU)', () => {
  it('generates real speech in every sample language', async () => {
    const ort = await import('onnxruntime-node')
    const opts = { executionProviders: ['cpu'] }
    const [dp, textEnc, vecEst, vocoder] = await Promise.all(SUPERTONIC_FILES.map((f) => ort.InferenceSession.create(path.join(DIR!, f.path), opts)))
    const cfg = JSON.parse(fs.readFileSync(path.join(DIR!, 'onnx/tts.json'), 'utf8'))
    const indexer = JSON.parse(fs.readFileSync(path.join(DIR!, 'onnx/unicode_indexer.json'), 'utf8'))
    const voice = JSON.parse(fs.readFileSync(path.join(DIR!, `voice_styles/${VOICE}.json`), 'utf8'))
    const tts = createSupertonic(ort as never, { dp, textEnc, vecEst, vocoder } as never, cfg, indexer)
    const report: Record<string, unknown>[] = []
    for (const [lang, text] of SAMPLES) {
      const t0 = Date.now()
      const { samples, sampleRate } = await tts.synthesize(text, { voice, lang })
      const ms = Date.now() - t0
      let sum = 0, peak = 0
      for (const v of samples) { sum += v * v; peak = Math.max(peak, Math.abs(v)) }
      const rms = Math.sqrt(sum / samples.length)
      const dur = samples.length / sampleRate
      fs.writeFileSync(path.join(OUT!, `supertonic-${lang}.wav`), Buffer.from(await encodeWav(samples, sampleRate).arrayBuffer()))
      report.push({ lang, durationSec: +dur.toFixed(2), genMs: ms, rtf: +(ms / 1000 / dur).toFixed(2), rms: +rms.toFixed(4), peak: +peak.toFixed(3) })
      expect(dur).toBeGreaterThan(1.5)
      expect(rms).toBeGreaterThan(0.01)
      expect(peak).toBeLessThanOrEqual(1.5)
    }
    fs.writeFileSync(path.join(OUT!, 'supertonic-report.json'), JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report))
  }, 900_000)
})
