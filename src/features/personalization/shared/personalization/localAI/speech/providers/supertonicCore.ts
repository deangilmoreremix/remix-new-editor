/**
 * Supertonic 3 inference pipeline (duration predictor -> text encoder -> vector estimator -> vocoder), ported from the reference
 * implementation published with the model (Supertone/supertonic-3 Space, script.js). `ort` is injected so the same code runs on
 * onnxruntime-web (browser worker) and onnxruntime-node (tests that generate real audio).
 *
 * Pinned to model revision SUPERTONIC_REVISION. Model licence: BigScience OpenRAIL-M (use restrictions apply; not a plain open licence).
 */
export const SUPERTONIC_REVISION = '3cadd1ee6394adea1bd021217a0e650ede09a323'
export const SUPERTONIC_BASE = `https://huggingface.co/Supertone/supertonic-3/resolve/${SUPERTONIC_REVISION}`
/** Measured Content-Length of the four ONNX files at the pinned revision (bytes). */
export const SUPERTONIC_FILES: ReadonlyArray<{ key: 'dp' | 'textEnc' | 'vecEst' | 'vocoder'; path: string; bytes: number }> = [
  { key: 'dp', path: 'onnx/duration_predictor.onnx', bytes: 3_700_147 },
  { key: 'textEnc', path: 'onnx/text_encoder.onnx', bytes: 36_416_150 },
  { key: 'vecEst', path: 'onnx/vector_estimator.onnx', bytes: 256_534_781 },
  { key: 'vocoder', path: 'onnx/vocoder.onnx', bytes: 101_424_195 },
]
/** SHA-256 of each ONNX file at the pinned revision, computed from the downloaded files. The browser worker refuses anything else. */
export const SUPERTONIC_SHA256: Record<'dp' | 'textEnc' | 'vecEst' | 'vocoder', string> = {
  dp: 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db',
  textEnc: 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff',
  vecEst: '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c',
  vocoder: '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba',
}
export const SUPERTONIC_TOTAL_MB = Math.round(SUPERTONIC_FILES.reduce((a, f) => a + f.bytes, 0) / 1e6)
export const SUPERTONIC_VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'] as const
export const SUPERTONIC_LANGS = ['en', 'ko', 'ja', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'] as const
export type SupertonicLang = (typeof SUPERTONIC_LANGS)[number]

/** The slice of the onnxruntime API used (web and node share it). */
export interface OrtLike {
  Tensor: new (type: string, data: ArrayLike<number> | BigInt64Array | Float32Array, dims: number[]) => unknown
}
export interface OrtSession { run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array | BigInt64Array }>> }
export interface SupertonicSessions { dp: OrtSession; textEnc: OrtSession; vecEst: OrtSession; vocoder: OrtSession }
export interface SupertonicConfig {
  ae: { sample_rate: number; base_chunk_size: number }
  ttl: { latent_dim: number; chunk_compress_factor: number }
}
export interface VoiceStyle { style_ttl: { data: unknown; dims: number[]; type?: string }; style_dp: { data: unknown; dims: number[]; type?: string } }

const EMOJI = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu

export function preprocessText(input: string, lang: SupertonicLang): string {
  let t = input.normalize('NFKD').replace(EMOJI, '')
  const sym: Record<string, string> = { '–': '-', '‑': '-', '—': '-', _: ' ', '“': '"', '”': '"', '‘': "'", '’': "'", '´': "'", '`': "'", '[': ' ', ']': ' ', '|': ' ', '/': ' ', '#': ' ', '→': ' ', '←': ' ' }
  for (const [k, v] of Object.entries(sym)) t = t.split(k).join(v)
  t = t.replace(/[♥☆♡©\\]/g, '')
  t = t.split('@').join(' at ').split('e.g.,').join('for example,').split('i.e.,').join('that is,')
  t = t.replace(/ ,/g, ',').replace(/ \./g, '.').replace(/ !/g, '!').replace(/ \?/g, '?').replace(/ ;/g, ';').replace(/ :/g, ':').replace(/ '/g, "'")
  t = t.replace(/"{2,}/g, '"').replace(/'{2,}/g, "'").replace(/`{2,}/g, '`')
  t = t.replace(/\s+/g, ' ').trim()
  if (!/[.!?;:,'"')\]}…。」』】〉》›»]$/.test(t)) t += '.'
  return `<${lang}>${t}</${lang}>`
}

/** Characters the model's indexer cannot represent (the caller reports them rather than speaking garbage). */
export function encodeText(text: string, indexer: ArrayLike<number>): { ids: number[]; unsupported: string[] } {
  const unsupported = new Set<string>()
  const ids = Array.from(text).map((ch) => {
    const v = indexer[ch.charCodeAt(0)]
    if (v === undefined || v === null || v === -1) { unsupported.add(ch); return 0 }
    return v
  })
  return { ids, unsupported: [...unsupported] }
}

/** The reference speed mapping: duration scales by 1 / (speed + 0.05). */
export const speedToDurationFactor = (speed: number) => 1 / (speed + 0.05)

/**
 * Split long text on sentence ends so each chunk stays within the model's comfortable length. Never drops text.
 * Sentence ends cover every script the model speaks: Latin . ! ?, CJK 。！？, Arabic ؟, Devanagari danda । ॥, ellipsis …. Scripts written
 * without spaces (Japanese) have no whitespace after the end mark, so a space is only required after the Latin marks.
 */
