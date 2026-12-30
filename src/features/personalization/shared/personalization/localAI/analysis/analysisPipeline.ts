import { makeRecord, type RawAnalysis, type StoredAnalysis } from './analysisRecord'
import type { AnalysisStore } from './indexCache'
import { readDescriptions, readOnScreenText, readSpeech } from './readers'
import { readVisualTags } from './visualTags'
import type { Shot } from './shots'
import { sourceKeyOf } from './sourceKey'
import { readFrame, readStructure } from './structureClient'
import type { StructureResult } from './structureTypes'

/** Which optional readers to run. Scenes (shots, thumbnails, sound level) always run and need no download. */
export interface Stages { ocr: boolean; speech: boolean; describe: false | 'clip' | 'florence'; /** recognise objects, products, services and activities */ visual?: boolean }
export type StageName = 'scenes' | 'text' | 'speech' | 'describe' | 'visual'
export interface PipelineProgress { stage: StageName; progress: number; message?: string }
type Keyframe = { atSec: number; blob: Blob }

export interface PipelineDeps {
  structure: (file: Blob, o: { signal?: AbortSignal; onProgress?: (stage: string, p: number) => void }) => Promise<StructureResult>
  keyframeAt: (file: Blob, atSec: number, signal?: AbortSignal) => Promise<Keyframe>
  text: typeof readOnScreenText
  speech: (file: Blob, o: { signal?: AbortSignal; onProgress?: (p: number, m?: string) => void }) => ReturnType<typeof readSpeech>
  describe: typeof readDescriptions
  visual?: typeof readVisualTags
}
export const realDeps: PipelineDeps = {
  structure: (file, o) => readStructure(file, o),
  keyframeAt: async (file, atSec, signal) => { const f = await readFrame(file, atSec, { signal }); return { atSec, blob: f.keyframe } },
  text: readOnScreenText,
  speech: async (file, o) => { const url = URL.createObjectURL(file); try { return await readSpeech(url, o) } finally { URL.revokeObjectURL(url) } },
  describe: readDescriptions,
  visual: readVisualTags,
}

export const hasStage = {
  ocr: (r: StoredAnalysis) => r.raw.ocr !== null,
  speech: (r: StoredAnalysis) => r.raw.words !== null,
  describe: (r: StoredAnalysis) => r.raw.describedBy != null,
  visual: (r: StoredAnalysis) => r.raw.tags != null,
}
/** Readers the person asked for that this analysis does not have yet (what a run would still have to do). */
export const missingStages = (rec: StoredAnalysis | null | undefined, want: Stages): Array<'ocr' | 'speech' | 'describe' | 'visual'> => [
  ...(want.ocr && (!rec || !hasStage.ocr(rec)) ? ['ocr' as const] : []),
  ...(want.speech && (!rec || !hasStage.speech(rec)) ? ['speech' as const] : []),
  ...(want.describe && (!rec || !hasStage.describe(rec)) ? ['describe' as const] : []),
  ...(want.visual && (!rec || !hasStage.visual(rec)) ? ['visual' as const] : []),
]

const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

/**
 * Analyses a video ONCE per content hash: a cached analysis is reused (across recipients and languages) and only the readers that are
 * missing are run. Every finished stage is saved, so cancelling later keeps the earlier ones.
 */
export async function analyzeVideoSource(file: Blob, o: { name?: string; stages: Stages; store: AnalysisStore; signal?: AbortSignal; force?: boolean; deps?: PipelineDeps; onProgress?: (p: PipelineProgress) => void; sourceKey?: string }): Promise<{ record: StoredAnalysis; reused: boolean }> {
  const deps = o.deps ?? realDeps
  const key = o.sourceKey ?? await sourceKeyOf(file)
  const say = (stage: StageName, progress: number, message?: string) => o.onProgress?.({ stage, progress, message })
  let rec = o.force ? undefined : await o.store.get(key)
  const reused = !!rec
  let fresh: Keyframe[] = []
  if (!rec) {
    say('scenes', 0, 'Looking at the video…')
    const s = await deps.structure(file, { signal: o.signal, onProgress: (st, p) => say('scenes', p, st === 'frames' ? 'Looking at frames…' : st === 'keyframes' ? 'Making scene pictures…' : 'Listening to the sound level…') })
    if (o.signal?.aborted) throw abort()
    const raw: RawAnalysis = { shots: s.shots, thumbs: s.thumbs, silences: s.silences, ocr: null, words: null, descriptions: null, describedBy: null, framesSampled: s.framesSampled, engine: s.engine, edited: false }
    rec = makeRecord({ sourceKey: key, durationSec: s.durationSec, width: s.width, height: s.height, hasAudio: s.hasAudio }, raw, o.name)
    fresh = s.keyframes
    await o.store.put(rec)
  }
  const todo = missingStages(rec, o.stages)
  const commit = async (raw: Partial<RawAnalysis>) => { rec = makeRecord(rec!, { ...rec!.raw, ...raw }, rec!.name); await o.store.put(rec) }
  let keyframes: Keyframe[] | null = null
  const getKeyframes = async (): Promise<Keyframe[]> => {
    if (keyframes) return keyframes
    const shots: Shot[] = rec!.raw.shots
    const out: Keyframe[] = []
    for (const s of shots) {
      const have = fresh.find((k) => Math.abs(k.atSec - s.keyFrameSec) < 0.011)
      out.push(have ?? await deps.keyframeAt(file, s.keyFrameSec, o.signal))
    }
    return (keyframes = out)
  }
  if (todo.includes('ocr')) {
    say('text', 0, 'Starting the text reader…')
    const ocr = await deps.text(rec.raw.shots, await getKeyframes(), { signal: o.signal, onProgress: (p, m) => say('text', p, m) })
    await commit({ ocr })
  }
  if (todo.includes('speech')) {
    say('speech', 0, 'Preparing the speech recogniser…')
    // a video with no audio track has nothing to transcribe: recorded as "read, nothing said" rather than pretending it was heard
    const words = rec.hasAudio ? await deps.speech(file, { signal: o.signal, onProgress: (p, m) => say('speech', p, m ?? 'Listening to the speech…') }) : []
    await commit({ words })
  }
  if (todo.includes('describe') && o.stages.describe) {
    say('describe', 0, 'Starting the scene describer…')
    const found = await deps.describe(o.stages.describe, rec.raw.shots, await getKeyframes(), { signal: o.signal, onProgress: (p, m) => say('describe', p, m) })
    await commit({ descriptions: [...(rec.raw.descriptions ?? []).filter((d) => d.source === 'manual'), ...found], describedBy: o.stages.describe })
  }
  if (todo.includes('visual')) {
    say('visual', 0, 'Starting the object recogniser…')
    const tags = await (deps.visual ?? readVisualTags)(rec.raw.shots, await getKeyframes(), { signal: o.signal, onProgress: (p, m) => say('visual', p, m) })
    await commit({ tags })
  }
  return { record: rec, reused: reused && todo.length === 0 }
}
