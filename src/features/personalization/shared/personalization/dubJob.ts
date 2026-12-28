/**
 * Dub the chosen video into another language, inside the modal: the existing premium translate model (MuAPI `heygen-video-translate`, the same one the
 * video tools use) translates the speech, clones the voice and matches the lips. The result comes back into the preview with an undo.
 *
 * Pure helpers plus an orchestrator with injected provider calls, so the rules are tested without a network. Nothing here starts on its own: the panel calls
 * `runDub` only after the person has read the cost note, ticked the confirmation and pressed Start. The free local translation of overlays and captions
 * stays in the Translate panel; the local voices speak English only, so spoken dubbing is a provider job.
 */

export const DUB_MODEL_ID = 'heygen-video-translate'

export type DubDeps = {
  processV2V: (apiKey: string, params: Record<string, unknown>) => Promise<{ url?: string } | null | undefined>
  /** Optional. When the provider can price the job first, the note shows the figure; otherwise it says the provider sets the price. */
  estimateV2VCost?: (params: Record<string, unknown>, signal?: AbortSignal) => Promise<{ cost: number; currency: string }>
}

export type DubReadinessInput = { videoUrl?: string | null; hasKey: boolean; language: string; languages: readonly string[]; videoSec?: number | null }

/** The provider limits input videos to 120 seconds. */
export const DUB_MAX_SECONDS = 120