export function chunkText(text: string, maxLen = 300): string[] {
  const sentences = text.trim().split(/(?<=[.!?…؟])\s+|(?<=[。！？।॥])\s*/u).filter(Boolean)
  const out: string[] = []
  let cur = ''
  for (const s of sentences) {
    if (cur && (cur + ' ' + s).length > maxLen) { out.push(cur); cur = s } else cur = cur ? `${cur} ${s}` : s
  }
  if (cur) out.push(cur)
  return out.flatMap((c) => (c.length <= maxLen ? [c] : wrapLong(c, maxLen)))
}

/** A single sentence longer than maxLen: cut after a clause mark (, ; : and their CJK / Arabic forms) or a space when one is in range, else hard-cut. */
function wrapLong(c: string, maxLen: number): string[] {
  const out: string[] = []
  let rest = c
  while (rest.length > maxLen) {
    const window = rest.slice(0, maxLen)
    const m = [...window.matchAll(/[,;:，、；：،؛]\s*|\s+/gu)].pop()
    const at = m && m.index !== undefined && m.index + m[0].length > maxLen * 0.4 ? m.index + m[0].length : maxLen
    out.push(rest.slice(0, at).trim())
    rest = rest.slice(at)
  }
  if (rest.trim()) out.push(rest.trim())
  return out.filter(Boolean)
}

function gaussian(): number { return Math.sqrt(-2 * Math.log(Math.random() || 1e-12)) * Math.cos(2 * Math.PI * Math.random()) }

export interface SynthOptions { voice: VoiceStyle; lang: SupertonicLang; speed?: number; steps?: number; signal?: AbortSignal }

export function createSupertonic(ort: OrtLike, s: SupertonicSessions, cfg: SupertonicConfig, indexer: ArrayLike<number>) {
  const T = (type: string, data: ArrayLike<number> | BigInt64Array, dims: number[]) => new ort.Tensor(type, data as never, dims)
  const flat = (x: unknown): number[] => (Array.isArray(x) ? (x as unknown[]).flatMap(flat) : [x as number])
  const styleCache = new WeakMap<VoiceStyle, { ttl: unknown; dp: unknown }>()
  const styleTensors = (v: VoiceStyle) => {
    let c = styleCache.get(v)
    if (!c) { c = { ttl: T('float32', Float32Array.from(flat(v.style_ttl.data)), v.style_ttl.dims), dp: T('float32', Float32Array.from(flat(v.style_dp.data)), v.style_dp.dims) }; styleCache.set(v, c) }
    return c
  }

  async function synthChunk(text: string, o: SynthOptions): Promise<Float32Array> {
    const { ids, unsupported } = encodeText(preprocessText(text, o.lang), indexer)
    if (unsupported.length) throw new Error(`Unsupported characters for this voice: ${unsupported.map((c) => `"${c}"`).join(', ')}`)
    const st = styleTensors(o.voice)
    const n = ids.length
    const textIds = T('int64', BigInt64Array.from(ids.map(BigInt)), [1, n])
    const mask = T('float32', new Float32Array(n).fill(1), [1, 1, n])
    const dpOut = await s.dp.run({ text_ids: textIds, style_dp: st.dp, text_mask: mask })
    const durSec = (dpOut.duration.data as Float32Array)[0] * speedToDurationFactor(o.speed ?? 1)
    const enc = await s.textEnc.run({ text_ids: textIds, style_ttl: st.ttl, text_mask: mask })

    const sr = cfg.ae.sample_rate
    const chunk = cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor
    const latentLen = Math.max(1, Math.floor((Math.floor(durSec * sr) + chunk - 1) / chunk))
    const latentDim = cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor
    const latent = new Float32Array(latentDim * latentLen)
    for (let i = 0; i < latent.length; i++) latent[i] = gaussian()
    const shape = [1, latentDim, latentLen]
    const latentMask = T('float32', new Float32Array(latentLen).fill(1), [1, 1, latentLen])
    const steps = o.steps ?? 5
    const total = T('float32', Float32Array.of(steps), [1])
    for (let step = 0; step < steps; step++) {
      if (o.signal?.aborted) throw Object.assign(new Error('Cancelled.'), { code: 'cancelled' })
      const out = await s.vecEst.run({ noisy_latent: T('float32', latent, shape), text_emb: enc.text_emb, style_ttl: st.ttl, text_mask: mask, latent_mask: latentMask, total_step: total, current_step: T('float32', Float32Array.of(step), [1]) })
      latent.set(out.denoised_latent.data as Float32Array)
    }
    const voc = await s.vocoder.run({ latent: T('float32', latent, shape) })
    return (voc.wav_tts.data as Float32Array).slice(0, Math.floor(sr * durSec))
  }

  return {
    sampleRate: cfg.ae.sample_rate,
    /** Chunks long text, joins with a short natural pause. Duration is measured from the returned samples. */
    async synthesize(text: string, o: SynthOptions): Promise<{ samples: Float32Array; sampleRate: number }> {
      const parts: Float32Array[] = []
      const gap = new Float32Array(Math.round(cfg.ae.sample_rate * 0.25))
      for (const c of chunkText(text)) { if (parts.length) parts.push(gap); parts.push(await synthChunk(c, o)) }
      const total = parts.reduce((a, p) => a + p.length, 0)
      const samples = new Float32Array(total)
      let off = 0
      for (const p of parts) { samples.set(p, off); off += p.length }
      return { samples, sampleRate: cfg.ae.sample_rate }
    },
  }
}
