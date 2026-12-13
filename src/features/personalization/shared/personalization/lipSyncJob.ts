/**
 * Lip sync from the modal: take the speech the person already previewed, send it with their hosted video to the existing premium lip-sync provider
 * (the same MuAPI models the Lip Sync Studio uses), and bring the result back into the preview.
 *
 * Pure helpers plus a small orchestrator with injected provider calls, so the rules are tested without a network. Nothing here starts on its own:
 * the panel calls `runLipSync` only after the person has read the cost note and pressed Start.
 */

export type LipSyncModel = { id: string; name: string; resolutions: string[]; defaultResolution: string | null; hasPrompt: boolean }

type RawModel = {
  id?: unknown; name?: unknown; category?: unknown; hasPrompt?: unknown
  inputs?: { resolution?: { enum?: unknown; default?: unknown } }
}

/** The provider's video-to-video lip-sync models, in a plain shape for the picker. Image-to-video (talking portrait) models are not offered here. */
export function toLipSyncModels(raw: ReadonlyArray<RawModel>): LipSyncModel[] {
  const out: LipSyncModel[] = []
  for (const m of raw) {
    if (m.category !== 'video' || typeof m.id !== 'string' || !m.id) continue
    const res = m.inputs?.resolution
    const resolutions = Array.isArray(res?.enum) ? (res!.enum as unknown[]).filter((x): x is string => typeof x === 'string') : []
    out.push({
      id: m.id,
      name: typeof m.name === 'string' && m.name ? m.name : m.id,
      resolutions,
      defaultResolution: typeof res?.default === 'string' && resolutions.includes(res.default) ? res.default : resolutions[0] ?? null,
      hasPrompt: m.hasPrompt === true,
    })
  }
  return out
}

export type LipSyncReadinessInput = {
  hasAudio: boolean
  /** The speech was made from sample data, so it is not the real line. */
  sampleAudio: boolean
  /** The script or business details changed after the speech was made. */
  stale: boolean
  videoUrl?: string | null
  hasKey: boolean
  /** The preview trims the start of the video or changes its speed. */
  retimed?: boolean
}

/** Whether lip sync can start, and the plain reason when it cannot. The video must be at a public address: the provider fetches it itself. */
export function lipSyncReadiness(i: LipSyncReadinessInput): { ok: true } | { ok: false; reason: string } {
  if (!i.hasAudio) return { ok: false, reason: 'Preview the speech first. Lip sync needs the audio it will match.' }
  if (i.sampleAudio) return { ok: false, reason: 'This speech used sample data. Preview it again with the real business details.' }
  if (i.stale) return { ok: false, reason: 'The script or details changed. Preview the speech again so the lips match what is said.' }
  if (!i.videoUrl) return { ok: false, reason: 'Choose a video in the Your video step first.' }
  if (!/^https:\/\//i.test(i.videoUrl)) return { ok: false, reason: 'This video only exists in your browser. Upload it to the Asset Library first, because the provider has to be able to fetch it.' }
  if (i.retimed) return { ok: false, reason: 'This video is trimmed or sped up in the preview. Lip sync works from the whole original video, so the mouth movements would not line up with the speech. Reset the trim and speed in Your video first.' }
  if (!i.hasKey) return { ok: false, reason: 'Add your MuAPI key in Settings first. Lip sync runs on that account.' }
  return { ok: true }
}

/** What the person is told before anything starts. No price is invented: the provider sets it. */
export function lipSyncDisclosure(model: LipSyncModel | undefined): string {
  return [
    `This uses credits on your MuAPI account${model ? ` (model: ${model.name})` : ''}; the provider sets the price and it is charged when the job is accepted.`,
    'Your speech audio is uploaded to the provider, and a copy is kept in your Asset Library.',
    'Cancel stops waiting here. A job the provider already accepted may still finish and be charged.',
    'Nothing starts until you press Start.',
  ].join(' ')
}

export type LipSyncDeps = {
  uploadFile: (apiKey: string, file: File) => Promise<string>
  processLipSync: (apiKey: string, params: Record<string, unknown>) => Promise<{ url?: string } | null | undefined>
}

export type LipSyncStage = 'uploading' | 'generating'

export class LipSyncCancelled extends Error {
  constructor() { super('Lip sync stopped waiting.'); this.name = 'LipSyncCancelled' }
}

export type RunLipSyncInput = {
  apiKey: string
  audio: Blob
  videoUrl: string
  model: LipSyncModel
  resolution?: string | null
  signal?: AbortSignal
  onStage?: (stage: LipSyncStage) => void
}

/**
 * Uploads the audio, then submits and waits for the lip-synced video. Returns the finished video address.
 * Cancelling rejects with `LipSyncCancelled` at once; it cannot recall a job the provider already accepted.
 */
export async function runLipSync(deps: LipSyncDeps, input: RunLipSyncInput): Promise<{ url: string }> {
  const { apiKey, audio, videoUrl, model, resolution, signal, onStage } = input
  if (!/^https:\/\//i.test(videoUrl)) throw new Error('The video must be at a public https address.')
  const gate = <T,>(p: Promise<T>): Promise<T> => {
    if (!signal) return p
    if (signal.aborted) return Promise.reject(new LipSyncCancelled())
    return new Promise<T>((resolve, reject) => {
      const stop = () => reject(new LipSyncCancelled())
      signal.addEventListener('abort', stop, { once: true })
      p.then((v) => { signal.removeEventListener('abort', stop); resolve(v) }, (e) => { signal.removeEventListener('abort', stop); reject(e) })
    })
  }
  onStage?.('uploading')
  const audioUrl = await gate(deps.uploadFile(apiKey, new File([audio], 'Personalized speech.wav', { type: audio.type || 'audio/wav' })))
  if (!/^https:\/\//i.test(audioUrl || '')) throw new Error('The audio upload did not return a usable address.')
  onStage?.('generating')
  const params: Record<string, unknown> = { model: model.id, video_url: videoUrl, audio_url: audioUrl }
  if (model.resolutions.length > 0) params.resolution = resolution && model.resolutions.includes(resolution) ? resolution : model.defaultResolution
  const res = await gate(deps.processLipSync(apiKey, params))
  const url = res?.url
  if (!url || !/^https:\/\//i.test(url)) throw new Error('The provider did not return a video.')
  return { url }
}