export function dubReadiness(i: DubReadinessInput): { ok: true } | { ok: false; reason: string } {
  if (!i.videoUrl) return { ok: false, reason: 'Choose a video in the Your video step first.' }
  if (!/^https:\/\//i.test(i.videoUrl)) return { ok: false, reason: 'This video only exists in your browser. Upload it to the Asset Library first, because the provider has to be able to fetch it.' }
  if (!i.languages.includes(i.language)) return { ok: false, reason: 'Choose a language from the list.' }
  if (i.videoSec != null && i.videoSec > DUB_MAX_SECONDS) return { ok: false, reason: `The provider takes videos up to ${DUB_MAX_SECONDS} seconds. This one is ${Math.round(i.videoSec)} seconds.` }
  if (!i.hasKey) return { ok: false, reason: 'Add your MuAPI key in Settings first. Dubbing runs on that account.' }
  return { ok: true }
}

/** What the person is told before anything starts. A figure is shown only when the provider priced it; none is invented. */
export function dubDisclosure(language: string, estimate: { cost: number; currency: string } | null): string {
  return [
    estimate
      ? `This uses credits on your MuAPI account. The provider estimates ${estimate.cost} ${estimate.currency} for ${language}; the final charge is set by the provider when the job is accepted.`
      : 'This uses credits on your MuAPI account; the provider sets the price and it is charged when the job is accepted.',
    `The voice in the video is translated into ${language}, cloned and lip-synced automatically. Check the result for names, numbers and pronunciation before you use it.`,
    'The video is fetched by the provider from its public address.',
    'Stop waiting only stops waiting here. A job the provider already accepted may still finish and be charged.',
    'Nothing starts until you press Start.',
  ].join(' ')
}

export class DubCancelled extends Error {
  constructor() { super('Dubbing stopped waiting.'); this.name = 'DubCancelled' }
}

export type RunDubInput = { apiKey: string; videoUrl: string; language: string; languages: readonly string[]; signal?: AbortSignal }

/** Submits the video and waits for the dubbed one. Cancelling rejects with `DubCancelled` at once; it cannot recall a job the provider already accepted. */
export async function runDub(deps: DubDeps, input: RunDubInput): Promise<{ url: string }> {
  const { apiKey, videoUrl, language, languages, signal } = input
  if (!/^https:\/\//i.test(videoUrl)) throw new Error('The video must be at a public https address.')
  if (!languages.includes(language)) throw new Error('Choose a language from the list.')
  if (signal?.aborted) throw new DubCancelled()
  const job = deps.processV2V(apiKey, { model: DUB_MODEL_ID, video_url: videoUrl, options: { language } })
  const res = signal
    ? await new Promise<Awaited<typeof job>>((resolve, reject) => {
        const stop = () => reject(new DubCancelled())
        signal.addEventListener('abort', stop, { once: true })
        job.then((v) => { signal.removeEventListener('abort', stop); resolve(v) }, (e) => { signal.removeEventListener('abort', stop); reject(e) })
      })
    : await job
  const url = res?.url
  if (!url || !/^https:\/\//i.test(url)) throw new Error('The provider did not return a video.')
  return { url }
}

/** Asks the provider to price the job. Returns null when it cannot (never throws), so the note falls back to "the provider sets the price". */
export async function estimateDub(deps: DubDeps, videoUrl: string, language: string, signal?: AbortSignal): Promise<{ cost: number; currency: string } | null> {
  if (!deps.estimateV2VCost || !/^https:\/\//i.test(videoUrl)) return null
  try { return await deps.estimateV2VCost({ model: DUB_MODEL_ID, video_url: videoUrl, options: { language } }, signal) } catch { return null }
}

/* ------------------------------------------------------------------------------------------------------------------------------------------------ *
 * Dubbing a video that already carries the personalized speech.
 *
 * The provider's dubbing model takes ONLY a video and a language: it listens to the speech in the video, translates it, clones the voice and matches the
 * lips. It cannot be given a script. So the personalized words (business name, product, offer) are put into the video's own sound first, here in the
 * browser for free, and the provider then dubs that video. This is "dub an already personalized video", NOT script-controlled dubbing: the provider
 * translates what it hears, so names and numbers must be checked in the result.
 * ------------------------------------------------------------------------------------------------------------------------------------------------ */

export type DubPersonalizedStage = 'preparing' | 'uploading' | 'dubbing'

export type DubPersonalizedDeps = DubDeps & {
  /** Reads the chosen video's bytes in the browser (https, same-origin proxy or blob:). */
  fetchVideo: (url: string, signal?: AbortSignal) => Promise<Blob>
  /** Puts the speech on the video's sound track (free, local). */
  muxAudio: (video: Blob, audio: Blob, o?: { signal?: AbortSignal }) => Promise<{ blob: Blob }>
  /** Uploads the prepared video so the provider can fetch it (the same upload the lip-sync step uses). */
  uploadFile: (apiKey: string, file: File) => Promise<string>
}

export type DubPersonalizedReadinessInput = {
  videoUrl?: string | null
  hasKey: boolean
  language: string
  languages: readonly string[]
  videoSec?: number | null
  hasAudio: boolean
  /** The speech was made from sample data, so it is not the real line. */
  sampleAudio: boolean
  /** The script or business details changed after the speech was made. */
  stale: boolean
  /** Seconds of speech, when known, so a speech that runs past the picture is said out loud. */
  speechSec?: number | null
}

/** Whether "dub with my personalized speech" can start. A browser-only video is fine here: it is read locally and uploaded after the speech is on it. */
export function dubPersonalizedReadiness(i: DubPersonalizedReadinessInput): { ok: true } | { ok: false; reason: string } {
  if (!i.hasAudio) return { ok: false, reason: 'Preview the speech first. The dub is made from the video with that speech on it.' }
  if (i.sampleAudio) return { ok: false, reason: 'This speech used sample data. Preview it again with the real business details.' }
  if (i.stale) return { ok: false, reason: 'The script or details changed. Preview the speech again so the dub says the new words.' }
  if (!i.videoUrl) return { ok: false, reason: 'Choose a video in the Your video step first.' }
  if (i.speechSec != null && i.videoSec != null && i.speechSec > i.videoSec + 0.25) return { ok: false, reason: `The speech is ${i.speechSec.toFixed(1)} seconds and the video is ${i.videoSec.toFixed(1)}. Shorten the script or speed up the voice so the speech ends with the picture.` }
  if (!/^(https:\/\/|blob:|\/)/i.test(i.videoUrl)) return { ok: false, reason: 'This video cannot be read here. Pick another video or upload it to the Asset Library.' }
  if (!i.languages.includes(i.language)) return { ok: false, reason: 'Choose a language from the list.' }
  if (i.videoSec != null && i.videoSec > DUB_MAX_SECONDS) return { ok: false, reason: `The provider takes videos up to ${DUB_MAX_SECONDS} seconds. This one is ${Math.round(i.videoSec)} seconds.` }
  if (!i.hasKey) return { ok: false, reason: 'Add your MuAPI key in Settings first. Dubbing runs on that account.' }
  return { ok: true }
}

/** The note shown before anything starts, for the personalized-video route. It says what is sent and what the provider will and will not do. */
export function dubPersonalizedDisclosure(language: string): string {
  return [
    'This uses credits on your MuAPI account; the provider sets the price and it is charged when the job is accepted.',
    `Your video with the personalized speech already on it is prepared here for free, uploaded to the provider and a copy is kept in your Asset Library. The provider then translates what is said into ${language}, clones the voice and matches the lips.`,
    'The provider translates the speech it hears; it does not take your script. Business names, product names and numbers can come out wrong, so listen to the result before you use it.',
    'Stop waiting only stops waiting here. A job the provider already accepted may still finish and be charged.',
    'Nothing is uploaded or charged until you press Start.',
  ].join(' ')
}

export type RunDubPersonalizedInput = RunDubInput & { audio: Blob; onStage?: (s: DubPersonalizedStage) => void }

/**
 * Speech onto the video (local, free) → upload → dub. Cancelling rejects with `DubCancelled` at once; it cannot recall an upload or a job already accepted.
 * Returns the dubbed video and the address of the prepared (not yet dubbed) video, so the caller can keep both.
 */
export async function runDubPersonalized(deps: DubPersonalizedDeps, input: RunDubPersonalizedInput): Promise<{ url: string; preparedUrl: string }> {
  const { apiKey, videoUrl, language, languages, signal, audio, onStage } = input
  if (!languages.includes(language)) throw new Error('Choose a language from the list.')
  const gate = <T,>(p: Promise<T>): Promise<T> => {
    if (!signal) return p
    if (signal.aborted) return Promise.reject(new DubCancelled())
    return new Promise<T>((resolve, reject) => {
      const stop = () => reject(new DubCancelled())
      signal.addEventListener('abort', stop, { once: true })
      p.then((v) => { signal.removeEventListener('abort', stop); resolve(v) }, (e) => { signal.removeEventListener('abort', stop); reject(e) })
    })
  }
  onStage?.('preparing')
  const video = await gate(deps.fetchVideo(videoUrl, signal))
  const muxed = await gate(deps.muxAudio(video, audio, { signal }))
  onStage?.('uploading')
  const preparedUrl = await gate(deps.uploadFile(apiKey, new File([muxed.blob], 'Personalized video.mp4', { type: 'video/mp4' })))
  if (!/^https:\/\//i.test(preparedUrl || '')) throw new Error('The video upload did not return a usable address.')
  onStage?.('dubbing')
  const r = await runDub(deps, { apiKey, videoUrl: preparedUrl, language, languages, signal })
  return { url: r.url, preparedUrl }
}
