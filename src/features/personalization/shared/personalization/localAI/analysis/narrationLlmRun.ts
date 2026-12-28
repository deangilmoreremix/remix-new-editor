import type { VideoContentIndex } from './videoContentIndex'
import type { VerifiedFacts } from './sceneScript'
import { llmNarrationForScenes, narrationLlmEnabled, NARRATION_MODEL, factsForScenes, type LlmSceneResult } from './narrationLlm'

export interface RewriteOutcome {
  /** null when the person declined the download or the model could not load: the template lines stay */
  scenes: LlmSceneResult[] | null
  declined?: boolean
  error?: string
  modelId: string
  downloadMB: number
  /** how many scenes the model was asked to write, how many lines passed the check */
  asked: number
  accepted: number
  loadSeconds?: number
  secondsPerLine?: number
}

/**
 * What a host hands the Smart Speech window to offer "Write with the small local model": given the scenes' VerifiedFacts it asks the
 * person first (size shown), loads the worker only after a yes, writes and checks each line, and falls back to the template on any failure.
 */
export function makeSceneRewriter(index: VideoContentIndex, facts: VerifiedFacts) {
  if (!narrationLlmEnabled()) return undefined
  return async (o: { confirm: (message: string, info: { sizeMB: number; model: string }) => boolean | Promise<boolean>; onStatus?: (text: string) => void; signal?: AbortSignal }): Promise<RewriteOutcome> => {
    const asked = factsForScenes(index, facts).length
    const base = { modelId: NARRATION_MODEL.id, downloadMB: NARRATION_MODEL.sizeMB, asked, accepted: 0 }
    const [{ narrationModelPrompt, startNarrationLlm }] = await Promise.all([import('./narrationLlmClient')])
    if (!asked) return { ...base, scenes: null, error: 'No scene has verified text or a description to write from, so the template lines stay.' }
    if (!(await o.confirm(narrationModelPrompt(), { sizeMB: NARRATION_MODEL.sizeMB, model: NARRATION_MODEL.label }))) return { ...base, scenes: null, declined: true }
    const t0 = Date.now()
    let session
    try {
      let lastPct = -1
      session = await startNarrationLlm({ signal: o.signal, onProgress: (l, t) => { const pct = t ? Math.floor((l / t) * 100) : 0; if (pct !== lastPct) { lastPct = pct; o.onStatus?.(`Downloading the model: ${pct}% of ${(t / 1e6).toFixed(0)} MB`) } } })
    } catch (e) { return { ...base, scenes: null, error: `The model could not be loaded (${String((e as Error)?.message ?? e).slice(0, 140)}). The template lines stay.` } }
    const loadSeconds = (Date.now() - t0) / 1000
    try {
      o.onStatus?.('Writing the lines…')
      const scenes = await llmNarrationForScenes(index, facts, session.generate, { signal: o.signal, onProgress: (d, n) => o.onStatus?.(`Writing the lines: ${d} of ${n}`) })
      const timed = scenes.filter((s) => s.modelSeconds != null)
      return { ...base, scenes, accepted: scenes.filter((s) => s.writtenBy === 'model').length, loadSeconds, secondsPerLine: timed.length ? timed.reduce((a, s) => a + (s.modelSeconds ?? 0), 0) / timed.length : undefined }
    } finally { session.dispose() }
  }
}
